/**
 * On-foot controls (#222), engine-free: what the devices' raw travel means as
 * the pilot's stick and look. The DOM wiring is render/devices/flightInput.
 *
 * - Keyboard and mouse: W/S/A/D run, the mouse looks (its travel, the page's
 *   pointer locked after a click), the arrows look too, Shift sprints.
 * - Pad: the left stick runs, the right stick looks, A sprints.
 * - Touch, with nothing drawn (Decisions/0012's spirit): a thumb landing on the
 *   left half is an invisible stick from where it landed, pushed past its gate
 *   it sprints; a thumb on the right half drags the look.
 *
 * Every number here is a taste guess (pacing, ship-and-log).
 */
import { clamp } from '../math';
import type { FootIntent } from '../onfoot/pilot';

export type { FootIntent };

export const FOOT_INPUT = {
	/** Radians of look per pixel of mouse travel. */
	mouse: 0.0024,
	/** Radians of look per pixel of a thumb's drag. */
	thumb: 0.006,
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
	/** Pixels the mouse travelled (y down). */
	readonly mouse: { readonly x: number; readonly y: number };
	/** Pixels the look thumb dragged (y down). */
	readonly thumb: { readonly x: number; readonly y: number };
	/** The right stick, -1..1 (y down). */
	readonly stick: { readonly x: number; readonly y: number };
	/** The arrows: x right, y up. */
	readonly keys: { readonly x: number; readonly y: number };
}

/** The look's turn (right positive) and tilt (up positive) for one step. */
export function footLook(t: LookTravel, dtMs: number): { turn: number; tilt: number } {
	const rate = (FOOT_INPUT.stickRate * dtMs) / 1000;
	return {
		turn:
			t.mouse.x * FOOT_INPUT.mouse + t.thumb.x * FOOT_INPUT.thumb + (t.stick.x + t.keys.x) * rate,
		tilt:
			-t.mouse.y * FOOT_INPUT.mouse - t.thumb.y * FOOT_INPUT.thumb + (-t.stick.y + t.keys.y) * rate
	};
}
