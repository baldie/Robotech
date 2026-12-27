/**
 * The suit's radar button (#1158). David, 2026-12-12: "when on foot, the
 * player's left click action, the mini-radar should grow and expand to 3x its
 * size. the player's animation should show them pressing a button on their
 * suit like this image. use the downloads\suit_button.wav as the sound effect".
 *
 * On foot, the use press (the mouse's left button, but on Earth, where it fires;
 * its right button everywhere, #3376; Q, the pad's right trigger, a finger on
 * the radar, #1477) presses the button on the left forearm's cuff: the
 * radar (core/onfoot/radar, ui/hud/radar) grows to `RADAR_ZOOM.scale` times
 * its size. A lift's floor button under the reticle (#577) still takes the
 * press first.
 *
 * Held, not toggled (#1236). David, 2026-12-13: "I want the radar to keep the
 * current scale of icons, while increasing the range and size of the area
 * being scanned ... the player can only slowly walk and turn (no jumping, no
 * running, no crouching). they are holding the button the entire time the
 * radar is enlarged". So the radar is enlarged from the press until the
 * button is let go, and while it is the pilot walks at `SCOPE_WALK` (./pilot
 * stepPilot): slow, turning slowly, never jumping, running or crouching. On a
 * phone (#1477, reversing #1236's touch hold on David's word) the button is a
 * finger on the radar itself (core/input/foot `onRadar`), held until it lifts;
 * the look half is the camera only, and a tap there is still the use press.
 *
 * The state is the pilot's (#813): `stepSuitRadar` runs inside the fixed step
 * (./pilot stepPilot, ridePilot) and finds the press edge from the input
 * record, the button held this step against last step's. The radar's size,
 * the pose (pilotRig SUIT_PRESS) and the sound only read it: `presses` counts
 * up on each press and `sinceMs` is the game time since the last one.
 *
 * The press holds while the button does (#1304). David, 2026-12-13: "when the
 * player is holding down the button to expand the radar, the pilot model
 * should still show them pressing the button on their suit. only when the
 * player lets go should the model return to its normal pose". So `sinceMs`
 * stops at `SUIT_PRESS.holdMs` while the radar is on and runs on to `restMs`
 * from the step it is let go: the hand eases back with the press's own
 * release beat. `presses` still counts only press edges, so the sound plays
 * once per press, never again while held.
 *
 * Standard; `?radarzoom=off` is the kill switch. A `view` switch: it changes
 * only what the press shows, never the rules.
 *
 * Taste calls (ui, guesses not yet seen by David): the radar eases in and
 * out over `easeMs`; the hand comes to the cuff in `SUIT_PRESS.reachMs`.
 * Pacing guesses (#1236): `SCOPE_WALK`'s speed and turn rate.
 */
import { clamp, smoothstep } from '../math';

export interface SuitRadar {
	/** The radar enlarged: from a press of the button (not one a lift took) until it is let go (#1236). */
	readonly on: boolean;
	/** The button held last step: the press edge is held now and not then. */
	readonly held: boolean;
	/** Presses so far: a view plays the sound when it goes up. */
	readonly presses: number;
	/**
	 * Game time (ms) since the last press, held at `SUIT_PRESS.holdMs` while the
	 * button is held (#1304: the hand stays on the cuff) and at
	 * `SUIT_PRESS.restMs` once the hand is back.
	 */
	readonly sinceMs: number;
}

/**
 * The press's beats (ms after it): the right hand reaches the cuff over
 * `reachMs` and stays on it until `holdMs`, then goes back by `restMs`. A
 * pacing guess (Taste.md): quick enough that the radar answers the click.
 */
export const SUIT_PRESS = { reachMs: 140, holdMs: 420, restMs: 720 } as const;

/**
 * The radar enlarged (#1158): `scale` times, eased over `easeMs`, never past
 * what fits (`radarFit`). The marks keep their size and the scope reaches
 * further (#1236): the same metres to a pixel, `scale` times the range.
 */
export const RADAR_ZOOM = { scale: 3, easeMs: 220 } as const;

/**
 * The pilot while the button is held (#1236, ./pilot stepPilot): a slow walk
 * (m/s, under the 2.2 m/s crouch walk and the 5.2 m/s jog), the look turned no
 * faster than `turnRate` (rad/s, either way and up or down), and no sprint,
 * jump or crouch. A pacing guess (Taste.md): a careful walk with an eye on the
 * wrist. Not under 1.5 m/s: Quake's ground friction (pilot PILOT.stopSpeed)
 * takes more off a slower wished speed each step than the push gives it, and
 * the pilot would barely creep.
 */
export const SCOPE_WALK = { speed: 1.8, turnRate: 1.6 } as const;

/** The pilot's radar is enlarged this step (#1236): the button held since a press of it. */
export const scoping = (s: SuitRadar | undefined): boolean => !!s?.on;

/**
 * The suit radar a step on. `held` is the button held this step (the input
 * record's, latched so a click between steps still counts); `taken` says the
 * press went to something else this step (a lift's button, #577). Absent until
 * the button is first held, so a pilot who never presses it keeps its record
 * as it was.
 */
export function stepSuitRadar(
	s: SuitRadar | undefined,
	held: boolean,
	taken: boolean,
	dtMs: number
): SuitRadar | undefined {
	if (!s && !held) return s;
	const was = s ?? { on: false, held: false, presses: 0, sinceMs: SUIT_PRESS.restMs };
	const pressed = held && !was.held && !taken;
	if (pressed) return { on: true, held, presses: was.presses + 1, sinceMs: 0 };
	// Held (#1236): on while the press is held, off the step it is let go.
	const on = held && was.on;
	// The hand stays on the cuff while it is held (#1304): the press's clock
	// stops at `holdMs`, and goes on to `restMs` (the release beat) once let go.
	// A tap shorter than `holdMs` plays the whole press as before.
	const most = on ? Math.max(was.sinceMs, SUIT_PRESS.holdMs) : SUIT_PRESS.restMs;
	const sinceMs = Math.min(most, was.sinceMs + Math.max(0, dtMs));
	if (sinceMs === was.sinceMs && held === was.held && on === was.on) return was;
	return { ...was, on, held, sinceMs };
}

/** 0 .. 1 into the press's pose (pilotRig SUIT_PRESS), `sinceMs` after the press: in, held, out. */
export function suitPressAt(sinceMs: number): number {
	const t = Math.max(0, sinceMs);
	const p = SUIT_PRESS;
	if (t >= p.restMs) return 0;
	if (t <= p.reachMs) return smoothstep(0, p.reachMs, t);
	if (t <= p.holdMs) return 1;
	return 1 - smoothstep(p.holdMs, p.restMs, t);
}

/** The pose's weight for a pilot's suit radar: none without one. */
export function suitPressOf(s: SuitRadar | undefined): number {
	return s ? suitPressAt(s.sinceMs) : 0;
}

/** The radar's size a frame on, 0 small .. 1 enlarged, eased linearly over `RADAR_ZOOM.easeMs`. */
export function easeRadarZoom(k: number, on: boolean, dtMs: number): number {
	const step = Math.max(0, dtMs) / RADAR_ZOOM.easeMs;
	return clamp(k + (on ? step : -step), 0, 1);
}

/** The scale drawn at `k` (0 .. 1), smoothed, up to `most` (`radarFit`). */
export function radarScale(k: number, most: number): number {
	return 1 + (Math.max(1, most) - 1) * smoothstep(0, 1, clamp(k, 0, 1));
}

/** A screen rectangle (CSS px). */
export interface Rect {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/**
 * The largest scale, up to `RADAR_ZOOM.scale`, that the radar (`at`, its
 * small rectangle, grown from its top left corner) can take and stay `gap`
 * inside the screen (`width` by `height`) and clear of every control in
 * `keep` (the thumb buttons, the instruments, the menu): on a phone, either
 * way up, it stops short of them rather than cover one.
 */
export function radarFit(
	at: Rect,
	keep: readonly Rect[],
	width: number,
	height: number,
	gap = 8
): number {
	const size = Math.max(1, at.right - at.left);
	const tall = Math.max(1, at.bottom - at.top);
	let most = Math.min(
		RADAR_ZOOM.scale,
		(width - gap - at.left) / size,
		(height - gap - at.top) / tall
	);
	// Each control the grown radar would reach stops it short of that control, on
	// whichever side of it lets it grow the most.
	for (const r of keep) {
		if (r.right <= r.left || r.bottom <= r.top) continue;
		const right = at.left + size * most;
		const bottom = at.top + tall * most;
		if (r.left >= right + gap || r.top >= bottom + gap) continue;
		if (r.right <= at.left || r.bottom <= at.top) continue;
		const across = r.left > at.left ? (r.left - gap - at.left) / size : 1;
		const down = r.top > at.top ? (r.top - gap - at.top) / tall : 1;
		most = Math.min(most, Math.max(across, down));
	}
	return Math.max(1, most);
}

/** The press grows the radar (#1158); `?radarzoom=off` is the kill switch. */
export function pickRadarZoom(search: string): boolean {
	const raw = new URLSearchParams(search).get('radarzoom')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
