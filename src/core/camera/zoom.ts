/**
 * Third-person camera distance zoom and first-person transition (#3396).
 *
 * Every third-person gameplay mode starts at its default distance (`scale = 1`).
 * Scrolling the mouse wheel adjusts the distance in small increments within a
 * bounded range (`min`..`max`). Scrolling all the way in past `min` switches to
 * first person; scrolling back out returns to the closest third-person distance
 * (`min`) and then continues outward up to `max`.
 *
 * Trackpads send many tiny pixel deltas rather than discrete wheel clicks:
 * `pos` tracks the continuous zoom coordinate down to `min - step`, with
 * hysteresis across `[min - step, min]` so a single mouse click enters or exits
 * first person cleanly while small trackpad movements never flicker across the
 * boundary.
 *
 * Engine-free. The range and increment are taste guesses (pacing, Taste.md).
 */

import { approach } from '../math';

export const CAMERA_ZOOM = {
	/** Default third-person distance multiplier. */
	default: 1,
	/** Closest third-person distance multiplier (half of default). */
	min: 0.5,
	/** Farthest third-person distance multiplier (1.5x default). */
	max: 1.5,
	/** Change per mouse-wheel notch (10% of default distance). */
	step: 0.1,
	/**
	 * Time constant (seconds) for camera zoom changes to glide (#4584):
	 * settles ~91% in a sixth of a second (~3 tau ≈ 0.21 s). Taste guess (pacing, Taste.md).
	 */
	easeSeconds: 0.07
} as const;

/** Plain view zoom consumed by camera and aim helpers. */
export interface CameraZoom {
	/** Third-person distance scale relative to each mode's default (`min`..`max`). */
	readonly scale: number;
	/** True when scrolled all the way in to first person. */
	readonly firstPerson: boolean;
	/**
	 * Continuous blend into first person (`0` third-person .. `1` first-person, #4584).
	 * Absent means `firstPerson ? 1 : 0` (immediate, for sim aim rays and tests).
	 */
	readonly fp?: number;
}

/** Eased view zoom kept by the render loop between frames (#4584). */
export interface EasedCameraZoom extends CameraZoom {
	readonly fp: number;
}

/** Full wheel-accumulator state kept by the input layer. */
export interface CameraZoomState extends CameraZoom {
	/** Continuous position in `[min - step, max]` for trackpad & mouse-wheel stepping. */
	readonly pos: number;
}

const EPS = 1e-6;
const FP_POS = CAMERA_ZOOM.min - CAMERA_ZOOM.step;

/** Clean binary floating-point noise (e.g. `1 - 5 * 0.1` -> `0.5`). */
const clean = (v: number): number => Math.round(v * 1e6) / 1e6;

export function defaultCameraZoom(): CameraZoomState {
	return { pos: CAMERA_ZOOM.default, scale: CAMERA_ZOOM.default, firstPerson: false };
}

/**
 * Advances `state` by `notches` wheel clicks: positive scrolls in (closer, then
 * first person), negative scrolls out (from first person back to `min`, then
 * farther out to `max`).
 */
export function stepCameraZoom(state: CameraZoomState, notches: number): CameraZoomState {
	if (notches === 0 || !Number.isFinite(notches)) return state;
	const raw = clean(state.pos - notches * CAMERA_ZOOM.step);
	const pos = Math.max(FP_POS, Math.min(CAMERA_ZOOM.max, raw));
	let firstPerson = state.firstPerson;
	if (!firstPerson && pos <= FP_POS + EPS) firstPerson = true;
	else if (firstPerson && pos >= CAMERA_ZOOM.min - EPS) firstPerson = false;
	const scale = firstPerson
		? CAMERA_ZOOM.min
		: Math.max(CAMERA_ZOOM.min, Math.min(CAMERA_ZOOM.max, pos));
	if (pos === state.pos && scale === state.scale && firstPerson === state.firstPerson) return state;
	return { pos, scale, firstPerson };
}

/** Continuous first-person blend (`0`..`1`) of `zoom`. */
export function fpOf(zoom: CameraZoom | null | undefined): number {
	return zoom ? (zoom.fp ?? (zoom.firstPerson ? 1 : 0)) : 0;
}

/** Immediate drawn zoom for cuts (boot, reset, arrival under black). */
export function drawnCameraZoom(target: CameraZoom | null | undefined): EasedCameraZoom {
	if (!target) return { scale: CAMERA_ZOOM.default, firstPerson: false, fp: 0 };
	const fp = fpOf(target);
	return { scale: target.scale, firstPerson: fp >= 0.5, fp };
}

const SETTLE_EPS = 1e-4;

/**
 * Eases the drawn camera zoom toward `target` over `dtMs` (#4584), framerate-
 * independently, so wheel clicks, first-person switches, autopilot handoffs
 * and city arrival handovers glide smoothly instead of jumping in one frame.
 */
export function easeCameraZoom(
	current: EasedCameraZoom | null,
	target: CameraZoom | null | undefined,
	dtMs: number,
	easeSeconds = CAMERA_ZOOM.easeSeconds
): EasedCameraZoom {
	const want = drawnCameraZoom(target);
	if (!current) return want;
	if (dtMs <= 0) return current;
	const rawFp = approach(current.fp, want.fp, dtMs, easeSeconds);
	const fp = Math.abs(want.fp - rawFp) < SETTLE_EPS ? want.fp : rawFp;
	// Entering first person, keep the current third-person scale until fully inside
	// (where `scale` is unused), so `scale` and `fp` never compound into a double-speed pull.
	const scale =
		want.fp >= 1
			? fp >= 1
				? want.scale
				: current.scale
			: (() => {
					const raw = approach(current.scale, want.scale, dtMs, easeSeconds);
					return Math.abs(want.scale - raw) < SETTLE_EPS ? want.scale : raw;
				})();
	const firstPerson = fp >= 0.5;
	if (scale === current.scale && fp === current.fp && firstPerson === current.firstPerson)
		return current;
	return { scale, firstPerson, fp };
}

/** Whether `zoom` sits at the untouched default third-person view. */
export function isDefaultCameraZoom(zoom: CameraZoom | null | undefined): boolean {
	return (
		!zoom ||
		(fpOf(zoom) <= EPS && !zoom.firstPerson && Math.abs(zoom.scale - CAMERA_ZOOM.default) <= EPS)
	);
}
