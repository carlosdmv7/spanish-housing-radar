"""The credit budget is checked before a page is bought, never after."""
from unittest.mock import MagicMock, patch

import pytest

from extraction.scrapers import base


class _Scraper(base.AbstractScraper):
    def _paginate(self, operation):  # pragma: no cover - not used here
        return iter(())

    def _parse_listing(self, raw):  # pragma: no cover - not used here
        return raw


def _result(cost):
    r = MagicMock()
    r.scrape_result = {"cost": {"total": cost}}
    r.content = "<html>page</html>"
    return r


def test_page_that_crosses_the_budget_is_kept_and_the_next_is_not_bought(monkeypatch):
    monkeypatch.setattr(base, "SCRAPFLY_CREDIT_BUDGET", 150)
    client = MagicMock()
    client.scrape.side_effect = [_result(75), _result(80), _result(75)]
    scraper = _Scraper.__new__(_Scraper)
    scraper._credits_spent = 0
    scraper.stats = scraper._new_stats()
    with patch("scrapfly.ScrapflyClient", return_value=client):
        fetch = scraper._scrapfly_get
        assert fetch("u1") == "<html>page</html>"
        assert fetch("u2") == "<html>page</html>"  # crosses 150: still returned
        with pytest.raises(base.CreditBudgetExhausted):
            fetch("u3")
    assert client.scrape.call_count == 2  # the third page was never bought
    assert scraper.stats["credits_spent"] == 155
