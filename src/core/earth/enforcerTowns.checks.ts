// An Enforcer about a whole town (#3426): shared by its test and its sweep.
import { seeded } from '../breach/random';
import type { Vec3 } from '../math';
import { enforcerAt } from './enforcer';
import { watch, wrongs } from './enforcer.checks';
import { at, townOf } from './scout.checks';
import { SKYFALL } from './skyfall';

/** One in town `seed`, in from where it landed, feeling somebody's engine now here and now there for `minutes`: how far it went, how often it fired, how long it was ever stuck (s), and what was wrong. */
export function prowls(seed: number, minutes: number) {
	const { world } = townOf(seed);
	const rnd = seeded(seed);
	const from = rnd() * 2 * Math.PI;
	const out = SKYFALL.out - 80;
	let spot: Vec3 | null = null;
	let till = 40_000;
	const { s, steps } = watch(
		enforcerAt(world, { x: Math.sin(from) * out, z: Math.cos(from) * (out - 60) }, from + Math.PI),
		world,
		minutes * 60,
		() => null,
		(ms) => {
			if (ms > till) {
				spot = spot ? null : at((rnd() * 2 - 1) * 180, (rnd() * 2 - 1) * 110);
				till = ms + 25_000;
			}
			return spot ? { pulses: [{ at: spot, reach: 400, runs: true }] } : {};
		}
	);
	let stuck = 0;
	let most = 0;
	for (const { scout } of steps) {
		// Wanting to be somewhere, and going nowhere.
		const { phase, goal } = scout.enforcer!;
		const still = scout.speed < 0.05 && scout.heading === scout.before.heading;
		stuck = phase === 'walk' && goal && still ? stuck + 1 / 60 : 0;
		most = Math.max(most, stuck);
	}
	const fired = steps.filter((x) => x.begins).length;
	return { walked: s.walked, fired, stuck: most, wrong: wrongs(world, steps) };
}
