import pytest
from api.main import app
from engine.sandbox import SandboxSecurityError, run_sandboxed_match, validate_bot_ast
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