// What calloutTalk.test.ts and calloutTalk.sweep.test.ts share (#2713).
import { allFoes, foeVictim } from '../body/foes';
import { isDown } from '../combat/damage';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { applyHit, stepRun, type Run, type RunInput, type RunRules } from '../run';

export const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

// Shipped defaults: no debug switches (`mien: MIEN`, `tactics: TACTICS`, death on).
export const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);

export const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

/**
 * Advance to `targetWave` (0-indexed: 1 = Wave 2) with every foe roaming. Past
 * the lineup, the run jumps to the rumble before it in endless (wave 13, index
 * 12: a boss, officers and a Rau, #2252).
 */
export function reachWave(targetWave: number): Run {
	let run = startRun(rules, { from: 'chase', speed: 150, stages: [] });
	if (targetWave >= rules.waves!.lineup.length)
		run = {
			...run,
			lead: run.lead && { ...run.lead, health: { ...run.lead.health, left: 0 } },
			waves: {
				index: targetWave - 1,
				phase: 'rumble',
				phaseMs: rules.waves!.rumbleMs,
				escorts: [],
				endless: { seed: 5 }
			}
		};
	for (let step = 0; step < 3000; step++) {
		const w = run.waves!;
		const foes = allFoes(run);
		if (
			w.index === targetWave &&
			w.phase === 'fighting' &&
			foes.every((f) => f && !f.drop && f.roam)
		)
			return run;
		// Clear earlier waves' foes to advance naturally.
		if (w.index < targetWave && w.phase === 'fighting') {
			for (let i = foes.length - 1; i >= 0; i--) {
				const f = foes[i];
				if (f && !isDown(f.health)) {
					run = applyHit(run, { victim: foeVictim(run, i), damage: 10000, hits: 10 }, rules).run;
				}
			}
		}
		const altPitch = run.craft.position.y < 160 ? 0.3 : run.craft.position.y > 220 ? -0.3 : 0;
		const input: RunInput = {
			...still,
			intent: () => ({ pitch: altPitch, yaw: 0.9, roll: 0, throttle: 0.35, boost: false }),
			ready: () => w.phase === 'quiet',
			skip: () => !!run.raid?.scene
		};
		run = stepRun(run, input, rules).run;
	}
	throw new Error(`Did not reach wave ${targetWave + 1} with roaming foes`);
}
