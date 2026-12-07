# 0012 — Touch flight: drag steers, no on-screen UI

**Date:** 2026-12-06
**Status:** Decided by David, B, on [#83](https://github.com/baldie/Robotech/issues/83). Built in [#76](https://github.com/baldie/Robotech/issues/76), PR #82.
**Amended:** 2026-12-07 by David on [#182](https://github.com/baldie/Robotech/issues/182): on a phone, tilt is now the default. See below.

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

## Amendment, #182: tilt by default on phones and tablets

David asked for tilt to be on by default on mobile. The test is `isPhone`, a
touch-first device (coarse pointer, no hover), so phones **and tablets** (iPad,
Android tablets) get tilt. Everywhere else drag still steers, and the
no-on-screen-controls rule stands. This reverses the default above for
touch-first devices only.

- The launch tap is the gesture that asks iOS for motion, so the prompt comes
  after the friend has already chosen to play rather than as a wall before it.
- Until the first reading arrives (the iOS prompt is open, or the sensor has
  not spoken yet) tilt holds level and one finger boosts, as its hint says.
- Refused permission, or no sensor reading within 1.5 s of motion being
  allowed, falls back to drag; the controls line says `Motion off: drag to steer`.
- Tilt centres on the pose the device is held in when the craft leaves the
  catapult, and again whenever the settings menu resumes.
- The settings menu has a **Tilt to steer** switch on touch screens. A pick is
  stored and beats the device default; `?touch=tilt|drag` forces it for a visit.
- Until the player flips the switch, nothing about tilt is stored and the
  device decides on every visit. Clearing site data returns a player to that
  state: the device decides again, whatever they had picked.
