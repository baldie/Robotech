---
name: shots-and-baselines
description: Capture and attach `npm run shot` pictures to a PR, meet the bug-PR shot rule, and update or accept visual baselines (`visual:update`, `visual:accept`). Use when a PR changes how something looks or plays, or the `visual` job is red.
---

# Shots and visual baselines

The root `CLAUDE.md` keeps the short rule. Scenarios and URL words are in
`tools/shot/CLAUDE.md`; a red `visual` job is covered in `tools/visual/CLAUDE.md`.

**Shots of the real moment** (#1315, #1444). A PR changing how something looks
or plays includes `npm run shot -- … --upload` captures, each read first. A PR
closing a `bug` shows before (main) and after (branch), or says
`No shot: <reason>`, else the sweep holds it.

**Visual baselines** (#107). Only `tools/visual/baselines/linux/` is committed;
A Windows render never matches it, so on Windows build `main`
first, run `npm run visual:update`, then build your change and run
`npm run visual`. When you change visuals on purpose, look at the `visual` job's
expected | actual | diff images (its `visual-diff` artifact), then
`npm run visual:accept` and commit the new baselines in the same PR.
