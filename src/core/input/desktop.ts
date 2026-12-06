/**
 * Desktop flight mapping (#123, David 2026-12-06): the mouse wheel sets the
 * throttle and the mouse turns. W noses down and S noses up, flight-stick style
 * (#128, David 2026-12-06, reversing #123's W-up).
 */

/** Throttle change per mouse-wheel click. */
export const WHEEL_STEP = 0.05;
/** Pixels Chromium reports for one wheel click: the unit a notch is measured in. */
const PIXELS_PER_NOTCH = 100;
/** Firefox reports lines, three per click. */
const PIXELS_PER_LINE = PIXELS_PER_NOTCH / 3;
/** A "page" of scroll, rare but possible. Capped below in any case. */
const PIXELS_PER_PAGE = 800;
/** No single event moves the throttle more than this many notches. */
const MAX_NOTCHES_PER_EVENT = 3;

/**
 * W/S (and the arrows) to a pitch command, where +1 is nose up. Forward (W, Up)
 * pushes the stick: nose down. `invert` swaps them, so W noses up.
 */
export function keyPitch(forward: boolean, back: boolean, invert: boolean): number {
	const pitch = Number(back) - Number(forward);
	return invert ? -pitch : pitch;
}

/** `?pitch=invert` makes W nose up, the way #123 first shipped it. */
export function pitchInvert(search: string): boolean {
	return new URLSearchParams(search).get('pitch') === 'invert';
}

/**
 * `?wheel=invert` for natural scrolling (macOS, Windows precision touchpads),
 * where pushing the fingers up reports a downward scroll.
 */
export function wheelInvert(search: string): boolean {
	return new URLSearchParams(search).get('wheel') === 'invert';
}

export interface WheelReading {
	deltaX: number;
	deltaY: number;
	/** 0 pixels, 1 lines, 2 pages (WheelEvent.DOM_DELTA_*). */
	deltaMode: number;
	shiftKey: boolean;
	ctrlKey: boolean;
}

/**
 * The throttle change for one wheel event: scrolling forward (up) opens it.
 * Pixel deltas are taken continuously, so a trackpad's many small events add
 * up to the same travel a mouse's few big ones do.
 */
export function wheelThrottle(event: WheelReading, invert = false): number {
	// A trackpad pinch arrives as ctrl + wheel: not a throttle gesture.
	if (event.ctrlKey) return 0;
	// deltaMode first: Firefox reports lines only to a reader that asks for the
	// mode before the deltas, and pixels otherwise.
	const mode = event.deltaMode;
	// Some browsers turn Shift + wheel (Shift is boost) into a sideways scroll.
	const delta = event.deltaY !== 0 ? event.deltaY : event.shiftKey ? event.deltaX : 0;
	if (delta === 0) return 0;
	const scale = mode === 1 ? PIXELS_PER_LINE : mode === 2 ? PIXELS_PER_PAGE : 1;
	const notches = ((invert ? delta : -delta) * scale) / PIXELS_PER_NOTCH;
	const capped = Math.max(-MAX_NOTCHES_PER_EVENT, Math.min(MAX_NOTCHES_PER_EVENT, notches));
	return capped * WHEEL_STEP;
}
