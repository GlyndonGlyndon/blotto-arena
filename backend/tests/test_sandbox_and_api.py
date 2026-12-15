import re

import pytest
from api.main import app
from engine.sandbox import (
    BotLoadError,
    SandboxSecurityError,
    check_bot_loads,
    run_sandboxed_match,
    validate_bot_ast,
)
from fastapi.testclient import TestClient

client = TestClient(app)


# --- Sandbox AST & Timeout Tests ---


def test_sandbox_blocks_disallowed_imports():
    bad_code = "import os\ndef play_round(state, memory):\n    return [20, 20, 20, 20, 20]"
    with pytest.raises(SandboxSecurityError, match="Import 'os' is not allowed"):
        validate_bot_ast(bad_code)


def test_sandbox_blocks_dangerous_calls_and_dunders():
    file_code = "def play_round(state, memory):\n    open('secret.txt')\n    return [20]*5"
    with pytest.raises(SandboxSecurityError, match="open\\(\\)"):
        validate_bot_ast(file_code)

    dunder_code = "def play_round(state, memory):\n    x = ().__class__\n    return [20]*5"
    with pytest.raises(SandboxSecurityError, match="__class__"):
        validate_bot_ast(dunder_code)


def test_sandbox_terminates_infinite_loop():
    infinite_bot = "def play_round(state, memory):\n    while True:\n        pass"
    valid_bot = "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]"

    with pytest.raises(TimeoutError, match="execution limit"):
        run_sandboxed_match(infinite_bot, valid_bot, total_rounds=5, timeout_sec=0.5)


# --- FastAPI Endpoint Tests ---


def test_api_health_and_house_bots():
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json() == {"status": "ok"}

    bots = client.get("/api/house-bots")
    assert bots.status_code == 200
    names = [b["name"] for b in bots.json()["bots"]]
    assert "UniformBot" in names
    assert "CounterAdaptiveBot" in names


def test_api_validate_endpoint():
    good = client.post(
        "/api/validate",
        json={"code": "import math\ndef play_round(state, memory):\n    return [20, 20, 20, 20, 20]"},
    )
    assert good.status_code == 200
    assert good.json() == {"valid": True, "error": None}

    bad = client.post(
        "/api/validate",
        json={"code": "import subprocess\ndef play_round(state, memory):\n    return [20]*5"},
    )
    assert bad.status_code == 200
    assert bad.json()["valid"] is False
    assert "subprocess" in bad.json()["error"]


def test_api_simulate_against_house_bot():
    resp = client.post(
        "/api/simulate",
        json={
            "code_a": "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]",
            "opponent_house_bot": "UniformBot",
            "rounds": 20,
        },
    )
    assert resp.status_code == 200
    data = resp.json()
    assert data["winner"] == "A"
    assert data["score_a"] == 1500
    assert data["score_b"] == 500
    assert data["forfeit_by"] is None


# --- Top-level (load-time) bot errors -> clean 400, never 500 ---

VALID_BOT = "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]"
TOP_LEVEL_PRINT = 'print("hello")\n' + VALID_BOT
TOP_LEVEL_ZERO_DIV = "x = 1 / 0\n" + VALID_BOT
SHADOWED_PLAY_ROUND = VALID_BOT + "\nplay_round = 5"
# SystemExit isn't one of the exposed builtins, so this fails to load with a NameError.
TOP_LEVEL_SYSTEM_EXIT = "raise SystemExit(3)\n" + VALID_BOT


@pytest.mark.parametrize(
    ("code", "fragment"),
    [
        (TOP_LEVEL_PRINT, "line 1): NameError"),
        (TOP_LEVEL_ZERO_DIV, "ZeroDivisionError"),
        (SHADOWED_PLAY_ROUND, "must be a callable"),
        (TOP_LEVEL_SYSTEM_EXIT, "NameError: name 'SystemExit' is not defined"),
    ],
)
def test_check_bot_loads_reports_top_level_errors(code, fragment):
    with pytest.raises(BotLoadError, match=re.escape(fragment)):
        check_bot_loads(code)


def test_check_bot_loads_times_out_on_top_level_infinite_loop():
    with pytest.raises(TimeoutError, match="to load"):
        check_bot_loads("while True:\n    pass\n" + VALID_BOT, timeout_sec=0.5)


def test_sandboxed_match_names_the_bot_that_failed_to_load():
    with pytest.raises(BotLoadError, match="Bot B failed to load"):
        run_sandboxed_match(VALID_BOT, TOP_LEVEL_ZERO_DIV, total_rounds=3)


def test_api_validate_rejects_top_level_runtime_error():
    resp = client.post("/api/validate", json={"code": TOP_LEVEL_PRINT})
    assert resp.status_code == 200
    assert resp.json()["valid"] is False
    assert "NameError" in resp.json()["error"]


def test_api_simulate_returns_400_for_top_level_runtime_error():
    resp = client.post("/api/simulate", json={"code_a": TOP_LEVEL_PRINT, "rounds": 3})
    assert resp.status_code == 400
    assert resp.json()["detail"].startswith("Your bot failed to load (line 1): NameError")

    resp = client.post(
        "/api/simulate",
        json={"code_a": VALID_BOT, "code_b": TOP_LEVEL_ZERO_DIV, "rounds": 3},
    )
    assert resp.status_code == 400
    assert resp.json()["detail"].startswith("Opponent bot failed to load")



# --- Sandbox escape regressions (each of these reached `os` before the fix) ---

ESCAPED_MOVE = [100, 0, 0, 0, 0]
_WIN = "    return [100, 0, 0, 0, 0]\n"
_GEN_PREFIX = "def play_round(s, m):\n    box = []\n    def g():\n"

ESCAPE_ATTEMPTS = {
    "aliased __import__": "imp = __import__\nos = imp('os')\ndef play_round(s, m):\n" + _WIN,
    "__builtins__ lookup": "def play_round(s, m):\n    __builtins__['__import__']('os')\n" + _WIN,
    "typing.sys leak": "import typing\ndef play_round(s, m):\n    typing.sys.modules['os']\n" + _WIN,
    "statistics.sys leak": "import statistics\ndef play_round(s, m):\n    statistics.sys.modules['os']\n" + _WIN,
    "random._os leak": "import random\ndef play_round(s, m):\n    random._os.getcwd()\n" + _WIN,
    "generator frame walk": (
        _GEN_PREFIX
        + "        f = box[0].gi_frame.f_back\n"
        + "        yield f.f_builtins['__import__']('os')\n"
        + "    box.append(g())\n    for _ in box[0]:\n        pass\n" + _WIN
    ),
    "str.format reads engine locals": (
        _GEN_PREFIX
        + "        yield '{0.gi_frame}'.format(box[0])\n"
        + "    box.append(g())\n    list(box[0])\n" + _WIN
    ),
    "string annotation eval via singledispatch": (
        "import functools\n@functools.singledispatch\ndef h(x):\n    return 0\n"
        "def play_round(s, m):\n"
        "    @h.register\n"
        # Evaluates to a class only if the import succeeded, so register() accepts it.
        "    def _(x: \"__import__('os').__class__\"):\n        return 1\n" + _WIN
    ),
    "typing.get_type_hints import": "from typing import get_type_hints\ndef play_round(s, m):\n" + _WIN,
}


@pytest.mark.parametrize("code", ESCAPE_ATTEMPTS.values(), ids=ESCAPE_ATTEMPTS.keys())
def test_sandbox_escape_attempts_are_blocked(code):
    try:
        result = run_sandboxed_match(code, VALID_BOT, total_rounds=1)
    except SandboxSecurityError:
        return  # rejected by the AST check or failed to load
    assert result.forfeit_by == "A", f"escape not blocked: {result}"
    assert ESCAPED_MOVE not in result.history_a


def test_allowed_modules_still_work_for_normal_bots():
    code = """import math, random, statistics, itertools, copy, heapq, bisect
import collections.abc
from collections import Counter, deque, defaultdict, namedtuple
from collections.abc import Iterable
from functools import lru_cache, reduce
from typing import Any, List

Pt = namedtuple("Pt", "a b")

@lru_cache(maxsize=None)
def fib(n: int) -> int:
    return n if n < 2 else fib(n - 1) + fib(n - 2)

def play_round(state: dict[str, Any], memory: dict) -> List[int]:
    ok = all([
        fib(10) == 55, math.sqrt(16) == 4.0, statistics.mean([1, 2, 3]) == 2,
        len(list(itertools.permutations(range(3)))) == 6, copy.deepcopy([[1]]) == [[1]],
        heapq.nsmallest(1, [3, 1]) == [1], bisect.bisect([1, 3], 2) == 1,
        Counter("aab")["a"] == 2, deque([1]).pop() == 1, defaultdict(int)["x"] == 0,
        Pt(1, 2)._replace(a=5).a == 5, collections.abc.Iterable is Iterable,
        0 <= random.randint(0, 5) <= 5, random.Random(1).random() < 1,
        f"{state['round_num']}" == "0", reduce(lambda x, y: x + y, [1, 2]) == 3,
    ])
    return [10, 15, 20, 25, 30] if ok else [0, 0, 0, 0, 0]
"""
    result = run_sandboxed_match(code, VALID_BOT, total_rounds=1)
    assert result.forfeit_by is None, result.forfeit_reason


def test_bots_cannot_rig_each_others_randomness():
    rigger = (
        "import random\nrandom.seed(0)\nrandom.randint = lambda a, b: a\n"
        "def play_round(s, m):\n    random.seed(0)\n    return [20] * 5\n"
    )
    # Forfeits (invalid all-zero move) if every draw comes back identical.
    victim = (
        "import random\ndef play_round(s, m):\n"
        "    draws = [random.randint(0, 10**6) for _ in range(5)]\n"
        "    move = [0] * 5\n    move[draws.index(max(draws))] = 100\n"
        "    return move if len(set(draws)) > 1 else [0] * 5\n"
    )
    result = run_sandboxed_match(rigger, victim, total_rounds=3)
    assert result.forfeit_by is None, result.forfeit_reason


def test_system_exit_inside_play_round_forfeits():
    from engine.game import run_match

    def exits(state, memory):
        raise SystemExit(1)

    def steady(state, memory):
        return [20, 20, 20, 20, 20]

    result = run_match(exits, steady, total_rounds=3)
    assert result.forfeit_by == "A"
    assert result.winner == "B"
    assert "SystemExit" in result.forfeit_reason
