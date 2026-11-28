# AdSense monitor maintenance — 28 November 2026

Scope: MyCalcTools, MyCalendarTools and Wheel Name Picker. Existing CSS, colours and fonts are unchanged. SaaS source and deployments are untouched.

## Repairs

- Missing, partial or stale page baselines cannot display as protected. Status uses each site's actual check timestamp and full sitemap coverage, rather than the time another site was checked.
- Quality scans check eight pages per invocation, with a bounded redirect trace. Health/regression checks and quality scans rotate throughout the day, replacing the short daily monitoring window.
- Site contracts match the existing rendered shells. Calculator shell mounts can be created by the existing cookie-consent bootstrap; logo ownership remains in script.js. Wheel uses its existing current shell and canonical random-number route.
- An internal editorial marker is an advisory; its presence does not prove unique value or AdSense readiness.

## Owner-approved minor repair policy

`redirects-v1` permits only appending up to three exact same-origin `.html` aliases to their matching clean URL in `_redirects`. Evidence must come from a fresh observed internal link and a fresh passing sitemap target. Target must return HTML directly with its own canonical. Existing lines are preserved. Patterns, external targets, content, calculations, styling and baseline changes remain excluded.

Each proposal has a GitHub PR and stored exact content hash. Automatic merge requires unchanged base/head, exactly one modified `_redirects` file, the recorded hash, passing completed checks and healthy targets. The expected head SHA is supplied to GitHub. Later live verification must confirm the exact 301 redirects; failure blocks new repairs. Missing configuration or evidence holds the repair. Public scan is read-only with respect to source; execution requires the existing approval key or the configured scheduled policy. Broader repair execution stays locked.

## Validation

Unit tests cover truthful baseline status, complete signed page inventories, stale checks, bounded scans, strict URL/diff restrictions, failed/pending/missing CI, unauthenticated execution, recorded proposal hashes, changed-base refusal, exact merge and post-deployment verification. Syntax checks include the unchanged SaaS modules. Live contracts crawl all sitemap pages and internal HTML targets.

Monitor diagnostics describe technical observations, not a Google approval decision. AdSense account rejection details and Privacy & Messaging settings require account verification separately.
