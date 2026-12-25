import { describe, expect, it } from 'vitest';
import { BUDGET_PATH, PROFILE, readBudget } from './budget.ts';
import {
	formatReport,
	judge,
	makeBudget,
	middleRun,
	stableName,
	summarize,
	type Fetch
} from './judge.ts';

const fetches: Fetch[] = [
	{ path: '/', bytes: 5_000, endMs: 600 },
	{ path: '/bundle/main-AbCd12_-.js', bytes: 200_000, endMs: 2_000 },
	{ path: '/assets/earth/clouds-band-a.webp', bytes: 1_900_000, endMs: 20_000 },
	{ path: '/bundle/chunk-zz99YY00.js', bytes: 50_000, endMs: 30_000 },
	{ path: '/bundle/chunk-aa11BB22.js', bytes: 10_000, endMs: 31_000 },
	// After the player can fly: not first play.
	{ path: '/assets/city/kit.bin', bytes: 9_000_000, endMs: 90_000 }
];

describe('stableName', () => {
	it("drops Vite's 8 character hash under /bundle/", () => {
		expect(stableName('/bundle/main-AbCd12_-.js')).toBe('/bundle/main.js');
		expect(stableName('/bundle/Battle Stations-T-4sWytc.m4a')).toBe('/bundle/Battle Stations.m4a');
		expect(stableName('/bundle/abstractEngine.pure-N03cXioO.js')).toBe(
			'/bundle/abstractEngine.pure.js'
		);
	});
	it('leaves unhashed paths alone', () => {
		expect(stableName('/assets/earth/clouds-band-a.webp')).toBe('/assets/earth/clouds-band-a.webp');
		expect(stableName('/')).toBe('/');
	});
});

describe('summarize', () => {
	const m = summarize(fetches, { firstFrameMs: 10_000, flyMs: 60_000 });
	it('counts bytes that arrived before each moment', () => {
		expect(m.firstFrameBytes).toBe(205_000);
		expect(m.flyBytes).toBe(2_165_000);
		expect(m.flyRequests).toBe(5);
	});
	it('lists the assets on the path, largest first, same names merged', () => {
		expect(m.assets.map((a) => a.name)).toEqual([
			'/assets/earth/clouds-band-a.webp',
			'/bundle/main.js',
			'/bundle/chunk.js',
			'/'
		]);
		expect(m.assets.find((a) => a.name === '/bundle/chunk.js')?.bytes).toBe(60_000);
	});
});

describe('judge', () => {
	const today = summarize(fetches, { firstFrameMs: 10_000, flyMs: 60_000 });
	const budget = makeBudget(today, 'p');

	it('sets the budget at today plus 10%', () => {
		expect(budget.flyBytes).toBe(Math.ceil(2_165_000 * 1.1));
		expect(budget.flyMs).toBe(66_000);
		expect(budget.assets['/bundle/main.js']).toBe(200_000);
	});

	it('passes today, and growth inside the margin', () => {
		expect(judge(today, budget).ok).toBe(true);
		const slower = { ...today, flyMs: 65_000 };
		expect(judge(slower, budget).ok).toBe(true);
	});

	it('fails past the margin and names what grew, largest first', () => {
		const grown = summarize(
			[
				...fetches.filter((f) => f.path !== '/bundle/main-AbCd12_-.js'),
				{ path: '/bundle/main-XyXy0000.js', bytes: 230_000, endMs: 2_000 },
				{ path: '/bundle/audio-QqQq1111.ogg', bytes: 400_000, endMs: 40_000 }
			],
			{ firstFrameMs: 10_000, flyMs: 60_000 }
		);
		const v = judge(grown, budget);
		expect(v.ok).toBe(false);
		// main.js grew 30 kB inside the first frame's 205 kB too, so both byte limits are over.
		expect(v.over).toHaveLength(2);
		expect(v.over[0]).toMatch(/Bytes before the first frame/);
		expect(v.over[1]).toMatch(/Bytes before the player can fly/);
		expect(v.grew).toEqual([
			{ name: '/bundle/audio.ogg', before: 0, now: 400_000 },
			{ name: '/bundle/main.js', before: 200_000, now: 230_000 }
		]);
		const report = formatReport(grown, budget).join('\n');
		expect(report).toMatch(/OVER THE FIRST-PLAY BUDGET/);
		expect(report).toMatch(/\/bundle\/audio\.ogg \(new on the path\)/);
	});

	it('fails on time alone, and says no asset grew', () => {
		const v = judge({ ...today, flyMs: 70_000 }, budget);
		expect(v.ok).toBe(false);
		expect(v.over[0]).toMatch(/Time to fly: 70\.0 s is over the budget of 66\.0 s/);
		expect(formatReport({ ...today, flyMs: 70_000 }, budget).join('\n')).toMatch(
			/No single asset grew/
		);
	});
});

describe('middleRun', () => {
	const run = (flyMs: number) => summarize(fetches, { firstFrameMs: 10_000, flyMs });
	it('takes the whole run with the middle time to fly, whatever order they came in (#3101)', () => {
		const middle = run(71_000);
		expect(middleRun([run(73_500), run(70_000), middle])).toBe(middle);
	});
	it('still fails a build that is over on two runs of three', () => {
		const b = makeBudget(run(60_000), 'test');
		expect(judge(middleRun([run(66_100), run(60_000), run(66_200)]), b).ok).toBe(false);
		expect(judge(middleRun([run(66_100), run(60_000), run(60_100)]), b).ok).toBe(true);
	});
});

describe('the committed budget', () => {
	it('exists, on the profile the tool measures', () => {
		const b = readBudget(BUDGET_PATH);
		expect(b).not.toBeNull();
		expect(b!.profile).toBe(PROFILE.name);
		expect(b!.flyBytes).toBeGreaterThan(0);
		expect(b!.flyMs).toBeGreaterThan(0);
	});
});
