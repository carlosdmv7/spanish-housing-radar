"""The hourly runner: a rebuild goes ahead of a scraping run that is waiting."""
import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest

from orchestration.gha_runner import add_rebuild


@pytest.mark.parametrize("hours_waiting", [[], [1, 30]])
def test_a_rebuild_is_the_oldest_due_run_and_never_scrapes(hours_waiting):
    now = datetime.now(UTC)
    waiting = [SimpleNamespace(next_scheduled_start_time=now - timedelta(hours=h)) for h in hours_waiting]
    client = AsyncMock()
    client.get_scheduled_flow_runs_for_deployments.return_value = waiting

    asyncio.run(add_rebuild(client, uuid4()))

    made = client.create_flow_run_from_deployment.await_args.kwargs
    assert made["parameters"] == {"scrape": False}
    start = made["state"].state_details.scheduled_time
    assert start <= datetime.now(UTC)
    assert all(start < r.next_scheduled_start_time for r in waiting)
