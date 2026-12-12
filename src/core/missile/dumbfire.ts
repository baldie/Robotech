/**
 * The dumbfire (#445, the roguelike loop, PR #429's design note): the missile
 * bay's other load. One unguided missile, shotgun-style, that flies straight
 * down the nose and bursts big: heavy damage over a wide area, the glass
 * broken for blocks around (core/city/glass, cause 'dumbfire'), the street's
 * props knocked flat (core/city/breakables), and a real chance of catching
 * yourself in it if you fire it too close (David).
 *
 * Rare (one or two a run, Scout's call), so firing it is an event. The bay
 * holds it or salvos, never both (core/meters `loadBay`).
 *
 * The flight is core/missile's pool, one slot, no lock and no weave; what the
 * burst does is here. Engine-free. Every number in DUMBFIRE is a taste guess
 * (pacing), logged in Taste.md.
 */
import type { Vec3 } from '../math';
import { bodyTarget, exposure, pilotTarget, type Occluders } from '../world/occlusion';

export const DUMBFIRE = {
	/** Metres a second it leaves the rail at, over the craft's own speed. */
	launchSpeed: 25,
	/** Ms it falls clear before the motor lights: a beat longer than a micro-missile's. */
	dropMs: 220,
	/** Metres a second at full burn, and how fast it gets there (m/s²): slower than the swarm, heavier. */
	topSpeed: 420,
	accel: 700,
	/** Ms of motor: about 1.3 km, then it bursts where it is. */
	lifeMs: 3400,
	/** Metres: it bursts this near the intruder (a wide fuse: shotgun-style). */
	fuse: 16,
	/** Under the fuselage on the centreline, in the craft's frame (metres). */
	hardpoint: { x: 0, y: -1.3, z: -0.4 },
	/** Metres: the intruder inside this takes the blast... */
	radius: 48,
	/** ...this many hits at the middle (core/combat/damage DAMAGE.dumbfire each: a missile's weight before #638)... */
	hitsAtCentre: 8,
	/** ...falling to this many at the edge. */
	hitsAtEdge: 3,
	/** Metres: the player inside this is caught in it (David: "can hurt you")... */
	selfRadius: 55,
	/** ...for this many full hits of shield at the middle, falling to `selfEdge` at its edge. */
	selfCentre: 5,
	selfEdge: 1,
	/** Inside this (m) it reaches the hull too, shield or not: point blank. */
	throughRadius: 18,
	/** On foot, a pilot inside this is killed (m). */
	footRadius: 40
} as const;

export type DumbfireTuning = typeof DUMBFIRE;

/** 0 at the middle, 1 at `radius`; null outside it. */
function reachOf(at: Vec3, of: Vec3, radius: number): number | null {
	const d = Math.hypot(at.x - of.x, at.y - of.y, at.z - of.z);
	return d <= radius ? d / radius : null;
}

/** A foe's reach about its middle, and the player's machine's, as a blast reads them (#971 S2), m. */
const BODY_REACH = 4;
const MACHINE_REACH = 3;

/**
 * Missiles' worth of damage the blast at `at` does to the intruder at
 * `target`: 0 outside its radius. Through the world (#971 S2, `occluders`), by
 * how much of it the blast reaches: none behind a wall, a deck or a floor.
 */
export function blastHits(
	at: Vec3,
	target: Vec3 | null,
	t: DumbfireTuning = DUMBFIRE,
	occluders: Occluders | null = null
): number {
	if (!target) return 0;
	const k = reachOf(at, target, t.radius);
	if (k === null) return 0;
	const share = occluders ? exposure(occluders, at, bodyTarget(target, BODY_REACH)) : 1;
	return Math.round((t.hitsAtCentre + (t.hitsAtEdge - t.hitsAtCentre) * k) * share);
}

/** What the blast at `at` does to the machine at `body`: full hits of shield, and whether it reaches the hull. */
export interface Backblast {
	readonly damage: number;
	readonly through: boolean;
	/** Unit, from the machine toward the blast. */
	readonly from: Vec3;
}

/**
 * The blast at `at` on the player's machine at `body`, or null if it is clear
 * of it: out of reach, or wholly behind a wall, a deck or a floor (#971 S2).
 * Partly behind one, it does that share of its damage, and reaches the hull
 * point blank only if most of it gets there.
 */
export function backblast(
	at: Vec3,
	body: Vec3,
	t: DumbfireTuning = DUMBFIRE,
	occluders: Occluders | null = null
): Backblast | null {
	const k = reachOf(at, body, t.selfRadius);
	if (k === null) return null;
	const share = occluders ? exposure(occluders, at, bodyTarget(body, MACHINE_REACH)) : 1;
	if (share <= 0) return null;
	const dx = at.x - body.x,
		dy = at.y - body.y,
		dz = at.z - body.z;
	const n = Math.hypot(dx, dy, dz);
	return {
		damage: (t.selfCentre + (t.selfEdge - t.selfCentre) * k) * share,
		through: n <= t.throughRadius && share >= 0.5,
		from: n > 1e-9 ? { x: dx / n, y: dy / n, z: dz / n } : { x: 0, y: 1, z: 0 }
	};
}

/**
 * Whether the blast at `at` kills the pilot on foot whose soles are at
 * `soles`: inside `footRadius`, and some of it reaches them (#971 S2): a pilot
 * behind a wall, a floor or a deck lives.
 */
export function blastKillsPilot(
	at: Vec3,
	soles: Vec3,
	t: DumbfireTuning = DUMBFIRE,
	occluders: Occluders | null = null
): boolean {
	if (reachOf(at, { x: soles.x, y: soles.y + 0.9, z: soles.z }, t.footRadius) === null)
		return false;
	return !occluders || exposure(occluders, at, pilotTarget(soles)) > 0;
}

/**
 * Where the blast shows (#445): its middle, then a ring of bursts round it,
 * some low and some high, so it reads as one big blast and not a missile's
 * pop. A taste guess (colour-lighting), drawn by render/missiles' pooled bursts
 * and render/gun's kill bloom: nothing new on the budget.
 */
export const BLAST_LOOK = {
	/** Bursts round the middle... */
	ring: 10,
	/** ...this far out (m)... */
	spread: 15,
	/** ...and up or down by as much as this (m). */
	rise: 7
} as const;

/** The blast's bursts: the middle first, then the ring. Same every time: no random. */
export function blastPoints(at: Vec3, look = BLAST_LOOK): Vec3[] {
	const out: Vec3[] = [{ x: at.x, y: at.y, z: at.z }];
	for (let i = 0; i < look.ring; i++) {
		const a = (i / look.ring) * Math.PI * 2 + (i % 2) * 0.3;
		const r = look.spread * (i % 2 ? 0.6 : 1);
		out.push({
			x: at.x + Math.cos(a) * r,
			y: at.y + Math.sin(i * 2.4) * look.rise,
			z: at.z + Math.sin(a) * r
		});
	}
	return out;
}
