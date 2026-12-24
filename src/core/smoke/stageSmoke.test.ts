import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { createStageSmoke, STAGE_SMOKE, type StageKind, type StageSmoke } from './stageSmoke';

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

describe('a slot let go is taken before one still smoking (#2923)', () => {
	for (const kind of KINDS)
		it(`${kind}: a new building leaves the others smoking while there is room`, () => {
			const smoke = createStageSmoke({ lowPower: false, rnd: seeded(1) });
			const n = STAGE_SMOKE[kind].slots.desktop;
			// Every slot used once, then all but the first building's let go.
			for (let b = 1; b <= n; b++) smoke.set(kind, b, spots, b);
			for (let b = 2; b <= n; b++) smoke.set(kind, b, [], n + 1);
			for (let b = 2; b <= n; b++) smoke.set(kind, 10 + b, spots, n + b);
			expect(smoke.has(kind, 1)).toBe(true);
			for (let b = 2; b <= n; b++) expect(smoke.has(kind, 10 + b)).toBe(true);
			// All taken now: the next takes the oldest's.
			smoke.set(kind, 99, spots, 100);
			expect(smoke.has(kind, 1)).toBe(false);
			expect(smoke.has(kind, 99)).toBe(true);
		});
});
