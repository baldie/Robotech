// The Flowers of Life in a run's rules and its start (#3227): what core/net
// wires up. How they play is core/earth's flower tests.
import { describe, expect, it } from 'vitest';
import { atFlowers, pickShotFlower } from '../earth/flowers';
import { patches, rules, sim } from '../earth/flowers.checks';
import { dataOf } from '../earth/scout.checks';
import { citySim } from '../city/simCity';
import { city, code } from '../players/stepWorld.checks';
import { useOffer } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const from = (...stages: RunStart['stages']): RunStart => ({ from: 'deck', speed: 0, stages });

describe('the Flowers of Life in a run’s rules (#3227)', () => {
	it('brings the town’s own patches, every one ripe as a run starts', () => {
		expect(rules.flowers?.at).toEqual(patches);
		expect(rules.flowers?.at).toHaveLength(3);
		expect(startRun(rules, from()).flowers).toEqual({ torn: [null, null, null] });
	});

	it('are Earth’s alone, and gone with ?flowers=off', () => {
		const data = dataOf(5, '&flowers=off');
		const bare = citySim(data.search, 5, { lowPower: false, graze: data.graze });
		const none = [buildCityRules(data, code, { sim: bare }), city(false)];
		for (const r of none) expect(startRun(r, from()).flowers).toBeUndefined();
		expect([rules, ...none].map((r) => !!r.flowers)).toEqual([true, false, false]);
	});

	it('lays no canister among the vines', () => {
		expect(sim.layout.flowers ?? []).toHaveLength(3);
		const among = rules.cells!.spots.filter((s) => atFlowers(patches, s.x, s.z, 1));
		expect([rules.cells!.spots.length > 20, among]).toEqual([true, []]);
	});
});

describe('a run that starts at one (#3227)', () => {
	it('reads ?shotflower= as a patch and how it stands', () => {
		const read = (v: string) => pickShotFlower(`?shotflower=${v}`);
		expect(read('1:ripe')).toEqual({ kind: 'flower', patch: 1, tornMs: null });
		expect(read('2')).toEqual({ kind: 'flower', patch: 2, tornMs: null });
		expect(read('0:torn')).toEqual({ kind: 'flower', patch: 0, tornMs: 0 });
		const [bare, growing] = [read('0:bare')!.tornMs!, read('0:growing')!.tornMs!];
		expect(bare).toBeGreaterThan(10_000);
		expect(growing).toBeGreaterThan(bare);
		expect(growing).toBeLessThan(300_000);
		expect([pickShotFlower(''), read('x'), read('-1')]).toEqual([null, null, null]);
	});

	it('puts the pilot before it, ready to pull, or as it stands so long after', () => {
		const ripe = startRun(rules, from({ kind: 'flower', patch: 1, tornMs: null }));
		expect(useOffer(ripe, rules)).toBe('pull');
		const start = from({ kind: 'flower', patch: 1, tornMs: 20_000 });
		const bare = startRun(rules, start);
		expect(bare.foot!.position).toEqual(ripe.foot!.position);
		expect(bare.flowers).toEqual({ torn: [null, bare.clock - 20_000, null] });
		expect(useOffer(bare, rules)).toBeNull();
		// It crosses to the local server as plain data.
		expect(isRunStart(JSON.parse(JSON.stringify(start)))).toBe(true);
		// No such patch: the run starts as ever.
		const nowhere = startRun(rules, from({ kind: 'flower', patch: 9, tornMs: 0 }));
		expect(nowhere.foot).toEqual(startRun(rules, from()).foot);
	});
});
