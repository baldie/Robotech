// Shock Troopers after somebody about a whole town (#3425): shared by its test and its sweep.
import { seeded } from '../breach/random';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { at, townOf } from './scout.checks';
import { trooperAt } from './trooper';
import { surfacings, watch } from './trooper.checks';
import { SHAKES } from './trooperStep';

/** One in town `seed` after somebody who goes from place to place for `minutes`, felt from as far as a Cyclone is so it is at them most of the time, and who then leaves town for good: how often it came up, and what was wrong. */
export function hunted(seed: number, minutes: number) {
	const { world } = townOf(seed);
	const rnd = seeded(seed);
	const spot = () => at((rnd() * 2 - 1) * 210, (rnd() * 2 - 1) * 130);
	let from: Vec3 = spot();
	let to = spot();
	let set = 0;
	// It keeps up with them while they are about, and burrows again only once they are far off (#3732).
	const gone = minutes * 60_000;
	const { steps } = watch(
		trooperAt(world, { x: 60, z: 40 }, 0),
		world,
		minutes * 60 + 90,
		(ms) => {
			if (ms >= gone) return at(0, -900);
			const long = Math.hypot(to.x - from.x, to.z - from.z);
			const k = ((ms - set) / 1000) * 6;
			// There, and stood a while.
			if (k > long + 60) [from, to, set] = [to, spot(), ms];
			const f = Math.min(1, k / Math.max(1, long));
			return at(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f);
		},
		(ms) => {
			if (ms >= gone) return {};
			const long = Math.hypot(to.x - from.x, to.z - from.z);
			const k = ((ms - set) / 1000) * 6;
			const f = Math.min(1, k / Math.max(1, long));
			const p = at(from.x + (to.x - from.x) * f, from.z + (to.z - from.z) * f);
			return k < long ? { shakes: [{ at: p, reach: SHAKES.engine }] } : {};
		}
	);
	const out = surfacings(world, steps);
	const up = steps.filter((x) => x.scout.trooper!.phase === 'up').length;
	const walking = steps.filter((x) => x.scout.trooper!.phase === 'up' && !x.scout.flight).length;
	const flew = steps.filter((x) => x.landed).length;
	// Its longest trip underground (s), from dug in to breaking out.
	let trip = 0;
	let under = 0;
	for (const { scout } of steps) {
		const { phase } = scout.trooper!;
		trip = phase === 'under' || phase === 'swell' ? trip + STEP_MS / 1000 : 0;
		under = Math.max(under, trip);
	}
	return {
		...out,
		under,
		upShare: up / steps.length,
		walkShare: walking / steps.length,
		flew
	};
}
