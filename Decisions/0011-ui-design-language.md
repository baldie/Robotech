# 0011 — UI design language: Cel cockpit; input abstraction

**Status:** decided · **Date:** 2026-12-06 · **Decided by:** David (verdict B on
[#63](https://github.com/baldie/Robotech/issues/63)) · **Issue:**
[#8](https://github.com/baldie/Robotech/issues/8)

## Decision

Every player-facing screen is built in **"Cel cockpit"**: the VF-1's
instruments as a 1982 cel painter drew them.

- **Colour.** Phosphor-green text and frames on a near-black green fill; amber
  for numerals, titles and anything that marks the scene; white only for the
  title and the focus frame.
- **Shape.** Panels are a 2 px frame line and a flat fill, with two cut corners.
  No rounded corners, no glass, no glow.
- **Ink.** Every mark drawn over the scene (sight, reticle, target marker, edge
  arrow) carries a black ink outline, the same rule the 3D models follow, so it
  reads on a white hull and on black space alike.
- **Type.** Condensed system faces only (Bahnschrift, DIN Alternate, Roboto
  Condensed): no font files, no licences. Labels and buttons in spaced
  uppercase. The speed is drawn as amber seven-segment numerals with the unlit
  segments ghosted (inline SVG, `src/ui/hud/segments.ts`).
- **Motion.** "On twos": stepped, never eased. Nothing blinks faster than once a
  second. All of it is removed under `prefers-reduced-motion`.
- **Scale.** Everything is in rem, and the root size follows the screen's short
  side: 14 px floor (phone portrait), 16 px at 1080 tall, 32 px cap (4K, a TV).
  Touch targets never drop below 44 CSS px. Safe-area insets are respected.

## Where it lives

| File | Holds |
|---|---|
| `src/ui/theme.css` | **The one place for the look.** Tokens (`--ui-*`: colour, type steps, space, lines, motion) and every skin rule. |
| `src/style.css` | Layout only (position, size, stacking). Imports the theme first. |
| `src/ui/intro.css` | The title screen's layout, reading the same tokens. |
| `src/ui/hud/segments.ts` | The segment numerals. The `#speed` text stays as the accessible value; the SVG sibling is `aria-hidden`. |

A new screen takes its colour, type, spacing, lines and motion from the tokens
and nowhere else. A new panel uses the frame-and-fill pair (`background:
var(--ui-frame)` plus a `::before` fill inset by `--ui-line`, both clipped to the
cut-corner shape): add its selector to the panel list in `theme.css`.

## Accessibility, measured

WCAG 2.2 contrast of the shipped tokens (relative luminance, computed):

| Pairing | Ratio | Needs |
|---|---|---|
| Phosphor text on panel fill | 15.2:1 | 4.5 |
| Dim phosphor (labels, hints) on fill | 11.4:1 | 4.5 |
| Amber numerals on fill (lowest text) | 10.6:1 | 4.5 |
| Focused control: black on amber | 11.8:1 | 4.5 |
| Focus frame (white) vs panel fill | 18.8:1 | 3 |
| Amber mark vs its ink outline | 11.8:1 | 3 |
| Amber mark vs a white hull, no outline | 1.8:1 | — why the outline is mandatory |

Credits is a link but sits over the scene like a button, so it gets a button's
panel and 44 px target: as bare text it was 1.5:1 on a lit hull.

## Input abstraction (the other half of #8)

**Flight input is settled; no change was needed.** Every device produces one
`InputIntent` (`src/core/input/intent.ts`: pitch, yaw, roll, throttle, boost),
filled by `src/render/devices/flightInput.ts` from keyboard, mouse, a standard
gamepad and touch (drag or tilt, `src/core/input/touch.ts`, #76). It switches to
whichever device was touched last and reports it as `InputDevice`
(`mouse | gamepad | touch`), which picks the prompts (`src/ui/hud/controls.ts`,
`replay.ts`, `intro.ts`) and the reticle. Nothing downstream knows which device
is in use.

**Not covered, filed as [#99](https://github.com/baldie/Robotech/issues/99), to
build with the first real menu:** menu intents (confirm / back / up / down /
pause), gamepad focus navigation (today Mute music and Credits are unreachable
from a pad), and one binding table the prompts derive from. Building them before
a menu exists would be building a system nothing can play.

## Assumptions

- The verdict covers the title screen (`?intro=1`) as well as the HUD: #63 asked
  for "the HUD and every later menu", and the title is the first such screen.
- The ui-lab candidates added a throttle *bar*. It is not shipped: #8's task was
  to restyle what exists, and a bar is a new instrument. "Speed" and "m/s"
  became labels; no other markup changed.
- Exact hex values stay tunable: the verdict was on the language, not the
  numbers (#63's own assumption).
- The dev-only tuning panel (`#tuning`) is not player-facing and keeps its old
  colours; it inherits the new type and controls.
