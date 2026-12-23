// A cutscene holds the pilot, never the trams (#2560): whoever rides one when
// a wave breaks in, or the Destroid fires, is still aboard when it ends. On
// the real city's rules, the pilot staged in a car (core/city/tramPose).
import { describe, expect, it } from 'vitest';
import { beaconPose } from '../beacon/pose';
import { cutWatching } from '../beacon/cutscene';
import type { Run } from '../run';
import {
	raidOn,
	riding,
	rulesOf,
	stillAboard,
	toBlast,
	watch,
	wavePassed
} from './trams.cuts.checks';

describe('riding a tram through a cutscene (#2560)', () => {
	// All from the one ride: its city's rules and its walk to speed are the slow part.
	const five = rulesOf(5);
	let shared: Run | null = null;
	const ridden = () => (shared ??= riding(five, 22));

	// City 7: trams.cuts.sweep.test.ts.
	it('city 5: a wave breaks in between stations, the pilot rides on', () => {
		wavePassed(ridden(), five);
	});

	it('skipped after a second, the pilot is aboard', () => {
		const rules = five;
		const blast = toBlast(ridden(), rules);
		stillAboard(blast, watch(blast, rules, raidOn, 60), rules);
	});

	it("the Destroid's cutscene: the pilot rides on", () => {
		const rules = five;
		const run = ridden();
		const { beacon } = beaconPose(run, rules, 'cut')!;
		const struck: Run = { ...run, beacon: beacon! };
		const cut = rules.beacon!.cut!.tuning;
		const on = (r: Run) => cutWatching(r.beacon, r.clock, cut, rules.beacon!.tuning);
		expect(on(struck)).toBe(true);
		const after = watch(struck, rules, on);
		expect(Math.abs(after.foot!.position.x - struck.foot!.position.x)).toBeGreaterThan(50);
		stillAboard(struck, after, rules);
	});
});
