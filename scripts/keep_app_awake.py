"""
Keep the Streamlit Cloud app awake, and fail loudly if it is not.

Cloud answers 303 even for a sleeping app, so HTTP codes say nothing. The
status endpoint does: 5 is running, 12 is asleep. A sleeping app shows a page
with a "Yes, get this app back up!" button; clicking it wakes the app.
"""
from __future__ import annotations

import json
import sys
import time
import urllib.request

APP_URL = "https://spanish-housing-radar-carlosdmv7.streamlit.app"
RUNNING = 5
WAKE_TIMEOUT_S = 300
POLL_S = 10


def needs_wake(status: int | None) -> bool:
    """Anything but 'running' (including an unreadable status) needs a wake attempt."""
    return status != RUNNING


def fetch_status(url: str = APP_URL) -> int | None:
    try:
        with urllib.request.urlopen(f"{url}/api/v2/app/status", timeout=30) as r:
            return int(json.load(r)["status"])
    except Exception as exc:  # noqa: BLE001 - any failure means "unknown"
        print(f"status check failed: {exc}")
        return None


def click_wake_button(url: str = APP_URL) -> bool:
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch()
        page = browser.new_page()
        page.goto(url, timeout=60_000)
        button = page.get_by_role("button", name="Yes, get this app back up!")
        try:
            button.click(timeout=30_000)
            return True
        except Exception:  # noqa: BLE001
            return False
        finally:
            browser.close()


def main() -> int:
    status = fetch_status()
    print(f"status: {status}")
    if not needs_wake(status):
        print("App is running.")
        return 0
    print("App is not running; trying to wake it.")
    print(f"wake button clicked: {click_wake_button()}")
    deadline = time.monotonic() + WAKE_TIMEOUT_S
    while time.monotonic() < deadline:
        time.sleep(POLL_S)
        status = fetch_status()
        print(f"status: {status}")
        if not needs_wake(status):
            print("App is running.")
            return 0
    print(f"::error::App did not reach status {RUNNING} within {WAKE_TIMEOUT_S}s")
    return 1


if __name__ == "__main__":
    sys.exit(main())
