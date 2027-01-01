// Whole waves against the Alpha Fighter (#4364): one can be won from the air, and not by
// going round and round out of reach. The pieces are airHunt.test.ts's.
import { describe, expect, it } from 'vitest';
import { startRun } from '../net/start';
import type { Run, RunStep } from '../run';
import {
	circling,
	fighting,
	go,
	grounded,
	harm,
	keepingOff,
	mended,
	told,
	ups
} from './airHunt.checks';
import { ALPHA_FLIGHT } from './alphaFlight';
import { rulesOf } from './alphaFlight.checks';

/** Everybody that wave brings already on the ground round the town, the jet up. */
function wave(n: number, leftMs = 1500) {
	const rules = rulesOf(5, `&alphahives=on&at=chase&wave=${n}`);
	const run = startRun(rules, {
		from: 'deck',
		speed: 0,
		stages: [{ kind: 'hangar', state: 'over' }]
	});
	expect(run.alphaFlight?.phase).toBe('fly');
	// Down sooner than they would be: what they do then is what this is about.
	const scouts = run.scouts!.flatMap((s) =>
		s.hive ? [] : s.flight?.sky ? [{ ...s, flight: { ...s.flight, sky: { leftMs } } }] : [s]
	);
	return { rules, run: { ...run, scouts } as Run };
}
/** What is left of that wave, its reserve with it. */
const left = (run: Run, index: number) =>
	run.waves?.index === index && run.waves.phase === 'fighting'
		? ups(run).filter((s) => !s.hive).length + (run.waves.invidReserve?.queue.length ?? 0)
		: 0;

/** The jet's tank and its hull as its hangar would have them. */
const refilled = (step: RunStep): Run => {
	const run = mended(step);
	const jet = run.alphaHangar?.jet;
	if (!jet || jet.fuel > 60) return run;
	const full = { ...jet, fuel: ALPHA_FLIGHT.tank };
	return { ...run, alphaHangar: { ...run.alphaHangar!, jet: full } };
};

describe('a wave from the air (#4364)', () => {
	it('wave 5 can be won in one flight, with what the jet has', () => {
		// The same pilot from three starts: one unlucky one is no matter.
		const won = [1500, 2300, 2700].filter((leftMs) => {
			const { rules, run } = wave(5, leftMs);
			const end = go(run, 170, fighting(), undefined, (r) => !r.alphaFlight || !left(r, 4), rules);
			return !left(end, 4) && end.alphaFlight?.phase === 'fly' && harm(end) < ALPHA_FLIGHT.hull;
		});
		expect(won.length).toBeGreaterThanOrEqual(2);
	}, 240_000);

	it('so can wave 7, its Royal Command Battloid with it, by one who goes home to mend', () => {
		const { rules, run } = wave(7);
		const end = go(run, 420, fighting(), refilled, (r) => !left(r, 6), rules);
		expect(left(end, 6), 'left of it').toBe(0);
	}, 240_000);

	for (const [wide, high] of [
		[300, 120],
		[500, 320],
		[700, 600]
	] as const)
		it(`going round and round at ${wide} m and ${high} m up wins nothing of wave 7, and costs the jet`, () => {
			const { rules, run } = wave(7);
			const flight = circling(wide, high, 0.5);
			let hurt = 0;
			const seconds = 75;
			const end = go(
				run,
				seconds,
				(r, t) => ({ ...flight(r, t), fire: () => true, missile: () => t % 20 === 0 }),
				(step) => {
					hurt += harm(step.run);
					return mended(step);
				},
				undefined,
				rules
			);
			expect(left(end, 6)).toBeGreaterThan(9);
			// At that rate it is lost before its tank is dry.
			expect((hurt * ALPHA_FLIGHT.tank) / seconds).toBeGreaterThan(ALPHA_FLIGHT.hull);
		}, 240_000);

	it('nor does keeping out of their reach, and firing from there', () => {
		const { rules, run } = wave(5);
		const end = go(run, 90, keepingOff(450), undefined, undefined, rules);
		expect(left(end, 4)).toBeGreaterThan(9);
	}, 240_000);
});

describe('with no jet up (#4364)', () => {
	for (const n of [5, 7, 8])
		it(`wave ${n} is to the last digit what it is without any of this`, () => {
			const rules = rulesOf(5, `&alphahives=on&at=chase&wave=${n}`);
			const start = startRun(rules, { from: 'deck', speed: 0, stages: [] });
			expect(start.alphaFlight).toBeUndefined();
			expect(told(rules, start, 60)).toEqual(told(grounded(rules), start, 60));
		}, 240_000);
});
