/**
 * Rounds and windows (#1391). David, 2026-12-14: "all rounds can now enter the
 * building if the glass is already broken."
 *
 * Before this, every building was a solid box to a round (core/world/occlusion
 * MASKS: "rounds stop on it, and break it as an effect"), broken glass or not.
 * Now a foe's round that meets a building's facade asks which pane it struck
 * (city/glass Panes, the same panes the city draws and breaks):
 * - **intact glass** stops it, as before, and the pane takes the hit: it is
 *   broken from then on (`hit`, which core/run adds to `Run.broken`);
 * - **broken glass** lets it through: it flies on inside, to whatever it was
 *   aimed at or the next thing in its way (`through`);
 * - **wall** (no pane there) stops it, as before.
 *
 * Which panes are broken is the run's (`Run.broken`, stepped on the fixed
 * tick), handed to the foes each step as `Windows`. Only rounds core resolves
 * break a pane in it: the foes' and the player's gun. A slam, a missile or a
 * dumbfire still breaks only the drawn glass, so a round may yet stop on a
 * pane the city shows broken (a follow-up, logged on #1391's PR).
 *
 * Engine-free and deterministic: the panes are found on demand (a coarse grid,
 * then the walls near the hit), nothing rolls.
 */
import type { Panes, Pane } from '../city/glass';
import type { Box } from '../collision/proxy';
import { dot, length, sub, type Vec3 } from '../math';
import { ray, type Occluders, type Use } from '../world/occlusion';

/** The run's windows, as a round reads them: the city's panes, and which of them are broken. */
export interface Windows {
	readonly panes: Panes;
	readonly broken: ReadonlySet<string>;
}

/** Where a round stops, and what glass it met on the way. */
export interface RoundEnd {
	readonly point: Vec3;
	/** Whether it got all the way to where it was aimed, nothing stopping it. */
	readonly reached: boolean;
	/** The intact pane it stopped on: broken by it. Absent: it stopped on something else, or nothing. */
	readonly hit?: string;
	/** The broken panes it flew in through, in order. Absent: none. */
	readonly through?: readonly string[];
}

/** How near a pane's glass (m) a round's stop must be to have struck it: a box's face is the wall's plane. */
const ON_PANE = 0.3;
/** How far past a broken pane (m) the round goes on from: clear of its wall's face. */
const PAST = 0.05;
/** Broken panes one round may fly through: in one window, out another, and in a third. */
const MOST = 3;

/** The pane of glass at `at`, on a wall facing back along `dir`, or null for none there (a wall, a corner). */
export function paneAt(panes: Panes, at: Vec3, dir: Vec3): Pane | null {
	for (const { pane, distance } of panes.near(at, ON_PANE)) {
		if (distance > ON_PANE) break;
		// It faces the round: struck from in front, never the wall round a corner.
		if (pane.out[0] * dir.x + pane.out[1] * dir.z >= 0) continue;
		const along = (at.x - pane.x) * pane.along[0] + (at.z - pane.z) * pane.along[1];
		if (Math.abs(along) > pane.width / 2 + 1e-3) continue;
		if (Math.abs(at.y - pane.y) > pane.height / 2 + 1e-3) continue;
		return pane;
	}
	return null;
}

/**
 * Where a round from `from` aimed at `to` stops (#1391): on the first thing in
 * its way `use` stops on, as core/world/occlusion `ray` has it, except a
 * building's broken pane, which it flies in through. Without `windows`, the
 * first thing in its way, glass or not, as before.
 */
export function roundEnd(
	o: Occluders,
	from: Vec3,
	to: Vec3,
	use: Use,
	windows: Windows | null | undefined,
	bodies: readonly Box[] = []
): RoundEnd {
	let origin = from;
	const through: string[] = [];
	const done = (point: Vec3, hit?: string, reached = false): RoundEnd => ({
		point,
		reached,
		...(hit ? { hit } : {}),
		...(through.length ? { through } : {})
	});
	for (let k = 0; k <= MOST; k++) {
		const got = ray(o, origin, to, use, { bodies });
		if (!got) return done(to, undefined, true);
		// A body, a car, a deck, the hull: it stops there.
		if (!windows || !got.entry || got.entry.building === undefined) return done(got.point);
		const span = sub(to, origin);
		const reach = length(span);
		const dir = { x: span.x / reach, y: span.y / reach, z: span.z / reach };
		const pane = paneAt(windows.panes, got.point, dir);
		if (!pane) return done(got.point);
		if (!windows.broken.has(pane.id)) return done(got.point, pane.id);
		if (k === MOST) return done(got.point);
		// In through the hole: on from just inside, where the building's own box no longer stops it.
		through.push(pane.id);
		origin = {
			x: got.point.x + dir.x * PAST,
			y: got.point.y + dir.y * PAST,
			z: got.point.z + dir.z * PAST
		};
		if (dot(sub(to, origin), dir) <= 0) return done(to, undefined, true);
	}
	return done(to, undefined, true);
}
