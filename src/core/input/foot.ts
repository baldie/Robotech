/**
 * On-foot controls (#222), engine-free: what the devices' raw travel means as
 * the pilot's stick and look. The DOM wiring is render/devices/flightInput.
 *
 * - Keyboard and mouse: W/S/A/D run, ← → turn, Shift sprints. The mouse looks
 *   as a shooter's does (David, 2026-12-09, #397): a click on the canvas locks
 *   the pointer and its travel turns and tilts the look (`lookSensitivity`).
 *   Esc, the menu or getting back in lets it go. `?mouseaim=off` (debug) is
 *   #360's no-mouse look. In the machine the mouse never turns anything.
 * - Pad: the left stick runs, the right stick looks, A sprints.
 * - Touch, with nothing drawn (Decisions/0012's spirit): a thumb landing on the
 *   left half is an invisible stick from where it landed, pushed past its gate
 *   it sprints; a thumb on the right half drags the look and does nothing
 *   else (#1477) but a still tap's use press. A finger on the radar holds the
 *   radar enlarged (`onRadar`).
 *
 * Every number here is a taste guess (pacing, ship-and-log).
 */
import { clamp } from '../math';
import type { InputDevice } from './intent';
import type { FootIntent } from '../onfoot/pilot';

export type { FootIntent };

export const FOOT_INPUT = {
	/** Radians of look per pixel of a thumb's drag. */
	thumb: 0.006,
	/** Radians of look per pixel of a locked mouse's travel: about 0.13 degrees, a shooter's middle. */
	lookSensitivity: 0.0022,
	/** Radians a second at full stick or an arrow held. */
	stickRate: 3,
	/** The move thumb's full deflection, as a fraction of the screen's short side. */
	thumbFraction: 0.12,
	/** Thumb travel, in full deflections, past which it sprints. */
	sprintGate: 1.6,
	/** Fraction of full deflection that reads as centred. */
	deadzone: 0.12
} as const;

/** The move thumb's offset from where it landed (px, screen y down) as a stick. */
export function footStick(dx: number, dy: number, radius: number) {
	const r = Math.hypot(dx, dy) / radius;
	if (r <= FOOT_INPUT.deadzone) return { forward: 0, right: 0, sprint: false };
	const k = Math.min(1, (r - FOOT_INPUT.deadzone) / (1 - FOOT_INPUT.deadzone)) / r / radius;
	return {
		forward: clamp(-dy * k, -1, 1),
		right: clamp(dx * k, -1, 1),
		sprint: r >= FOOT_INPUT.sprintGate
	};
}

export interface LookTravel {
	/** Pixels the look thumb dragged (y down). */
	readonly thumb: { readonly x: number; readonly y: number };
	/** The right stick, -1..1 (y down). */
	readonly stick: { readonly x: number; readonly y: number };
	/** The arrows: x right, y up. */
	readonly keys: { readonly x: number; readonly y: number };
	/** Pixels a locked mouse travelled (y down, #397); absent for none. */
	readonly mouse?: { readonly x: number; readonly y: number };
}

/** The look's turn (right positive) and tilt (up positive) for one step. */
export function footLook(t: LookTravel, dtMs: number): { turn: number; tilt: number } {
	const rate = (FOOT_INPUT.stickRate * dtMs) / 1000;
	const mx = t.mouse?.x ?? 0;
	const my = t.mouse?.y ?? 0;
	return {
		turn:
			t.thumb.x * FOOT_INPUT.thumb +
			mx * FOOT_INPUT.lookSensitivity +
			(t.stick.x + t.keys.x) * rate,
		tilt:
			-t.thumb.y * FOOT_INPUT.thumb -
			my * FOOT_INPUT.lookSensitivity +
			(-t.stick.y + t.keys.y) * rate
	};
}

/**
 * The pointer lock for the mouse's look on foot (#397), as the pilot gets out
 * or back in: ask for it on getting out (the press is the gesture a browser
 * wants; a click on the canvas asks again if it refused), let it go on getting
 * back in. Never in the machine, never with `?mouseaim=off`, and never on
 * touch (#1474): the lock is the mouse's, and while a phone holds it Chromium
 * reports every finger at (0, 0) and refuses the buttons' pointer capture, so
 * no drag moves the pilot or steers a car and the Use's Get in throws.
 */
export function lockOnFoot(
	wasOnFoot: boolean,
	onFoot: boolean,
	enabled: boolean,
	pointer: 'mouse' | 'touch' = 'mouse'
): 'request' | 'release' | null {
	if (wasOnFoot === onFoot) return null;
	if (!onFoot) return 'release';
	return enabled && pointer === 'mouse' ? 'request' : null;
}

/**
 * A finger down while the canvas holds the mouse's lock (#1474): let it go,
 * so this touch and the next read where they land.
 */
export function unlockOnTouch(pointerType: string, locked: boolean): boolean {
	return pointerType === 'touch' && locked;
}

/** A click on the canvas asks for the lock only on foot, with the look on, and not already locked. */
export function lockOnClick(onFoot: boolean, enabled: boolean, locked: boolean): boolean {
	return onFoot && enabled && !locked;
}

/**
 * Returning from a menu or chat (#4585): ask for the pointer lock back only on
 * foot (incl. car, Cyclone and armour), with mouse look on, on mouse (never
 * touch, #1474), and not already locked. Never in Fighter, Guardian or Battloid.
 */
export function lockOnResume(
	onFoot: boolean,
	enabled: boolean,
	pointer: 'mouse' | 'touch' = 'mouse',
	locked = false
): boolean {
	return onFoot && enabled && pointer === 'mouse' && !locked;
}

/**
 * Whether "Click to look" should show (#4585): on foot with mouse look on,
 * using mouse (never touch or an active gamepad), pointer unlocked, and in
 * live play (no menu, overlay, cutscene or run-over screen).
 */
export function showLookPrompt(state: {
	readonly onFoot: boolean;
	readonly enabled: boolean;
	readonly device: InputDevice;
	readonly locked: boolean;
	readonly live: boolean;
}): boolean {
	return state.onFoot && state.enabled && state.device === 'mouse' && !state.locked && state.live;
}

/**
 * Whether losing pointer lock without the game asking should open the pause
 * menu (#4585): in single player, on foot with mouse look on, on mouse and in
 * live play. In a shared world it opens nothing (the screen shows only "Click
 * to look").
 */
export function openMenuOnLookLost(state: {
	readonly onFoot: boolean;
	readonly enabled: boolean;
	readonly pointer: 'mouse' | 'touch';
	readonly shared: boolean;
	readonly live: boolean;
}): boolean {
	return state.onFoot && state.enabled && state.pointer === 'mouse' && !state.shared && state.live;
}

/** A touch on foot shorter and stiller than this is a tap (#577): a use press, not a look. */
export const TAP = { ms: 250, px: 12 } as const;

/**
 * The radar's touch target (#1477). David, 2026-12-14: "For touch screen
 * controls, expand the radar while touching it. The right side of the screen
 * should be for camera controlling". A finger landing on the radar's circle
 * (ui/hud/radar, `#radar`) holds the suit's radar button (core/onfoot/suitRadar)
 * until it lifts, the press the keys and the pad hold; the look half only
 * looks, and a tap there is still the use press (#577). `minPx` is the least
 * the target spans, however small the radar is drawn (WCAG's 44 px).
 */
export const RADAR_TOUCH = { minPx: 44 } as const;

/** Did a finger land at (x, y) on the radar's circle, drawn in `box` (null: not shown)? */
export function onRadar(
	x: number,
	y: number,
	box: {
		readonly left: number;
		readonly top: number;
		readonly width: number;
		readonly height: number;
	} | null
): boolean {
	if (!box || box.width <= 0 || box.height <= 0) return false;
	const r = Math.max(RADAR_TOUCH.minPx, Math.min(box.width, box.height)) / 2;
	return Math.hypot(x - (box.left + box.width / 2), y - (box.top + box.height / 2)) <= r;
}

/** Was the finger that landed at (x0, y0) at `t0` and is now at (x, y) a tap, let go at `now`? */
export function isTap(
	f: {
		readonly x0: number;
		readonly y0: number;
		readonly x: number;
		readonly y: number;
		readonly t0: number;
	},
	now: number
): boolean {
	return now - f.t0 <= TAP.ms && Math.hypot(f.x - f.x0, f.y - f.y0) <= TAP.px;
}
