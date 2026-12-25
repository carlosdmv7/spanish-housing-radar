# ADR 0019 — The weekly alert is a search link and a secret

**Status:** accepted · builds on [ADR 0018](0018-static-web-app.md)

## Context
New homes arrive once a week, and good ones do not wait for someone to remember to
look. What a buyer is searching for (where, how much) is personal, while this
repository and its Actions logs are public.

## Decision
- After each good pipeline run, `orchestration/alert.py` sends one Telegram message
  with the homes **first seen in that run** that match a search.
- **The search is a web app link** in the `ALERT_SEARCH` secret: set the filters on
  the site, copy the address. There is no second way to describe a search.
- Everything personal is a GitHub secret. The job prints "Alert sent." and nothing
  else: no search, no homes, no count. Errors never include Telegram's address,
  because it contains the bot token.
- Without the three secrets it does nothing. A failed alert does not fail the
  pipeline.

## Consequences
- The filters exist in TypeScript and in Python. `web/lib/filters.cases.json` lists
  links and the homes each must pick, and both test suites run it.
- A quiet week sends "nothing new", so silence always means something broke.
- Running the pipeline twice in one day sends the message twice.

## Alternatives rejected
- **Email.** It needs a sending domain or a mailbox password; a Telegram bot needs
  one token that can only write to its own chats.
- **A profile file in the repo.** It would publish the buyer's budget.
- **Alerts for every visitor.** Subscriptions mean accounts and personal data.
