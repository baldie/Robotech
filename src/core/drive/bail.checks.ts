// What the tests of jumping off at speed ask of a bike with nobody on it (#3816).
import { pushClear } from '../onfoot/pilot';
import type { Run, RunRules } from '../run';
import { CYCLONE_SIZE } from './cyclone';
import { carsWorld, type MovedCar } from './drive';

export { rollingShown, runsLoose } from './bail';
export { CYCLONE_FLAT_OUT } from './cyclone';

/** How far (m) the wheels of `b` are into a wall or a car, on plan. */
export function pushedInto(b: MovedCar, run: Run, rules: RunRules): number {
	const world = carsWorld(rules.foot!.world, rules.drive!.cars, run.cars, b.id);
	const { hw, hd, h } = CYCLONE_SIZE;
	const near = world.near(b.x, b.z, 3, b.y - 3, b.y + 5);
	const off = hd - hw;
	return Math.max(
		...[off, -off].map((by) => {
			const c = { x: b.x + Math.sin(b.heading) * by, z: b.z + Math.cos(b.heading) * by };
			const was = { ...c };
			// Over what it rolls up: a kerb, and what each end stands on.
			pushClear(near, c, b.y + 0.9, b.y + h, hw);
			return Math.hypot(c.x - was.x, c.z - was.z);
		})
	);
}
