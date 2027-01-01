// Whole waves against the Alpha Fighter (#4364): one can be won from the air, and not by
// going round and round out of reach. The pieces are airHunt.test.ts's.
import { describe, expect, it } from 'vitest';
import { startRun } from '../net/start';
import type { Run } from '../run';
import { circling, fighting, go, harm, mended, ups } from './airHunt.checks';
import { rulesOf } from './alphaFlight.checks';

/** Everybody that wave brings already on the ground round the town, the jet up. */
function wave(n: number) {
	const rules = rulesOf(5, `&alphahives=on&at=chase&wave=${n}`);
	const run = startRun(rules, {
		from: 'deck',
		speed: 0,
		stages: [{ kind: 'hangar', state: 'over' }]
	});
	expect(run.alphaFlight?.phase).toBe('fly');
	// Down sooner than they would be: what they do then is what this is about.
	const scouts = run.scouts!.flatMap((s) =>
		s.hive ? [] : s.flight?.sky ? [{ ...s, flight: { ...s.flight, sky: { leftMs: 1500 } } }] : [s]
	);
	return { rules, run: { ...run, scouts } as Run };
}
/** What is left of that wave, its reserve with it. */
const left = (run: Run, index: number) =>
	run.waves?.index === index && run.waves.phase === 'fighting'
		? ups(run).filter((s) => !s.hive).length + (run.waves.invidReserve?.queue.length ?? 0)
		: 0;

describe('a wave from the air (#4364)', () => {
	for (const n of [5, 7])
		it(`wave ${n} can be won without landing`, () => {
			const { rules, run } = wave(n);
			const end = go(run, 300, fighting, mended, (r) => left(r, n - 1) === 0, rules);
			expect(left(end, n - 1), 'left of it').toBe(0);
			expect(end.alphaFlight?.phase).toBe('fly');
		}, 240_000);

	for (const [wide, high] of [
		[300, 120],
		[500, 320],
		[700, 600]
	] as const)
		it(`going round and round at ${wide} m and ${high} m up is no way out of reach of wave 7`, () => {
			const { rules, run } = wave(7);
			let hurt = 0;
			go(
				run,
				75,
				(r, t) => ({ ...circling(wide, high, 0.5)(r, t), fire: () => true }),
				(step) => {
					hurt += harm(step.run);
					return mended(step);
				},
				undefined,
				rules
			);
			// More than the jet can take.
			expect(hurt).toBeGreaterThan(3);
		}, 240_000);
});
