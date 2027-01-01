/** What the v2 runner's tests hold it to (#4051): short jobs of every sort, and v1's way of playing them. */
import { seeded } from '../../../../src/core/breach/random';
import type { SwarmCase } from '../cases';
import { make } from '../runner';
import { played, type Job, type Result } from './encounter';

const watch = { role: 'contact' } as const;
const job = (id: string, c: SwarmCase, more: Partial<Job> = {}): Job => ({
	...{ id, case: { ...c, id }, trace: true, watch: { ...watch, total: c.invid.length } },
	...more
});

/** The Cyclone ridden at an angle off the main street of town 7: it knocks something down for good. */
export function wrecker(seconds = 10): Job {
	const c = make({ scenario: 'ride', town: 7, rng: 1, scouts: 1, seconds });
	const player = { ...c.player, yaw: c.player.yaw - 0.5 };
	return job('wrecker', { ...c, player, script: [{ from: 0, ticks: 600, foot: { gas: true } }] });
}

/** Two towns, all three minds, a Soldier, a kill and shots. */
export function sample(): Job[] {
	const stand = { scenario: 'stand', town: 7, rng: 1, seconds: 2 } as const;
	const five = make({ ...stand, scouts: 5, mind: 'B' });
	const led = make({ ...stand, scouts: 3, soldiers: 1, mind: 'B' });
	const shoot = [{ from: 30, ticks: 1, press: ['shoot'] as const }];
	return [
		job('five', five),
		job('shot at', { ...five, script: shoot }, { tells: true }),
		job('led', { ...led, kills: [{ id: 4, tick: 60 }] }, { orderLog: true }),
		job('shipped', make({ ...stand, town: 5, scouts: 3 })),
		job('ridden', make({ ...stand, scenario: 'ride', scouts: 2, mind: 'A' }))
	];
}

/** Each played alone, one after another, on a town of its own: what every other way has to come to. */
export const alone = (jobs: readonly Job[]): Result[] => jobs.map((j) => played(j));

/** `list` in another order, the same every time. */
export function shuffled<T>(list: readonly T[]): T[] {
	const rnd = seeded(4051);
	return list
		.map((item) => ({ item, at: rnd() }))
		.sort((a, b) => a.at - b.at)
		.map(({ item }) => item);
}
/** Results without word of who was played twice, by their names. */
export const byId = (results: readonly Result[]) =>
	Object.fromEntries(results.map(({ id, outcome, failed }) => [id, { outcome, failed }]));
