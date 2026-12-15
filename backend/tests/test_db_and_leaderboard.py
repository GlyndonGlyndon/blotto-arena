import api.main as main_module
import pytest
from db.database import STANFORD_DORMS, init_db
from fastapi.testclient import TestClient

client = TestClient(main_module.app)

# Pick two valid dorms dynamically so tests stay green if you edit STANFORD_DORMS
DORM_A, DORM_B = sorted(STANFORD_DORMS)[:2]


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    """Point FastAPI at a fresh temporary SQLite database for every test."""
    test_db = tmp_path / "test_blotto.db"
    init_db(test_db)
    monkeypatch.setattr(main_module, "DB_PATH", test_db)
    return test_db


def test_submit_bot_validation_and_duplicates():
    valid_payload = {
        "name": "CardinalCrusher",
        "author": "Alice",
        "dorm": DORM_A,
        "code": "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]",
    }

    # 1. Valid submission succeeds with 201 Created and 1200.0 starting Elo
    resp = client.post("/api/bots", json=valid_payload)
    assert resp.status_code == 201
    data = resp.json()
    assert data["name"] == "CardinalCrusher"
    assert data["dorm"] == DORM_A
    assert data["elo"] == 1200.0

    # 2. Duplicate bot name returns 409 Conflict
    dup = client.post("/api/bots", json=valid_payload)
    assert dup.status_code == 409

    # 3. Invalid dorm returns 400 Bad Request
    bad_dorm = {**valid_payload, "name": "GhostBot", "dorm": "NotADorm"}
    assert client.post("/api/bots", json=bad_dorm).status_code == 400

    # 4. Unsafe AST code returns 400 Bad Request
    bad_code = {
        **valid_payload,
        "name": "EvilBot",
        "code": "import os\ndef play_round(state, memory):\n    return [20]*5",
    }
    assert client.post("/api/bots", json=bad_code).status_code == 400


def test_ranked_match_updates_elo_and_leaderboards():
    bot_a = client.post(
        "/api/bots",
        json={
            "name": "TopThreeRush",
            "author": "Alice",
            "dorm": DORM_A,
            "code": "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]",
        },
    ).json()

    bot_b = client.post(
        "/api/bots",
        json={
            "name": "FlatTwenty",
            "author": "Bob",
            "dorm": DORM_B,
            "code": "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]",
        },
    ).json()

    # Run a 20-round ranked match
    match = client.post(
        "/api/matches",
        json={"bot_a_id": bot_a["id"], "bot_b_id": bot_b["id"], "rounds": 20},
    )
    assert match.status_code == 200
    m = match.json()
    assert m["winner"] == "A"
    assert m["score_a"] == 1500
    assert m["score_b"] == 500
    assert m["elo_a"] == 1216.0
    assert m["elo_b"] == 1184.0

    # Individual leaderboard ranks winner #1
    lb = client.get("/api/leaderboard").json()["bots"]
    assert len(lb) == 2
    assert lb[0]["name"] == "TopThreeRush"
    assert lb[0]["wins"] == 1
    assert lb[1]["name"] == "FlatTwenty"
    assert lb[1]["losses"] == 1

    # Dorm filter returns only that dorm's bots
    filtered = client.get(f"/api/leaderboard?dorm={DORM_B}").json()["bots"]
    assert len(filtered) == 1
    assert filtered[0]["name"] == "FlatTwenty"

    # Dorm leaderboard ranks winning dorm #1
    dorms = client.get("/api/leaderboard/dorms").json()["dorms"]
    assert dorms[0]["dorm"] == DORM_A
    assert dorms[0]["avg_elo"] == 1216.0
    assert dorms[0]["total_wins"] == 1
    assert dorms[1]["dorm"] == DORM_B
    assert dorms[1]["avg_elo"] == 1184.0


def test_ranked_match_rejects_self_play_and_missing_bots():
    bot = client.post(
        "/api/bots",
        json={
            "name": "SoloBot",
            "author": "Charlie",
            "dorm": DORM_A,
            "code": "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]",
        },
    ).json()

    self_play = client.post(
        "/api/matches",
        json={"bot_a_id": bot["id"], "bot_b_id": bot["id"], "rounds": 10},
    )
    assert self_play.status_code == 400

    missing = client.post(
        "/api/matches",
        json={"bot_a_id": bot["id"], "bot_b_id": 99999, "rounds": 10},
    )
    assert missing.status_code == 404


def test_simulate_and_ranked_match_return_history_and_elo_deltas():
    sim = client.post(
        "/api/simulate",
        json={
            "code_a": "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]",
            "opponent_house_bot": "UniformBot",
            "rounds": 10,
        },
    )
    assert sim.status_code == 200
    sim_data = sim.json()
    assert len(sim_data["history"]) == 10
    first = sim_data["history"][0]
    assert first["round"] == 1
    assert first["alloc_a"] == [0, 0, 33, 33, 34]
    assert len(first["alloc_b"]) == 5
    assert first["score_a"] > first["score_b"] > 0
    assert sum(r["score_a"] for r in sim_data["history"]) == sim_data["score_a"]
    assert sum(r["score_b"] for r in sim_data["history"]) == sim_data["score_b"]


    dorms = client.get("/api/dorms").json()["dorms"]
    bot_a = client.post(
        "/api/bots",
        json={
            "name": "ReplayBotA",
            "author": "Alice",
            "dorm": dorms[0],
            "code": "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]",
        },
    ).json()
    bot_b = client.post(
        "/api/bots",
        json={
            "name": "ReplayBotB",
            "author": "Bob",
            "dorm": dorms[1],
            "code": "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]",
        },
    ).json()

    match = client.post(
        "/api/matches",
        json={"bot_a_id": bot_a["id"], "bot_b_id": bot_b["id"], "rounds": 15},
    )
    assert match.status_code == 200
    m = match.json()
    assert len(m["history"]) == 15
    assert m["elo_delta_a"] > 0
    assert m["elo_delta_b"] < 0




def test_submit_rejects_top_level_runtime_error():
    resp = client.post(
        "/api/bots",
        json={
            "name": "LoudBot",
            "author": "Tester",
            "dorm": DORM_A,
            "code": 'print("hi")\ndef play_round(state, memory):\n    return [20]*5',
        },
    )
    assert resp.status_code == 400
    assert "NameError" in resp.json()["detail"]


def test_ranked_match_returns_400_for_stored_bot_that_fails_to_load(isolated_db):
    """Bots saved before load-checking existed must not crash ranked matches."""
    from db.database import create_bot

    good = create_bot("GoodBot", "A", DORM_A, "def play_round(s, m):\n    return [20]*5", db_path=isolated_db)
    broken = create_bot(
        "BrokenBot", "B", DORM_B, "x = 1/0\ndef play_round(s, m):\n    return [20]*5", db_path=isolated_db
    )
    resp = client.post("/api/matches", json={"bot_a_id": good["id"], "bot_b_id": broken["id"], "rounds": 3})
    assert resp.status_code == 400
    assert resp.json()["detail"].startswith("Bot 'BrokenBot' failed to load")
