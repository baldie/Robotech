// Earth town plants and rocks from Low Poly Nature Biomes (#3407):
// ring-by-ring species, solidity (pilot, Cyclone, shots), Invid hiding,
// rock arch pass-through, Flower of Life separation, and Macross City untouched.
import { describe, expect, it } from 'vitest';
import { reachOf, standInsOf, trianglesFrom } from '../city/budget';
import { dressCity, type Placement } from '../city/dressing';
import { isTreeItem, itemSize, itemTriangles, type ItemRef } from '../city/kits';
import { macrossCity } from '../city/levels';
import { kitSolidity } from '../city/solids';
import { raycast } from '../collision/proxy';
import { sees } from '../guide/alert';
import { roamWorld } from '../guide/roam';
import { BLASTER, traceStraight } from '../onfoot/blaster';
import { PILOT, STAND_STILL, createPilot } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { walkTo as walkFoot } from '../onfoot/walk';
import { createFootWorld } from '../onfoot/world';
import { hands, use } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { cityWorld, footBoxes, groundBoxes } from '../world/city';
import { begin, rules, sim } from './flowers.checks';
import { staysOn } from './thrown.checks';
import { checkEarthNature } from './nature.checks';
import {
	NATURE_BARE_IDS,
	NATURE_BUSH_IDS,
	NATURE_COVER_IDS,
	NATURE_LEAFY_IDS,
	NATURE_OPEN_IDS,
	NATURE_SOLID_DRESSING_IDS,
	NATURE_TREE_IDS,
	type NatureId
} from './naturePlans';
import { HOME_MID_IDS } from './homePlans';
import { RUIN_MID_IDS } from './ruinPlans';
import { checkScrap } from './scrap.checks';
import { townLayout } from './town';

const { layout } = sim;

/** Build an isolated Earth test world with a single `nature/<id>` item placed at (0, 0, 0). */
function soloWorld(id: NatureId, yaw = 0, scale = 1) {
	const base = townLayout(5);
	const empty = { ...base, buildings: [], props: [], land: [], garages: [], trucks: [], yards: [] };
	const placement: Placement = { item: `nature/${id}`, x: 0, y: 0, z: 0, yaw, scale, prop: -1 };
	const w = cityWorld(empty, { placements: [placement] });
	const foot = createFootWorld(empty, footBoxes(w), { ground: groundBoxes(w) });
	const roam = roamWorld(empty, w);
	return { w, foot, roam, placement };
}

describe('Earth town plants and rocks, ring by ring (#3407)', () => {
	// 131: once grew a yellow flower 6.6 m off a Flower of Life. 1118: a town tree 11.7 m off the mesa road's middle.
	// 46 and 53: once stood a rock and a log across the wrecked Alpha Fighter's open bay (#3444).
	it.each([1, 5, 42, 46, 53, 131, 1118])(
		'places all three rings cleanly, thinning with no hard line and blocking nothing (seed %i)',
		(seed) => {
			expect(checkEarthNature(seed)).toEqual([]);
		}
	);

	it.each([46, 53])("leaves the way to the wrecked Alpha Fighter's bay open (seed %i)", (seed) => {
		expect(checkScrap(seed, 0)).toEqual([]);
	});

	it('leaves Macross City trees untouched as grove/*', () => {
		const city = macrossCity(5);
		const placed = dressCity(city, { lowPower: false });
		expect(placed.some((p) => p.item.startsWith('grove/'))).toBe(true);
		expect(placed.some((p) => p.item.startsWith('nature/'))).toBe(false);
	});

	it("draws each oak, birch and dead tree finer near, then coarser copies of the same size out to the pack's reach (#4294)", () => {
		for (const id of [...NATURE_LEAFY_IDS, ...NATURE_BARE_IDS]) {
			const item: ItemRef = `nature/${id}`;
			for (const lowPower of [false, true]) {
				const copies = standInsOf(item, lowPower);
				const leafy = (NATURE_LEAFY_IDS as readonly string[]).includes(id);
				expect(copies.map((s) => s.item)).toEqual(
					leafy ? [`${item}.mid`, `${item}.far`] : [`${item}.far`]
				);
				let [near, triangles] = [reachOf(item, lowPower), itemTriangles(item)];
				for (const s of copies) {
					// Each takes over where the one before fades, lighter, a tree still, and no bigger or smaller.
					expect(s.near, s.item).toBe(near);
					expect(itemTriangles(s.item), s.item).toBeLessThan(triangles / 2);
					expect(itemSize(s.item), s.item).toEqual(itemSize(item));
					expect(isTreeItem(s.item), s.item).toBe(true);
					[near, triangles] = [s.reach, itemTriangles(s.item)];
				}
				expect(near).toBe((id === 'dead-desert-tree' ? 420 : 480) * (lowPower ? 0.6 : 1));
			}
		}
	});

	it('keeps the trees within 160,000 triangles, 95,000 on low power, where they stand thickest (#4294)', () => {
		// Seed 5: 144,118 and 88,857, copies fading over each other and the gather's slack counted.
		const trees = dressCity(layout, { lowPower: false }).filter((p) => isTreeItem(p.item));
		for (const [lowPower, line] of [
			[false, 160_000],
			[true, 95_000]
		] as const) {
			const most = Math.max(
				...trees.map((t) => trianglesFrom(trees, [t.x, t.y + 2, t.z], lowPower, 20))
			);
			expect(most).toBeLessThan(line);
		}
	});

	it('draws each bush and desert shrub finer near the same way, and some buildings with a middle copy before their far one (#4504)', () => {
		const ends: [ItemRef, number][] = [
			...NATURE_BUSH_IDS.map((id): [ItemRef, number] => [`nature/${id}`, 90]),
			...HOME_MID_IDS.map((id): [ItemRef, number] => [`homes/${id}`, 1400]),
			...RUIN_MID_IDS.map((id): [ItemRef, number] => [`ruins/${id}`, 1400])
		];
		expect(ends).toHaveLength(4 + 9 + 1);
		for (const [item, end] of ends)
			for (const lowPower of [false, true]) {
				const copies = standInsOf(item, lowPower);
				expect(copies.map((s) => s.item)).toEqual([`${item}.mid`, `${item}.far`]);
				let [near, triangles] = [reachOf(item, lowPower), itemTriangles(item)];
				for (const s of copies) {
					expect(s.near, s.item).toBe(near);
					expect(itemTriangles(s.item), s.item).toBeLessThan(triangles / 1.9);
					for (const [k, v] of itemSize(s.item).entries())
						expect(Math.abs(v - itemSize(item)[k]!), s.item).toBeLessThan(
							item.startsWith('nature/') ? 1e-9 : 1
						);
					[near, triangles] = [s.reach, itemTriangles(s.item)];
				}
				expect(near).toBeCloseTo(end * (lowPower ? 0.6 : 1), 6);
			}
	});

	it('keeps the bushes within 75,000 triangles, 50,000 on low power, where they stand thickest (#4504)', () => {
		// Seed 5: 67,166 and 45,547, all the way round, counted as the trees are.
		const bushes = dressCity(layout, { lowPower: false }).filter((p) =>
			NATURE_BUSH_IDS.some((id) => p.item === `nature/${id}`)
		);
		const most = (lowPower: boolean) =>
			Math.max(...bushes.map((b) => trianglesFrom(bushes, [b.x, b.y + 2, b.z], lowPower, 20)));
		expect(most(false)).toBeLessThan(75_000);
		expect(most(true)).toBeLessThan(50_000);
	});

	it('classifies every nature item cleanly into post, structure, dressing, or open', () => {
		for (const id of NATURE_TREE_IDS) expect(kitSolidity(`nature/${id}`), id).toBe('post');
		for (const id of NATURE_COVER_IDS) expect(kitSolidity(`nature/${id}`), id).toBe('structure');
		for (const id of NATURE_SOLID_DRESSING_IDS)
			expect(kitSolidity(`nature/${id}`), id).toBe('dressing');
		for (const id of NATURE_OPEN_IDS) expect(kitSolidity(`nature/${id}`), id).toBe('open');
	});

	it('stops the pilot on foot and shots at trunks, boulders, cacti, stumps and logs', () => {
		const solidIds: readonly NatureId[] = [
			'oak-a',
			'birch-a',
			'dead-tree',
			'joshua-tree',
			'boulder',
			'mesa-rock',
			'sandstone-c',
			'saguaro-b',
			'prickly-pear',
			'rock-b',
			'stump',
			'log-a'
		];
		for (const id of solidIds) {
			const { foot } = soloWorld(id);
			// Walk straight through (0, 0) from z = -7 to z = +7: must be stopped before crossing.
			const start = createPilot({ x: 0, y: 0, z: -7 }, 0);
			const walked = walkFoot(start, [{ x: 0, z: 7, within: 0.3 }], foot, PILOT, { seconds: 4 });
			expect(walked.reached, `${id}: pilot walks through solid`).toBe(0);
			expect(walked.pilot.position.z, `${id}: pilot crossed center`).toBeLessThan(0.5);

			// Shot aimed through the center at y = 0.4 m (hits low logs/stumps AND tall trunks/cacti).
			const shot = traceStraight(
				{ x: 0, y: 0.4, z: -8 },
				{ x: 0, y: 0, z: 1 },
				0,
				foot,
				[],
				BLASTER
			);
			expect(shot.lands, `${id}: shot passed through solid`).toBe('world');
			expect(shot.to.z, `${id}: shot hit z`).toBeLessThan(2);
		}
	});

	it('lets the pilot, shots and Invid sight pass straight through grass, ferns, flowers, bushes and vines', () => {
		const softIds: readonly NatureId[] = [
			'grass-a',
			'fern-a',
			'flower-yellow',
			'bush-a',
			'desert-shrub-a',
			'desert-grass',
			'vine'
		];
		for (const id of softIds) {
			const { foot, roam } = soloWorld(id);
			const start = createPilot({ x: 0, y: 0, z: -4 }, 0);
			const walked = walkFoot(start, [{ x: 0, z: 4, within: 0.3 }], foot, PILOT, { seconds: 4 });
			expect(walked.reached, `${id}: pilot stopped by soft plant`).toBe(1);

			const shot = traceStraight(
				{ x: 0, y: 0.3, z: -5 },
				{ x: 0, y: 0, z: 1 },
				0,
				foot,
				[],
				BLASTER
			);
			expect(shot.lands, `${id}: shot stopped by soft plant`).toBe('none');

			const eye = { x: 0, y: 1.5, z: -6 };
			const quarry = { position: { x: 0, y: 0, z: 6 }, afoot: true as const };
			expect(sees(roam, eye, { x: 0, y: 0, z: 0, w: 1 }, quarry), `${id}: sight`).toBe(true);
		}
	});

	it('lets the pilot walk, shoot and see through a rock arch opening, while its pillars block all three', () => {
		const { foot, roam } = soloWorld('rock-arch');
		// Through the open arch along z at x = 0.
		const through = walkFoot(
			createPilot({ x: 0, y: 0, z: -5 }, 0),
			[{ x: 0, z: 5, within: 0.3 }],
			foot,
			PILOT,
			{ seconds: 4 }
		);
		expect(through.reached).toBe(1);
		expect(
			traceStraight({ x: 0, y: 1.4, z: -6 }, { x: 0, y: 0, z: 1 }, 0, foot, [], BLASTER).lands
		).toBe('none');
		expect(
			sees(
				roam,
				{ x: 0, y: 1.4, z: -6 },
				{ x: 0, y: 0, z: 0, w: 1 },
				{ position: { x: 0, y: 0, z: 6 }, afoot: true }
			)
		).toBe(true);

		// Into the right pillar at x = +2.9: blocked for pilot, shots, and Invid sight.
		const pillar = walkFoot(
			createPilot({ x: 2.9, y: 0, z: -5 }, 0),
			[{ x: 2.9, z: 5, within: 0.3 }],
			foot,
			PILOT,
			{ seconds: 4 }
		);
		expect(pillar.reached).toBe(0);
		expect(
			traceStraight({ x: 2.9, y: 1.4, z: -6 }, { x: 0, y: 0, z: 1 }, 0, foot, [], BLASTER).lands
		).toBe('world');
		expect(
			sees(
				roam,
				{ x: 2.9, y: 1.4, z: -6 },
				{ x: 0, y: 0, z: 0, w: 1 },
				{ position: { x: 2.9, y: 0, z: 6 }, afoot: true }
			)
		).toBe(false);
	});

	it('hides the pilot from an Invid behind tall rocks, and never behind low rocks, stumps or grass', () => {
		const eye = { x: 0, y: 2.2, z: -10 };
		const ori = { x: 0, y: 0, z: 0, w: 1 };
		const standingPilot = { position: { x: 0, y: 0, z: 5 }, afoot: true as const };
		for (const id of ['boulder', 'mesa-rock', 'sandstone-c'] as const) {
			const { roam } = soloWorld(id);
			expect(sees(roam, eye, ori, standingPilot), `${id} should hide`).toBe(false);
		}
		for (const id of ['rock-a', 'stump', 'log-a', 'grass-a', 'bush-a', 'fern-a'] as const) {
			const { roam } = soloWorld(id);
			expect(sees(roam, eye, ori, standingPilot), `${id} should not hide`).toBe(true);
		}
	});

	it('stops the Cyclone at a desert boulder and saguaro in a live Earth run', () => {
		const all = dressCity(layout, { lowPower: false });
		const targets = [
			all.find((p) => p.item === 'nature/boulder' || p.item === 'nature/sandstone-c')!,
			all.find((p) => p.item === 'nature/saguaro-b')!
		];
		const bike = rules.drive!.cars.find((c) => c.cls === 'cyclone')!;
		const base = begin();
		const left = base.cars!.find((c) => c.id === bike.id)!;
		const mounted = stepRun(
			placePilot(base, rules, { x: left.x, y: left.y, z: left.z - 0.9 }, 0),
			use,
			rules
		).run;
		expect(mounted.drive?.cls).toBe('cyclone');

		for (const target of targets) {
			expect(target).toBeDefined();
			let run: Run = {
				...mounted,
				scouts: [],
				drive: {
					...mounted.drive!,
					x: target.x - 10,
					y: target.y,
					z: target.z,
					heading: Math.PI / 2,
					vx: 14,
					vz: 0
				}
			};
			let bumped = false;
			let bumpX = Infinity;
			for (let t = 0; t < 90; t++) {
				const step = stepRun(
					run,
					hands({ foot: () => ({ ...STAND_STILL, forward: 1, gas: true }) }),
					staysOn(rules)
				);
				run = step.run;
				if (!bumped && step.drive?.step?.bump !== undefined) {
					bumped = true;
					bumpX = run.drive!.x;
				}
			}
			expect(bumped, `${target.item}: Cyclone bumped solid`).toBe(true);
			expect(bumpX, `${target.item}: Cyclone stopped before center`).toBeLessThan(target.x);
		}
	});

	it('stops shots at placed desert cacti and boulders in the live Earth world', () => {
		const all = dressCity(layout, { lowPower: false });
		const saguaro = all.find((p) => p.item === 'nature/saguaro-b')!;
		expect(saguaro).toBeDefined();
		const from = { x: saguaro.x - 8, y: saguaro.y + 1.2, z: saguaro.z };
		const hit = raycast(footBoxes(sim.world), from, { x: 1, y: 0, z: 0 }, 16);
		expect(hit).not.toBeNull();
		expect(hit!).toBeLessThan(9);
	});
});
