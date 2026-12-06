# 0012 — Touch flight: drag steers, no on-screen UI

**Date:** 2026-12-06
**Status:** Decided by David, B, on [#83](https://github.com/baldie/Robotech/issues/83). Built in [#76](https://github.com/baldie/Robotech/issues/76), PR #82.

## The call

On a touch screen the fighter is flown with no on-screen controls. **Dragging
steers by default.** Tilt steering stays available behind `?touch=tilt`.

Fingers are assigned roles when they land: the first finger steers and the
second is the throttle lever. A finger keeps its role until it lifts, so lifting
the steering thumb never turns the lever into a stick.

## Why it shapes the project

Controls are a foundation: missions, the intro's launch press and every later
HUD choice assume this scheme. Reversing it is a decision card, not an edit.

## Rejected

- **A, tilt by default.** It needs a motion-permission prompt on iOS, which
  is a wall between a friend and the first seconds of play.
- **C, both, offered on the launch screen.** That adds a choice to the first
  screen.
