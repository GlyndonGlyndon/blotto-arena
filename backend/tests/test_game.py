from engine.game import resolve_round, run_match


def test_resolve_round_clear_winners():
    pts_a, pts_b = resolve_round([20, 20, 20, 20, 20], [10, 10, 25, 25, 30])
    assert (pts_a, pts_b) == (25, 75)


def test_resolve_round_stalemate_awards_zero():
    pts_a, pts_b = resolve_round([20, 20, 20, 20, 20], [20, 20, 20, 20, 20])
    assert (pts_a, pts_b) == (0, 0)


def test_run_match_100_rounds():
    def balanced_bot(state, memory):
        return [20, 20, 20, 20, 20]

    def top_heavy_bot(state, memory):
        return [0, 0, 34, 33, 33]

    result = run_match(balanced_bot, top_heavy_bot, total_rounds=100)
    assert result.winner == "B"
    assert result.score_a == 2500
    assert result.score_b == 7500
    assert result.rounds_played == 100
    assert result.forfeit_by is None


def test_persistent_memory_and_state_isolation():
    def stateful_bot(state, memory):
        memory["count"] = memory.get("count", 0) + 1
        assert state["round_num"] == memory["count"] - 1
        if state["my_history"]:
            state["my_history"][0] = [99, 1, 0, 0, 0]
        return [10, 15, 20, 25, 30]

    def static_bot(state, memory):
        return [20, 20, 20, 20, 20]

    result = run_match(stateful_bot, static_bot, total_rounds=5)
    assert result.winner == "A"
    assert result.history_a[0] == [10, 15, 20, 25, 30]


def test_invalid_move_triggers_forfeit():
    def bad_bot(state, memory):
        return [50, 50, 50, 0, 0]

    def good_bot(state, memory):
        return [20, 20, 20, 20, 20]

    result = run_match(bad_bot, good_bot, total_rounds=10)
    assert result.winner == "B"
    assert result.forfeit_by == "A"
    assert result.rounds_played == 0
    assert "should equal 100" in (result.forfeit_reason or "")


def test_runtime_exception_triggers_forfeit():
    def crashing_bot(state, memory):
        raise ZeroDivisionError("oops")

    def good_bot(state, memory):
        return [20, 20, 20, 20, 20]

    result = run_match(crashing_bot, good_bot, total_rounds=10)
    assert result.winner == "B"
    assert result.forfeit_by == "A"
    assert "ZeroDivisionError" in (result.forfeit_reason or "")
