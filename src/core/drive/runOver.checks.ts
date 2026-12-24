// What runOver.test.ts plays on: the Veritech walking over a car (#2879).
import type { MovedCar } from './drive';
import type { Run, RunInput, RunRules } from '../run';
import * as onFoot from '../onfoot';

/** Straight ahead on its legs. */
export const walkOn: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: -1, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
	foot: () => onFoot.STAND_STILL
};

/** A whole car on the street with none other near it, so what it costs is its own. */
export function loneCar(rules: RunRules) {
	const { cars, condition } = rules.drive!;
	rules.street!.stand(undefined, 0);
	return cars.find(
		(c) =>
			Math.abs(c.y) < 0.5 &&
			condition(c.id) === 'whole' &&
			!cars.some((o) => o !== c && Math.hypot(o.x - c.x, o.z - c.z) < 16)
	)!;
}

/** Car `id` as the player left it, whole, where the city parked it. */
export function leftWhere(rules: RunRules, id: number): MovedCar {
	const { cars, tuning } = rules.drive!;
	const { x, y, z, heading, cls } = cars[id]!;
	return { id, x, y, z, heading, health: tuning.classes[cls].health, dead: false };
}

/** `run` with its machine on its legs in `form`, `back` m short of car `id` and facing along it. */
export function shortOf(
	run: Run,
	rules: RunRules,
	id: number,
	form: 'guardian' | 'battloid',
	back = 10
): Run {
	const c = rules.drive!.cars[id]!;
	const { tuning } = rules.guardian!;
	const up = form === 'battloid' ? tuning.battloid.footHeight : tuning.footHeight;
	const position = {
		x: c.x - Math.sin(c.heading) * back,
		y: c.y + up,
		z: c.z - Math.cos(c.heading) * back
	};
	const orientation = { x: 0, y: Math.sin(c.heading / 2), z: 0, w: Math.cos(c.heading / 2) };
	const craft = { ...run.craft, position, orientation, speed: 0 };
	return {
		...run,
		lead: null,
		craft,
		craftBefore: craft,
		mode: {
			...run.mode!,
			form,
			progress: 1,
			stand: form === 'battloid' ? 1 : 0,
			grounded: true
		}
	};
}
