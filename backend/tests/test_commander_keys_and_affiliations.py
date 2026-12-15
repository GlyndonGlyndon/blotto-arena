import re
import sqlite3

import api.main as main_module
import pytest
from db.database import (
    OPEN_AFFILIATIONS,
    STANFORD_DORMS,
    get_bot,
    get_connection,
    init_db,
)
from fastapi.testclient import TestClient

client = TestClient(main_module.app)
pytestmark = pytest.mark.usefixtures("isolated_db")

DORM = min(STANFORD_DORMS)
FLAT = "def play_round(state, memory):\n    return [20, 20, 20, 20, 20]"
RUSH = "def play_round(state, memory):\n    return [0, 0, 33, 33, 34]"
KEY_PATTERN = re.compile(r"^BLOTTO-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$")


def _enlist(name: str, code: str = FLAT, dorm: str = DORM) -> dict:
    resp = client.post("/api/bots", json={"name": name, "author": "Ada", "dorm": dorm, "code": code})
    assert resp.status_code == 201, resp.text
    return resp.json()


def _update(bot_id: int, key: str, code: str = RUSH, reset_elo: bool = False):
    return client.put(
        f"/api/bots/{bot_id}", json={"code": code, "commander_key": key, "reset_elo": reset_elo}
    )


def _assert_no_secrets(text: str) -> None:
    assert "commander_key_hash" not in text
    assert "play_round" not in text
    assert '"code"' not in text


# --- Open affiliations ---


def test_dorms_lists_stanford_first_then_open_affiliations():
    data = client.get("/api/dorms").json()
    assert data["dorms"] == sorted(STANFORD_DORMS) + OPEN_AFFILIATIONS
    assert data["stanford_dorms"] == sorted(STANFORD_DORMS)
    assert data["open_affiliations"] == ["Off-Campus / Independent", "Visiting University"]


@pytest.mark.parametrize("affiliation", OPEN_AFFILIATIONS)
def test_open_affiliations_accepted_and_aggregated(affiliation):
    bot = _enlist("Outsider", dorm=affiliation)
    assert bot["dorm"] == affiliation

    filtered = client.get("/api/leaderboard", params={"dorm": affiliation}).json()["bots"]
    assert [b["name"] for b in filtered] == ["Outsider"]
    factions = client.get("/api/leaderboard/dorms").json()["dorms"]
    assert {"dorm": affiliation, "bot_count": 1}.items() <= factions[0].items()


def test_unknown_affiliation_rejected():
    resp = client.post("/api/bots", json={"name": "Nope", "author": "Ada", "dorm": "Hogwarts", "code": FLAT})
    assert resp.status_code == 400
    assert "Invalid affiliation" in resp.json()["detail"]


# --- Commander Keys ---


def test_enlist_returns_commander_key_once_and_stores_only_hash(isolated_db):
    bot = _enlist("Keyed")
    key = bot["commander_key"]
    assert KEY_PATTERN.match(key)

    stored = get_bot(bot["id"], db_path=isolated_db)
    assert stored["commander_key_hash"] == main_module.hash_commander_key(key)
    assert key not in stored["commander_key_hash"]

    # Never exposed again: leaderboards don't carry the key or its hash.
    for path in ("/api/leaderboard", "/api/leaderboard/dorms"):
        text = client.get(path).text
        assert key not in text
        _assert_no_secrets(text)


def test_keys_are_unique_per_bot():
    keys = {_enlist(f"Bot{i}")["commander_key"] for i in range(5)}
    assert len(keys) == 5


def test_update_with_valid_key_replaces_code_and_preserves_elo(isolated_db):
    bot = _enlist("Iterator")
    opponent = _enlist("Sparring", code=RUSH)
    client.post("/api/matches", json={"bot_a_id": bot["id"], "bot_b_id": opponent["id"], "rounds": 5})
    before = get_bot(bot["id"], db_path=isolated_db)
    assert before["losses"] == 1 and before["elo"] < 1200

    resp = _update(bot["id"], bot["commander_key"])
    assert resp.status_code == 200
    data = resp.json()
    _assert_no_secrets(resp.text)
    assert bot["commander_key"] not in resp.text
    assert data["elo_reset"] is False
    assert data["elo"] == round(before["elo"], 1)
    assert data["losses"] == 1

    after = get_bot(bot["id"], db_path=isolated_db)
    assert after["code"] == RUSH
    assert after["elo"] == before["elo"]


def test_update_with_reset_elo_restores_1200_and_clears_record(isolated_db):
    bot = _enlist("Fresh")
    opponent = _enlist("Victor", code=RUSH)
    client.post("/api/matches", json={"bot_a_id": bot["id"], "bot_b_id": opponent["id"], "rounds": 5})

    resp = _update(bot["id"], bot["commander_key"], reset_elo=True)
    assert resp.status_code == 200
    data = resp.json()
    assert (data["elo"], data["wins"], data["losses"], data["ties"]) == (1200.0, 0, 0, 0)
    assert data["elo_reset"] is True
    # The opponent's record is untouched.
    victor = get_bot(opponent["id"], db_path=isolated_db)
    assert victor["wins"] == 1


def test_update_accepts_key_with_whitespace_and_lowercase():
    bot = _enlist("Sloppy")
    assert _update(bot["id"], f"  {bot['commander_key'].lower()} ").status_code == 200


@pytest.mark.parametrize("bad_key", ["", "   ", "BLOTTO-AAAA-AAAA-AAAA", "not even close"])
def test_update_with_wrong_or_missing_key_is_403(isolated_db, bad_key):
    bot = _enlist("Guarded")
    resp = _update(bot["id"], bad_key)
    assert resp.status_code == 403
    assert resp.json()["detail"] == "Invalid Commander Key."
    assert get_bot(bot["id"], db_path=isolated_db)["code"] == FLAT


def test_update_with_omitted_key_is_403():
    bot = _enlist("NoKeySent")
    resp = client.put(f"/api/bots/{bot['id']}", json={"code": RUSH})
    assert resp.status_code == 403


def test_key_for_one_bot_cannot_update_another():
    mine = _enlist("Mine")
    theirs = _enlist("Theirs")
    assert _update(theirs["id"], mine["commander_key"]).status_code == 403


def test_update_unknown_bot_is_404():
    assert _update(99_999, "BLOTTO-AAAA-AAAA-AAAA").status_code == 404


def test_update_validates_code_like_enlistment(isolated_db):
    bot = _enlist("Strict")
    key = bot["commander_key"]
    unsafe = _update(bot["id"], key, code="import os\ndef play_round(s, m):\n    return [20]*5")
    assert unsafe.status_code == 400
    assert "Import 'os' is not allowed" in unsafe.json()["detail"]

    load_error = _update(bot["id"], key, code="x = 1/0\n" + FLAT)
    assert load_error.status_code == 400
    assert "ZeroDivisionError" in load_error.json()["detail"]

    assert get_bot(bot["id"], db_path=isolated_db)["code"] == FLAT


def test_wrong_key_rejected_before_code_is_checked():
    bot = _enlist("Order")
    # Bad code + bad key -> 403, not 400: unauthenticated callers can't use the sandbox.
    assert _update(bot["id"], "wrong", code="import os").status_code == 403


def test_legacy_bot_without_key_cannot_be_updated(isolated_db):
    from db.database import create_bot

    legacy = create_bot("OldGuard", "Ada", DORM, FLAT, db_path=isolated_db)
    assert legacy["commander_key_hash"] is None
    assert _update(legacy["id"], "").status_code == 403
    assert _update(legacy["id"], "BLOTTO-AAAA-AAAA-AAAA").status_code == 403


# --- Migration ---


def test_init_db_upgrades_legacy_schema_without_losing_data(tmp_path):
    db = tmp_path / "legacy.db"
    with sqlite3.connect(db) as conn:
        conn.executescript(
            """
            CREATE TABLE bots (
                id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, author TEXT NOT NULL,
                dorm TEXT NOT NULL, code TEXT NOT NULL, elo REAL NOT NULL DEFAULT 1200.0,
                wins INTEGER NOT NULL DEFAULT 0, losses INTEGER NOT NULL DEFAULT 0,
                ties INTEGER NOT NULL DEFAULT 0, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE matches (
                id INTEGER PRIMARY KEY AUTOINCREMENT, bot_a_id INTEGER NOT NULL, bot_b_id INTEGER NOT NULL,
                winner TEXT NOT NULL, score_a INTEGER NOT NULL, score_b INTEGER NOT NULL,
                rounds_played INTEGER NOT NULL, forfeit_by TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );
            INSERT INTO bots (name, author, dorm, code, elo, wins) VALUES ('Veteran', 'Ada', 'Roble', 'x', 1250.5, 3);
            INSERT INTO matches (bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played)
            VALUES (1, 1, 'A', 10, 5, 3);
            """
        )

    init_db(db)
    init_db(db)  # idempotent

    with get_connection(db) as conn:
        bot_cols = {r["name"] for r in conn.execute("PRAGMA table_info(bots)")}
        match_cols = {r["name"] for r in conn.execute("PRAGMA table_info(matches)")}
        veteran = dict(conn.execute("SELECT * FROM bots").fetchone())
        match = dict(conn.execute("SELECT * FROM matches").fetchone())
    assert "commander_key_hash" in bot_cols
    assert {"history_json", "elo_delta_a", "elo_delta_b"} <= match_cols
    assert (veteran["name"], veteran["elo"], veteran["wins"]) == ("Veteran", 1250.5, 3)
    assert veteran["commander_key_hash"] is None
    assert match["score_a"] == 10 and match["history_json"] is None
