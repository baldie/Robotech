import { describe, expect, it } from 'vitest';
import {
	SMOKE,
	SMOKE_LOW_POWER,
	clearPuffs,
	createPuffs,
	emitPuff,
	livePuffs,
	puffAlpha,
	puffRadius,
	smoking
} from './puffs';

describe('the wounded intruder smoke (#390)', () => {
	it('smokes standing still too, with everyMs (#441)', () => {
		const p = createPuffs({ ...SMOKE, everyMs: 200 });
		expect(emitPuff(p, { x: 0, y: 0, z: 0 }, 0)).toBe(true);
		expect(emitPuff(p, { x: 0, y: 0, z: 0 }, 100)).toBe(false);
		expect(emitPuff(p, { x: 0, y: 0, z: 0 }, 200)).toBe(true);
	});

	it('emits nothing until it is told to, and one puff per spacing flown', () => {
		const p = createPuffs();
		expect(livePuffs(p, 0)).toBe(0);
		expect(emitPuff(p, { x: 0, y: 0, z: 0 }, 0)).toBe(true);
		expect(emitPuff(p, { x: SMOKE.spacing - 1, y: 0, z: 0 }, 10)).toBe(false);
		expect(emitPuff(p, { x: SMOKE.spacing + 1, y: 0, z: 0 }, 20)).toBe(true);
		expect(livePuffs(p, 30)).toBe(2);
	});

	it('never holds more than its cap, on either power level', () => {
		for (const t of [SMOKE, SMOKE_LOW_POWER]) {
			const p = createPuffs(t);
			for (let i = 0; i < 500; i++) emitPuff(p, { x: i * 100, y: 0, z: 0 }, i);
			expect(p.count).toBeLessThanOrEqual(t.capacity);
			expect(p.data.length).toBe(t.capacity * 5);
		}
		expect(SMOKE_LOW_POWER.capacity).toBeLessThan(SMOKE.capacity);
	});

	it('lets puffs fade away once emitting stops', () => {
		const p = createPuffs();
		emitPuff(p, { x: 0, y: 0, z: 0 }, 0);
		expect(livePuffs(p, SMOKE.lifeMs - 1)).toBe(1);
		expect(livePuffs(p, SMOKE.lifeMs + 1)).toBe(0);
	});

	it('billows and fades', () => {
		expect(puffRadius(SMOKE, 1)).toBeGreaterThan(puffRadius(SMOKE, 0));
		expect(puffAlpha(0)).toBe(1);
		expect(puffAlpha(1)).toBe(0);
		expect(puffAlpha(0.6)).toBeLessThan(puffAlpha(0.4));
	});

	it('clears for a restart', () => {
		const p = createPuffs();
		emitPuff(p, { x: 0, y: 0, z: 0 }, 0);
		clearPuffs(p);
		expect(livePuffs(p, 1)).toBe(0);
		expect(emitPuff(p, { x: 0, y: 0, z: 0 }, 1)).toBe(true);
	});

	it('smokes from the hit until it is through the breach', () => {
		expect(smoking(false, true, false)).toBe(false);
		expect(smoking(true, true, false)).toBe(true);
		expect(smoking(true, false, false)).toBe(false);
		expect(smoking(true, true, true)).toBe(false);
	});
});
