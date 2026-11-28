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

## Final production and account observations

- All 133 sitemap pages have complete clean current quality coverage: MyCalcTools 58, MyCalendarTools 54, Wheel Name Picker 21. Live site contracts passed, including 138 unique internal HTML targets.
- Fresh full page/asset baselines were saved after review. Production runtime checks matched all three baselines, with zero attention flags and zero confirmed regressions. The three redirect-only scans returned no changes.
- All 36 monitor tests passed; GitHub validation passed before merging PRs 53 and 54. Worker and cron deployment succeeded, preserving all existing secrets and KV bindings.
- AdSense account inspection confirmed exactly these three domains. Each still shows its previous Low-value content rejection and Ads.txt Not found label. Site ownership verification shows the correct publisher identity. All three live ads.txt files return plain text with the exact required entry. The site-detail screen did not expose a Check for updates button.
- Privacy and messaging lists a separate published European regulations message assigned to each of the three domains. This verifies account publication, not delivery from every visitor location.
- Review was not requested in AdSense. Google's evaluation of unique value, sustained user interest and approval remains independent of the monitor checks.

## Follow-up: false email-protection regression

A later scan flagged content hashes on MyCalcTools About, Contact, Privacy and Terms. Cloudflare email protection randomises the encoded address keys between responses and injects its decoder script. The reviewed repository source and new live responses have identical content after decoding that transport markup. All endpoint and structural checks remained passing.

The monitor now restores the actual email address before hashing and removes only the recognised injected email decoder tag. It still detects changed addresses, page text, styles and application scripts; malformed encoding remains visible. Three new tests cover these cases (39 total passing). Only the five independently verified page hashes (the four flagged policy/about pages and homepage) are migrated to the stable representation, with the prior hashes recorded. Other baseline entries and approval timestamps are preserved. No site content, style, font or colour changes are involved.
