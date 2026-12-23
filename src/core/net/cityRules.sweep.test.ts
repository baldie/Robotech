// The slower cases of cityRules.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { cityRulesData } from '.';
import { cassetteSites } from '../cassette/sites';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import * as onFoot from '../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { afoot, city, code, data, SEARCH, SEED, sim, TICKS } from './cityRules.checks';

describe('city rules from data (#835 slice 4)', () => {
	it('lays out the same city, box for box, every time it is built from the same seed', () => {
		const a = sim();
		const b = citySim(SEARCH, SEED, { lowPower: false, graze: data().graze });
		expect(b.proxies).toEqual(a.proxies);
		expect(b.solid.length).toBe(a.solid.length);
		expect(b.spawn).toEqual(a.spawn);
		expect(b.breach).toEqual(a.breach);
		expect(b.route).toEqual(a.route);
		expect(b.hall).toEqual(a.hall);
	});

	it("walks the pilot the same on the page's foot world and on one a server built from the seed", () => {
		const page = buildCityRules(data(), afoot, {
			sim: sim(),
			foot: simFootWorld(sim(), SEARCH, false)
		});
		const server = buildCityRules(data(), afoot, {
			sim: citySim(SEARCH, SEED, { lowPower: false, graze: data().graze })
		});
		// The pilot out on the street before the record store, walking about it.
		const store = page.cassette!.sites.stores[0]!.at;
		const run = createRun(page, 'chase', 150);
		// Guardian parked on the street beside it, the pilot just out.
		const craft = {
			position: { x: store.x, y: page.guardian!.tuning.parkFootHeight, z: store.z + 6 },
			orientation: run.craft.orientation,
			speed: 0
		};
		const start = {
			...run,
			arrival: run.arrival && { ...run.arrival, phase: 'flight' },
			craft,
			craftBefore: craft,
			mode: {
				form: 'guardian',
				progress: 1,
				stand: 0,
				vy: 0,
				grounded: true,
				stride: 0,
				gait: 0,
				park: 1,
				canopy: 1
			},
			foot: onFoot.createPilot({ x: store.x, y: 0, z: store.z + 2 }, 0),
			footBefore: null,
			lead: null
		} as Run;
		const walk = (rules: RunRules) => {
			let run = start;
			for (let t = 0; t < TICKS; t++) {
				const input: RunInput = {
					launch: () => false,
					intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
					exit: () => t % 70 === 35,
					exitDown: () => false,
					exitUp: () => false,
					drop: () => false,
					foot: () => ({
						forward: Math.sin(t / 19),
						right: Math.cos(t / 31) * 0.5,
						turn: 0.02,
						tilt: 0,
						sprint: t % 80 < 30,
						jump: t % 55 === 10
					})
				};
				run = stepRun(run, input, rules).run;
			}
			return run;
		};
		const here = walk(page);
		expect(walk(server)).toEqual(here);
		expect(here.foot?.position).not.toEqual(start.foot?.position);
	});
});

describe('city rules from data (#835 slice 4)', () => {
	it('builds on foot, the cassette, repair, the hand and the beacon from data alone (#835 slice 6)', () => {
		const built = { sim: sim() };
		const rules = buildCityRules(data(), afoot, built);
		expect(rules.foot?.code).toBe(onFoot);
		expect(rules.foot?.tuning.faceLook).toBe(true);
		expect(rules.foot?.tramRide).toBe('walk');
		expect(rules.cassette?.sites).toBe(cassetteSites(built.sim.layout));
		expect(rules.cassette?.streets).toBe(built.sim.roam);
		expect(rules.cassette?.spots?.length).toBeGreaterThan(0);
		expect(rules.repair?.racks.length).toBeGreaterThan(0);
		expect(rules.hand).not.toBeNull();
		expect(rules.beacon?.site).not.toBeNull();
		expect(rules.beacon?.cut).not.toBeNull();
		// Reach (#835 slice 7), from the city's own protoculture.
		expect(rules.reach).not.toBeNull();
		// Another sim from the same seed: the same shops, racks, shelf and roofs.
		const other = buildCityRules(data(), afoot, {
			sim: citySim(SEARCH, SEED, { lowPower: false, graze: data().graze })
		});
		expect(other.cassette?.sites).toEqual(rules.cassette?.sites);
		expect(other.cassette?.spots).toEqual(rules.cassette?.spots);
		expect(other.repair?.racks).toEqual(rules.repair?.racks);
		expect(other.beacon?.site).toEqual(rules.beacon?.site);
		expect(other.beacon?.roofs).toEqual(rules.beacon?.roofs);
		// Without on foot's code, Guardian, or with `?foot=off`: none of it.
		const none = (r: RunRules) =>
			[r.foot, r.cassette, r.repair, r.hand, r.beacon].every((x) => x === null);
		expect(none(buildCityRules(data(), code, built))).toBe(true);
		expect(none(buildCityRules(data(), null, built))).toBe(true);
		const off = (q: string) => buildCityRules(cityRulesData(`${SEARCH}&${q}`, city), afoot, built);
		expect(none(off('foot=off'))).toBe(true);
		expect(none(off('guardian=off'))).toBe(true);
		// Each one's kill switch.
		expect(off('cassette=off').cassette).toBeNull();
		expect(off('songrun=off').cassette?.streets).toBeNull();
		expect(off('repair=off').repair).toBeNull();
		expect(off('hand=off').hand).toBeNull();
		expect(off('hand=off').beacon).toBeNull();
		expect(off('beacon=off').beacon).toBeNull();
		expect(off('destroidcut=off').beacon?.cut).toBeNull();
		expect(off('tramride=classic').foot?.tramRide).toBe('classic');
		expect(off('strafe=off').foot?.tuning.faceLook).toBe(false);
	});
});
