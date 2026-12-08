# Damage model: what a hit does to a target

**Issue:** #227 · **Decision card:** #235 (`blocking`, taste:pacing) · **Status:**
waiting on David's letter. Building on the assumption of **B**.

## The shared data

Every option keeps the same thing for each target: a small whole number of
**hits left**. A weapon takes off a fixed amount. What changes from one option
to the next is how hits are shown, what the player's own fighter suffers, and
what the enemy AI (#192) gets to score. So the choice is how the game presents
damage and what it costs the player. The data underneath stays the same.

Starting numbers, all to be tuned by feel:

| | Value |
|---|---|
| Gun round | 1 |
| Missile | 6 |
| Grunt (pod class) | 6, about a half-second burst or one missile |
| Heavy | about 18 |
| Leader | about 60 |
| City breakable (#224) | 1 |

## Common to every option

- **Hit:** the whole silhouette flashes flat white for one frame (drawn on twos),
  sparks burst at the impact point, and a metallic tick plays. No numbers, no hit
  marker and no HUD text (#220).
- **Kill:** an ink-outlined cel fireball, the hull breaking into 2–4 tumbling
  chunks, a smoke puff that lingers, and a boom. Bright, not grim.
- **City:** stray fire breaks #224's scripted breakables in one hit. Buildings
  stay solid. #10 stays deferred.

## Options (full text on #235)

| | Enemies | Player's fighter | #192 scores | Cost |
|---|---|---|---|---|
| A | Hidden health, hit and kill effects | Hull gauge in the Cel cockpit; the run ends at zero | Both sides' health, 0–1 | M, and it settles the run-structure question early |
| **B** | Hidden hits-to-kill tiers, smoke at half | #190 shield drains (5 hits) and refills after about 3 s; with it down, hits knock the fighter hard but it never dies | Its own hits left; the player's shield and whether it is down | S–M |
| C | Visible states: clean, damaged, crippled, destroyed | Scorch and smoke, repairs over time | State index, 0–3 | L for each enemy type, in assets |
| D | One-hit pops, leaders take a short volley | Never damaged | Pressure only | XS |

## Why B

B is the smallest model that makes the weapons meaningful and gives the AI
health on both sides. It stays forgiving, like the slice, and reuses the
invented shield David approved (#190). It leaves "does a run end in death?" to
the roguelite loop. It is the easiest to change later: A is a gauge and one rule
away, and D is setting the tiers to 1.

## Assumptions

- #220 and #221 build their impact reads (hit flash, pop) now. Those effects are
  the same in every option.
- Nothing about the health model goes into code until #235 is answered.
- `Taste.md` does not exist yet, so this guess has no recorded taste to check
  against.
