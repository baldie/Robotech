// What cityRules.test.ts and cityRules.sweep.test.ts share (#2713).
import { citySim, type CitySim } from '../city/simCity';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import * as onFoot from '../onfoot';
import { NO_TEARS } from '../city/reliefRuin';
import type { Ruined } from '../city/ruinSim';
import { cityRulesData, type GuardianCode, type Press } from '.';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
/** Guardian's code with on foot's (#222), as the page loads it and the worker imports it. */
export const afoot: GuardianCode = { ...code, foot: onFoot };
export const SEED = 4242;
export const SEARCH = `?cityseed=${SEED}`;
export const city = { seed: SEED, lowPower: false, arrival: true };

/** A device the shape of today's: press latches a read clears, a stick that wanders. */
export function device() {
	const pending = new Set<Press>();
	let fire = false;
	let reads = 0;
	const take = (key: Press) => () => pending.delete(key);
	const input: RunInput = {
		launch: take('launch'),
		intent(): InputIntent {
			reads++;
			return {
				pitch: Math.sin(reads / 37) * 0.3,
				yaw: Math.cos(reads / 23) * 0.4,
				roll: 0,
				throttle: Math.min(1, 0.5 + reads * 0.001),
				boost: reads % 90 < 20
			};
		},
		transform: take('transform'),
		battloid: take('battloid'),
		fire: () => fire,
		missile: take('missile'),
		exit: take('exit'),
		drop: take('drop'),
		skip: take('skip')
	};
	return {
		input,
		/** Before step `t`: a transform now and then (Guardian on the city's boxes), a missile, the trigger in bursts. */
		beat(t: number) {
			if (t % 97 === 40) pending.add('transform');
			if (t % 61 === 30) pending.add('missile');
			fire = t % 50 < 12;
		}
	};
}

export const TICKS = 240;

export function play(start: Run, step: (run: Run, input: RunInput) => Run): Run {
	const d = device();
	let run = start;
	for (let t = 0; t < TICKS; t++) {
		d.beat(t);
		run = step(run, d.input);
	}
	return run;
}

export const direct = (rules: RunRules) => (run: Run, input: RunInput) =>
	stepRun(run, input, rules).run;

/** Every doll still to take (#2425: the run's word). */
export const all = () => true;
/** The run's record with building `id` come down and settled (#2425). */
export const fellAt = (id: number): Ruined => ({
	buildings: {
		hurt: {
			[id]: { hp: 0, level: 4, wound: true, rumbleAt: 0, fallAt: 4, settled: true, hits: [] }
		},
		pending: []
	},
	tears: NO_TEARS,
	thrown: []
});

/** The city's data for the test seed. */
export function data() {
	return cityRulesData(SEARCH, city);
}

export let shared: CitySim | null = null;
/** The test seed's city, built once (each build is most of a second). */
export function sim(): CitySim {
	return (shared ??= citySim(SEARCH, SEED, { lowPower: false, graze: data().graze }));
}
