from engine.validator import validate_move


def test_valid_exact_budget():
    is_valid, err = validate_move([10, 15, 20, 25, 30])
    assert is_valid is True
    assert err == ""


def test_reject_under_budget():
    is_valid, err = validate_move([20, 20, 20, 20, 0])
    assert is_valid is False
    assert "Total troops (80) should equal 100" in err


def test_rejects_over_budget():
    is_valid, err = validate_move([30, 30, 30, 30, 0])
    assert is_valid is False
    assert "Total troops (120) should equal 100" in err


def test_rejects_negative_troops():
    is_valid, err = validate_move([-5, 25, 30, 25, 25])
    assert is_valid is False
    assert "negative" in err


def test_rejects_wrong_length():
    is_valid, err = validate_move([25, 25, 25, 25])
    assert is_valid is False
    assert "Expected 5" in err


def test_rejects_floats_and_booleans():
    assert validate_move([20.0, 20, 20, 20, 20])[0] is False
    assert validate_move([True, 19, 20, 20, 40])[0] is False


def test_rejects_non_list_types():
    assert validate_move((20, 20, 20, 20, 20))[0] is False
    assert validate_move(None)[0] is False
