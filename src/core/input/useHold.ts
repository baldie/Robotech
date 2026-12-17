/**
 * The Use button's hold (#1730, David: "the hold on the button needs to be the
 * normal duration and show progress around the button as usual"): how long a
 * hold of the Use takes once it is past a tap (core/input/tapHold `HOLD_MS`),
 * its ring filling round the chip the whole time. One value for every Use
 * hold: the repair (core/depot/repair). The hangar's lift left it for `HOLDS.press` (#1842).
 * A pacing guess, not yet seen by David (Taste.md).
 */
export const USE_HOLD_MS = 5000;
