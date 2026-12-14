DEFAULT_RATING = 1200.0
DEFAULT_K_FACTOR = 32.0

def expected_score(rating_a: float, rating_b: float) -> float:
    """Calculates expected match outcome for Player A against Player B."""
    return 1.0 / (1.0 + 10.0 ** ((rating_b - rating_a) / 400.0))

def update_elo(
    rating_a: float,
    rating_b: float,
    winner: str,
    k_factor: float = DEFAULT_K_FACTOR,
) -> tuple[float, float]:
    """
    Computes updated Elo ratings after a match.
    `winner` must be "A", "B", or "TIE".
    Returns (new_rating_a, new_rating_b).
    """
    if winner == "A":
        actual_a, actual_b = 1.0, 0.0
    elif winner == "B":
        actual_a, actual_b = 0.0, 1.0
    elif winner == "TIE":
        actual_a, actual_b = 0.5, 0.5
    else:
        raise ValueError(f"Invalid winner '{winner}'. Expected 'A', 'B', or 'TIE'.")

    exp_a = expected_score(rating_a, rating_b)
    exp_b = expected_score(rating_b, rating_a)

    new_a = round(rating_a + k_factor * (actual_a - exp_a), 2)
    new_b = round(rating_b + k_factor * (actual_b - exp_b), 2)

    return new_a, new_b

