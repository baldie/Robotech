# Crew pace (#2883)

David approved this on 2026-12-21 (#2822, closed). It slows Mach, Lark and the
bug loop when the weekly usage burn runs high. Any run of those roles, from any
provider or schedule, applies it. It sits after the shutdown check and before
the role's own gate.

The same file holds how many workers `npm run dispatch` may run ([Workers](#workers-3487)).

## The file

Keel owns `pace.json` on the `keel-data` branch and refreshes it at least daily.
Read it with `git fetch origin keel-data` then `git show origin/keel-data:pace.json`.

```json
{
  "changed_at": "2026-12-24T05:20:00Z",
  "reason": "why Keel set these",
  "agents": {
    "mach": { "day_hours": 1, "night_hours": 3 },
    "lark": { "day_hours": 2, "night_hours": 3 },
    "bugloop": { "day_hours": 1, "night_hours": 2 }
  },
  "workers": { "claude": 4, "agy": 0, "review": 2 }
}
```

Each number under `agents` is a whole count of hours, from 1 to 3.

## The rule

1. Take the current hour in Pacific time (`TZ=America/Los_Angeles date +%H`).
2. Night is 22:00 to 06:00 Pacific, so hours 22 to 23 and 00 to 05. Every other
   hour is day.
3. Take your role's number: `day_hours` by day, `night_hours` at night. The
   roles are `mach`, `lark` and `bugloop`.
4. **Stop** unless the Pacific hour is a multiple of that number (hour 0 counts
   as a multiple). End the run quietly, with no report. A number of 1 never stops.
5. **Run normally** if the file is missing, cannot be parsed, has no entry or
   no valid number (a whole number from 1 to 3) for your role, or its
   `changed_at` is more than 24 hours old. Never stop on a pace you cannot read.

Tower's 30-minute queue sweep is exempt (David, 2026-12-21). Keel is never
gated on the pace.

## Workers (#3487)

Keel sets how many workers run; Tower owns the queue they work through (David,
2026-12-28). Keel edits the `workers` block and `changed_at` and pushes, with no
PR. `npm run dispatch` reads it on every run (`tools/autonomy/workers.ts`) and
prints the numbers it used and where they came from.

| Number | What it sets | Limits, in code |
|---|---|---|
| `claude` | Claude's building slots, fixers included | `claude` + `agy` from 3 to 8 |
| `agy` | AGY's (Antigravity's) building slots | 0 to 2 |
| `review` | Reviewers | 2 to 5 |

- A whole number outside its limits is pulled back inside, and dispatch says so.
  `agy` is settled first, then `claude` fills what is left.
- At most two builders run on David's PC (`LOCAL_CAP`). The file cannot change
  that, and an AGY builder always uses one of the two.
- **Fallback:** if the file or the block is missing or broken (all three must be
  whole numbers), or `changed_at` is more than 24 hours old, dispatch uses the
  numbers in its code (`claude` 4, `agy` 0, `review` 2) and prints why. So
  refresh `changed_at` daily even when nothing changes.
- With `agy` at 0, every ticket waits its turn for a Claude slot.
- **AGY's allowances (#4512).** Dispatch also reads `usage.json` on `keel-data`
  and treats `agy` as 0 when neither Gemini nor the Claude models can start a
  job: a window under the launcher's floor (15% of the five-hour window and of
  the week; Gemini's week 5% when it resets within 48 h), not counting a window
  past its `resets_at`. A missing, broken or stale (`stale_after_minutes`) file
  leaves the number above alone. The `Workers:` line says when and why. The
  floors are constants in `tools/autonomy/workers.ts`.
