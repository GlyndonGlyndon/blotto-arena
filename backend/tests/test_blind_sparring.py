import api.main as main_module
import pytest
from db.database import STANFORD_DORMS, get_connection, init_db
from fastapi.testclient import TestClient

client = TestClient(main_module.app)

DORM = min(STANFORD_DORMS)

# A distinctive marker lets us assert the stored source never appears in any response.
SECRET_MARKER = "CLASSIFIED_DOCTRINE_7f3a9c"
ENLISTED_CODE = (
    f"# {SECRET_MARKER}\n"
    "def play_round(state, memory):\n"
    f"    memory['{SECRET_MARKER}'] = True\n"
    "    return [20, 20, 20, 20, 20]\n"
)
RUSH_DRAFT = "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]"


@pytest.fixture(autouse=True)
def isolated_db(tmp_path, monkeypatch):
    """Point FastAPI at a fresh temporary SQLite database for every test."""
    test_db = tmp_path / "test_blotto.db"
    init_db(test_db)
    monkeypatch.setattr(main_module, "DB_PATH", test_db)
    return test_db


def _enlist(name: str = "SecretUniform", code: str = ENLISTED_CODE) -> dict:
    resp = client.post("/api/bots", json={"name": name, "author": "Bob", "dorm": DORM, "code": code})
    assert resp.status_code == 201
    return resp.json()


def _spar(opponent_id, code_a: str = RUSH_DRAFT, rounds: int = 20):
    return client.post(
        "/api/simulate",
        json={"code_a": code_a, "opponent_type": "bot", "opponent_id": opponent_id, "rounds": rounds},
    )


def test_blind_spar_against_enlisted_bot():
    bot = _enlist()
    resp = _spar(bot["id"])
    assert resp.status_code == 200
    data = resp.json()

    # Rush [0,0,33,33,34] vs flat 20s wins 20+25+30 = 75 to 25 every round.
    assert data["winner"] == "A"
    assert data["score_a"] == 1500
    assert data["score_b"] == 500
    assert data["rounds_played"] == 20
    assert data["forfeit_by"] is None
    assert len(data["history"]) == 20
    assert data["history"][0] == {
        "round": 1,
        "alloc_a": [0, 0, 33, 33, 34],
        "alloc_b": [20, 20, 20, 20, 20],
        "score_a": 75,
        "score_b": 25,
    }
    assert data["ranked"] is False
    assert data["opponent_type"] == "bot"
    assert data["opponent_name"] == "SecretUniform"
    assert data["opponent"] == {"id": bot["id"], "name": "SecretUniform", "dorm": DORM, "elo": 1200.0}


def test_blind_spar_accepts_string_id():
    bot = _enlist()
    assert _spar(str(bot["id"])).status_code == 200


@pytest.mark.parametrize("bad_id", [999_999, "999999", "not-a-number", None])
def test_blind_spar_unknown_bot_returns_404(bad_id):
    resp = _spar(bad_id)
    assert resp.status_code == 404
    assert "No enlisted bot found" in resp.json()["detail"]


def test_blind_spar_never_leaks_enlisted_source():
    bot = _enlist()
    resp = _spar(bot["id"])
    assert resp.status_code == 200
    assert SECRET_MARKER not in resp.text
    assert "play_round" not in resp.text
    assert "code" not in resp.json()["opponent"]


def test_blind_spar_redacts_enlisted_runtime_errors():
    leaky = (
        "def play_round(state, memory):\n"
        f"    raise ValueError('{SECRET_MARKER}')\n"
    )
    bot = _enlist("LeakyBot", leaky)
    resp = _spar(bot["id"])
    assert resp.status_code == 200
    data = resp.json()
    assert data["forfeit_by"] == "B"
    assert data["winner"] == "A"
    assert SECRET_MARKER not in resp.text
    assert "hidden" in data["forfeit_reason"]


def test_blind_spar_hides_enlisted_load_failures(isolated_db):
    bot = _enlist()
    # Simulate a stored bot that no longer passes today's sandbox rules.
    with get_connection(isolated_db) as conn:
        conn.execute(
            "UPDATE bots SET code = ? WHERE id = ?",
            (f"import os  # {SECRET_MARKER}\n" + ENLISTED_CODE, bot["id"]),
        )
    resp = _spar(bot["id"])
    assert resp.status_code == 409
    assert SECRET_MARKER not in resp.text
    assert "os" not in resp.json()["detail"].split()


def test_blind_spar_still_reports_draft_errors_in_full():
    bot = _enlist()
    resp = _spar(bot["id"], code_a="import os\ndef play_round(s, m):\n    return [20]*5")
    assert resp.status_code == 400
    assert "Import 'os' is not allowed" in resp.json()["detail"]
    assert SECRET_MARKER not in resp.text


def test_blind_spar_is_unranked(isolated_db):
    bot = _enlist()
    before = client.get("/api/leaderboard").json()["bots"]

    for _ in range(3):
        assert _spar(bot["id"]).status_code == 200

    after = client.get("/api/leaderboard").json()["bots"]
    assert after == before
    (row,) = after
    assert (row["elo"], row["wins"], row["losses"], row["ties"]) == (1200.0, 0, 0, 0)
    with get_connection(isolated_db) as conn:
        assert conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0] == 0


def test_house_opponent_via_new_fields_and_legacy_field():
    legacy = client.post(
        "/api/simulate",
        json={"code_a": RUSH_DRAFT, "opponent_house_bot": "UniformBot", "rounds": 20},
    ).json()
    modern = client.post(
        "/api/simulate",
        json={"code_a": RUSH_DRAFT, "opponent_type": "house", "opponent_id": "UniformBot", "rounds": 20},
    ).json()
    for data in (legacy, modern):
        assert (data["winner"], data["score_a"], data["score_b"]) == ("A", 1500, 500)
        assert data["opponent_type"] == "house"
        assert data["opponent_name"] == "UniformBot"

    unknown = client.post(
        "/api/simulate", json={"code_a": RUSH_DRAFT, "opponent_type": "house", "opponent_id": "NopeBot"}
    )
    assert unknown.status_code == 400
