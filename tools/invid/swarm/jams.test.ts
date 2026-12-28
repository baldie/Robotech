// The jam observer (#3503) on made-up traces: what is a jam, and what only looks like one.
import { describe, expect, it } from 'vitest';
import { JAMS, watchJams, type Doing, type Frame, type Seen } from './jams';
import { inspect, once, type Finding } from './jams.run';

const DT = 50;
type Now = Partial<Omit<Seen, 'id'>>;
/** What one does at `t` seconds. It is off to (0, 0) in a straight line unless it says otherwise; null: it is not there. */
type Life = (t: number) => Now | null;

function play(
	lives: readonly Life[],
	seconds: number,
	more: (t: number) => Partial<Frame> = () => ({})
) {
	const jams = watchJams();
	for (let k = 0; k * DT <= seconds * 1000; k++) {
		const t = (k * DT) / 1000;
		const invid = lives.flatMap((life, i): Seen[] => {
			const now = life(t);
			if (!now) return [];
			const { x = 0, z = 0 } = now;
			const to = now.to === undefined ? { x: 0, z: 0 } : now.to;
			const left = to ? Math.hypot(x - to.x, z - to.z) : 0;
			return [
				{
					...{ id: i + 1, up: true, judged: true, x, z, doing: 'move', goal: 'quarry', to, left },
					...{ contact: false, ...now }
				}
			];
		});
		jams.see({ ms: k * DT, invid, ...more(t) });
	}
	return jams.report();
}
const causes = (...args: Parameters<typeof play>) => play(...args).suspects.map((s) => s.cause);

const still =
	(x: number, z = 0): Life =>
	() => ({ x, z });
/** In from `from` metres at `pace`, and at its quarry's throat once there. */
const comes =
	(from: number, pace = 5, start = 0): Life =>
	(t) => {
		const x = Math.max(3, from - Math.max(0, t - start) * pace);
		return x > 3 ? { x } : { x, doing: 'claw', contact: Math.round((t * 1000) / DT) % 22 === 0 };
	};
/** Back and forth between x 20 and 20 + `wide`, there and back in `every` seconds. */
const swing = (t: number, wide = 6, every = 3) =>
	20 + wide * (1 - Math.abs(((t / every) % 1) * 2 - 1));

describe('one that is held fast', () => {
	it('is told once, with all that is needed to go and look', () => {
		const { suspects, ...rest } = play([still(20, 5), comes(60, 2)], 28);
		expect(suspects).toEqual([
			{
				...{ cause: 'stuck', scope: 'straggler', fromMs: 0, toMs: 8000, ids: [1], up: 2 },
				...{ region: { x: 20, z: 5, r: 0 }, goals: ['quarry'] },
				...{ progress: { gained: 0, walked: 0, turns: 0 }, swarm: 0.99 },
				...{ overMs: null, most: 1, later: 0 }
			}
		]);
		expect(rest.doing.move).toBeGreaterThan(0.9);
		expect(rest.suspectShare).toBeGreaterThan(0.3);
	});

	it('is not hidden by a goal that changes its name, nor by glancing about', () => {
		const fickle: Life = (t) => {
			const other = Math.floor(t * 2) % 2 === 1;
			return { x: 20, goal: other ? 'round 4' : 'quarry', to: { x: 0, z: other ? 30 : 0 } };
		};
		const nosy: Life = (t) => ({ x: 20, doing: t % 3 < 2 ? 'move' : 'look' });
		expect(causes([fickle], 20)).toEqual(['stuck']);
		// And it is one episode all along.
		expect(play([nosy], 40).suspects).toMatchObject([{ cause: 'stuck', later: 0, overMs: null }]);
	});

	it('is over when it goes on, and only counted if it comes back', () => {
		// 12 s stuck, 20 m on, and stuck again for good.
		const life: Life = (t) => ({ x: 60 - 5 * Math.min(4, Math.max(0, t - 12)) });
		const [s, ...more] = play([life], 40).suspects;
		expect(more).toEqual([]);
		expect(s).toMatchObject({ toMs: 8000, later: 1, overMs: null });
		expect(play([life], 16).suspects[0]!.overMs).toBeLessThan(14_000);
	});

	it('is a wave where it is most of them, however far apart they stand', () => {
		const five = [20, 40, 60, 80, 100].map((x) => still(x));
		expect(play(five, 10).suspects).toMatchObject([{ cause: 'stuck', scope: 'wave', most: 5 }]);
		const lives = [...five.slice(0, 2), ...Array.from({ length: 10 }, () => comes(90, 2))];
		expect(play(lives, 10).suspects).toMatchObject([{ scope: 'straggler', ids: [1, 2] }]);
	});
});

describe('one that is not', () => {
	it('gets on by fits and starts', () => {
		expect(
			causes([(t) => ({ x: 90 - 2.5 * (Math.floor(t / 5) + Math.min(1, t % 5)) })], 60)
		).toEqual([]);
	});

	it.each(['claw', 'tend', 'look', 'wait', 'called', 'post', 'blocked', 'idle'] as const)(
		'is about something else: %s',
		(doing: Doing) => {
			const { suspects, doing: spent } = play([() => ({ x: 20, doing })], 60);
			expect(suspects).toEqual([]);
			expect(spent[doing]).toBe(1);
		}
	);

	it('dies, is taken away, is put elsewhere, or belongs to another wave', () => {
		// Stuck 6 s, twice: only together would that be long enough.
		const twice = (t: number) => ({ x: t < 6 ? 20 : 20.2 });
		expect(causes([twice], 12)).toEqual(['stuck']);
		expect(causes([(t) => ({ ...twice(t), up: t < 6 || t > 6.2 })], 12)).toEqual([]);
		expect(causes([(t) => (t < 6 || t > 6.2 ? twice(t) : null)], 12)).toEqual([]);
		expect(causes([(t) => ({ x: t < 6 ? 20 : 80 })], 12)).toEqual([]);
		expect(causes([twice], 12, (t) => ({ wave: t < 6 ? 1 : 2 }))).toEqual([]);
		expect(causes([twice], 12, (t) => (t < 6 ? {} : { ms: t * 1000 + 5000 }))).toEqual([]);
	});

	it('is watched as closely in a wave whose clock begins again', () => {
		const clock = (t: number) => (t < 30 ? { wave: 1 } : { wave: 2, ms: (t - 30) * 1000 });
		const life: Life = (t) => (t < 30 ? { x: 20, doing: 'tend' } : { x: 20 });
		expect(play([life], 40, clock).suspects).toMatchObject([{ fromMs: 0, toMs: 8000 }]);
	});
});

describe('a pack', () => {
	const four = [20, 24, 28, 32];
	it('of which nobody gets through is a jam, though they jostle', () => {
		const lives = four.map((x, k): Life => (t) => ({ x, z: 0.9 * Math.sin(3 * t + k) }));
		const [s, ...more] = play(lives, 20).suspects;
		expect(more).toEqual([]);
		expect(s).toMatchObject({ cause: 'jam', scope: 'wave', ids: [1, 2, 3, 4], swarm: 0 });
	});

	it('that lets one by every few seconds is a queue', () => {
		// One comes up from behind and goes by them every 6 s; they stand all the while.
		const goer =
			(k: number): Life =>
			(t) =>
				t < 6 * k ? null : comes(45, 5, 6 * k)(t);
		const lives = [...four.map((x) => still(x)), ...Array.from({ length: 6 }, (_, k) => goer(k))];
		const queue = play(lives.slice(0, 10), 34);
		expect(queue.suspects).toEqual([]);
		expect(queue.queuedShare).toBeGreaterThan(0.1);
		// With nobody more to come, it is one no longer.
		expect(causes(lives, 60)).toEqual(['jam']);
		// Nor is it one for somebody stuck by itself.
		expect(causes(lives.slice(3), 34)).toEqual(['stuck']);
	});

	it('that closes up as each goes is one too', () => {
		const lives = Array.from({ length: 8 }, (_, k): Life => (t) => {
			const goes = 3 + 6 * k;
			if (t >= goes) return comes(20, 5, goes)(t);
			const gone = Math.max(0, (t - 3) / 6);
			const closed = Math.floor(gone) + Math.min(1, (gone % 1) * 6);
			return { x: 20 + 4 * (k - Math.min(k, gone > 0 ? closed : 0)) };
		});
		expect(causes(lives, 60)).toEqual([]);
	});

	it('behind one with its claws in somebody is a queue, and told as one', () => {
		const lives = [comes(8), ...[7, 11, 15, 19].map((x) => still(x))];
		const report = play(lives, 60);
		expect(report.suspects).toEqual([]);
		expect(report.queuedShare).toBeGreaterThan(0.5);
	});

	it('is no better off for one that got there by another way, or that passes the other way', () => {
		const lives = four.map((x) => still(x + 30));
		expect(causes([...lives, comes(40)], 30)).toEqual(['jam']);
		const passer: Life = (t) => ({ x: 45 + 5 * t, z: 4, goal: 'round 1', to: { x: 300, z: 4 } });
		expect(causes([...lives, passer], 9)).toEqual(['jam']);
	});

	it('is let go by a body in the way being removed', () => {
		const lives = [
			(t: number) => (t < 7 ? { x: 20, judged: false } : null),
			...[24, 28, 32].map((x): Life => (t) => ({ x: Math.max(3, x - 5 * Math.max(0, t - 7)) }))
		];
		expect(causes(lives, 12)).toEqual([]);
	});
});

describe('back and forth', () => {
	it('is told, whether its goal keeps its name or not', () => {
		expect(causes([(t) => ({ x: swing(t) })], 30)).toEqual(['shuttle']);
		const torn: Life = (t) => {
			const out = (t / 3) % 1 < 0.5;
			return { x: swing(t), goal: out ? 'place 1' : 'place 2', to: { x: out ? 40 : 0, z: 0 } };
		};
		expect(play([torn], 30).suspects).toMatchObject([
			{ cause: 'shuttle', scope: 'straggler', region: { x: 23 } }
		]);
	});

	it('is told of long legs too, given longer', () => {
		const [s] = play([(t) => ({ x: swing(t, 30, 12) })], 60).suspects;
		expect(s).toMatchObject({ cause: 'shuttle' });
		expect(s!.toMs - s!.fromMs).toBeGreaterThan(25_000);
	});

	it('is not going round a house, or from place to place, or after somebody who does it', () => {
		// Its way left goes down all the time, though it ends up where it began.
		const round: Life = (t) => ({
			...{ x: 30 + 8 * Math.cos(t / 1.6), z: 8 * Math.sin(t / 1.6) },
			left: 300 - 5 * t
		});
		expect(causes([round], 50)).toEqual([]);
		const places: Life = (t) => {
			const [k, on] = [Math.floor(t / 4), t % 4];
			const [a, b] = k % 2 ? [20, 0] : [0, 20];
			return {
				...{ x: a + (b - a) * Math.min(1, on / 3), z: 3 * k, goal: `place ${k}` },
				...{ to: { x: b, z: 3 * k }, doing: on < 3 ? 'move' : 'look' }
			};
		};
		expect(causes([places], 60)).toEqual([]);
		expect(causes([(t) => ({ x: swing(t), to: { x: swing(t) - 8, z: 0 } })], 60)).toEqual([]);
	});
});

describe('what is written out', () => {
	it('is one a cause, and few names, of any number of them', () => {
		const lives = Array.from({ length: 50 }, (_, k): Life => (t) => ({
			...{ x: 20 + 6 * k, goal: `round ${k}`, z: t % 40 < 20 ? 0 : 5 * ((t % 40) - 20) }
		}));
		const { suspects } = play(lives, 90);
		expect(new Set(suspects.map((s) => s.cause)).size).toBe(suspects.length);
		expect(suspects[0]!.goals).toHaveLength(JAMS.names + 1);
		expect(suspects[0]!.goals.at(-1)).toBe('and 44 more');
	});

	it('is for somebody to look at until it has come out the same twice', () => {
		const report = play([still(20)], 10);
		const runs = (digests: string[]) => () =>
			({ report, summary: { digest: digests.shift()! } }) as ReturnType<
				NonNullable<Parameters<typeof inspect>[2]>
			>;
		const c = { id: 'made up' } as Parameters<typeof inspect>[0];
		expect(inspect(c, 'again', runs(['a', 'a'])).findings).toMatchObject([
			{ case: 'made up', replay: 'again', status: 'repeats' }
		]);
		expect(inspect(c, 'again', runs(['a', 'b'])).findings[0]!.status).toBe('inspect');
	});

	it('has one place in a town once, however many cases met it', () => {
		const [s] = play([still(20)], 10).suspects;
		const f = { ...s!, case: 'a', replay: '', status: 'repeats', also: 0 } as Finding;
		const all = [
			{ town: 1, findings: [f] },
			{ town: 1, findings: [f] },
			{ town: 2, findings: [f] }
		];
		expect(once(all).map((o) => o.also)).toEqual([1, 0]);
	});
});
