// What the colony's cost bench stands on (#4066, ./colony.bench.md): off it is nothing but a look whether it is on, watching it changes nothing, and whoever is out of the picture is not posed. No times; a flood and the drawing are ./colony.bench.sweep.test.ts.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { shown } from '../../../src/core/earth/colony/shown';
import type { Run, RunRules } from '../../../src/core/run';
import { SCOUT_URL } from '../../../src/render/city/scoutModel';
import { SOLDIER_URL } from '../../../src/render/city/soldierModel';
import { loadInBabylon } from '../../assets/babylon';
import { added, fits, parse, report, type Row } from './colony.bench';
import { stage, type Files } from './colony.bench.page';
import {
	BENCH_SCENES,
	COURSE,
	go,
	noParts,
	open,
	quantiles,
	timed,
	TOWN,
	townRules,
	type Opening
} from './colony.bench.scene';
import { withoutColony } from './colony.inject';
import { seedsOf } from './protocol';

const played = (o: Opening, to: number): Run => go(open(o), to).run;

it('plays a development town, and none that is kept back', () => {
	expect([...seedsOf('development', { purpose: 'course' }).values()]).toContain(TOWN);
});

describe('off, as Earth ships', () => {
	/** How often a step looks whether there is a colony, with `units` of them. */
	const looks = (scene: Opening['scene'], units: number) => {
		let n = 0;
		const wrap = (rules: RunRules): RunRules => {
			const scouts = Object.defineProperty({ ...rules.scouts! }, 'colony', {
				get: () => void n++,
				enumerable: true
			});
			return { ...rules, scouts };
		};
		const by: number[] = [];
		const play = open({ scene, units, arm: 'directed', wrap });
		n = 0;
		go(play, 130, (run) => {
			by.push(n);
			n = 0;
			expect(run).not.toHaveProperty('colony');
			for (const s of run.scouts!) {
				expect(s).not.toHaveProperty('senses');
				expect(s).not.toHaveProperty('attention');
			}
		});
		return [...new Set(by)];
	};

	it('is the same few looks at one setting each step, however many there are and whatever happens', () => {
		const one = looks('quiet', 1);
		expect(one).toHaveLength(1);
		expect(one[0]).toBeLessThanOrEqual(5);
		expect(looks('quiet', 16)).toEqual(one);
		expect(looks('blasts', 5)).toEqual(one);
	});

	it('is what the game has without a word about it', () => {
		expect(townRules('').scouts).not.toHaveProperty('colony');
		expect(townRules('&colony=reference').scouts!.colony?.curious).toBeDefined();
	});
});

it('goes the same way timed, traced or let be, and only sensing goes as Directed does', () => {
	const at = { scene: 'blasts', units: 5 } as const;
	const reference = played({ ...at, arm: 'reference' }, 260);
	expect(reference.scouts!.some((s) => s.attention)).toBe(true);
	const parts = noParts();
	expect(played({ ...at, arm: 'reference', wrap: (r) => timed(r, parts) }, 260)).toEqual(reference);
	// Every part of it was clocked, or it was none of the time.
	for (const ms of Object.values(parts)) expect(ms).toBeGreaterThan(0);
	expect(played({ ...at, arm: 'reference', tells: true }, 260)).toEqual(reference);
	const senses = played({ ...at, arm: 'senses' }, 260);
	expect(withoutColony(senses)).toEqual(withoutColony(played({ ...at, arm: 'directed' }, 260)));
});

describe('what is drawn', () => {
	const file = (url: string) => `public${url}`;
	const data = (url: string) => `data:;base64,${readFileSync(file(url)).toString('base64')}`;
	let files: Files;
	beforeAll(async () => {
		await loadInBabylon(file(SCOUT_URL));
		files = { scout: data(SCOUT_URL), soldier: data(SOLDIER_URL) };
	});
	it('leaves whoever is out of the picture as they were', async () => {
		const play = go(open({ scene: 'blasts', units: 5, arm: 'reference' }), 65);
		const { scouts, colony } = play.run;
		const joints = async (looks: 'up' | 'on') => {
			const page = await stage(files, looks);
			const still = page.bones().length;
			page.pose(shown(scouts!, colony!.tick), play, true);
			const before = page.bones();
			page.render();
			const after = page.bones();
			page.dispose();
			expect(after).toHaveLength(still);
			return after.filter((v, k) => v !== before[k]).length;
		};
		expect(await joints('up')).toBe(0);
		expect(await joints('on')).toBeGreaterThan(20);
	});
});

describe('the command', () => {
	const q = (p95: number) => ({ p50: p95 / 2, p95, p99: p95 * 2 });
	const timing = (directed: number, reference: number, own: number): Row['timings'][number] => {
		const steps = { directed: q(directed), reference: q(reference) };
		const parts = { sense: q(own), reports: q(0), act: q(0), cues: q(0), all: q(own) };
		return { steps, after: steps, parts, ends: {} };
	};
	const row = (...timings: Row['timings']): Row => ({
		...{ scene: 'quiet', units: 16, timings },
		page: { plain: q(1), minds: q(2), shown: q(0), heard: q(0), plays: 0, silent: 0 }
	});

	it('sets each repeat beside its own Directed, and goes by the colony’s own clock', () => {
		const r = row(timing(1, 1.5, 0.4), timing(3, 3.2, 0.5), timing(2, 3, 1.4));
		const d = added(r, 'reference');
		expect([d.middle, d.least, d.most].map((v) => +v.toFixed(3))).toEqual([0.5, 0.2, 1]);
		expect(fits(r)).toBe(true);
		expect(fits(row(timing(1, 1, 1)))).toBe(false);
		expect(report([r])).toContain('| quiet | 16 | +0.50 [+0.20, +1.00] |');
	});

	it('takes its quantiles of the ticks themselves', () => {
		const all = Array.from({ length: 100 }, (_, k) => 100 - k);
		expect(quantiles(all)).toEqual({ p50: 51, p95: 96, p99: 100 });
	});

	it('plays the four live sizes unless told, and knows its words', () => {
		expect(parse([])).toMatchObject({ scenes: BENCH_SCENES, sizes: [1, 5, 10, 16], repeats: 3 });
		expect(parse(['--sizes', '20,50', '--scenes', 'flood']).sizes).toEqual([20, 50]);
		expect(() => parse(['--scenes', 'riot'])).toThrow('riot');
		expect(() => parse(['--sizes', '0'])).toThrow('whole');
		expect(() => parse(['--port', '1'])).toThrow('--port');
		expect(COURSE[0]).toBe('directed');
	});
});
