/**
 * The default game's Endless wave, stepped past touch-down (#2010): no two
 * foes in play ever stand inside each other. David saw two foe models in one
 * spot; this rules out the core side of it on the rules the game builds
 * (touch-down on, the roam, unstick and the boss's moves), stepped only on
 * the fixed tick. The contact step (core/world/contact) pushes every foe pair
 * apart, so their bodies never overlap; the doubling was the lead's pivot
 * drawing two models (render/foeDress.test.ts).
 */
import { describe, expect, it } from 'vitest';
import { citySim } from '../city/simCity';
import { foeBody } from '../foes/bodies';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { leadAlive, type Lead } from '../guide/lead';
import { buildCityRules } from '../net/cityRules';
import { cityRulesData } from '../net/rules';
import type { GuardianCode } from '../net';
import { createRun, stepRun, type RunInput, type RunRules } from '../run';
import { overlap } from '../world/contact';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
const idle: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};

function cityRules(seed: number): RunRules {
	const search = `?cityseed=${seed}&intro=0`;
	const data = cityRulesData(search, { seed, lowPower: false, arrival: true });
	return buildCityRules(data, code, {
		sim: citySim(search, seed, { lowPower: false, graze: data.graze })
	});
}

const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });

/** How deep two foes' bodies meet, metres; 0 apart. */
function depth(a: Lead, b: Lead, r: RunRules): number {
	let deep = 0;
	for (const x of foeBody(a, r.pods))
		for (const y of foeBody(b, r.pods)) deep = Math.max(deep, overlap(x, y)?.depth ?? 0);
	return deep;
}

/**
 * The deepest two bodies may meet, metres. The contact step's rounds are
 * fixed, so three foes walking into one another keep a little of it for a
 * while: measured over city seeds 1 to 8 (#2427), 0.30 at worst before the
 * foes' draws went by id (seed 6) and 0.17 after (seed 1), bodies metres wide.
 * Two in one spot, what #2010 rules out, is metres deep.
 */
const JAM = 0.35;

describe('an endless wave of eight in the default game (#2010)', () => {
	it('lands, lifts off and roams without two foes ever inside each other', () => {
		for (const seed of [1, 2]) {
			const r = cityRules(seed);
			expect(r.raid?.landing).toBe(true);
			let run = createRun(r, 'chase', 150);
			// Wave 14 (#2252) has the cap's eight foes, the boss leading.
			const index = 13;
			run = {
				...run,
				lead: down(run.lead!),
				waves: {
					index: index - 1,
					phase: 'rumble',
					phaseMs: r.waves!.rumbleMs,
					escorts: [],
					endless: { seed }
				}
			};
			let inPlay = 0;
			let worst = 0;
			// A minute: the touch-down's cutscene, the lift-off, and the roam after it.
			for (let s = 0; s < 60 * 60; s++) {
				run = stepRun(run, idle, r).run;
				if (!run.waves) continue;
				const foes = [run.lead, ...run.waves.escorts].filter(
					(f): f is Lead => !!f && leadAlive(f) && !f.drop
				);
				inPlay = Math.max(inPlay, foes.length);
				for (let a = 0; a < foes.length; a++)
					for (let b = a + 1; b < foes.length; b++)
						worst = Math.max(worst, depth(foes[a]!, foes[b]!, r));
			}
			expect(inPlay).toBe(8);
			expect(worst).toBeLessThan(JAM);
		}
	});
});
