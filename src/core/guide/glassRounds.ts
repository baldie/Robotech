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
 * tick), handed to the foes each step as `Windows`. A round, the foes' or
 * the player's, breaks the pane it stops on; whatever else breaks glass (a
 * slam, a missile, the dumbfire, a car, a wounded building) does at the
 * step's end (#2425, city/glassSim).
 *
 * Engine-free and deterministic: the panes are found on demand (a coarse grid,
 * then the walls near the hit), nothing rolls.
 */
import type { Panes, Pane } from '../city/glass';
import { rayBoxExit, type Box } from '../collision/proxy';
import { dot, length, sub, type Vec3 } from '../math';
import { ray, type Occluders, type RayHit, type Use } from '../world/occlusion';
import type { WorldBox } from '../world/world';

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
	/** The one of `bodies` it stopped on (#2742). Absent: none. */
	readonly body?: Box;
}

/** How near a pane's glass (m) a round's stop must be to have struck it: a box's face is the wall's plane. */
const ON_PANE = 0.3;
/** Offset (m) either side of an exit face to detect flush-abutting walls without skipping closely spaced neighbours. */
const SEAM = 1e-3;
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
	const span = sub(to, from);
	const total = length(span);
	const through: string[] = [];
	const done = (point: Vec3, hit?: string, reached = false): RoundEnd => ({
		point,
		reached,
		...(hit ? { hit } : {}),
		...(through.length ? { through } : {})
	});
	if (total <= 1e-9) return done(to, undefined, true);
	const dir = { x: span.x / total, y: span.y / total, z: span.z / total };
	let origin = from;
	// While flying inside a building part's box we entered through a broken pane,
	// track it so its own far wall, roof, floor, or intact far pane still stops
	// the round (#2093). `skipEntry` lets `ray` skip only the box we are inside
	// or just exited without jumping blindly past an abutting neighbour.
	let inside: { readonly entry: WorldBox; readonly at: Vec3 } | null = null;
	let skipEntry: WorldBox | null = null;
	for (let step = 0; step <= MOST * 2; step++) {
		let limit = to;
		let exit: {
			readonly point: Vec3;
			readonly normal: Vec3;
			readonly distance: number;
			readonly rem: number;
		} | null = null;
		if (inside) {
			const rem = dot(sub(to, inside.at), dir);
			const out = rayBoxExit(inside.entry.box, inside.at, dir);
			if (out && out.distance <= rem + 1e-6) {
				const point = {
					x: inside.at.x + dir.x * out.distance,
					y: inside.at.y + dir.y * out.distance,
					z: inside.at.z + dir.z * out.distance
				};
				exit = { point, normal: out.normal, distance: out.distance, rem };
				limit = out.distance < rem ? point : to;
			}
		}
		const skipped: WorldBox | null = skipEntry;
		const skip: ((e: WorldBox) => boolean) | undefined = skipped ? (e) => e === skipped : undefined;
		const got: RayHit | null =
			dot(sub(limit, origin), dir) > 1e-6
				? ray(o, origin, limit, use, { bodies, ...(skip ? { skip } : {}) })
				: null;
		if (got) {
			if (got.body) return { ...done(got.point), body: got.body };
			// A car, a deck, the hull, or a fallen building's rubble: it stops there.
			if (
				!windows ||
				!got.entry ||
				got.entry.building === undefined ||
				o.world.fallen?.has(got.entry.building)
			)
				return done(got.point);
			const pane = paneAt(windows.panes, got.point, dir);
			if (!pane) return done(got.point);
			if (!windows.broken.has(pane.id)) return done(got.point, pane.id);
			if (through.length >= MOST) return done(got.point);
			// In through the hole: continue from the entry point, skipping only this box.
			through.push(pane.id);
			if (dot(sub(to, got.point), dir) <= 1e-6) return done(to, undefined, true);
			inside = { entry: got.entry, at: got.point };
			skipEntry = got.entry;
			origin = got.point;
			continue;
		}
		if (!exit) return done(to, undefined, true);
		if (exit.distance <= 1e-5) return done(exit.point);
		const left: WorldBox = inside!.entry;
		const back = Math.min(SEAM, exit.distance * 0.5);
		const exitOrigin = {
			x: exit.point.x - dir.x * back,
			y: exit.point.y - dir.y * back,
			z: exit.point.z - dir.z * back
		};
		// A flush-abutting neighbour or part right behind the exit face is a solid seam,
		// never an open exterior window (#2093).
		if (back > 1e-6) {
			const seamProbe = {
				x: exit.point.x + dir.x * back,
				y: exit.point.y + dir.y * back,
				z: exit.point.z + dir.z * back
			};
			if (ray(o, exitOrigin, seamProbe, use, { bodies, skip: (e) => e === left }))
				return done(exit.point);
		}
		// Met the exit face of the building box we entered: only a vertical wall face
		// holds glass (never a roof, floor, or slant), and only a broken far pane lets it out.
		const onWall = Math.abs(exit.normal.y) < 1e-3;
		const pane =
			windows && onWall
				? paneAt(windows.panes, exit.point, {
						x: -exit.normal.x,
						y: -exit.normal.y,
						z: -exit.normal.z
					})
				: null;
		if (!pane) return done(exit.point);
		if (!windows!.broken.has(pane.id)) return done(exit.point, pane.id);
		if (through.length >= MOST) return done(exit.point);
		// Out through the broken far pane: continue from just before the exit face while
		// skipping the box we just left so a closely spaced neighbour is still tested.
		through.push(pane.id);
		skipEntry = left;
		inside = null;
		if (exit.rem - exit.distance <= 1e-6) return done(to, undefined, true);
		origin = exitOrigin;
	}
	return done(origin);
}
