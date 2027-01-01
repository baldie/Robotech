// What alphaHangar.test.ts (ten seeds) and alphaHangar.sweep.test.ts (many) both hold
// the Alpha Fighter's hangar to (#4362).
import { natureBoxes } from './alphaHangarProps.checks';
import {
	ALPHA_HANGAR,
	HANGAR_GAP,
	hangarApron,
	hangarPlan,
	hangarQuarter,
	hangarSolids,
	type HangarPlace
} from './alphaHangar';
import { enforcerGround } from './enforcerWay';
import { rectApart, rectFrom, spotFrom, toRect } from './garage';
import { outwards } from './land';
import type { Spot } from './openGround';
import { apart, townOf } from './scout.checks';
import { townLayout } from './town';

export const ON = '&alphahives=on';
export const layoutOf = (seed: number) => townLayout(seed, false, true, true, false, true);

const { deep, alpha, door } = ALPHA_HANGAR;
/** (right, out) of the hangar's middle; `out` from its doorway's plane. */
export const before = (h: HangarPlace, out: number, right = 0) =>
	spotFrom(h, right, deep / 2 + out);
/** In the clear floor between the doorway and the jet's nose, where an Enforcer is all the way in. */
export const inside = (h: HangarPlace) => before(h, -5);

/** Where the hangar stands in `seed`'s town, and what it stands clear of. */
export function checkPlace(seed: number): string[] {
	const layout = layoutOf(seed);
	const bad: string[] = [];
	const say = (what: string) => bad.push(`seed ${seed}: ${what}`);
	const h = layout.hangar;
	if (!h) return [`seed ${seed}: no hangar`];
	const [plan, apron] = [hangarPlan(h), hangarApron(h)];
	if (plan.x1 - plan.x0 < 15 || plan.z1 - plan.z0 < 15) say('it stands on nothing');
	const q = hangarQuarter(seed);
	if (Math.sign(h.x) !== q.x || Math.sign(h.z) !== q.z) say('not in its quarter');
	if (outwards(h.x, h.z) < 120) say('not out among the ruins');
	for (const [id, b] of layout.buildings.entries()) {
		if (rectApart(plan, b.lot) < HANGAR_GAP - 1e-6) say(`too near building ${id}`);
		if (rectApart(apron, b.lot) < 1) say(`building ${id} before its doorway`);
	}
	for (const s of layout.streets) {
		const half = s.width / 2;
		const road =
			s.axis === 'x'
				? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
				: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
		if (rectApart(plan, road) < 0) say('on a street');
	}
	// Its doorway looks on a street.
	const seen = Array.from({ length: 30 }, (_, k) => before(h, k + 1)).some((p) =>
		layout.streets.some((s) => {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			return Math.abs(across - s.at) < s.width / 2 + 1 && along > s.from - 12 && along < s.to + 12;
		})
	);
	if (!seen) say('no street before its doorway');
	const kept: [string, Spot[], number][] = [
		['a tree or a lamp', layout.props.filter((p) => p.y <= 0), 0.5],
		['a garage', [...(layout.garages ?? [])], 5],
		['a truck', [...(layout.trucks ?? [])], 4],
		['a Flower of Life', [...(layout.flowers ?? [])], 2],
		['the wrecked Alpha', layout.alpha ? [layout.alpha] : [], 5]
	];
	for (const [what, at, by] of kept)
		for (const p of at)
			if (toRect(plan, p.x, p.z) < by || toRect(apron, p.x, p.z) < by)
				// A dead lamp on the pavement is no more than that.
				if (!layout.streets.some((s) => onPavement(s, p))) say(`${what} at ${p.x}, ${p.z}`);
	for (const { box: b } of layout.land ?? [])
		if (toRect(plan, b.center.x, b.center.z) <= 0 || toRect(apron, b.center.x, b.center.z) <= 0)
			say('rubble in it');
	return bad;
}
const onPavement = (
	s: { axis: 'x' | 'z'; at: number; width: number; from: number; to: number },
	p: Spot
) => {
	const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
	return Math.abs(across - s.at) < s.width / 2 + 4 && along > s.from && along < s.to;
};

/** What grows or was left in `seed`'s town keeps out of it, a Scout gets to the jet from the middle of town, and it shuts nobody in. */
export function checkReach(seed: number): string[] {
	const on = townOf(seed, ON);
	const off = townOf(seed);
	const bad: string[] = [];
	const say = (what: string) => bad.push(`seed ${seed}: ${what}`);
	const h = on.sim.layout.hangar;
	if (!h) return [`seed ${seed}: no hangar`];
	const middle = { x: 0, z: 0 };
	const nose = spotFrom(h, 0, alpha + 5.1 + 2.6);
	const gets = (ground: typeof on.ground, a: Spot, b: Spot) =>
		apart(ground.way(a, b).at(-1) ?? a, b) < 0.5;
	if (!gets(on.ground, middle, nose)) say('no way in to the jet');
	if (!gets(on.ground, nose, middle)) say('no way out again');
	for (const p of natureBoxes(on.sim))
		if (toRect(hangarPlan(h), p.x, p.z) <= 0 || toRect(hangarApron(h), p.x, p.z) <= 0)
			say(`${p.item} in it`);
	// Whatever could be walked to round it before still can be.
	for (const [id, b] of on.sim.layout.buildings.entries()) {
		if (rectApart(hangarPlan(h), b.lot) > 30) continue;
		const { x0, x1, z0, z1 } = b.lot;
		const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
		for (const p of [
			{ x: x0 - 3, z: mz },
			{ x: x1 + 3, z: mz },
			{ x: mx, z: z0 - 3 },
			{ x: mx, z: z1 + 3 }
		]) {
			if (apart(off.ground.free(p), p) > 1e-6 || !gets(off.ground, middle, p)) continue;
			if (!gets(on.ground, middle, on.ground.free(p))) say(`building ${id} is walled in`);
		}
	}
	return bad;
}

/** An Enforcer walks in off the street, all of it, and out again, turning round in there. */
export function checkEnforcer(seed: number): string[] {
	const { sim } = townOf(seed, ON);
	const h = sim.layout.hangar;
	if (!h) return [`seed ${seed}: no hangar`];
	const ground = enforcerGround(sim.layout, sim.world);
	const bad: string[] = [];
	const [out, into] = [before(h, 7), inside(h)];
	for (const [what, p] of [
		['before the doorway', out],
		['in the doorway', before(h, 0)],
		['inside', into]
	] as const)
		if (apart(ground.free(p), p) > 1e-6) bad.push(`seed ${seed}: no room ${what}`);
	if (!ground.straight(out, into) || !ground.straight(into, out))
		bad.push(`seed ${seed}: not straight in and out`);
	// From the street it faces.
	if (apart(ground.way(before(h, 12), into).at(-1) ?? out, into) > 0.01)
		bad.push(`seed ${seed}: not in from the street`);
	// Nothing hangs in the doorway lower than it is high.
	const { walls, roof } = hangarSolids(h);
	const way = rectFrom(
		h,
		[-door.wide / 2 + 0.01, door.wide / 2 - 0.01],
		[deep / 2 - 9, deep / 2 + 1]
	);
	if (!walls.length || !roof.length) bad.push(`seed ${seed}: no walls or no roof`);
	for (const b of [...walls, ...roof]) {
		const r = {
			x0: b.center.x - b.half.x,
			x1: b.center.x + b.half.x,
			z0: b.center.z - b.half.z,
			z1: b.center.z + b.half.z
		};
		const over = b.center.y - b.half.y;
		const near = rectApart(r, way) < 0;
		if (near && over < door.high - 1e-6) bad.push(`seed ${seed}: a wall ${over} m up in the way`);
	}
	return bad;
}
