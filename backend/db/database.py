import json
import os
import sqlite3
from pathlib import Path
from typing import Any

LOCAL_DB_PATH = Path(__file__).resolve().parent.parent / "blotto.db"
BUSY_TIMEOUT_MS = 5000


def resolve_db_path() -> Path | str:
    """Database location: $BLOTTO_DB_PATH (e.g. /data/blotto.db on a mounted volume), else backend/blotto.db."""
    raw = os.getenv("BLOTTO_DB_PATH", "").strip()
    if not raw:
        return LOCAL_DB_PATH
    if raw == ":memory:":
        return raw
    return Path(raw).expanduser()


DEFAULT_DB_PATH = resolve_db_path()

STANFORD_DORMS = {
    "Wilbur",
    "Stern",
    "FloMo",
    "Lagunita",
    "Branner",
    "Toyon",
    "Roble",
    "GovCo",
    "Row",
    "Evgr",
}

# Open affiliations for visitors outside Stanford residences (collegiate / LinkedIn players).
OPEN_AFFILIATIONS = ["Off-Campus / Independent", "Visiting University"]
ALL_AFFILIATIONS = STANFORD_DORMS | set(OPEN_AFFILIATIONS)

# Columns added after the original schema. init_db adds any that are missing, so existing
# databases upgrade in place without losing data. (table, column, SQL type)
MIGRATED_COLUMNS = [
    ("bots", "commander_key_hash", "TEXT"),
    ("matches", "history_json", "TEXT"),
    ("matches", "elo_delta_a", "REAL"),
    ("matches", "elo_delta_b", "REAL"),
]

# Public bot fields; never includes `code` or `commander_key_hash`.
PUBLIC_BOT_FIELDS = ("id", "name", "author", "dorm", "elo", "wins", "losses", "ties")


def get_connection(db_path: Path | str = DEFAULT_DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path), timeout=BUSY_TIMEOUT_MS / 1000)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    # Per-connection settings. Readers wait up to 5s for a writer instead of failing at once.
    conn.execute(f"PRAGMA busy_timeout = {BUSY_TIMEOUT_MS};")
    conn.execute("PRAGMA synchronous = NORMAL;")  # safe with WAL; fsyncs at checkpoints only
    return conn


def init_db(db_path: Path | str = DEFAULT_DB_PATH) -> None:
    if str(db_path) != ":memory:":
        # A fresh volume (e.g. /data) may not contain the parent directory yet.
        Path(db_path).parent.mkdir(parents=True, exist_ok=True)
    with get_connection(db_path) as conn:
        # WAL is stored in the database file, so setting it once here covers every later
        # connection: leaderboard reads no longer block on ranked-match writes. (An in-memory
        # database reports "memory" and ignores this.)
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS bots (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                author TEXT NOT NULL,
                dorm TEXT NOT NULL,
                code TEXT NOT NULL,
                elo REAL NOT NULL DEFAULT 1200.0,
                wins INTEGER NOT NULL DEFAULT 0,
                losses INTEGER NOT NULL DEFAULT 0,
                ties INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            );

            CREATE TABLE IF NOT EXISTS matches (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bot_a_id INTEGER NOT NULL,
                bot_b_id INTEGER NOT NULL,
                winner TEXT NOT NULL,
                score_a INTEGER NOT NULL,
                score_b INTEGER NOT NULL,
                rounds_played INTEGER NOT NULL,
                forfeit_by TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (bot_a_id) REFERENCES bots(id),
                FOREIGN KEY (bot_b_id) REFERENCES bots(id)
            );
            """
        )
        for table, column, sql_type in MIGRATED_COLUMNS:
            _ensure_column(conn, table, column, sql_type)


def _ensure_column(conn: sqlite3.Connection, table: str, column: str, sql_type: str) -> None:
    """Idempotently adds a nullable column (SQLite has no ADD COLUMN IF NOT EXISTS)."""
    existing = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
    if column not in existing:
        conn.execute(f"ALTER TABLE {table} ADD COLUMN {column} {sql_type}")


def public_bot(bot: dict[str, Any]) -> dict[str, Any]:
    out = {k: bot[k] for k in PUBLIC_BOT_FIELDS}
    out["elo"] = round(out["elo"], 1)
    return out


def create_bot(
    name: str,
    author: str,
    dorm: str,
    code: str,
    db_path: Path | str = DEFAULT_DB_PATH,
    commander_key_hash: str | None = None,
) -> dict[str, Any]:
    with get_connection(db_path) as conn:
        cur = conn.execute(
            "INSERT INTO bots (name, author, dorm, code, commander_key_hash) VALUES (?, ?, ?, ?, ?)",
            (name, author, dorm, code, commander_key_hash),
        )
        row = conn.execute("SELECT * FROM bots WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


def get_bot(bot_id: int, db_path: Path | str = DEFAULT_DB_PATH) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM bots WHERE id = ?", (bot_id,)).fetchone()
        return dict(row) if row else None


def update_bot_code(
    bot_id: int,
    code: str,
    reset_elo: bool = False,
    db_path: Path | str = DEFAULT_DB_PATH,
) -> dict[str, Any] | None:
    """Replaces a bot's code; optionally resets Elo to 1200 and W/L/T to 0."""
    with get_connection(db_path) as conn:
        if reset_elo:
            conn.execute(
                "UPDATE bots SET code = ?, elo = 1200.0, wins = 0, losses = 0, ties = 0 WHERE id = ?",
                (code, bot_id),
            )
        else:
            conn.execute("UPDATE bots SET code = ? WHERE id = ?", (code, bot_id))
        row = conn.execute("SELECT * FROM bots WHERE id = ?", (bot_id,)).fetchone()
        return dict(row) if row else None


def get_match(match_id: int, db_path: Path | str = DEFAULT_DB_PATH) -> dict[str, Any] | None:
    """Returns a ranked match with bot names and parsed history (never bot code)."""
    with get_connection(db_path) as conn:
        row = conn.execute(
            """
            SELECT m.id AS match_id, m.bot_a_id, a.name AS bot_a_name, m.bot_b_id, b.name AS bot_b_name,
                   m.winner, m.score_a, m.score_b, m.rounds_played, m.forfeit_by,
                   m.elo_delta_a, m.elo_delta_b, m.history_json, m.created_at
            FROM matches m
            LEFT JOIN bots a ON a.id = m.bot_a_id
            LEFT JOIN bots b ON b.id = m.bot_b_id
            WHERE m.id = ?
            """,
            (match_id,),
        ).fetchone()
    if not row:
        return None
    match = dict(row)
    raw = match.pop("history_json")
    # Matches recorded before replay archiving have no stored history.
    match["history"] = json.loads(raw) if raw else []
    match["history_available"] = raw is not None
    return match


def get_bot_leaderboard(
    limit: int = 50,
    dorm: str | None = None,
    db_path: Path | str = DEFAULT_DB_PATH,
) -> list[dict[str, Any]]:
    with get_connection(db_path) as conn:
        if dorm:
            rows = conn.execute(
                """
                SELECT id, name, author, dorm, ROUND(elo, 1) AS elo, wins, losses, ties, created_at
                FROM bots
                WHERE dorm = ?
                ORDER BY elo DESC, wins DESC
                LIMIT ?
                """,
                (dorm, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, name, author, dorm, ROUND(elo, 1) AS elo, wins, losses, ties, created_at
                FROM bots
                ORDER BY elo DESC, wins DESC
                LIMIT ?
                """,
                (limit,),
            ).fetchall()
        return [dict(r) for r in rows]


def get_dorm_leaderboard(db_path: Path | str = DEFAULT_DB_PATH) -> list[dict[str, Any]]:
    with get_connection(db_path) as conn:
        rows = conn.execute(
            """
            SELECT
                dorm,
                COUNT(*) AS bot_count,
                ROUND(AVG(elo), 1) AS avg_elo,
                ROUND(MAX(elo), 1) AS top_elo,
                SUM(wins) AS total_wins,
                SUM(losses) AS total_losses,
                SUM(ties) AS total_ties
            FROM bots
            GROUP BY dorm
            ORDER BY avg_elo DESC, total_wins DESC
            """
        ).fetchall()
        return [dict(r) for r in rows]


def record_ranked_match(
    bot_a_id: int,
    bot_b_id: int,
    winner: str,
    score_a: int,
    score_b: int,
    rounds_played: int,
    new_elo_a: float,
    new_elo_b: float,
    forfeit_by: str | None = None,
    db_path: Path | str = DEFAULT_DB_PATH,
    history: list[dict[str, Any]] | None = None,
    elo_delta_a: float | None = None,
    elo_delta_b: float | None = None,
) -> int:
    """Atomically records the match (with replay history) and updates both bots' Elo and W/L/T."""
    win_a, loss_a, tie_a = (1, 0, 0) if winner == "A" else (0, 1, 0) if winner == "B" else (0, 0, 1)
    win_b, loss_b, tie_b = (0, 1, 0) if winner == "A" else (1, 0, 0) if winner == "B" else (0, 0, 1)


    with get_connection(db_path) as conn:
            cur = conn.execute(
                """
                INSERT INTO matches (
                    bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played, forfeit_by,
                    history_json, elo_delta_a, elo_delta_b
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played, forfeit_by,
                    json.dumps(history, separators=(",", ":")) if history is not None else None,
                    elo_delta_a, elo_delta_b,
                ),
            )
            conn.execute(
                "UPDATE bots SET elo = ?, wins = wins + ?, losses = losses + ?, ties = ties + ? WHERE id = ?",
                (new_elo_a, win_a, loss_a, tie_a, bot_a_id),
            )
            conn.execute(
                "UPDATE bots SET elo = ?, wins = wins + ?, losses = losses + ?, ties = ties + ? WHERE id = ?",
                (new_elo_b, win_b, loss_b, tie_b, bot_b_id),
            )
            return int(cur.lastrowid)
