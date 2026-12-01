# AdSense monitor reconciliation — 1 December 2026

Owner requested final fixes, reconciliation, deployment and explicit fresh baselines.

- PR 52: superseded by merged PRs 53/54 and follow-up email normalization PRs 55/56. Complete page/asset baselines, truthful per-site freshness, missing-coverage and regression tests are already on main. Do not merge the stale branch.
- PR 31: superseded by current content/style freeze and authenticated approval gates. The later owner-approved redirects-v1 exception is deliberately narrower than generic repair automation. Merging the old branch would remove current scope isolation and tests. Close as superseded.
- PR 40: preserve its useful Manager Hub status contract as a future integration specification in this document. Separate reachability, AdSense account approval, ads.txt, indexing, mobile/visual evidence, repository/deployment mapping, run freshness and repair history. Reuse existing reports. Proposed controls are not implemented Hub features. Hub authentication and nested report compatibility remain separate work. Do not merge the stale runtime branch.

## Indexing rotation repair

Previously one site received a 20-page live audit once per day. With three rotating sites and a 24-hour freshness requirement, complete current coverage could not accumulate. Run hourly at minute 15 with the existing nine-run-per-UTC-day budget. Three sites receive three runs each, enough for 60 URLs per site (current maximum 58). Extra hourly opportunities accommodate failed/skipped invocations without increasing the daily budget. Existing per-invocation limits, service-account scope, sitemap throttling and manual indexing policy are preserved. Hourly events are translated to the existing indexing scheduler route. Healthy unindexed URLs remain suggestions until explicitly requested through Search Console; no unsupported Indexing API is used.

## Final content review

MyCalcTools tax guidance now explains worked results, money after deductible expenditure, model limitations and official sources. Existing craft-fair guidance was reviewed and marked. No CSS or calculator logic changed. Final live scans and production deployment must precede baseline approval. Preserve prior baseline as a timestamped audit backup before replacing the live baseline. Google approval and actual indexing remain independent outcomes.
