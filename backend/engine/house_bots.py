import random
from typing import Any


def uniform_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Splits 100 troops evenly [20, 20, 20, 20, 20] every round."""
    return [20, 20, 20, 20, 20]


def proportional_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Allocates troops matching castle weights [10, 15, 20, 25, 30]."""
    return [10, 15, 20, 25, 30]


def top_three_rush_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """Abandons castles 10 & 15 to overwhelm 20, 25, 30 (75 pts total)."""
    return [0, 0, 33, 33, 34]


def counter_adaptive_bot(state: dict[str, Any], memory: dict[str, Any]) -> list[int]:
    """
    Tracks opponent's empirical average per castle across rounds
    and deploys just enough (+2 troops) on the highest-value castles it can beat.
    """
    opp_history = state["opp_history"]
    if not opp_history:
        return [10, 15, 20, 25, 30]

    num_rounds = len(opp_history)
    avg_opp = [
        sum(round_moves[i] for round_moves in opp_history) / num_rounds
        for i in range(5)
    ]

    # Target highest-value castles first: index 4 (30 pts) down to index 0 (10 pts)
    castle_order = [4, 3, 2, 1, 0]
    allocation = [0, 0, 0, 0, 0]
    remaining = 100

    for idx in castle_order:
        needed = int(avg_opp[idx]) + 2
        if remaining >= needed:
            allocation[idx] = needed
            remaining -= needed

    if remaining > 0:
        allocation[random.randint(0, 4)] += remaining

    return allocation


HOUSE_BOTS = {
    "UniformBot": uniform_bot,
    "ProportionalBot": proportional_bot,
    "TopThreeRushBot": top_three_rush_bot,
    "CounterAdaptiveBot": counter_adaptive_bot,
}
