/**
 * Patient Gen 2 in the rules a server builds from its data (#3290): alone and
 * in a shared world, the page's brain and the server's are one.
 */
import { describe, expect, it } from 'vitest';
import { CITY_BEHAVIOUR } from '../ai/behaviour';
import { allFoes } from '../body/foes';
import type { StreetSim } from '../city/street';
import { cityRoam } from '../guide/cityRoam';
import { loadGeneration } from '../guide/regultLab';
import { createWorld, joinWorld, stepWorld, type World } from '../players/world';
import type { RunRules } from '../run';
import { cityRulesData } from '.';
import { buildCityRules } from './cityRules';
import { afoot, city, code, data, SEARCH, sim } from './cityRules.checks';
import { hands } from './mp/crowd';
import { hostedRules } from './mp/hostedWorld';
import { startRun } from './start';

/** Two players in the third wave, every Intruder it lets in at once in the city. */
function thirdWave(rules: RunRules, ticks: number): World {
	const deathless = { ...rules, death: null };
	const start = () => startRun(deathless, { from: 'chase', speed: 150, stages: [] });
	let world = joinWorld(createWorld(start(), 'ada'), 'ben', start());
	world = {
		...world,
		lead: world.lead && {
			...world.lead,
			health: { ...world.lead.health, left: 0 },
			tallied: true
		},
		waves: {
			...world.waves!,
			index: 1,
			phase: 'rumble',
			phaseMs: rules.waves!.rumbleMs - 100,
			escorts: []
		}
	};
	for (let t = 1; t <= ticks; t++)
		world = stepWorld(world, { ada: hands(0, t), ben: hands(1, t) }, deathless).world;
	return world;
}

/** Ticks from the rumble until all six are down on their legs: a siege pod and five Regults. */
const WALKING = 840;

describe('Patient Gen 2 in a server’s rules (#3290)', () => {
	it('is in the rules built from data, hearing the street’s alarms; ?regultlab=off leaves the rules roam', async () => {
		const s = sim();
		const rules = buildCityRules(data(), code, { sim: s });
		const { sounding } = rules.street as StreetSim;
		const patient = (await loadGeneration('patient'))!;
		expect(rules.roam!.lab).toMatchObject({ policy: patient.policy, gen2: patient.gen2 });
		expect(rules.roam!.lab!.alarms).toBe(sounding);
		// The page makes the same brain, the live table in it.
		const page = cityRoam(s.roam, CITY_BEHAVIOUR, SEARCH, null, sounding);
		expect(page).toEqual(rules.roam);
		const off = buildCityRules(cityRulesData(`${SEARCH}&regultlab=off`, city), code, { sim: s });
		expect(off.roam!.lab ?? null).toBeNull();
	});

	it(
		'drives every walking Regult of a shared world’s wave, the same on both sides',
		{ timeout: 30_000 },
		() => {
			const server = thirdWave(hostedRules(5, afoot, true), WALKING);
			const walking = allFoes(server as never).filter(
				(f) => f && f.health.left > 0 && f.walker?.grounded && !f.drop
			);
			const regults = walking.filter((f) => f!.role === 'tactical' && !f!.look);
			expect(regults.length).toBe(5);
			for (const f of regults) expect(f!.roam!.trial?.age, `foe ${f!.id}`).toBeDefined();
			for (const f of walking.filter((f) => !regults.includes(f)))
				expect(f!.roam!.trial, `foe ${f!.id}`).toBeUndefined();
			// Built again from the same seed, as a page builds it, the same inputs give the same world.
			const page = thirdWave(hostedRules(5, afoot, true), WALKING);
			expect(JSON.stringify(page)).toBe(JSON.stringify(server));
		}
	);
});
