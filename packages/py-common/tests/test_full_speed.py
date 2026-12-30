import sys

from py_common import run_at_full_speed


def test_it_works_on_windows_and_does_nothing_elsewhere() -> None:
    assert run_at_full_speed() == (sys.platform == "win32")
