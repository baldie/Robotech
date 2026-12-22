/**
 * The car alarms the learned minds hear (#430, #627), as run state (#1980,
 * #2425; multiplayer 4a items 2 and 3): the street's own (core/city/street
 * `Run.street`), sounding as core dents a car on the tick, on a server built
 * from data as on the page.
 */
import { describe, expect, it } from 'vitest';
import type { StreetSim } from '../city/street';
import { rulesOf, SCRIPTS } from '../golden.checks';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';

describe('the car alarms the learned minds hear (#1980)', () => {
	it('are run state stepped by core, never read from the page (#2425)', () => {
		const rules = rulesOf(SCRIPTS.find((s) => s.name === 'city brawl')!);
		const street = rules.street as StreetSim;
		let run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
		const cars = street.placements.filter((p) => p.item.startsWith('rivercars/')).slice(0, 24);
		// A foe's shell on each in turn: one car in four has an alarm (#1327).
		for (const { x, y, z } of cars) {
			const now = { ...run, clock: run.clock + STEP_MS };
			const intruderFire = { shots: [], blasts: [{ x, y: y + 1, z }] };
			run = rules.street!.step(
				run,
				{ run: now, contact: null, hit: null, intruderFire },
				rules
			).run;
		}
		const live = run.street?.alarms.live ?? [];
		expect(live.length).toBeGreaterThan(0);
		street.stand(run.street, run.clock);
		expect(street.sounding()).toEqual(live);
		// Another run's street is quiet.
		street.stand(undefined, 0);
		expect(street.sounding()).toEqual([]);
	});
});
