"""Ranked match execution shared by POST /api/matches and scripts/seed_arena.py.

Kept free of import-time side effects (no app, no init_db) so scripts can use it against
any database.
"""

from pathlib import Path

from db.database import record_ranked_match
from engine.elo import update_elo
from engine.game import resolve_round
from engine.sandbox import run_sandboxed_match


def serialize_history(result) -> list[dict]:
    rounds = []
    for idx, (alloc_a, alloc_b) in enumerate(
        zip(result.history_a, result.history_b), start=1
    ):
        pts_a, pts_b = resolve_round(alloc_a, alloc_b)
        rounds.append(
            {
                "round": idx,
                "alloc_a": list(alloc_a),
                "alloc_b": list(alloc_b),
                "score_a": pts_a,
                "score_b": pts_b,
            }
        )
    return rounds


def play_ranked_match(bot_a: dict, bot_b: dict, rounds: int, db_path: Path | str) -> dict:
    """Runs a sandboxed ranked match, updates Elo and W/L/T, and archives the replay.

    Raises SandboxSecurityError for code the sandbox rejects and TimeoutError when the
    match exceeds its time limit.
    """
    result = run_sandboxed_match(
        bot_a["code"],
        bot_b["code"],
        total_rounds=rounds,
        labels=(f"Bot '{bot_a['name']}'", f"Bot '{bot_b['name']}'"),
    )

    new_elo_a, new_elo_b = update_elo(bot_a["elo"], bot_b["elo"], result.winner)
    elo_delta_a = round(new_elo_a - bot_a["elo"], 1)
    elo_delta_b = round(new_elo_b - bot_b["elo"], 1)
    history = serialize_history(result)
    match_id = record_ranked_match(
        bot_a_id=bot_a["id"],
        bot_b_id=bot_b["id"],
        winner=result.winner,
        score_a=result.score_a,
        score_b=result.score_b,
        rounds_played=result.rounds_played,
        new_elo_a=new_elo_a,
        new_elo_b=new_elo_b,
        forfeit_by=result.forfeit_by,
        db_path=db_path,
        history=history,
        elo_delta_a=elo_delta_a,
        elo_delta_b=elo_delta_b,
    )

    return {
        "match_id": match_id,
        "winner": result.winner,
        "score_a": result.score_a,
        "score_b": result.score_b,
        "rounds_played": result.rounds_played,
        "forfeit_by": result.forfeit_by,
        "elo_a": round(new_elo_a, 1),
        "elo_b": round(new_elo_b, 1),
        "elo_delta_a": elo_delta_a,
        "elo_delta_b": elo_delta_b,
        "history": history,
    }
