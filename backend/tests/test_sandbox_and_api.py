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
TOP_LEVEL_SYSTEM_EXIT = "raise SystemExit(3)\n" + VALID_BOT


@pytest.mark.parametrize(
    ("code", "fragment"),
    [
        (TOP_LEVEL_PRINT, "line 1): NameError"),
        (TOP_LEVEL_ZERO_DIV, "ZeroDivisionError"),
        (SHADOWED_PLAY_ROUND, "must be a callable"),
        (TOP_LEVEL_SYSTEM_EXIT, "SystemExit"),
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
