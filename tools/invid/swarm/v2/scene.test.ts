// Towns kept between runs (#4051): a run on one is the run it would have been on a new one.
import { beforeAll, describe, expect, it } from 'vitest';
import type { CitySim } from '../../../../src/core/city/simCity';
import { make, runCase, type Fact } from '../runner';
import { audited, canonical, checked, playJob, type Result } from './encounter';
import { alone, byId, sample } from './parity.checks';
import { Scenes } from './scene';

const jobs = sample();
let cold: Result[];
beforeAll(() => {
	cold = alone(jobs);
});

describe('a kept town', () => {
	it('gives every run as a new one does: each tick, what was said in it, and the whole run', () => {
		const scenes = new Scenes(3);
		const twice = [...jobs, ...jobs];
		const warm = twice.map((j) => ({
			...{ id: j.id, outcome: playJob(j, scenes), failed: null, audited: false }
		}));
		expect(warm).toEqual([...cold, ...cold]);
		expect(scenes.counts.lent).toBeGreaterThan(jobs.length);
		expect(scenes.counts.changed).toBe(0);
	});

	it('is really compared: the traces have a mark a second and the events are not nothing', () => {
		for (const { outcome } of cold) {
			expect(outcome!.trace!.states).toHaveLength(Math.ceil(outcome!.summary.ticks / 60));
			expect(new Set(outcome!.trace!.states).size).toBe(outcome!.trace!.states.length);
		}
		expect(new Set(cold.map((r) => r.outcome!.trace!.events)).size).toBe(jobs.length);
		expect(cold.some((r) => r.outcome!.watched!.events.length > 0)).toBe(true);
	});

	it('gives the same facts in full, not only the same hash of them', () => {
		const c = make({ scenario: 'stand', town: 7, rng: 1, scouts: 3, seconds: 1, mind: 'B' });
		const [a, b]: Fact[][][] = [[], []];
		const scenes = new Scenes();
		runCase(c, (t) => a!.push([...t.invid]));
		scenes.run(c);
		scenes.run(c, (t) => b!.push([...t.invid]));
		expect(scenes.counts).toEqual({ laid: 1, lent: 1, changed: 0 });
		expect(a).toHaveLength(60);
		expect(b).toEqual(a);
	});

	it('has nothing in it changed by the runs it was lent to', () => {
		const scenes = new Scenes();
		const seen: CitySim[] = [];
		const kept = () => [...scenes['kept'].values()].map((k) => k.sim);
		const text = (s: CitySim) => canonical([s.layout, s.dressing, s.world, s.brokenPanes]);
		const [five, shot] = jobs;
		playJob(five!, scenes);
		seen.push(...kept());
		const before = text(seen[0]!);
		playJob(shot!, scenes);
		playJob(five!, scenes);
		expect(kept()).toEqual([seen[0]]);
		expect(text(seen[0]!)).toBe(before);
	});
});

describe('a town is thrown away', () => {
	const c = make({ scenario: 'stand', town: 7, rng: 1, scouts: 1, seconds: 0.25 });
	const after = (meddle: (sim: CitySim) => void) => {
		const scenes = new Scenes();
		scenes.run(c);
		const [{ sim }] = [...scenes['kept'].values()] as unknown as [{ sim: CitySim }];
		scenes.run(c, ({ tick }) => {
			if (tick === c.horizon) meddle(sim);
		});
		return scenes;
	};
	it.each<[string, (sim: CitySim) => void]>([
		['a building fell', ({ world }) => world.fallen!.add(3)],
		[
			'a prop is gone',
			({ world }) => world.gone!.add(world.boxes.find((b) => b.placement)!.placement!)
		],
		['a box moved by a hair', ({ world }) => void (world.boxes[40]!.box.center.x += 1e-9)],
		['a box shrank', ({ world }) => void (world.boxes[40]!.box.half.y *= 0.5)],
		[
			'a rock sank',
			({ world }) => {
				const { box } = world.boxes.find((b) => b.rock)!;
				box.center = { ...box.center, y: box.center.y - 5 };
			}
		]
	])('if %s', (_, meddle) => {
		const scenes = after(meddle);
		expect(scenes.counts.changed).toBe(1);
		expect(scenes.size).toBe(0);
	});
	it('and not if nothing did', () => {
		expect(after(() => {}).counts).toEqual({ laid: 1, lent: 1, changed: 0 });
	});
	it('if its run did not end', () => {
		const scenes = new Scenes();
		const stop = () => {
			throw new Error('stop');
		};
		expect(() => scenes.run(c, stop)).toThrow('stop');
		expect(scenes.size).toBe(0);
	});
	it('if there are more than there is room for, the one used longest ago first', () => {
		const scenes = new Scenes(1);
		const other = make({ scenario: 'stand', town: 5, rng: 1, scouts: 1, seconds: 0.25 });
		for (const o of [c, c, other, c]) scenes.run(o);
		expect(scenes.counts).toEqual({ laid: 3, lent: 1, changed: 0 });
		expect(scenes.size).toBe(1);
	});
});

describe('an audit', () => {
	it('plays the same ones in any order, about as many as it says', () => {
		const ids = Array.from({ length: 1600 }, (_, id) => ({ id: `job ${id}` }));
		const n = ids.filter((j) => audited(j, 16)).length;
		expect(n).toBeGreaterThan(60);
		expect(n).toBeLessThan(140);
		expect(ids.some((j) => audited(j, 0))).toBe(false);
	});
	it('passes a run that is the same, and stops at one that is not', () => {
		const [five] = jobs;
		expect(byId([checked(five!, new Scenes(), 1)])).toEqual(byId([cold[0]!]));
		// A store that gives another run than was asked for.
		class Wrong extends Scenes {
			override run(...[c, ...rest]: Parameters<Scenes['run']>) {
				return super.run({ ...c, rng: c.rng + 1, invid: [...c.invid].reverse() }, ...rest);
			}
		}
		expect(() => checked(five!, new Wrong(), 1)).toThrow('went another way');
		expect(() => checked(five!, new Wrong(), 0)).not.toThrow();
	});
});

it('canonical text tells apart what JSON does not', () => {
	const all = [null, NaN, Infinity, -Infinity, -0, 0, new Map(), new Set(), {}, new Set([1])];
	expect(new Set(all.map(canonical)).size).toBe(all.length);
});
