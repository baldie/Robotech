/**
 * The suit's radar button (#1158). David, 2026-12-12: "when on foot, the
 * player's left click action, the mini-radar should grow and expand to 3x its
 * size. the player's animation should show them pressing a button on their
 * suit like this image. use the downloads\suit_button.wav as the sound effect".
 *
 * On foot, the use press (the mouse's left button, Q, the pad's right trigger,
 * a tap on the look half) presses the button on the left forearm's cuff: the
 * radar (core/onfoot/radar, ui/hud/radar) grows to `RADAR_ZOOM.scale` times
 * its size, and the next press brings it back. A lift's floor button under the
 * reticle (#577) still takes the press first.
 *
 * The state is the pilot's (#813): `stepSuitRadar` runs inside the fixed step
 * (./pilot stepPilot, ridePilot) and finds the press edge from the input
 * record, the button held this step against last step's. The radar's size,
 * the pose (pilotRig SUIT_PRESS) and the sound only read it: `presses` counts
 * up on each press and `sinceMs` is the game time since the last one.
 *
 * Standard; `?radarzoom=off` is the kill switch. A `view` switch: it changes
 * only what the press shows, never the rules.
 *
 * Taste calls (ui, guesses not yet seen by David): a press toggles rather than
 * holds, as a click is too short to read a scope by; the radar eases in and
 * out over `easeMs`; the hand comes to the cuff in `SUIT_PRESS.reachMs`.
 */
import { clamp, smoothstep } from '../math';

export interface SuitRadar {
	/** The radar enlarged: toggled by each press. */
	readonly on: boolean;
	/** The button held last step: the press edge is held now and not then. */
	readonly held: boolean;
	/** Presses so far: a view plays the sound when it goes up. */
	readonly presses: number;
	/** Game time (ms) since the last press, held at `SUIT_PRESS.restMs` once the hand is back. */
	readonly sinceMs: number;
}

/**
 * The press's beats (ms after it): the right hand reaches the cuff over
 * `reachMs` and stays on it until `holdMs`, then goes back by `restMs`. A
 * pacing guess (Taste.md): quick enough that the radar answers the click.
 */
export const SUIT_PRESS = { reachMs: 140, holdMs: 420, restMs: 720 } as const;

/** The radar enlarged (#1158): `scale` times, eased over `easeMs`, never past what fits (`radarFit`). */
export const RADAR_ZOOM = { scale: 3, easeMs: 220 } as const;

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
	if (pressed) return { on: !was.on, held, presses: was.presses + 1, sinceMs: 0 };
	const sinceMs = Math.min(SUIT_PRESS.restMs, was.sinceMs + Math.max(0, dtMs));
	if (sinceMs === was.sinceMs && held === was.held) return was;
	return { ...was, held, sinceMs };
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
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
