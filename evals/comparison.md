## Two-run comparison (same live URL, judge at temperature 0)

- Run 1: `results-live-1.json` · Run 2: `results-live-2.json`
- Verdicts identical on 147 of 148 rows.
- **1.22** differs: run 1 PASS (ok), run 2 FAIL (upload took 93835 ms)

Follow-up on 1.22 (Low): the 200-invite upload exceeded 60 s in run 2 under parallel eval load. Fixed in commit "Faster bulk offers" (no thread lookup on first offers, higher test-mode send concurrency). Re-run of 1.22 three times on the live URL after the fix: 13.98 s, 13.42 s, 11.13 s — all PASS.
