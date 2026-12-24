import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { createStageSmoke, type StageKind, type StageSmoke } from './stageSmoke';

const KINDS: readonly StageKind[] = ['light', 'heavy', 'fire'];
const spots = [
	{ x: 0, y: 20, z: 0 },
	{ x: 6, y: 20, z: 0 }
];
const DT = 1 / 60;

const run = (smoke: StageSmoke, from: number, to: number, each?: () => void) => {
	for (let i = 1; from + i * DT <= to; i++) {
		smoke.step(from + i * DT, DT);
		each?.();
	}
};

describe('the damage stages’ smoke after a retry (#2922)', () => {
	for (const lowPower of [false, true]) {
		const tier = lowPower ? 'low power' : 'desktop';

		it(`lets every puff of the old run go, ${tier}`, () => {
			const smoke = createStageSmoke({ lowPower, rnd: seeded(1) });
			for (const kind of KINDS) smoke.set(kind, 1, spots, 290);
			run(smoke, 290, 300);
			expect(smoke.system.liveCount).toBeGreaterThan(0);
			smoke.reset();
			expect(smoke.system.liveCount).toBe(0);
			expect(smoke.system.emitters.every((e) => e.live === 0)).toBe(true);
			expect(smoke.busy).toBe(false);
		});

		for (const kind of KINDS)
			it(`a building damaged early in the new run gives off new ${kind} puffs, ${tier}`, () => {
				/** Puffs born over 10 s of a building damaged at 10 s on the new run's clock. */
				const births = (smoke: StageSmoke) => {
					const before = smoke.system.births;
					smoke.set(kind, 2, spots, 10);
					run(smoke, 10, 20);
					return smoke.system.births - before;
				};
				const fresh = births(createStageSmoke({ lowPower, rnd: seeded(2) }));
				const smoke = createStageSmoke({ lowPower, rnd: seeded(3) });
				// Every slot of the kind smoking as the old run ends.
				for (let b = 1; b <= 3; b++) smoke.set(kind, b, spots, 290 + b);
				run(smoke, 293, 300);
				smoke.reset();
				// Chance lives differ a little; the old puffs' share must not.
				expect(births(smoke)).toBeGreaterThan(fresh * 0.8);
			});
	}
});
