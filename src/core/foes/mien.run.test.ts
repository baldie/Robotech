// Intruder body language (#1394) on a real city's run: staged
// with pods loose round the beacon (#1315's `foes` stage), stepped by
// `stepRun` with recorded input. Core state only: no render, no screenshot.
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { cityRoam } from '../guide/cityRoam';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { CROSSFIRE } from './crossfire';
import { DOLL_STARE } from './dollStare';
import { MIEN } from './mien';
import { rulesFor, play, on } from './mien.run.checks';

describe('intruder body language on a run (#1394)', () => {
	it('wires the rules: the mien, and hops only for a reason', () => {
		expect(on.mien).toBe(MIEN);
		expect(on.roam?.reasonedHops).toBe(true);
		// Always on (#1485): a stale `?bodytalk=off` in a bookmark changes nothing.
		const old = rulesFor('?cityseed=5&death=off&bodytalk=off');
		expect(old.mien).toBe(MIEN);
		expect(old.roam?.reasonedHops).toBe(true);
	});

	it('gives the pods the window dolls to stare at unless the kill switch is on (#2582, #2846)', () => {
		expect(on.dollStare).toBe(DOLL_STARE);
		expect(on.reach!.windows!(() => true).length).toBeGreaterThan(0);
		expect(rulesFor('?cityseed=5&death=off&dollstare=off').dollStare).toBeNull();
	});

	it("gives the pods' rounds their bite on each other unless the kill switch is on (#2742, #2846)", () => {
		expect(on.crossfire).toBe(CROSSFIRE);
		expect(rulesFor('?cityseed=5&death=off&crossfire=off').crossfire).toBeNull();
	});

	// #2068: the page (main.ts roamFor) steps with a roam it builds through `cityRoam` itself,
	// the live table in it, not with buildCityRules' roam: the flag must come from that one brain.
	it("hops only for a reason in the browser game's roam too (#2068)", () => {
		const page = cityRoam(on.roam!.world, CITY_BEHAVIOUR, '?cityseed=5&death=off');
		expect(page?.reasonedHops).toBe(true);
		const deadly = cityRoam(on.roam!.world, CITY_BEHAVIOUR, '?cityseed=5');
		expect(deadly?.reasonedHops).toBe(true);
	});

	it('gives every roaming foe its mien on the fixed tick, the same run twice', () => {
		const a = play(on, 240);
		const b = play(on, 240);
		const last = a[a.length - 1]!;
		const foes = allFoes(last).filter((f) => f?.roam);
		expect(foes.length).toBeGreaterThan(1);
		for (const f of foes) expect(f!.mien).toBeTruthy();
		expect(allFoes(b[b.length - 1]!)).toEqual(allFoes(last));
	});
});
