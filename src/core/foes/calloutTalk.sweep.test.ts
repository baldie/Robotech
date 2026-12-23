// The slower cases of calloutTalk.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { STEP_MS } from '../loop';
import { stepRun, type RunInput } from '../run';
import { MIEN } from './mien';
import { rules, still, reachWave } from './calloutTalk.checks';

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
});
