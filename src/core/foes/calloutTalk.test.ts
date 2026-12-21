// Officer callout vs. conversation hold (#2105): during an active firefight in
// Wave 2 (all grunts already spotted) or a wave of a boss, officers and armour
// (wave 13 since #2252; wave 3 before it), an Officer's Pod that has already spotted the player must
// not force itself and a nearby ally (including the Boss or an already-spotted
// Battle Pod) into a 2.2 s `talk` hold.
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { isDown } from '../combat/damage';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import { STEP_MS } from '../loop';
import { cityRulesData, type GuardianCode } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { applyHit, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { MIEN } from './mien';

const code: GuardianCode = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };

// Shipped defaults: no debug switches (`mien: MIEN`, `tactics: TACTICS`, death on).
const rules: RunRules = buildCityRules(
	cityRulesData('?cityseed=5', { seed: 5, lowPower: false, arrival: true }),
	code
);

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false })
};

/**
 * Advance to `targetWave` (0-indexed: 1 = Wave 2) with every foe roaming. Past
 * the lineup, the run jumps to the rumble before it in endless (wave 13, index
 * 12: a boss, officers and a Rau, #2252).
 */
function reachWave(targetWave: number): Run {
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
					run = applyHit(
						run,
						{ victim: { kind: 'foe', index: i }, damage: 10000, hits: 10 },
						rules
					).run;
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

describe('officer callout must not halt an active firefight to chat (#2105)', () => {
	it('Wave 13 (Boss + Officers + Armour): neither Boss nor Officer enters a talk hold mid-firefight', () => {
		expect(rules.mien).toBe(MIEN);
		let run = reachWave(12);
		const foes0 = allFoes(run);
		const officer0 = foes0.find((f) => f?.role === 'officer')!;
		const boss0 = foes0.find((f) => f?.role === 'boss')!;
		expect(officer0).toBeTruthy();
		expect(boss0).toBeTruthy();

		// Orbit overhead in Fighter mode in clear view of the Officer and Boss so the craft
		// evades fire naturally under shipped death rules.
		run = {
			...run,
			craft: {
				...run.craft,
				position: { x: officer0.position.x + 180, y: 180, z: officer0.position.z },
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				speed: 120
			}
		};

		let bothSpottedAt = -1;
		let talksAfterSpotted = 0;
		let watched = 0;
		const steps = Math.round(25000 / STEP_MS);
		for (let k = 0; k < steps; k++) {
			const altPitch = run.craft.position.y < 160 ? 0.3 : run.craft.position.y > 220 ? -0.3 : 0;
			const input: RunInput = {
				...still,
				intent: () => ({ pitch: altPitch, yaw: 0.9, roll: 0, throttle: 0.35, boost: false })
			};
			run = stepRun(run, input, rules).run;
			if (run.death.mia) break;
			const foes = allFoes(run);
			const officer = foes.find((f) => f?.role === 'officer');
			const boss = foes.find((f) => f?.role === 'boss');
			if (!officer || !boss) break;
			if (
				bothSpottedAt < 0 &&
				officer.roam?.alert?.state === 'spotted' &&
				boss.roam?.alert?.state === 'spotted'
			) {
				bothSpottedAt = k;
			}
			// Once both have spotted the player (and any initial spotting talk is over),
			// no further talk hold may start.
			if (bothSpottedAt >= 0 && k > bothSpottedAt + Math.round(3000 / STEP_MS)) {
				watched++;
				if (officer.mien?.hold === 'talk' || boss.mien?.hold === 'talk') talksAfterSpotted++;
			}
		}

		// Eight foes may bring the craft down: what counts is a long firefight watched.
		expect(bothSpottedAt).toBeGreaterThanOrEqual(0);
		expect(watched * STEP_MS).toBeGreaterThan(5000);
		expect(talksAfterSpotted).toBe(0);
	});

	it('Wave 2 (Officer + already-spotted Battle Pods): neither Officer nor spotted Battle Pod enters a talk hold mid-firefight', () => {
		let run = reachWave(1);
		const foes0 = allFoes(run);
		const officer0 = foes0.find((f) => f?.role === 'officer')!;
		expect(officer0).toBeTruthy();

		run = {
			...run,
			craft: {
				...run.craft,
				position: { x: officer0.position.x + 180, y: 180, z: officer0.position.z },
				orientation: { x: 0, y: 0, z: 0, w: 1 },
				speed: 120
			}
		};

		let allSpottedAt = -1;
		let talksAfterSpotted = 0;
		const steps = Math.round(25000 / STEP_MS);
		for (let k = 0; k < steps; k++) {
			const altPitch = run.craft.position.y < 160 ? 0.3 : run.craft.position.y > 220 ? -0.3 : 0;
			const input: RunInput = {
				...still,
				intent: () => ({ pitch: altPitch, yaw: 0.9, roll: 0, throttle: 0.35, boost: false })
			};
			run = stepRun(run, input, rules).run;
			if (run.death.mia) break;
			const foes = allFoes(run).filter((f): f is NonNullable<typeof f> => !!f && !isDown(f.health));
			if (
				allSpottedAt < 0 &&
				foes.length >= 2 &&
				foes.every((f) => f.roam?.alert?.state === 'spotted')
			) {
				allSpottedAt = k;
			}
			if (allSpottedAt >= 0 && k > allSpottedAt + Math.round(3000 / STEP_MS)) {
				if (foes.some((f) => f.mien?.hold === 'talk')) talksAfterSpotted++;
			}
		}

		expect(run.death.mia).toBeNull();
		expect(allSpottedAt).toBeGreaterThanOrEqual(0);
		expect(allSpottedAt).toBeLessThan(Math.round(15000 / STEP_MS));
		expect(talksAfterSpotted).toBe(0);
	});
});
