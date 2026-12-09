# judgment-ai-find — DRAFT 2026-12-04

## Purpose
Keyword search needs the right words. AI Find turns a matter's facts and issues into searches and returns relevant judgments from OUR corpus only.

## Architecture
- Button on the matter and in Research: "Find judgments for this case".
- Shows the credit estimate first (credits-not-pages rule).
- Claude (Sonnet 5.5) writes 3–6 structured queries: Act/section, issue, court preference.
- `judgments.service` runs them with the existing caps and statement_timeout.
- Claude ranks the top 30 paragraphs and returns at most 10 judgments, each with a quoted para and a one-line reason.
- The output is validated: every judgment must be one of the returned hits, and every quote must be an exact substring of that para. Anything else is dropped.
- "Summarise this judgment" uses the same credit flow and is labelled "AI summary — check the judgment".
- Results can be added straight to `matter-authorities`.

## Impact map
- credits service, the llm client (Claude-only via env.claudeOnly), judgments.service, the Research view, the Matter view, and AI-pause / spend guard (admin console v2).

## Edge cases
- Matter has too few facts → ask for the issue and do not spend credits.
- No hits → say so and suggest other courts or Acts. Charge only what was actually used, and cap the charge at the estimate.
- LLM error → refund and show a retry.
- Corpus off → hide the button.

## Acceptance criteria
- 20 sample matters: 0 judgments outside the corpus and 0 inexact quotes. A reviewer agent rates relevance and the score is recorded in TESTING.md.
- The cost is shown before spending, and the charged amount is ≤ the estimate.
