import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { Glass, GLASS, worstTriangles } from '../city/glass';
import { macrossCity } from '../city/levels';
import { fxShare } from '../city/fxBudget';
import { createRuinSmoke, ruinCede, ruinSmokeCapacity, RUIN_SMOKE } from './ruinSmoke';
import { newSprite, sample } from './system';

describe('the ruins’ smoke (#454)', () => {
	it('is counted: its share of the effects slice, the rest ceded by the glass (#519)', () => {
		for (const lowPower of [false, true]) {
			const puffs = ruinSmokeCapacity(lowPower);
			const cede = ruinCede(lowPower);
			const tier = lowPower ? 'lowPower' : 'desktop';
			// Every puff is in one or the other, two triangles each, as a pane.
			expect(2 * (puffs - cede)).toBeLessThanOrEqual(fxShare('buildingRuins', lowPower));
			const panes = GLASS.maxBroken[tier] - cede;
			expect(panes * 2 + 2 * cede + GLASS.shards[tier] + GLASS.glitter[tier]).toBe(
				worstTriangles(lowPower)
			);
			expect(puffs).toBeLessThanOrEqual(1024);
		}
		// Low power fits the slice whole; a desktop cedes the rest.
		expect(ruinCede(true)).toBe(0);
		expect(ruinCede(false)).toBe(ruinSmokeCapacity(false) - fxShare('buildingRuins', false) / 2);
	});

	it('holds the glass to the smaller cap when it cedes', () => {
		const layout = macrossCity(5);
		const cede = ruinCede(false);
		const glass = new Glass(layout, { lowPower: false, cede });
		const p = layout.buildings[0]!.parts[0]!;
		// A storm of dumbfires: never more than the cap less what was ceded.
		for (let k = 0; k < 40; k++)
			glass.hit('dumbfire', { x: (p.x0 + p.x1) / 2 + k * 30, y: 10, z: p.z0 - 2 }, 0);
		expect(glass.count).toBeLessThanOrEqual(GLASS.maxBroken.desktop - cede);
	});

	it('smokes from the windows, sheds dust, bursts and burns, then lets every puff go', () => {
		const smoke = createRuinSmoke({ lowPower: false, rnd: seeded(1) });
		const spots = [{ x: 0, y: 10, z: 0 }];
		smoke.wound(3, spots, 0);
		for (let t = 0.1; t <= 3; t += 0.1) smoke.step(t, 0.1, () => null);
		expect(smoke.system.liveCount).toBeGreaterThan(5);
		smoke.rumble(3, spots, 3);
		smoke.fall(3, spots, spots, 4);
		expect(smoke.system.liveCount).toBeGreaterThanOrEqual(RUIN_SMOKE.burst.cap.desktop * 0.9);
		smoke.step(60, 0.1, () => 'burning');
		expect(smoke.busy).toBe(true);
		smoke.step(400, 0.1, () => 'quiet');
		smoke.step(401, 0.1, () => 'quiet');
		expect(smoke.system.liveCount).toBe(0);
		expect(smoke.busy).toBe(false);
		smoke.wound(5, spots, 402);
		smoke.reset();
		expect(smoke.busy).toBe(false);
	});
});

describe('the collapse’s dust as a building sinks (#581)', () => {
	it('is double what it was, half at once and the rest rolling out as it sinks, the most at its end', () => {
		expect(RUIN_SMOKE.burst.cap).toEqual({ desktop: 200, lowPower: 80 });
		for (const lowPower of [false, true]) {
			const cap = RUIN_SMOKE.burst.cap[lowPower ? 'lowPower' : 'desktop'];
			const smoke = createRuinSmoke({ lowPower, rnd: seeded(2) });
			const spots = [
				{ x: 0, y: 2, z: 0 },
				{ x: 10, y: 2, z: 0 }
			];
			const born = () => smoke.system.births;
			smoke.fall(3, spots, [], 0, 3.5);
			expect(born()).toBe(cap / 2);
			expect(smoke.busy).toBe(true);
			smoke.step(1.75, 1.75, () => 'burning');
			const half = born() - cap / 2;
			expect(half).toBeGreaterThan(0);
			// Weighted to the end, where the rubble is swapped in under it.
			expect(half).toBeLessThan(cap / 4);
			smoke.step(3.5, 1.75, () => 'burning');
			expect(born()).toBe(cap);
			smoke.step(3.6, 0.1, () => 'burning');
			expect(born()).toBe(cap);
		}
	});

	it('lights the pile only once it has sunk', () => {
		const smoke = createRuinSmoke({ lowPower: false, rnd: seeded(3) });
		const spots = [{ x: 0, y: 2, z: 0 }];
		smoke.fall(3, spots, [], 0, 3.5);
		smoke.step(3.5, 3.5, () => 'burning');
		const before = smoke.system.births;
		smoke.step(4, 0.5, () => 'burning');
		expect(smoke.system.births).toBe(before);
		smoke.burn(3, spots, 4);
		smoke.step(5, 1, () => 'burning');
		expect(smoke.system.births).toBeGreaterThan(before);
	});
});

describe('the smoke under a hurt building’s ceiling (#531)', () => {
	it('pools round the pilot while they are inside, and stops when they leave or it falls', () => {
		const smoke = createRuinSmoke({ lowPower: false, rnd: seeded(2) });
		const spots = [{ x: 0, y: 3, z: 0 }];
		smoke.haze(7, spots, 0);
		for (let t = 0.1; t <= 4; t += 0.1) smoke.step(t, 0.1, () => null);
		const live = smoke.system.liveCount;
		expect(live).toBeGreaterThan(3);
		expect(live).toBeLessThanOrEqual(RUIN_SMOKE.ceiling.cap.desktop);
		// The pilot walks out: no more is born.
		smoke.haze(7, [], 4);
		for (let t = 4.1; t <= 20; t += 0.1) smoke.step(t, 0.1, () => null);
		expect(smoke.system.liveCount).toBe(0);
		expect(smoke.busy).toBe(false);
		// Back in, then it falls: its haze goes with it.
		smoke.haze(7, spots, 20);
		smoke.fall(7, [], [], 21);
		for (let t = 21.1; t <= 40; t += 0.1) smoke.step(t, 0.1, () => null);
		expect(smoke.system.liveCount).toBe(0);
	});
});

describe('glass of a building badly hurt, then fallen (#454)', () => {
	it('all goes at once, up to the share it may take; then is gone with the building', () => {
		const layout = macrossCity(5);
		const glass = new Glass(layout, { lowPower: false });
		const tall = layout.buildings.reduce(
			(a, b, i) => (b.parts.at(-1)!.y1 > layout.buildings[a]!.parts.at(-1)!.y1 ? i : a),
			0
		);
		const all = glass.panes.ofBuilding(tall);
		expect(all.length).toBeGreaterThan(50);
		expect(all.every((p) => p.id.startsWith(`${tall}.`))).toBe(true);
		const n = glass.shatter(tall, 0, 40);
		expect(n).toBe(40);
		const due = glass.due(1e6);
		expect(due).toHaveLength(40);
		// Low first, then up the building.
		expect(due[0]!.pane.y).toBeLessThanOrEqual(due.at(-1)!.pane.y);
		glass.fell(tall);
		expect(glass.count).toBe(0);
		const p = layout.buildings[tall]!.parts[0]!;
		expect(
			glass.hit('missile', { x: (p.x0 + p.x1) / 2, y: 6, z: p.z0 - 1 }, 0)
		).toBeGreaterThanOrEqual(0);
		expect(glass.due(1e7).some((b) => b.pane.id.startsWith(`${tall}.`))).toBe(false);
		expect(glass.shatter(tall, 0, 40)).toBe(0);
	});
});

describe('a slot let go is taken before one still smoking (#2923)', () => {
	for (const lowPower of [false, true])
		it(`a building newly hurt leaves the others smoking while there is room, ${lowPower ? 'low power' : 'desktop'}`, () => {
			const smoke = createRuinSmoke({ lowPower, rnd: seeded(1) });
			const n = RUIN_SMOKE.window.slots[lowPower ? 'lowPower' : 'desktop'];
			const at = (b: number) => [{ x: b * 1000, y: 10, z: 0 }];
			/** Whether a puff has been born at building `b` lately, by `now`. */
			const smokes = (b: number, now: number) => {
				const { system } = smoke;
				const p = newSprite();
				for (let i = 0; i < system.liveCount; i++) {
					sample(system, system.live[i]!, now, p);
					if (Math.abs(p.x - b * 1000) < 100 && p.age < 0.25) return true;
				}
				return false;
			};
			// Every slot used once, then all but the first building's let go by its fall.
			for (let b = 1; b <= n; b++) smoke.wound(b, at(b), b);
			for (let b = 2; b <= n; b++) smoke.fall(b, [], [], n + 1);
			smoke.wound(n + 1, at(n + 1), n + 2);
			for (let t = n + 2; t <= n + 12; t += 0.1) smoke.step(t, 0.1, () => null);
			expect(smokes(1, n + 12)).toBe(true);
			expect(smokes(n + 1, n + 12)).toBe(true);
		});
});
