"""Day-1 seed: six starter bots and an opening round-robin, so a fresh arena isn't empty.

Run from backend/:

    python scripts/seed_arena.py                  # seeds $BLOTTO_DB_PATH (or backend/blotto.db)
    python scripts/seed_arena.py --db-path x.db   # seeds a specific file

Idempotent: a bot whose name already exists is skipped (its Elo is never touched), and the
opening matches only run while the matches table is empty.
"""

import argparse
import sys
from contextlib import closing
from dataclasses import dataclass, field
from itertools import combinations
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))  # make backend/ importable

from api.ranked import play_ranked_match
from db.database import (
    ALL_AFFILIATIONS,
    DEFAULT_DB_PATH,
    create_bot,
    get_bot,
    get_connection,
    init_db,
)
from engine.sandbox import SandboxSecurityError, check_bot_loads

SEED_AUTHOR = "Arena Staff"
SEED_ROUNDS = 100

COUNTERSPY = '''import random

VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    """Counterspy: studies your last 10 moves, then outbids you where it buys the most points."""
    recent = state["opp_history"][-10:]
    if not recent:
        return [12, 16, 20, 24, 28]
    avg = [sum(move[i] for move in recent) / len(recent) for i in range(5)]
    need = [int(a) + 2 for a in avg]
    # Cheapest points first: citadel value per troop it would take to win it.
    order = sorted(range(5), key=lambda i: VALUES[i] / need[i], reverse=True)
    move = [0, 0, 0, 0, 0]
    budget = 100
    for i in order:
        if need[i] <= budget:
            move[i] = need[i]
            budget -= need[i]
    targets = [i for i in range(5) if move[i] > 0] or [4]
    while budget > 0:
        move[random.choice(targets)] += 1
        budget -= 1
    return move
'''

QUAD_VANGUARD = '''import random


def play_round(state, memory):
    """Quad Vanguard: Hoover Tower and the Main Quad are 55 of 100 points. Take both, every round."""
    tower = random.randint(38, 44)
    quad = random.randint(42, 48)
    rest = 100 - tower - quad
    library = rest // 2 + random.randint(-2, 2)
    lake = (rest - library) // 2
    oval = rest - library - lake
    return [oval, lake, library, tower, quad]
'''

GUERRILLA = '''import random

VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    """Guerrilla: a fresh random raid every round, weighted by value, so there's no pattern to read."""
    raw = [random.random() * 2 * v for v in VALUES]
    total = sum(raw) or 1.0
    move = [int(x * 100 / total) for x in raw]
    move[random.randrange(5)] += 100 - sum(move)
    return move
'''

MOMENTUM = '''FORMATIONS = [
    [0, 0, 33, 33, 34],
    [10, 15, 20, 25, 30],
    [0, 26, 0, 35, 39],
    [21, 21, 0, 27, 31],
]
VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    """Momentum Marshal: rides a winning formation, switches after two lost rounds in a row."""
    if state["round_num"] == 0:
        memory["formation"] = 0
        memory["losing_streak"] = 0
    else:
        mine, theirs = state["my_history"][-1], state["opp_history"][-1]
        my_points = sum(v for m, t, v in zip(mine, theirs, VALUES) if m > t)
        their_points = sum(v for m, t, v in zip(mine, theirs, VALUES) if t > m)
        memory["losing_streak"] = memory["losing_streak"] + 1 if their_points > my_points else 0
        if memory["losing_streak"] >= 2:
            memory["formation"] = (memory["formation"] + 1) % len(FORMATIONS)
            memory["losing_streak"] = 0
    return list(FORMATIONS[memory["formation"]])
'''

BASTION = '''VALUES = [10, 15, 20, 25, 30]


def play_round(state, memory):
    """Steady Bastion: half a value-weighted line, half shadowing your recent deployments."""
    recent = state["opp_history"][-5:]
    if not recent:
        return list(VALUES)
    avg = [sum(move[i] for move in recent) / len(recent) for i in range(5)]
    target = [0.5 * VALUES[i] + 0.5 * (avg[i] + 1) for i in range(5)]
    scale = 100 / sum(target)
    move = [int(t * scale) for t in target]
    i = 4  # leftover troops go to the most valuable citadels first
    while sum(move) < 100:
        move[i] += 1
        i = i - 1 if i > 0 else 4
    return move
'''

OVERBIDDER = '''def play_round(state, memory):
    """Greedy Overbidder: beats your last move by 3 troops, most valuable citadel first."""
    if not state["opp_history"]:
        return [0, 0, 30, 33, 37]
    last = state["opp_history"][-1]
    move = [0, 0, 0, 0, 0]
    budget = 100
    for i in (4, 3, 2, 1, 0):
        need = last[i] + 3
        if need <= budget:
            move[i] = need
            budget -= need
    move[4] += budget
    return move
'''

# (name, affiliation, code)
STARTER_BOTS = [
    ("Counterspy", "Wilbur", COUNTERSPY),
    ("Quad Vanguard", "Stern", QUAD_VANGUARD),
    ("Lagunita Guerrilla", "Lagunita", GUERRILLA),
    ("Momentum Marshal", "Toyon", MOMENTUM),
    ("Steady Bastion", "Visiting University", BASTION),
    ("Greedy Overbidder", "Off-Campus / Independent", OVERBIDDER),
]


@dataclass
class SeedSummary:
    created: list[str] = field(default_factory=list)
    skipped: list[str] = field(default_factory=list)
    matches: list[dict] = field(default_factory=list)
    match_errors: list[str] = field(default_factory=list)
    matches_skipped_reason: str | None = None


def _bot_by_name(name: str, db_path) -> dict | None:
    with closing(get_connection(db_path)) as conn:
        row = conn.execute("SELECT * FROM bots WHERE name = ?", (name,)).fetchone()
    return dict(row) if row else None


def _match_count(db_path) -> int:
    with closing(get_connection(db_path)) as conn:
        return conn.execute("SELECT COUNT(*) FROM matches").fetchone()[0]


def seed_arena(db_path: Path | str = DEFAULT_DB_PATH, rounds: int = SEED_ROUNDS) -> SeedSummary:
    init_db(db_path)
    summary = SeedSummary()

    for name, dorm, code in STARTER_BOTS:
        assert dorm in ALL_AFFILIATIONS, dorm
        if _bot_by_name(name, db_path):
            summary.skipped.append(name)
            continue
        check_bot_loads(code, label=name)  # the same validation POST /api/bots runs
        # No Commander Key: starter bots are arena-owned and can't be edited through the API.
        create_bot(name, SEED_AUTHOR, dorm, code, db_path=db_path)
        summary.created.append(name)

    if _match_count(db_path) > 0:
        summary.matches_skipped_reason = "matches table already has rows"
        return summary

    # Only arena-owned starter bots play the opening round-robin, never a player's bot that
    # happens to share a starter's name.
    roster = [b for b in (_bot_by_name(n, db_path) for n, _, _ in STARTER_BOTS) if b and b["author"] == SEED_AUTHOR]
    for first, second in combinations([b["id"] for b in roster], 2):
        bot_a, bot_b = get_bot(first, db_path=db_path), get_bot(second, db_path=db_path)  # fresh Elo
        try:
            result = play_ranked_match(bot_a, bot_b, rounds, db_path)
        except (SandboxSecurityError, TimeoutError) as exc:
            summary.match_errors.append(f"{bot_a['name']} vs {bot_b['name']}: {exc}")
            continue
        summary.matches.append(
            {
                "match_id": result["match_id"],
                "bot_a": bot_a["name"],
                "bot_b": bot_b["name"],
                "winner": result["winner"],
                "score": f"{result['score_a']}-{result['score_b']}",
            }
        )
    return summary


def _print_summary(summary: SeedSummary, db_path) -> None:
    print(f"Blotto Arena seed -> {db_path}")
    print(f"  Bots created ({len(summary.created)}): {', '.join(summary.created) or 'none'}")
    print(f"  Bots skipped, already enlisted ({len(summary.skipped)}): {', '.join(summary.skipped) or 'none'}")
    if summary.matches_skipped_reason:
        print(f"  Opening matches: skipped ({summary.matches_skipped_reason})")
    else:
        print(f"  Opening matches created: {len(summary.matches)}")
        for m in summary.matches:
            winner = {"A": m["bot_a"], "B": m["bot_b"]}.get(m["winner"], "tie")
            print(f"    #{m['match_id']:<4} {m['bot_a']} vs {m['bot_b']}  {m['score']}  ({winner})")
    for err in summary.match_errors:
        print(f"  Match failed: {err}")


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed an empty Blotto Arena database.")
    parser.add_argument("--db-path", default=None, help="SQLite file (default: $BLOTTO_DB_PATH or backend/blotto.db)")
    args = parser.parse_args()
    db_path = Path(args.db_path).expanduser() if args.db_path else DEFAULT_DB_PATH
    summary = seed_arena(db_path)
    _print_summary(summary, db_path)
    return 1 if summary.match_errors else 0


if __name__ == "__main__":
    sys.exit(main())
