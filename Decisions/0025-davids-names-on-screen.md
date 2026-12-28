# 0025 — Five Robotech names are replaced wherever a player reads or hears them

**Status:** decided · **Date:** 2026-12-27 · **Decided by:** David, in chat with
Scout · **Recorded:** 2026-12-28
([#3479](https://github.com/baldie/Robotech/issues/3479)) · **Amended:**
2026-12-28 UTC, the fifth name ([#3492](https://github.com/baldie/Robotech/issues/3492))

## Decision

David's words: "remove any player facing reference to "veritech", "minmei", "miss
macross" or SDF1. Replace with "jet fighter", "idol", "Miss Idol" and "Star
Destroyer Fortress 1 (SDF-1)"". Minutes later, on the last: "Use Star Defense".

Asked by Scout in chat whether "Macross City" should have a new name too, David
answered on 2026-12-28 UTC: "City Section 2". It is the name he gave the city's
card in [#1756](https://github.com/baldie/Robotech/issues/1756).

| Today | On screen |
|---|---|
| Veritech | jet fighter |
| Minmei, Minmay, Lynn Minmei | idol |
| Miss Macross | Miss Idol |
| SDF-1, SDF1 | Star Defense Fortress 1 (SDF-1) |
| Macross City | City Section 2 |

This is the exception to `CONSTITUTION.md` §5 and to `Canon.md`'s names table, for
these five names and nothing else. It also replaces the part of
[#2161](https://github.com/baldie/Robotech/issues/2161) that kept in-world
references as they were, for the same five.

## How it is applied (Scout's reading and the builder's, not David's words)

- **Only names change.** The disc, boomboxes, billboard, posters, TVs and dolls all
  stay ([0024](0024-ask-before-removing-davids-content.md)).
- Ordinary words take ordinary case: "jet fighter" and "idol" are lower case inside
  a sentence.
- Where the fortress's full name cannot fit: "Star Defense Fortress", never "SDF-1"
  alone.
- "Jet fighter" is the machine in all three modes. Fighter, Guardian and Battloid
  keep their names, and so do the Cyclone, the Alpha and the Beta.
- "City Section 2" takes no "the" in front.
- The pageant's line on the billboard and the TVs reads "CITY SECTION 2 PAGEANT
  2009" (Scout's suggestion).
- Every other Robotech or Macross name stays, the fan-project notice among them.
- `CREDITS.md` uses the new names in our own words. Published titles, authors,
  links, file names and the note on who owns the designs stay as they are.
- Code, files, URL words, save keys, console messages, comments and the repo's docs
  keep the old names.

`tools/player-names.test.ts` fails when an old name comes back. The build panel
quotes PR titles, so those are renamed as the build is baked
(`src/core/build/newNames.ts`).
