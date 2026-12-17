import sqlite3
from contextlib import closing

import api.main as main_module
import pytest
from api.main import DEFAULT_CORS_ORIGINS, parse_cors_origins
from db.database import (
    LOCAL_DB_PATH,
    get_connection,
    get_match,
    init_db,
    resolve_db_path,
)
from engine.sandbox import check_bot_loads
from fastapi.testclient import TestClient
from scripts.seed_arena import SEED_AUTHOR, STARTER_BOTS, seed_arena

client = TestClient(main_module.app)


# --- BLOTTO_DB_PATH + WAL ---


def test_blotto_db_path_creates_parent_dirs_and_enables_wal(tmp_path, monkeypatch):
    target = tmp_path / "volume" / "nested" / "blotto.db"
    monkeypatch.setenv("BLOTTO_DB_PATH", str(target))

    db_path = resolve_db_path()
    assert db_path == target
    init_db(db_path)

    assert target.exists()
    with closing(get_connection(db_path)) as conn:
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"
        assert conn.execute("PRAGMA busy_timeout").fetchone()[0] == 5000
        assert conn.execute("PRAGMA synchronous").fetchone()[0] == 1  # NORMAL


def test_blotto_db_path_falls_back_to_local_file(monkeypatch):
    monkeypatch.delenv("BLOTTO_DB_PATH", raising=False)
    assert resolve_db_path() == LOCAL_DB_PATH
    monkeypatch.setenv("BLOTTO_DB_PATH", "   ")
    assert resolve_db_path() == LOCAL_DB_PATH


def test_in_memory_database_still_initializes(monkeypatch):
    monkeypatch.setenv("BLOTTO_DB_PATH", ":memory:")
    assert resolve_db_path() == ":memory:"
    init_db(":memory:")  # no directory to create, and WAL is ignored for :memory:


# --- CORS_ORIGINS ---


def test_parse_cors_origins_strips_whitespace_and_empty_entries():
    raw = " https://blotto.example.com , ,https://www.blotto.example.com/,"
    assert parse_cors_origins(raw) == ["https://blotto.example.com", "https://www.blotto.example.com"]


@pytest.mark.parametrize("raw", [None, "", "  ,  "])
def test_parse_cors_origins_defaults_to_local_dev(raw):
    expected = ["http://localhost:3000", "http://127.0.0.1:3000"]
    assert parse_cors_origins(raw) == expected
    assert parse_cors_origins(DEFAULT_CORS_ORIGINS) == expected


@pytest.mark.parametrize("origin", ["http://localhost:3000", "http://127.0.0.1:3000"])
def test_cors_preflight_allows_configured_origins(origin):
    res = client.options(
        "/api/simulate", headers={"Origin": origin, "Access-Control-Request-Method": "POST"}
    )
    assert res.status_code == 200
    assert res.headers["access-control-allow-origin"] == origin


def test_cors_preflight_rejects_unlisted_origin():
    res = client.options(
        "/api/simulate",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "POST"},
    )
    assert "access-control-allow-origin" not in res.headers


# --- /api/health ---


def test_api_health_checks_the_database(isolated_db):
    res = client.get("/api/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_api_health_reports_503_when_database_is_unreachable(tmp_path, monkeypatch):
    monkeypatch.setattr(main_module, "DB_PATH", tmp_path / "missing-volume" / "blotto.db")
    res = client.get("/api/health")
    assert res.status_code == 503


# --- Day-1 seed ---


def _count(db_path, table: str) -> int:
    with closing(sqlite3.connect(db_path)) as conn:
        return conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]


def test_seed_is_idempotent_and_every_starter_bot_passes_the_sandbox(tmp_path):
    db = tmp_path / "seed.db"

    first = seed_arena(db)
    assert len(first.created) == 6 and not first.skipped
    assert not first.match_errors
    assert len(first.matches) == 15  # full round-robin
    assert _count(db, "bots") == 6
    assert _count(db, "matches") == 15

    with closing(sqlite3.connect(db)) as conn:
        elos = [row[0] for row in conn.execute("SELECT elo FROM bots")]
    assert any(elo != 1200.0 for elo in elos)
    replay = get_match(first.matches[0]["match_id"], db_path=db)
    assert replay["history_available"] and len(replay["history"]) == replay["rounds_played"]

    second = seed_arena(db)
    assert not second.created and len(second.skipped) == 6
    assert not second.matches and second.matches_skipped_reason
    assert _count(db, "bots") == 6
    assert _count(db, "matches") == 15
    with closing(sqlite3.connect(db)) as conn:
        assert [row[0] for row in conn.execute("SELECT elo FROM bots")] == elos

    for name, _dorm, code in STARTER_BOTS:
        check_bot_loads(code, label=name)


def test_seed_never_overwrites_or_schedules_a_players_bot(tmp_path):
    db = tmp_path / "seed.db"
    init_db(db)
    with closing(sqlite3.connect(db)) as conn, conn:
        conn.execute(
            "INSERT INTO bots (name, author, dorm, code, elo) VALUES (?, ?, ?, ?, ?)",
            ("Counterspy", "a_player", "Roble", "def play_round(s, m):\n    return [20]*5", 1333.0),
        )

    summary = seed_arena(db)
    assert "Counterspy" in summary.skipped and len(summary.created) == 5
    with closing(sqlite3.connect(db)) as conn:
        author, elo = conn.execute("SELECT author, elo FROM bots WHERE name = 'Counterspy'").fetchone()
        player_matches = conn.execute(
            "SELECT COUNT(*) FROM matches m JOIN bots b ON b.id IN (m.bot_a_id, m.bot_b_id) "
            "WHERE b.author != ?",
            (SEED_AUTHOR,),
        ).fetchone()[0]
    assert (author, elo) == ("a_player", 1333.0)
    assert player_matches == 0
    assert len(summary.matches) == 10  # round-robin among the 5 arena-owned bots
