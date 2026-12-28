/**
 * The Invid Enforcer's beam (#3426, ./enforcer): one line, set as it fires and never
 * moved. It goes in at one side of a house and out at the other, through two of them, and
 * on to the ground or whatever else stands there. David: "It's less about the number of
 * beams and more about the damage done."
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
	/** It goes through this many houses, and no more than this many come down at once. */
	houses: 2
} as const;

/** A house it goes through: in here, out there. */
export interface Through {
	readonly building: number;
	readonly in: Vec3;
	readonly out: Vec3;
}
export interface BeamLine {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly through: readonly Through[];
}

/** What it cannot go through: walls, rock and old concrete. Not a car, a tree or a lamp. */
const HARD = LAYER.BUILDING | LAYER.STRUCTURE;

/** The beam from `from` through `at` and on. */
export function beamLine(
	{ layout, sight }: ScoutWorld,
	from: Vec3,
	at: Vec3,
	fallen: (building: number) => boolean = () => false
): BeamLine {
	const long = length(sub(at, from)) || 1;
	const dir = scale(sub(at, from), 1 / long);
	const on = (t: number) => add(from, scale(dir, t));
	// To the ground, or as far as it goes.
	let far: number = BEAM.range;
	for (let t = 1; t < BEAM.range; t++) {
		const p = on(t);
		if (p.y > groundTop(layout, p.x, p.z)) continue;
		far = t;
		break;
	}
	let to = on(far);
	const met: { readonly building: number; readonly in: Vec3 }[] = [];
	const stands = (e: WorldBox) =>
		(e.layers & HARD) !== 0 && !(e.building !== undefined && fallen(e.building));
	for (;;) {
		const hit = ray(sight.occluders, from, to, 'enemySight', {
			skip: (e) => !stands(e) || met.some((m) => m.building === e.building)
		});
		if (!hit) break;
		const building = hit.entry?.building;
		if (building !== undefined && met.length < BEAM.houses) met.push({ building, in: hit.point });
		else to = hit.point;
		if (building === undefined || met.at(-1)!.building !== building) break;
	}
	const through = met
		.filter((m) => length(sub(m.in, from)) <= length(sub(to, from)))
		.map((m): Through => {
			const back = ray(sight.occluders, to, from, 'enemySight', {
				skip: (e) => e.building !== m.building
			});
			return { ...m, out: back?.point ?? m.in };
		});
	return { from, to, through };
}

/** Whether a body `wide` from its middle, its soles at `p` and `tall` high, is in it. */
export function inBeam({ from, to }: BeamLine, p: Vec3, wide: number, tall: number): boolean {
	const way = sub(to, from);
	const all = dot(way, way);
	if (all < 1e-9) return false;
	return [0.15, 0.5, 0.85].some((k) => {
		const q = { x: p.x, y: p.y + tall * k, z: p.z };
		const t = Math.min(1, Math.max(0, dot(sub(q, from), way) / all));
		const off = sub(q, add(from, scale(way, t)));
		// As wide as the body on plan, and as much of its height as is nearest.
		return (
			Math.hypot(off.x, off.z) < BEAM.radius + wide && Math.abs(off.y) < BEAM.radius + tall * 0.2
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
