from scripts.keep_app_awake import needs_wake


def test_running_needs_no_wake() -> None:
    assert not needs_wake(5)


def test_asleep_or_unknown_needs_wake() -> None:
    assert needs_wake(12) and needs_wake(None) and needs_wake(0)
