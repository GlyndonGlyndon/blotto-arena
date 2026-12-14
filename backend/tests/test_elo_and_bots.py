import pytest
from engine.elo import expected_score, update_elo
from engine.game import run_match
from engine.house_bots import HOUSE_BOTS, counter_adaptive_bot, top_three_rush_bot


def test_elo_equal_ratings_win_and_tie():
    assert expected_score(1200.0, 1200.0) == pytest.approx(0.5)

    new_a, new_b = update_elo(1200.0, 1200.0, "A")
    assert new_a == 1216.0
    assert new_b == 1184.0
    assert new_a + new_b == 2400.0

    tie_a, tie_b = update_elo(1200.0, 1200.0, "TIE")
    assert (tie_a, tie_b) == (1200.0, 1200.0)


def test_elo_rejects_invalid_winner():
    with pytest.raises(ValueError):
        update_elo(1200.0, 1200.0, "INVALID")


def test_all_house_bots_complete_matches_cleanly():
    bot_names = list(HOUSE_BOTS.keys())
    for i, name_a in enumerate(bot_names):
        for name_b in bot_names[i + 1 :]:
            res = run_match(HOUSE_BOTS[name_a], HOUSE_BOTS[name_b], total_rounds=100)
            assert res.forfeit_by is None
            assert res.rounds_played == 100


def test_counter_adaptive_beats_static_rush():
    res = run_match(counter_adaptive_bot, top_three_rush_bot, total_rounds=100)
    assert res.winner == "A"
    assert res.forfeit_by is None
