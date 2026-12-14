import sqlite3
from pathlib import Path
from typing import Any

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "blotto.db"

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


def get_connection(db_path: Path | str = DEFAULT_DB_PATH) -> sqlite3.Connection:
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def init_db(db_path: Path | str = DEFAULT_DB_PATH) -> None:
    with get_connection(db_path) as conn:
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


def create_bot(
    name: str,
    author: str,
    dorm: str,
    code: str,
    db_path: Path | str = DEFAULT_DB_PATH,
) -> dict[str, Any]:
    with get_connection(db_path) as conn:
        cur = conn.execute(
            "INSERT INTO bots (name, author, dorm, code) VALUES (?, ?, ?, ?)",
            (name, author, dorm, code),
        )
        row = conn.execute("SELECT * FROM bots WHERE id = ?", (cur.lastrowid,)).fetchone()
        return dict(row)


def get_bot(bot_id: int, db_path: Path | str = DEFAULT_DB_PATH) -> dict[str, Any] | None:
    with get_connection(db_path) as conn:
        row = conn.execute("SELECT * FROM bots WHERE id = ?", (bot_id,)).fetchone()
        return dict(row) if row else None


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
) -> int:
    """Atomically records the match and updates both bots' Elo and W/L/T records."""
    win_a, loss_a, tie_a = (1, 0, 0) if winner == "A" else (0, 1, 0) if winner == "B" else (0, 0, 1)
    win_b, loss_b, tie_b = (0, 1, 0) if winner == "A" else (1, 0, 0) if winner == "B" else (0, 0, 1)


    with get_connection(db_path) as conn:
            cur = conn.execute(
                """
                INSERT INTO matches (bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played, forfeit_by)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (bot_a_id, bot_b_id, winner, score_a, score_b, rounds_played, forfeit_by),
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
