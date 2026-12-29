---
name: ticket-status
description: Claim, renew, release, hold or unhold a GitHub ticket, set a PR follow-up lease, or mark a ticket overtaken, with `npm run status`. Use before touching any claim, hold, follow-up or `in-progress` label.
---

# Ticket status verbs

The root `CLAUDE.md` keeps the short rule; this is the full procedure. Folder rules
(merge, holds, follow-ups) are in `tools/autonomy/CLAUDE.md`.

**One status per ticket** (#1414). Labels carry the visible state
(`in-progress`, `held`, `stuck`); one comment per ticket, starting
`<!-- status -->`, carries the rest (owner, run id, lease, hold reason, the card
it waits on, a PR's follow-up lease) and is edited in place. Never write it, or
any claim, release, hold, unhold, follow-up or overtaken tag, by hand: set it
with **`npm run status`** (`tools/autonomy/status-cli.ts`), which works in a
cloud session too:

    npm run status -- <n> claim --run <id> [--hours 6]   # adds in-progress; claim again to renew
    npm run status -- <n> release [--waiting <card>] [--note "<one line>"]
    npm run status -- <n> hold "<reason>" [--card <decision card>]   # adds held
    npm run status -- <n> unhold
    npm run status -- <pr> follow-up --run <id> [--hours 3]
    npm run status -- <pr> follow-up-done
    npm run status -- <n> overtaken <N>
    npm run status -- <n> show            # add --dry-run to any verb to preview

The owner defaults to `tower-cloud` in a cloud session and `tower-local`
elsewhere (`--who` or `ROBOTECH_BUILDER` override it; AGY claims as `tower-agy`, #3487). Scripts read the
status comment, the issue body and trusted comments, never text in code (#1825).

**A live claim is refused** (#3673). `claim` and `follow-up` exit non-zero, naming
the owner, run and end time, when another run holds a live lease; the same run
renews, and an ended or released lease is free. After writing, the command reads
the comment back and fails if it names another run. Every launcher must stop when
`npm run status -- <n> claim` fails: start no builder. Tower alone takes a live
claim over, on purpose, with `--take-over`.

**Claim before you start, release when you stop.** Renew the lease while
working; take nothing under a live claim; an expired lease is free. The PR that
closes the issue releases it.

**`in-progress` shows from the start until the work lands** (David), not a
count of running agents. With the PR open, release to free the slot, naming it:
`npm run status -- <n> release [--waiting <card>] --note "PR #<pr>: <one line>"`
keeps the label until the merge. After a verdict, claim it again.

**Releasing a claim without a PR:** `npm run status -- <n> release --note "<why>"`.
`in-progress` with no status or claim comment belongs to whoever set it; leave
it alone unless David says otherwise.

