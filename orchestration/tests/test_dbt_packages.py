"""The packages are downloaded only when needed, and half a download never counts."""
from unittest.mock import MagicMock, patch

import pytest

from orchestration.dbt_packages import ensure_packages

RUN = "orchestration.dbt_packages.subprocess.run"


@pytest.fixture
def project(tmp_path):
    (tmp_path / "packages.yml").write_text("packages: []\n")
    (tmp_path / "package-lock.yml").write_text("sha1_hash: a\n")
    (tmp_path / "dbt_packages").mkdir()
    return tmp_path


def results(*codes):
    return [MagicMock(returncode=c) for c in codes]


def test_a_second_run_downloads_nothing_until_the_lock_changes(project):
    with patch(RUN, side_effect=results(0, 0)) as run:
        assert ensure_packages(project) is True
        assert ensure_packages(project) is False
        assert run.call_count == 1
        (project / "package-lock.yml").write_text("sha1_hash: b\n")
        assert ensure_packages(project) is True


def test_a_broken_download_is_tried_again(project):
    with patch(RUN, side_effect=results(2, 2, 0)) as run:
        assert ensure_packages(project, waits=(0, 0)) is True
        assert run.call_count == 3


def test_giving_up_raises_and_leaves_no_mark(project):
    with patch(RUN, side_effect=results(0)):
        ensure_packages(project)
    (project / "package-lock.yml").write_text("sha1_hash: b\n")
    with patch(RUN, side_effect=results(2, 2)), pytest.raises(RuntimeError, match="could not"):
        ensure_packages(project, waits=(0,))
    assert not (project / "dbt_packages" / ".installed").exists()
