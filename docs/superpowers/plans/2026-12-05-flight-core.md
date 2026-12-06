# Flight core implementation plan

> For agentic workers: use superpowers:executing-plans or superpowers:subagent-driven-development to implement the checkboxes in order.

**Goal:** Open a preview and fly a Veritech-sized proxy past a carrier-sized landmark. David can roll inverted, turn back for another pass, and adjust the handling while airborne.

**Architecture:** The fixed-step loop owns simulation time. A device adapter supplies a normalized intent, a pure flight model produces the next pose, and Babylon renders an interpolated pose. The DOM owns player controls and the tuning panel.

**Stack:** Node 22, TypeScript, Vitest, Babylon.js, Vite and Vercel branch previews. Read [the thin-slice design](../specs/2026-12-04-thin-slice-design.md), [the core boundary](../../../Decisions/0002-engine-free-core.md) and [the current entry point](../../../src/main.ts).

## Global constraints

Use the first playable checkpoint in the design. Build with procedural geometry so the asset comparison can finish independently. The seven-beat sequence, polished materials, deck, hull collision and enemy pursuit belong to later work. Preserve Battle Stations and its keyboard-accessible mute control. A cold-cache desktop player should be able to fly within five seconds; the full slice targets under 10 MB initial download, under 150k visible triangles and 60 fps on a mid-range laptop. Measure the preview with the selected music format included. Offer the desktop-controls notice on touch-only devices.

## Review focus

1. Full rolls and vertical loops must preserve the pilot's local axes and the camera's sense of up.
2. A suspended tab or disconnected controller must release held input.
3. A 144 Hz display must show motion between simulation steps.
4. Keyboard interaction with music and tuning controls must never steer the craft.
5. Reset must restore the craft and camera together, including after flying far from the landmark.

## 1. Fly forward through the existing game entry point

**Files:** Create `src/core/flight/model.ts`, `arcade.ts` and `arcade.test.ts` beside it, plus `src/core/input/intent.ts`. Modify `src/main.ts` and `src/render/scene.ts`.

- [ ] Define engine-free Vec3 and unit quaternion types, FlightState (position in metres, orientation and forward speed in m/s), and InputIntent (signed pitch, yaw and roll in [-1,1], throttle in [0,1], boolean boost). Define FlightModel as `(state: FlightState, intent: InputIntent, dtMs: number) => FlightState`. Supply live constants through a factory. Use local +Z forward, +Y up and +X right; positive intent means nose up, nose right and right wing down respectively.
- [ ] Run `npm test -- src/core/flight/arcade.test.ts` against tests for straight flight, speed bounds, boost release, right turn after rolling inverted, and unit quaternion length after repeated loops. Check a known case: constant 100 m/s for 60 fixed steps travels 100 m. Verify the tests fail before implementation and pass after it.
- [ ] Implement body-local rotation increments and normalize the orientation. Move along the updated nose; approach the requested speed with time-based damping. Starting values for playtesting: 40–200 m/s cruise range, boost to 320 m/s, 90/75/180 degrees per second pitch/yaw/roll, 0.2 s speed response time. Treat these as editable starting values.
- [ ] Replace the spinning block and orbit controls with a nose-marked, asymmetric fighter proxy and a 1,210 m landmark with repeated hull markings that reveal motion. Spawn alongside it, heading parallel to its long axis with clearance. In main, retain previous/current state and call the model once per existing STEP_MS; for this first check use half throttle. Render from behind the craft. Verify forward motion at the game URL and commit the working path.

## 2. Give the player control

**Files:** Create `src/render/devices/flightInput.ts` and `flightInput.test.ts`; wire main, index.html and src/style.css.

- [ ] Implement `createFlightInput(canvas)` returning pollFrame(), sampleStep(dtMs): InputIntent, clear() and dispose(). Poll standard gamepads once per animation frame in pollFrame(); sampleStep advances retained throttle and returns the intent for one simulation step. Hold the resulting rate commands across that frame's fixed steps. Use the pad that last supplied deliberate input, ignore stick drift inside a rescaled 0.15 dead zone, and fall back immediately after disconnection. Test neutral, extremes, dead-zone edge, unplug while boosting and both devices connected.
- [ ] First desktop mapping: the visible reticle follows the mouse. Its offset from canvas center sets the turn rate, reaching maximum near the edge. Holding the mouse still off center sustains the turn (David, 2026-12-05). Centering the reticle stops mouse-driven turning; leaving the canvas recenters it. Arrow keys provide pitch/yaw, Q/E roll, W/S change retained throttle by half its range per second, Shift boosts. On standard pads use left stick for pitch/yaw, bumpers for roll, triggers to decrease/increase throttle and A for boost. Integrate throttle from elapsed simulation time exactly once per step. Show the active mapping and throttle in a compact DOM HUD. Test one mouse move to the right followed by several fixed steps without further mouse events: yaw intent stays positive and constant until the reticle returns to center, then becomes zero.
- [ ] Scope shortcuts to the flight surface. Clear transient commands on blur, visibility loss, or focus moving to controls; discard accumulated time on resume. Retain the chosen throttle setting. Check held roll then Alt-Tab, click mute while turning, operate a slider with arrow keys, and re-enter flight. Gamepad polling and the audio startup retry must coexist. Run adapter tests with the npm test launcher and commit.

## 3. Make the chase camera readable through a full roll

**Files:** Create `src/core/camera/chase.ts` and `chase.test.ts`; update main and scene.

- [ ] Implement `interpolatePose(previous, current, alpha)` with position lerp and shortest-arc quaternion slerp; alpha is accumulator.carry / STEP_MS. Feed the interpolated pose to both mesh and camera. Test alpha 0 and 0.5, equivalent q and -q, and successive frames with zero simulation steps.
- [ ] Place the chase target 32 m behind and 8 m above in craft space, looking 20 m ahead. Smooth camera offset with a frame-time-based response starting at 0.12 s and derive camera up from the craft. Test an inverted pose, a vertical nose and equivalent elapsed time at different render rates. Fly a full roll and a vertical loop; check for horizon flips or discontinuities. Commit after the targeted tests pass.

## 4. Tune while airborne and deliver the preview

**Files:** Create `src/ui/tuning/flightPanel.ts`; update main, index.html and src/style.css. Use the existing branch preview instructions in [deploy.md](../../deploy.md).

- [ ] Bind labelled sliders with units for turn rates, cruise/boost speed, speed response and camera lag. Clamp settings to valid ranges and keep maximum cruise at or above minimum. Expose the panel in local development and an explicitly enabled review build (Vite build flag); default production build excludes its module via a compile-time guarded dynamic import. Open/close the panel without reloading. Add a reset-flight action that resets both poses, camera, accumulator and input while preserving tuning. Verify the next frame starts at the landmark without a camera sweep.
- [ ] Run `npm run ci`. Build and serve both review and default production configurations; check panel availability, reset, music controls, narrow viewport and keyboard focus. Exercise a real gamepad if available and distinguish physical testing from synthetic adapter coverage. Record device, frame rate, cold-cache transfer and time to first controllable frame. Report any missed target with its measured conditions.
- [ ] Publish a branch preview and smoke-test the actual URL from a fresh browser. Supply two selectable handling presets on the review panel using the same scene and starting pose: the baseline above and a tighter camera (0.05 s response). Display the values and allow reset so David can repeat a pass in seconds. Ask which view keeps the fighter readable in a bank and whether turning responds as soon as he expects. Record his felt verdict before staging the seven beats.
