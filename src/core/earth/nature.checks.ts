/**
 * Shared checks for the Earth town's plants and rocks (#3407): ring-by-ring
 * species, smooth thinning with no hard line, clearances off doorways, streets,
 * trucks, garages, Flowers of Life, barricades, the wrecked Alpha Fighter, the
 * office's outside stair and the way out, and parity
 * between desktop and low-power solid placements.
 *
 * `nature.test.ts` runs these on a small sample of seeds; `nature.sweep.test.ts`
 * sweeps many seeds.
 */
import { doorwayAt } from '../city/doorways';
import { doorRadius, dressCity, type Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { SIDEWALK, type Rect } from '../city/layout';
import { builtOn } from '../city/ruin';
import { kitSolidity } from '../city/solids';
import { atAlphaWreck } from './alphaWreck';
import { atFlowers } from './flowers';
import { atGarage, toRect } from './garage';
import { greenAt, landTop, outwards, RINGS, sandAt } from './land';
import { atMesa, atYard } from './mesa';
import { isNatureOpen, isNatureTree, NATURE_TRUNK_RADIUS, type NatureTreeId } from './naturePlans';
import { atOfficeStair } from './officeStair';
import { MESA_AT } from './passage';
import { isRuinId } from './ruinPlans';
import { TOWN, townLayout } from './town';
import { atTruck } from './trucks';

const GREEN_ONLY = new Set([
	'nature/oak-a',
	'nature/oak-b',
	'nature/oak-c',
	'nature/birch-a',
	'nature/birch-b',
	'nature/fern-a',
	'nature/fern-b',
	'nature/flower-yellow',
	'nature/flower-white',
	'nature/flower-purple',
	'nature/stump',
	'nature/log-a',
	'nature/log-b'
]);

const DESERT_SPECIES = new Set([
	'nature/mesa-rock',
	'nature/rock-arch',
	'nature/sandstone-a',
	'nature/sandstone-b',
	'nature/sandstone-c',
	'nature/saguaro-a',
	'nature/saguaro-b',
	'nature/saguaro-c',
	'nature/prickly-pear',
	'nature/joshua-tree',
	'nature/dead-desert-tree',
	'nature/desert-shrub-a',
	'nature/desert-shrub-b',
	'nature/desert-grass'
]);

const FLOWERS = new Set(['nature/flower-yellow', 'nature/flower-white', 'nature/flower-purple']);

const WIDE_ROCKS = new Set([
	'nature/mesa-rock',
	'nature/rock-arch',
	'nature/boulder',
	'nature/rock-c',
	'nature/sandstone-b',
	'nature/sandstone-c'
]);

/** Verify every Earth nature invariant for `seed`; returns a list of violation descriptions (empty = pass). */
export function checkEarthNature(seed: number): string[] {
	const errors: string[] = [];
	const layout = townLayout(seed);
	const full = dressCity(layout, { lowPower: false });
	const low = dressCity(layout, { lowPower: true });

	// 1. Pack's trees replace Earth's grove trees completely.
	const groves = full.filter((p) => p.item.startsWith('grove/'));
	if (groves.length) errors.push(`seed ${seed}: ${groves.length} grove trees left on Earth`);

	const nature = full.filter((p) => p.item.startsWith('nature/'));
	if (nature.length < 250) errors.push(`seed ${seed}: only ${nature.length} nature items laid`);

	// 2. Every ring has its own species.
	const has = (item: string) => nature.some((p) => p.item === item);
	for (const req of [
		'nature/oak-a',
		'nature/birch-a',
		'nature/bush-a',
		'nature/fern-a',
		'nature/grass-a',
		'nature/stump',
		'nature/dead-tree',
		'nature/boulder',
		'nature/vine',
		'nature/mesa-rock',
		'nature/rock-arch',
		'nature/sandstone-c',
		'nature/saguaro-a',
		'nature/prickly-pear',
		'nature/joshua-tree',
		'nature/dead-desert-tree',
		'nature/desert-shrub-a',
		'nature/desert-grass'
	]) {
		if (!has(req)) errors.push(`seed ${seed}: missing ${req}`);
	}
	if (!nature.some((p) => FLOWERS.has(p.item))) errors.push(`seed ${seed}: missing wildflowers`);

	// 3. Ring boundaries: green plants stay off pure desert, desert plants stay out of pure green,
	//    and both transition zones contain overlapping species (no hard line).
	for (const p of nature) {
		const s = sandAt(p.x, p.z);
		const g = greenAt(p.x, p.z);
		if (GREEN_ONLY.has(p.item) && s > 0.2)
			errors.push(
				`seed ${seed}: green item ${p.item} out in desert at (${p.x.toFixed(0)},${p.z.toFixed(0)})`
			);
		if (DESERT_SPECIES.has(p.item) && g > 0.2)
			errors.push(
				`seed ${seed}: desert item ${p.item} inside green ring at (${p.x.toFixed(0)},${p.z.toFixed(0)})`
			);
	}
	const greenOuter = nature.filter(
		(p) =>
			(p.item.startsWith('nature/bush-') || p.item.startsWith('nature/grass-')) &&
			outwards(p.x, p.z) >= RINGS.green[0] &&
			outwards(p.x, p.z) <= RINGS.green[1]
	);
	const ruinsEdge = nature.filter(
		(p) =>
			(p.item === 'nature/dead-tree' || p.item.startsWith('nature/rock-')) &&
			outwards(p.x, p.z) >= RINGS.green[1] - 45 &&
			outwards(p.x, p.z) <= RINGS.sand[0] + 45
	);
	const desertEdge = nature.filter(
		(p) =>
			DESERT_SPECIES.has(p.item) &&
			outwards(p.x, p.z) >= RINGS.sand[0] - 25 &&
			outwards(p.x, p.z) <= RINGS.sand[1]
	);
	if (!greenOuter.length)
		errors.push(`seed ${seed}: no thinning green foliage in green transition`);
	if (!ruinsEdge.length) errors.push(`seed ${seed}: no ruins plants/rocks in concrete transition`);
	if (!desertEdge.length) errors.push(`seed ${seed}: no desert plants/rocks in sand transition`);

	// 4. Clearances for every solid nature placement (and flower distance from Flowers of Life).
	const roads: Rect[] = layout.streets.map((s) => {
		const half = s.width / 2 + SIDEWALK;
		return s.axis === 'x'
			? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
			: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
	});
	const homes = layout.buildings.map((b) => ({
		rect: builtOn(b),
		ruin: !!(b.prefab && isRuinId(b.prefab.id))
	}));

	for (const p of nature) {
		if (FLOWERS.has(p.item) && atFlowers(layout.flowers, p.x, p.z, 20))
			errors.push(`seed ${seed}: pack flower ${p.item} within 20 m of a Flower of Life`);
		if (atYard(p.x, p.z)) errors.push(`seed ${seed}: ${p.item} inside opening yard`);
		if (atMesa(p.x, p.z, 1)) errors.push(`seed ${seed}: ${p.item} inside mesa`);

		const solid = !isNatureOpen(p.item);
		const [w, , d] = itemSize(p.item);
		const solidR = isNatureTree(p.item)
			? NATURE_TRUNK_RADIUS[p.item.slice('nature/'.length) as NatureTreeId] * p.scale
			: Math.min(w, d) * 0.4 * p.scale;

		// Nothing grows in the wreck or through the stair (#3444), and nothing solid stands
		// where the pilot walks round to them. The town's own trees (`prop`) are the layout's.
		if (p.prop < 0) {
			const at = `${p.item} at (${p.x.toFixed(1)},${p.z.toFixed(1)})`;
			const room = solid ? solidR + 1 : 0;
			if (atAlphaWreck(layout.alpha, p.x, p.z, room))
				errors.push(`seed ${seed}: ${at} is in the wrecked Alpha Fighter's room`);
			if (atOfficeStair(layout.officeStair, p.x, p.z, room))
				errors.push(`seed ${seed}: ${at} is in the office stair's room`);
		}
		if (!solid) continue;

		if (doorwayAt(layout, p.x, p.z, isNatureTree(p.item) ? doorRadius(p) : solidR + 0.4))
			errors.push(
				`seed ${seed}: solid ${p.item} blocks a doorway at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		if (roads.some((r) => toRect(r, p.x, p.z) < 0.5))
			errors.push(
				`seed ${seed}: solid ${p.item} on street/sidewalk at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		if (atGarage(layout.garages, p.x, p.z, 2))
			errors.push(
				`seed ${seed}: solid ${p.item} blocks a garage at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		if (atTruck(layout.trucks, p.x, p.z, 2))
			errors.push(
				`seed ${seed}: solid ${p.item} blocks a truck at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		if (atFlowers(layout.flowers, p.x, p.z, 2))
			errors.push(
				`seed ${seed}: solid ${p.item} blocks a Flower of Life at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		// The town's own trees keep about 11.7 m off its middle, these plants 18 (`inWayOut`).
		if (
			p.x < 20 - TOWN.mainReach &&
			p.x > MESA_AT.town.x - 40 &&
			Math.abs(p.z) < (p.prop >= 0 ? 11 : 12)
		)
			errors.push(
				`seed ${seed}: solid ${p.item} in mesa corridor at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);
		if (homes.some((h) => toRect(h.rect, p.x, p.z) < (h.ruin && p.prop < 0 ? 2.0 : solidR)))
			errors.push(
				`seed ${seed}: solid ${p.item} clips a building at (${p.x.toFixed(1)},${p.z.toFixed(1)})`
			);

		// Wide rocks sit level on ground (no floating edge over dunes).
		if (WIDE_ROCKS.has(p.item)) {
			const [w, , d] = itemSize(p.item);
			const hx = (w * p.scale) / 2;
			const hz = (d * p.scale) / 2;
			const c = Math.cos(p.yaw);
			const s = Math.sin(p.yaw);
			for (const sx of [-1, 1]) {
				for (const sz of [-1, 1]) {
					const cy = landTop(
						layout,
						p.x + sx * hx * c + sz * hz * s,
						p.z - sx * hx * s + sz * hz * c
					);
					if (p.y - cy > 0.25)
						errors.push(`seed ${seed}: ${p.item} corner floats by ${(p.y - cy).toFixed(2)} m`);
				}
			}
		}
	}

	// 5. Vines on every shop, warehouse and gas station (the brick shells have ivy of their own,
	//    the water tower no walls), none poking over its roof, each on a wall of the
	//    building it says it hangs on, so it goes down with it, and none over another.
	const vines = nature.filter((p) => p.item === 'nature/vine');
	layout.buildings.forEach((b, id) => {
		if (!b.prefab || !isRuinId(b.prefab.id) || /shell|tower/.test(b.prefab.id)) return;
		const on = vines.filter((p) => p.hungOn === id).length;
		// A crate against one of a shop's two free walls can leave it a single vine.
		if (on < (b.prefab.id === 'ruin-shop' ? 1 : 2))
			errors.push(`seed ${seed}: ${b.prefab.id} (${id}) wears ${on} vines`);
	});
	for (const [i, p] of vines.entries()) {
		const at = `vine at (${p.x.toFixed(1)},${p.z.toFixed(1)})`;
		const wall = layout.buildings[p.hungOn ?? -1]?.parts.some(
			(q) =>
				q.y0 <= 0.2 && q.y1 >= p.y + itemSize(p.item)[1] * p.scale && toRect(q, p.x, p.z) < 0.15
		);
		if (!wall) errors.push(`seed ${seed}: ${at} hangs on no wall of its building`);
		if (vines.some((o, j) => j < i && Math.hypot(o.x - p.x, o.z - p.z) < 1.4))
			errors.push(`seed ${seed}: ${at} hangs over another`);
	}

	// 6. Solid nature placements match between desktop and lowPower.
	const key = (p: Placement) => `${p.item}@${p.x.toFixed(2)},${p.y.toFixed(2)},${p.z.toFixed(2)}`;
	const solidFull = full
		.filter((p) => p.item.startsWith('nature/') && kitSolidity(p.item) !== 'open')
		.map(key);
	const solidLow = low
		.filter((p) => p.item.startsWith('nature/') && kitSolidity(p.item) !== 'open')
		.map(key);
	if (solidFull.join('|') !== solidLow.join('|'))
		errors.push(`seed ${seed}: solid nature placements differ on lowPower`);

	return errors;
}
