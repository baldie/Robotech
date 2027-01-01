/**
 * The Invid Enforcer's beam (#3426, ./enforcer): one line, its way set as it fires and
 * never turned. It stops at the first solid thing on that way (#4293): the wall of a house,
 * which takes the harm of it, one between two rooms, a rock, a car. A window lets it by,
 * and out by another only where the whole of the way through is clear. What it meets is
 * found each step (./enforcerStep), as a Soldier's laser finds it, so a house it brings
 * down no longer stops it, though the rubble left there still can. David: "It's less about
 * the number of beams and more about the damage done."
 *
 * What it does to a house is ./houseHarm's. Two is also all that ever come down at once
 * by it (`spared`): a falling house is the dearest thing a phone has to draw (#3418).
 *
 * Engine-free. Taste call (taste:pacing): every number is a guess, not yet seen by David.
 */
import { groundTop } from '../city/ground';
import type { RuinState } from '../city/ruin';
import { add, dot, length, scale, sub, type Vec3 } from '../math';
import { LAYER } from '../world/layers';
import { ray } from '../world/occlusion';
import type { WorldBox } from '../world/world';
import type { ScoutWorld } from './scout';

export const BEAM = {
	/** As thick as this, from its middle (m), and as long as it ever is (m). */
	radius: 0.6,
	range: 110,
	/** It takes on this many houses between it and its quarry, and no more than this many come down at once. */
	houses: 2
} as const;

export interface BeamLine {
	readonly from: Vec3;
	readonly to: Vec3;
	/** The house it ends on, or in (#4293). Absent: something else, or the ground. */
	readonly building?: number;
	/** The whole window it ends on, which it breaks. */
	readonly pane?: string;
}

/** What it would have to wreck to get by: walls, rock and old concrete. Not a car, a tree or a lamp. */
const HARD = LAYER.BUILDING | LAYER.STRUCTURE;

/** The way of the beam from `from` through `at` and on, to the ground or as far as it goes, whatever stands in it. */
export function beamLine({ layout }: ScoutWorld, from: Vec3, at: Vec3): BeamLine {
	const long = length(sub(at, from)) || 1;
	const dir = scale(sub(at, from), 1 / long);
	const on = (t: number) => add(from, scale(dir, t));
	for (let t = 1; t < BEAM.range; t++) {
		const p = on(t);
		if (p.y <= groundTop(layout, p.x, p.z)) return { from, to: p };
	}
	return { from, to: on(BEAM.range) };
}

/** The houses standing between `from` and `at`, the nearest first; null where it could never wreck its way there. */
export function housesTo(
	{ sight }: ScoutWorld,
	from: Vec3,
	at: Vec3,
	fallen: (building: number) => boolean = () => false
): readonly number[] | null {
	const met: number[] = [];
	const passes = (e: WorldBox) =>
		(e.layers & HARD) === 0 ||
		(e.building !== undefined && (met.includes(e.building) || fallen(e.building)));
	for (;;) {
		const hit = ray(sight.occluders, from, at, 'enemySight', { short: 0.5, skip: passes });
		if (!hit) return met;
		const building = hit.entry?.building;
		if (building === undefined || met.length === BEAM.houses) return null;
		met.push(building);
	}
}

/** So far off the wall it ends on (m), what it reaches from there is looked for. */
const SHORT = 0.05;

/**
 * Whether a body `wide` from its middle, its soles at `p` and `tall` high, is in it.
 * `open`: whether nothing solid stands between the middle of the beam and a spot on the
 * body, since the beam is thicker than a wall (#4293). Absent: nothing does.
 */
export function inBeam(
	{ from, to }: BeamLine,
	p: Vec3,
	wide: number,
	tall: number,
	open: (from: Vec3, to: Vec3) => boolean = () => true
): boolean {
	const way = sub(to, from);
	const all = dot(way, way);
	if (all < 1e-9) return false;
	return [0.15, 0.5, 0.85].some((k) => {
		const q = { x: p.x, y: p.y + tall * k, z: p.z };
		const t = Math.min(1, Math.max(0, dot(sub(q, from), way) / all));
		const on = add(from, scale(way, t));
		const off = sub(q, on);
		// As wide as the body on plan, and as much of its height as is nearest.
		return (
			Math.hypot(off.x, off.z) < BEAM.radius + wide &&
			Math.abs(off.y) < BEAM.radius + tall * 0.2 &&
			// From just short of its end, which is on the face of what stopped it.
			open(sub(on, scale(way, Math.min(t, SHORT / Math.sqrt(all)))), q)
		);
	});
}

/** Which of `houses` it only wrecks for now: with as many as may be already on their way down. */
export function spared(houses: readonly number[], ruins: RuinState | undefined): readonly number[] {
	const hurt = ruins?.hurt ?? {};
	/** Finished off, or already going, and not down yet. */
	const goes = (id: number) => {
		const h = hurt[id];
		return !!h && !h.settled && (h.hp <= 0 || h.rumbleAt !== undefined);
	};
	let room = BEAM.houses - Object.keys(hurt).filter((id) => goes(Number(id))).length;
	return houses.filter((id) => !goes(id) && room-- <= 0);
}
