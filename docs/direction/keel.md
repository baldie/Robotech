# Keel's ledger

Keel's own record (Decision 0020, `.claude/agents/keel.md`). One row per run, newest last. Keel writes it; David reads it when he likes.

## Measurements

| Run (UTC) | Open PRs (clean+reviewed / waiting review / CI / stuck) | Merged 24 h | Vercel builds 24 h | Re-reviews 24 h | in-progress / held / stuck | Change |
|---|---|---|---|---|---|---|

## Changes and what they were expected to do

_(none yet)_

## Daily audit

| Day (UTC) | `npm audit` | `npm outdated` | Filed | Stale (no update 6+ days) |
|---|---|---|---|---|
| 2026-12-17 | 0 vulnerabilities | minor and patch only | nothing | #816, #1023 |
| 2026-12-18 | 0 vulnerabilities | minor and patch only (@babylonjs/core and loaders 9.38.1 → 9.40.0, vite 8.4.1 → 8.4.4, playwright 1.65.2 → 1.66.1, typescript7 7.0.2 → 7.1.2, eslint, typescript-eslint, prettier, tsx, rimraf) | nothing (no vulnerability, no major-version lag) | #816, #1023 (both backlog, last touched 2026-12-12) |
| 2026-12-19 | 0 vulnerabilities | minor and patch only (@babylonjs/core and loaders 9.38.1 → 9.40.0, vite 8.4.1 → 8.4.4, playwright 1.65.2 → 1.66.1, typescript7 7.0.2 → 7.1.2, eslint, typescript-eslint, prettier, tsx, rimraf, ws) | nothing (no vulnerability, no major-version lag) | #816, #1023 (both backlog, last touched 2026-12-12) |
| 2026-12-20 | 0 vulnerabilities | minor and patch only (@babylonjs/core and loaders 9.38.1 → 9.40.0, vite 8.4.1 → 8.4.4, playwright 1.65.2 → 1.66.1, typescript7 7.0.2 → 7.1.2, eslint, typescript-eslint, prettier, tsx, rimraf, ws) | nothing (no vulnerability, no major-version lag) | #816, #1023 (both backlog, last touched 2026-12-12) |
| 2026-12-21 | 0 vulnerabilities | minor and patch only (same list as 2026-12-20) | nothing (no vulnerability, no major-version lag) | #816, #1023 (both backlog, last touched 2026-12-12) |
| 2026-12-22 | 0 vulnerabilities | minor and patch only (@babylonjs/core and loaders 9.38.1 → 9.40.0, vite 8.4.1 → 8.4.5, playwright 1.65.2 → 1.66.1, typescript7 7.0.2 → 7.1.2, eslint, typescript-eslint, globals, prettier, tsx, rimraf, ws) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-23 | 0 vulnerabilities | minor and patch only (same list as 2026-12-22) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-24 | 0 vulnerabilities | minor and patch only (same packages as 2026-12-22; vite now 8.4.1 → 8.4.6) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-25 | 0 vulnerabilities | minor and patch only (same list as 2026-12-24) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-26 | 0 vulnerabilities | minor and patch only (same list as 2026-12-25) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-27 | 0 vulnerabilities | minor and patch only (same list as 2026-12-26) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-28 | 0 vulnerabilities | minor and patch only (same list as 2026-12-27) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-29 | 0 vulnerabilities | minor and patch only (same list as 2026-12-28) | nothing (no vulnerability, no major-version lag) | none |
| 2026-12-30 | 1 moderate: `minimatch` 11.0.10 (GHSA-p9q2-3w37-w9wr), development tools only | minor and patch only (same list as 2026-12-29) | #3970 (the vulnerability); no major-version lag | none |
| 2026-12-31 | 1 high: `ws` 8.23.3 (GHSA-8862-65x6-997w, GHSA-25qv-j4h4-x525), used by the co-op server; 2 moderate: `glob` 14.0.7 and `rimraf`, which pulls it in, development tools only | minor and patch only (same list as 2026-12-30) | #4211 (all three); no major-version lag | #2948, #2670 |
| 2027-01-01 | 0 vulnerabilities (#4211's three are gone) | minor and patch only (same list as 2026-12-31, less `rimraf` and `ws`) | nothing (no vulnerability, no major-version lag) | #2670 |
| 2027-01-02 | 0 vulnerabilities | minor and patch only (same list as 2027-01-01) | nothing (no vulnerability, no major-version lag) | #2670 |

## Watching

- Track open pipeline handoffs on Roundtable. Original baseline archived in #1883.
