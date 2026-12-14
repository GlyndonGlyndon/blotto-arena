from typing import Any

NUM_CASTLES = 5
TROOP_BUDGET = 100

def validate_move(move: Any) -> tuple[bool, str]:
    """
    Validates a bot's troop allocation for a single round.
    Returns (True, "") if valid, or (False, error_message) if invalid
    """
    if not isinstance(move, list):
        return False, f"Expected a list, got {type(move).__name__}"
    if len(move) != NUM_CASTLES:
        return False, f"Expected {NUM_CASTLES} integers, got {len(move)}"
    for i, troops in enumerate(move):
        # Note: bool is a subclass of int in Python, so explicitly reject it
        if isinstance(troops, bool) or not isinstance(troops, int):
            return False, f"Castle {i} allocation must be an int, got {type(troops).__name__}"
        if troops < 0:
            return False, f"Castle {i} allocation cannot be negative ({troops})"
    total_troops = sum(move)
    if total_troops != TROOP_BUDGET:
        return False, f"Total troops ({total_troops}) should equal {TROOP_BUDGET}"

    return True, ""