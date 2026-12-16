import random

import pytest
from api.main import _house_bot_to_source, app
from engine.game import run_match
from engine.house_bots import HOUSE_BOTS, grand_marshal_bot
from engine.sandbox import run_sandboxed_match, validate_bot_ast
from engine.validator import validate_move
from fastapi.testclient import TestClient

client = TestClient(app)


def _random_move() -> list[int]:
    cuts = sorted(random.randint(0, 100) for _ in range(4))
    points = [0, *cuts, 100]
    return [points[i + 1] - points[i] for i in range(5)]


def test_grand_marshal_source_passes_sandbox_and_runs_in_time():
    source = _house_bot_to_source("GrandMarshalBot")
    validate_bot_ast(source)

    # A self-match is the heaviest case: both sides run the full expert panel every round.
    result = run_sandboxed_match(source, source, total_rounds=100)
    assert result.forfeit_by is None
    assert result.rounds_played == 100


@pytest.mark.parametrize(
    "opponent", ["UniformBot", "ProportionalBot", "TopThreeRushBot", "CounterAdaptiveBot"]
)
def test_grand_marshal_beats_every_other_house_bot(opponent):
    for _ in range(3):
        result = run_match(grand_marshal_bot, HOUSE_BOTS[opponent], total_rounds=100)
        assert result.forfeit_by is None
        assert result.winner == "A"


def test_grand_marshal_always_returns_valid_moves_against_random_play():
    random.seed(7)
    memory: dict = {}
    mine: list[list[int]] = []
    theirs: list[list[int]] = []
    for round_num in range(100):
        state = {
            "round_num": round_num,
            "my_history": [m[:] for m in mine],
            "opp_history": [m[:] for m in theirs],
            "my_score": 0,
            "opp_score": 0,
        }
        move = grand_marshal_bot(state, memory)
        ok, err = validate_move(move)
        assert ok, err
        mine.append(move)
        theirs.append(_random_move())


def test_grand_marshal_ui_description_keeps_strategy_classified():
    bots = {b["name"]: b["description"] for b in client.get("/api/house-bots").json()["bots"]}
    description = bots["GrandMarshalBot"]
    assert "classified" in description.lower()
    assert len(description) < 80
