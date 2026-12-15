import json

import api.main as main_module
import pytest
from db.database import STANFORD_DORMS, get_connection
from fastapi.testclient import TestClient

client = TestClient(main_module.app)
pytestmark = pytest.mark.usefixtures("isolated_db")

DORM_A, DORM_B = sorted(STANFORD_DORMS)[:2]
RUSH_MARKER = "RUSH_SOURCE_MARKER_51b2"
RUSH = f"# {RUSH_MARKER}\ndef play_round(state, memory):\n    return [0, 0, 33, 33, 34]"
FLAT = "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]"


def _enlist(name: str, code: str, dorm: str) -> dict:
    resp = client.post("/api/bots", json={"name": name, "author": "Ada", "dorm": dorm, "code": code})
    assert resp.status_code == 201
    return resp.json()


@pytest.fixture
def ranked_match():
    a = _enlist("Rusher", RUSH, DORM_A)
    b = _enlist("Flat", FLAT, DORM_B)
    resp = client.post("/api/matches", json={"bot_a_id": a["id"], "bot_b_id": b["id"], "rounds": 12})
    assert resp.status_code == 200
    return a, b, resp.json()


def test_ranked_match_persists_history_json(isolated_db, ranked_match):
    _, _, match = ranked_match
    assert isinstance(match["match_id"], int)
    with get_connection(isolated_db) as conn:
        row = conn.execute(
            "SELECT history_json, elo_delta_a, elo_delta_b FROM matches WHERE id = ?", (match["match_id"],)
        ).fetchone()
    assert json.loads(row["history_json"]) == match["history"]
    assert (row["elo_delta_a"], row["elo_delta_b"]) == (match["elo_delta_a"], match["elo_delta_b"])


def test_get_match_returns_full_replay(ranked_match):
    a, b, match = ranked_match
    resp = client.get(f"/api/matches/{match['match_id']}")
    assert resp.status_code == 200
    data = resp.json()

    assert data["match_id"] == match["match_id"]
    assert (data["bot_a_id"], data["bot_a_name"]) == (a["id"], "Rusher")
    assert (data["bot_b_id"], data["bot_b_name"]) == (b["id"], "Flat")
    assert (data["winner"], data["score_a"], data["score_b"]) == ("A", 900, 300)
    assert data["rounds_played"] == 12
    assert data["elo_delta_a"] == 16.0 and data["elo_delta_b"] == -16.0
    assert data["created_at"]
    assert data["history_available"] is True
    assert data["history"] == match["history"]
    assert len(data["history"]) == 12
    assert data["history"][0] == {
        "round": 1,
        "alloc_a": [0, 0, 33, 33, 34],
        "alloc_b": [20, 20, 20, 20, 20],
        "score_a": 75,
        "score_b": 25,
    }


def test_get_match_never_exposes_code_or_keys(ranked_match):
    a, b, match = ranked_match
    text = client.get(f"/api/matches/{match['match_id']}").text
    for secret in (RUSH_MARKER, "play_round", a["commander_key"], b["commander_key"], "commander_key_hash"):
        assert secret not in text


def test_get_match_unknown_id_is_404():
    resp = client.get("/api/matches/424242")
    assert resp.status_code == 404
    assert "No ranked match" in resp.json()["detail"]


def test_get_match_non_integer_id_is_422():
    assert client.get("/api/matches/abc").status_code == 422


def test_legacy_match_without_history_returns_empty_replay(isolated_db):
    a = _enlist("OldA", RUSH, DORM_A)
    b = _enlist("OldB", FLAT, DORM_B)
    with get_connection(isolated_db) as conn:
        cur = conn.execute(
            "INSERT INTO matches (bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played) "
            "VALUES (?, ?, 'A', 75, 25, 1)",
            (a["id"], b["id"]),
        )
        legacy_id = cur.lastrowid

    resp = client.get(f"/api/matches/{legacy_id}")
    assert resp.status_code == 200
    data = resp.json()
    assert data["history"] == []
    assert data["history_available"] is False
    assert data["elo_delta_a"] is None
    assert data["bot_a_name"] == "OldA"
