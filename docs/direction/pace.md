# Crew pace (#2883)

David approved this on 2026-12-21 (#2822, closed). It slows Mach, Lark and the
bug loop when the weekly usage burn runs high. Any run of those roles, from any
provider or schedule, applies it. It sits after the shutdown check and before
the role's own gate.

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
  }
}
```

Each number is a whole count of hours, from 1 to 3.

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
