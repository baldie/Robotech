// Officer callout vs. conversation hold (#2105): during an active firefight in
// Wave 2 (all grunts already spotted) or a wave of a boss, officers and armour
// (wave 13 since #2252; wave 3 before it), an Officer's Pod that has already spotted the player must
// not force itself and a nearby ally (including the Boss or an already-spotted
// Battle Pod) into a 2.2 s `talk` hold.
import { describe, expect, it } from 'vitest';
import { allFoes } from '../body/foes';
import { isDown } from '../combat/damage';
import { STEP_MS } from '../loop';
import { stepRun, type RunInput } from '../run';
import { rules, still, reachWave } from './calloutTalk.checks';

describe('officer callout must not halt an active firefight to chat (#2105)', () => {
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
