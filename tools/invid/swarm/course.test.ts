// The swarm course (#3510): one real case and the ends of a run, and by made-up results what fails it and what does not.
// ./course.*.sweep.test.ts play the whole of it.
import { describe, expect, it } from 'vitest';
import {
	askedOf,
	faultsIn,
	gaps,
	judge,
	judgeEnd,
	lineOf,
	LINGER,
	lossId,
	MODES,
	NEEDS,
	PLAN,
	planned,
	replayFor,
	sorted,
	SUSTAINED,
	watchEnd,
	type Result
} from './course';
import type { Finding } from './jams.run';
import { casesOf } from './protocol';
import type { Fact } from './runner';
import type { play } from './scenarios';

const [alone] = casesOf('development', ['development-01'], [{ total: 1, leaders: 0 }]);
const id = alone!.id;
const where = { case: id, mode: 'B' as const, town: 1, rng: 2, replay: replayFor(id, 'B') };

describe('one Scout alone', () => {
	it('is played three times over, and breaks nothing', () => {
		expect(judge(alone!, 'C')).toMatchObject({
			...{ case: id, outcome: 'played', failures: [], plays: 3 },
			met: ['alone']
		});
	});

	it.each(['killed', 'cleared'] as const)('is over once somebody is %s', (end) => {
		expect(judgeEnd(end, 'C')).toMatchObject({ outcome: 'played', failures: [], met: [end] });
	});
});

describe('a loop', () => {
	const loop: Finding = {
		...{ cause: 'jam', scope: 'wave', fromMs: 10_000, toMs: 18_000, ids: [2, 3, 4], up: 5 },
		...{ region: { x: 0, z: 0, r: 3 }, goals: ['quarry'], swarm: 0, overMs: null, most: 3 },
		...{ progress: { gained: 0, walked: 1, turns: 0 }, later: 0, also: 0 },
		...{ case: id, replay: where.replay, status: 'repeats' }
	};
	const of = (more: Partial<Finding>, cells?: Parameters<typeof sorted>[3]) => {
		const { failures, advice } = sorted([{ ...loop, ...more }], 90_000, where, cells);
		expect(failures.length + advice.length).toBe(1);
		return advice[0]?.spared ?? failures[0]!.cause;
	};

	it('fails it when it lasts, and says who, when and how to see it again', () => {
		const [f] = sorted([loop], 90_000, where).failures;
		expect(f).toMatchObject({ cause: 'loop', ids: [2, 3, 4], ticks: [600, 5400] });
		const line = lineOf(f!);
		for (const part of ['mode B', 'seed 1', 'Invid 2, 3, 4', 'ticks 600 to 5400', where.replay])
			expect(line).toContain(part);
	});

	it('is told and fails nothing if it is short, breaks off, will not repeat or is no cause to rely on', () => {
		expect(of({ overMs: loop.fromMs + SUSTAINED })).toBe('loop');
		expect(of({ overMs: loop.fromMs + SUSTAINED - 1 })).toBe('too short');
		expect(of({ later: 1 })).toBe('it came and went');
		expect(of({ status: 'inspect' })).toContain('not the same');
		expect(of({ cause: 'shuttle' })).toContain('shuttle');
	});

	it('is a lure at work round a cracked cell, for as long as one draws and no longer', () => {
		const cell = { crackedMs: 2000, at: { x: 5, z: 0 }, off: 30, calledMs: 10_000 };
		const quiet = cell.crackedMs + cell.calledMs + LINGER;
		expect(of({ overMs: quiet }, [cell])).toContain('cell');
		expect(of({ overMs: quiet + SUSTAINED }, [cell])).toBe('loop');
		expect(of({ overMs: quiet }, [{ ...cell, at: { x: 40, z: 0 } }])).toBe('loop');
	});
});

describe('the end of a run', () => {
	const player = { x: 0, y: 0, z: 0, riding: false, killed: false };
	const invid = (...up: [number, boolean][]) => up.map(([n, is]) => ({ id: n, up: is }) as Fact);
	const run = (ticks: Fact[][], end: 'horizon' | 'cleared' | 'killed', killed = false) => {
		const w = watchEnd();
		ticks.forEach((list, k) =>
			w.see({ tick: k + 1, invid: list, player: { ...player, killed: killed && !k } })
		);
		return w.faults({ end, ticks: ticks.length }).map((f) => [f.cause, f.evidence]);
	};

	it('is what the run says it is', () => {
		expect(run([invid([1, true]), invid([1, true])], 'horizon')).toEqual([]);
		expect(run([invid([1, true]), invid([1, false])], 'cleared')).toEqual([]);
		expect(run([invid([1, true])], 'cleared')).toEqual([
			['ending', 'it says cleared, and was horizon']
		]);
		expect(run([invid([1, false])], 'horizon')[0]![1]).toBe('it says horizon, and was cleared');
	});

	it('is the end: nothing goes on after it, and nobody gets up', () => {
		const on = run([invid([1, true]), invid([1, true])], 'horizon', true);
		expect(on).toContainEqual(['ending', 'went on after it was over (killed)']);
		const risen = run([invid([1, false], [2, true]), invid([1, true], [2, true])], 'horizon');
		expect(risen).toEqual([['ending', '1 got up again']]);
	});

	it('has no two Invid of one name', () => {
		expect(run([invid([1, true], [1, true])], 'horizon')).toEqual([
			['ids', 'two Invid are called 1']
		]);
	});
});

describe('what voids a case', () => {
	type Played = ReturnType<typeof play>;
	const made = (events: object[], again = 'd', outcome = 'invalid') =>
		({
			row: { outcome, faults: ['a script that did not come off'] },
			encounter: { digest: 'd', again, events }
		}) as unknown as Played;

	it('is told by its cause, with who and when', () => {
		const leak = (t: number, n: number) => ({ type: 'leak', t, id: n, what: 'saw through a wall' });
		const [f, ...rest] = faultsIn(made([leak(1000, 3), leak(2000, 1)]), where);
		expect(rest).toEqual([]);
		expect(f).toMatchObject({ cause: 'leak', ids: [1, 3], ticks: [60, 120] });
		expect(faultsIn(made([], 'other'), where)[0]!.cause).toBe('nondeterminism');
		expect(faultsIn(made([]), where)[0]).toMatchObject({
			...{ cause: 'invalid', evidence: 'a script that did not come off' }
		});
		expect(faultsIn(made([], 'd', 'played'), where)).toEqual([]);
	});
});

describe('the whole', () => {
	const result = (mode: Result['mode'], more: Partial<Result> = {}): Result => ({
		...{ case: id, mode, outcome: 'played', inputs: 'same', digest: 'd', met: NEEDS },
		...{ failures: [], advice: [], plays: 3 },
		...more
	});
	const said = (results: Result[]) => gaps([id], MODES, results).map((f) => [f.mode, f.evidence]);

	it('is whole only with each case there once in every mode, alike, and all met', () => {
		const all = MODES.map((m) => result(m));
		expect(said(all)).toEqual([]);
		expect(said(all.slice(0, 2))).toEqual([
			['B', 'never played'],
			['B', `never met: ${NEEDS.join(', ')}`],
			['C', 'never played'],
			['C', `never met: ${NEEDS.join(', ')}`]
		]);
		expect(said([...all, all[0]!])).toEqual([['shipped', 'counted 2 times']]);
		expect(said([...all.slice(0, 2), result('B', { inputs: 'other' }), all[3]!])).toEqual([
			['B', 'not the case shipped played']
		]);
		expect(said([...all.slice(0, 2), result('B', { met: NEEDS.slice(1) }), all[3]!])).toEqual([
			['B', 'never met: alone']
		]);
		expect(said([...all, result('A', { case: 'other', inputs: null })])).toEqual([
			['A', 'nobody planned it']
		]);
	});
});

describe('the command', () => {
	it('plays each kind of the plan once, in development towns and no others', () => {
		const { cases, modes, loss } = askedOf([]);
		expect(modes).toEqual(MODES);
		expect(cases).toHaveLength(PLAN.length);
		expect(cases.some((c) => c.leaders === 1)).toBe(true);
		expect(loss).toBe(true);
		expect(planned(24, [1, 5]).every((c) => c.split === 'development')).toBe(true);
		for (const args of [
			['--case', 'final-01/pursuit-weave/n1l0'],
			['--case', 'validation-01/pursuit-corner/n1l0'],
			['--case', 'development-01/pursuit-weave/n1l0'],
			['--case', id, '--towns', '2'],
			['--arm', 'D'],
			['--towns', '25'],
			['--sizes', '4'],
			['--split', 'final']
		])
			expect(() => askedOf(args), args.join(' ')).toThrow();
	});

	it('takes the command a failure gives', () => {
		for (const name of [...planned().map((c) => c.id), lossId(), 'ends/killed']) {
			const words = replayFor(name, 'C').split(' ').slice(3);
			const { cases, ends, loss, modes } = askedOf(words);
			expect([
				...cases.map((c) => c.id),
				...(loss ? [lossId()] : []),
				...ends.map((e) => `ends/${e}`)
			]).toEqual([name]);
			expect(modes).toEqual(['C']);
		}
	});
});
