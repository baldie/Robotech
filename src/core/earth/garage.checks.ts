// What garage.test.ts (a few seeds) and garage.sweep.test.ts (many) both hold the garages to (#2902).
import { expect } from 'vitest';
import { reachOf } from '../collision/reach';
import { LAYER } from '../world/layers';
import { fallenBox } from '../worldStep';
import {
	GARAGE,
	garageApron,
	garageBoxes,
	garageFor,
	garageFront,
	garagePlan,
	within,
	type Garage
} from './garage';
import { openGround } from './openGround';
import { apart, townOf } from './scout.checks';
import { TOWN } from './town';

/** The furthest a wreck in town can be from anywhere: every corner of it, and its middle. */
const WRECKS = [-1, 0, 1].flatMap((i) =>
	[-1, 0, 1].map((j) => ({ x: i * TOWN.mainReach, z: j * TOWN.sideReach }))
);

/** The garages of `seed`'s town: clear, reachable whatever has come down, and one always far from the wreck. */
export function checkGarages(seed: number): void {
	const { sim } = townOf(seed);
	const garages = sim.layout.garages ?? [];
	expect(garages.length, `seed ${seed}, garages`).toBe(GARAGE.count);
	const boxes = sim.world.boxes;
	const solid = LAYER.BUILDING | LAYER.STRUCTURE | LAYER.CAR | LAYER.POST | LAYER.DRESSING;
	garages.forEach((g: Garage, k) => {
		const at = `seed ${seed}, garage ${k}`;
		const [plan, apron] = [garagePlan(g), garageApron(g)];
		const { shell, door } = garageBoxes(g);
		const own = new Set<string>([...shell, door].map((b) => JSON.stringify(b)));
		// Its own walls, roof, side bench/awning and door are the only things in it, and nothing is before it.
		const inIt = boxes.filter(({ box: b, layers }) => {
			if (!(layers & solid) || b.center.y - b.half.y > GARAGE.tall) return false;
			const r = reachOf(b);
			if (r.x > 100 || r.z > 100) return false;
			return [plan, apron].some(
				(a) =>
					b.center.x + r.x > a.x0 + 0.01 &&
					b.center.x - r.x < a.x1 - 0.01 &&
					b.center.z + r.z > a.z0 + 0.01 &&
					b.center.z - r.z < a.z1 - 0.01
			);
		});
		expect(inIt.length, `${at}, what stands in or before it`).toBe(own.size);
		for (const { box: b } of inIt) expect(own.has(JSON.stringify(b)), at).toBe(true);
		// Never the house that fell, nor under it.
		sim.layout.buildings.forEach((_, id) => {
			const f = fallenBox(sim.layout, id)!;
			for (const x of [plan.x0, g.x, plan.x1])
				for (const z of [plan.z0, g.z, plan.z1])
					expect(within(f, x, z, GARAGE.crush), `${at}, under house ${id}`).toBe(false);
		});
	});
	for (const wreck of WRECKS) {
		const k = garageFor(garages, wreck)!;
		expect(apart(garages[k]!, wreck), `seed ${seed}, across town`).toBeGreaterThan(130);
	}
	// With any one house down, and all of them.
	const all = sim.layout.buildings.map((_, id) => id);
	const { x, z } = sim.spawn.position;
	for (const fallen of [[], all, ...all.filter((id) => id % 5 === seed % 5).map((id) => [id])]) {
		const ground = openGround(sim.layout, boxes, fallen);
		garages.forEach((g, k) => {
			const to = garageFront(g);
			const end = ground.way({ x, z }, to).at(-1) ?? { x, z };
			expect(apart(end, to), `seed ${seed}, to garage ${k}, down: ${fallen}`).toBeLessThan(0.1);
		});
	}
}
