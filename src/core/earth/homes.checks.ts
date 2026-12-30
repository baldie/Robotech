// What homes.test.ts (a few seeds) and homes.sweep.test.ts (many) both hold the
// middle's homes and their yards to (#2912).
import { doorwayAt } from '../city/doorways';
import { createInteriors } from '../city/interior';
import { SIDEWALK, type Building } from '../city/layout';
import { LAYER } from '../world/layers';
import { apart as gap } from './town.checks';
import { homeZonesOf } from './homeBlocks';
import { homeOpening } from './homeInterior';
import { HOME_IDS, isHurt, kindOf, type HomeId } from './homePlans';
import { isHomeId } from './homePrefabs';
import { openGround } from './openGround';
import { apart, townOf } from './scout.checks';
import { EARTH_TOWN } from './town';

/** A home of the town: its place among the buildings, and which it is. */
export interface Home {
	readonly building: number;
	readonly b: Building;
	readonly id: HomeId;
}
export const homesOf = (buildings: readonly Building[]): Home[] =>
	buildings.flatMap((b, building) =>
		b.prefab && isHomeId(b.prefab.id) ? [{ building, b, id: b.prefab.id }] : []
	);

/** The middle of `seed`'s town: what is wrong with it. */
export function checkHomes(seed: number): string[] {
	const { sim } = townOf(seed);
	const { layout, world } = sim;
	const bad: string[] = [];
	const say = (what: string) => bad.push(`seed ${seed}: ${what}`);
	const homes = homesOf(layout.buildings);

	// Every one of the pack's homes once, about a third badly hurt.
	const ids = homes.map((h) => h.id).sort();
	if (ids.join() !== [...HOME_IDS].sort().join()) say(`homes ${ids}`);
	const hurt = homes.filter((h) => isHurt(h.id)).length / homes.length;
	if (hurt < 0.28 || hurt > 0.42) say(`${hurt} badly hurt`);

	// They have the west & east suburban residential blocks to themselves...
	const [main, ...rest] = layout.streets;
	const sides = rest.filter((s) => s.axis === 'z');
	const zones = homeZonesOf(sides);
	const east = sides.at(-1)!.at;
	const inside = ({ lot }: Building) =>
		zones.some((z) => lot.x1 > z.x0 && lot.x0 < z.x1 && lot.z1 > z.z0 && lot.z0 < z.z1);
	layout.buildings.forEach((b, i) => {
		if (inside(b) !== homes.some((h) => h.building === i)) say(`building ${i} in the wrong place`);
	});
	// ...in four blocks flanking downtown, some in each, and none has its own kind beside it or over the main road.
	const blocks = new Set(homes.map(({ b }) => `${b.lot.x0 > sides[2]!.at}${b.lot.z0 > main!.at}`));
	if (blocks.size !== 4) say(`${blocks.size} blocks`);
	for (const p of homes)
		for (const q of homes) {
			if (p.building >= q.building || kindOf(p.id) !== kindOf(q.id)) continue;
			const [a, c] = [p.b, q.b];
			const row = a.prefab!.yaw === c.prefab!.yaw && Math.abs(a.prefab!.z - c.prefab!.z) < 20;
			const between = homes.some(
				(h) =>
					h !== p &&
					h !== q &&
					h.b.prefab!.yaw === a.prefab!.yaw &&
					Math.abs(h.b.prefab!.z - a.prefab!.z) < 20 &&
					h.b.prefab!.x > Math.min(a.prefab!.x, c.prefab!.x) &&
					h.b.prefab!.x < Math.max(a.prefab!.x, c.prefab!.x)
			);
			if (row && !between) say(`${p.id} beside ${q.id}`);
			const facing =
				Math.sign(a.lot.z0) !== Math.sign(c.lot.z0) &&
				Math.min(a.lot.x1, c.lot.x1) - Math.max(a.lot.x0, c.lot.x0) > -10 &&
				gap(a.lot, c.lot) < 35;
			if (facing) say(`${p.id} over the road from ${q.id}`);
		}

	// A yard for every home: fences, a mailbox, and something of a child's in the town.
	const yards = layout.yards ?? [];
	const count = (item: string) => yards.filter((p) => p.item === `yards/${item}`).length;
	for (const item of [
		'picket',
		'picket-gap',
		'picket-down',
		'privacy',
		'swings',
		'trampoline',
		'bike'
	])
		if (!count(item)) say(`no ${item}`);
	if (count('mailbox') < homes.length * 0.7) say(`${count('mailbox')} mailboxes`);
	for (const h of homes) {
		const near = yards.filter(
			(p) =>
				p.item.startsWith('yards/picket') &&
				gap(h.b.lot, { x0: p.x, x1: p.x, z0: p.z, z1: p.z }) < 12
		).length;
		if (!near) say(`${h.id} has no fence`);
	}
	for (const p of yards) {
		const at = `${p.item} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`;
		const spot = { x0: p.x, x1: p.x, z0: p.z, z1: p.z };
		if (layout.buildings.some((b) => gap(b.lot, spot) < 0)) say(`${at}, in a house`);
		if (doorwayAt(layout, p.x, p.z, 0.3)) say(`${at}, in a doorway`);
		for (const s of layout.streets) {
			const [along, across] = s.axis === 'x' ? [p.x, p.z] : [p.z, p.x];
			if (along > s.from && along < s.to && Math.abs(across - s.at) < s.width / 2 + SIDEWALK - 0.1)
				say(`${at}, on a street`);
		}
	}

	// Its front door is walked up to from where the pilot starts, and so is its back one.
	const start = sim.spawn.position;
	const ground = openGround(layout, world.boxes, []);
	const interiors = createInteriors(layout, 4);
	for (const h of homes)
		for (const d of interiors.interiorFor(h.building).doors) {
			const to = {
				x: (d.a[0] + d.b[0]) / 2 + d.out[0] * 1.5,
				z: d.out[1] > 0 ? h.b.lot.z1 + 1 : h.b.lot.z0 - 1
			};
			const off = apart(ground.way(start, to).at(-1) ?? start, to);
			if (off > 1.5) say(`${h.id}'s ${d.back ? 'back' : 'front'} door, ${off.toFixed(1)} m short`);
		}

	// A hurt one's top storey is open to the sky where its roof has gone, and no solid is left in the hole.
	for (const h of homes) {
		const open = homeOpening(h.b, h.id);
		if (!!open !== isHurt(h.id)) say(`${h.id}: ${open ? 'open' : 'whole'}`);
		// (The ruin's rafters stand over its hole, as the pack made it.)
		if (!open || h.id === 'ruin') continue;
		const top = h.b.parts.at(-1)!.y1;
		const [x, z] = [(open.x0 + open.x1) / 2, (open.z0 + open.z1) / 2];
		const over = world.boxes.filter(
			({ box: b, layers }) =>
				layers & LAYER.BUILDING &&
				b.center.y + b.half.y > top + 0.5 &&
				Math.abs(b.center.x - x) < b.half.x &&
				Math.abs(b.center.z - z) < b.half.z
		);
		if (over.length) say(`${h.id}: a roof over its hole`);
	}
	if (EARTH_TOWN.built!.x1 < east) say('built past the edge');
	return bad;
}
