import copy
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from engine.validator import validate_move

CASTLE_VALUES = [10, 15, 20, 25, 30]
DEFAULT_ROUNDS = 100

BotCallable = Callable[[dict[str, Any], dict[str, Any]], Any]


@dataclass
class MatchResult:
    winner: str  # "A", "B", or "TIE"
    score_a: int
    score_b: int
    rounds_played: int
    history_a: list[list[int]] = field(default_factory=list)
    history_b: list[list[int]] = field(default_factory=list)
    forfeit_by: str | None = None
    forfeit_reason: str | None = None


def resolve_round(move_a: list[int], move_b: list[int]) -> tuple[int, int]:
    """Scores a single round across [10, 15, 20, 25, 30]. Stalemates award 0 pts."""
    points_a = 0
    points_b = 0

    for troops_a, troops_b, value in zip(move_a, move_b, CASTLE_VALUES):
        if troops_a > troops_b:
            points_a += value
        elif troops_b > troops_a:
            points_b += value

    return points_a, points_b


def _execute_bot(
    bot_fn: BotCallable,
    round_num: int,
    my_history: list[list[int]],
    opp_history: list[list[int]],
    my_score: int,
    opp_score: int,
    memory: dict[str, Any],
) -> tuple[list[int] | None, str | None]:
    """Calls a single bot safely and validates its returned move."""
    state = {
        "round_num": round_num,
        "my_history": copy.deepcopy(my_history),
        "opp_history": copy.deepcopy(opp_history),
        "my_score": my_score,
        "opp_score": opp_score,
    }

    try:
        move = bot_fn(state, memory)
    except BaseException as exc:  # noqa: BLE001 - SystemExit etc. must forfeit, not crash the match
        return None, f"Runtime exception: {type(exc).__name__}: {exc}"

    is_valid, err = validate_move(move)
    if not is_valid:
        return None, f"Invalid move: {err}"

    return move, None


def run_match(
    bot_a: BotCallable,
    bot_b: BotCallable,
    total_rounds: int = DEFAULT_ROUNDS,
) -> MatchResult:
    """Runs a full multi-round match between two bots."""
    score_a = 0
    score_b = 0
    history_a: list[list[int]] = []
    history_b: list[list[int]] = []
    memory_a: dict[str, Any] = {}
    memory_b: dict[str, Any] = {}

    for round_num in range(total_rounds):
        move_a, err_a = _execute_bot(
            bot_a, round_num, history_a, history_b, score_a, score_b, memory_a
        )
        move_b, err_b = _execute_bot(
            bot_b, round_num, history_b, history_a, score_b, score_a, memory_b
        )

        if err_a and err_b:
            return MatchResult("TIE", score_a, score_b, round_num, history_a, history_b, "BOTH", f"A: {err_a} | B: {err_b}")
        if err_a:
            return MatchResult("B", score_a, score_b, round_num, history_a, history_b, "A", err_a)
        if err_b:
            return MatchResult("A", score_a, score_b, round_num, history_a, history_b, "B", err_b)

        assert move_a is not None and move_b is not None
        pts_a, pts_b = resolve_round(move_a, move_b)
        score_a += pts_a
        score_b += pts_b
        history_a.append(move_a)
        history_b.append(move_b)

    if score_a > score_b:
        winner = "A"
    elif score_b > score_a:
        winner = "B"
    else:
        winner = "TIE"

    return MatchResult(
        winner=winner,
        score_a=score_a,
        score_b=score_b,
        rounds_played=total_rounds,
        history_a=history_a,
        history_b=history_b,
    )
