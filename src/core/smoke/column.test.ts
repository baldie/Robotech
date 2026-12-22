import { describe, expect, it } from 'vitest';
import { seeded } from '../breach/random';
import { dressCity } from '../city/dressing';
import { evacuate } from '../city/evacuation';
import { CITY } from '../city/layout';
import { macrossCity } from '../city/levels';
import { COLUMN_CAP, evacuationSmoke, FIRE_CAP } from './column';
import { newSprite, OVERDRAW_BUDGET, overdraw, sample, stepSmoke } from './system';

const layout = macrossCity(11);
const run = (lowPower: boolean) => evacuate(layout, { lowPower }, dressCity(layout, { lowPower }));
const full = run(false);
const lite = run(true);
const smokeOf = (lowPower: boolean) =>
	evacuationSmoke(lowPower ? lite.smokes : full.smokes, { lowPower, rnd: seeded(7) });

describe('the evacuation’s smoke on the soft smoke system (#402)', () => {
	it('gives every column and every fire an emitter, already burning', () => {
		for (const lowPower of [false, true]) {
			const e = lowPower ? lite : full;
			const s = smokeOf(lowPower);
			expect(s.columns).toHaveLength(e.smokes.length);
			expect(s.fires).toHaveLength(e.smokes.length);
			for (const c of s.columns) expect(c.live).toBeGreaterThan(0.8 * c.cap);
			for (const f of s.fires) expect(f.live).toBeGreaterThan(0);
			// Each column stands on its fire.
			s.columns.forEach((c, i) => {
				expect(c.x).toBe(e.smokes[i]!.fire.x);
				expect(c.z).toBe(e.smokes[i]!.fire.z);
			});
		}
	});

	it('keeps emitting: a minute on, the columns are as full as they were', () => {
		const s = smokeOf(false);
		const births = s.system.births;
		for (let t = 1 / 30; t <= 60; t += 1 / 30) stepSmoke(s.system, t, 1 / 30);
		expect(s.system.births - births).toBeGreaterThan(s.columns.length * 40);
		for (const c of s.columns) expect(c.live).toBeGreaterThan(0.8 * c.cap);
	});

	it('caps the puffs per column and per fire, lower on a phone', () => {
		const desk = smokeOf(false),
			phone = smokeOf(true);
		for (const c of desk.columns) expect(c.cap).toBe(COLUMN_CAP.desktop);
		for (const c of phone.columns) expect(c.cap).toBe(COLUMN_CAP.lowPower);
		for (const f of phone.fires) expect(f.cap).toBe(FIRE_CAP.lowPower);
		expect(phone.system.capacity).toBeLessThan(0.6 * desk.system.capacity);
	});

	it('climbs from the fire to the sheet, and stays in the hold under the girders', () => {
		const s = smokeOf(false);
		const p = newSprite();
		let top = 0;
		for (let t = 0; t < 90; t += 0.5) {
			for (let i = 0; i < s.system.liveCount; i++) {
				sample(s.system, s.system.live[i]!, t, p);
				expect(p.y + p.radius * p.squash).toBeLessThan(CITY.ceiling - CITY.girderDepth + 8);
				top = Math.max(top, p.y);
			}
			stepSmoke(s.system, t + 0.5, 0.5);
		}
		expect(top).toBeGreaterThan(CITY.ceiling - CITY.girderDepth - 60);
	});

	it('keeps overdraw under its budget near a column, in a column and under its sheet', () => {
		for (const lowPower of [false, true]) {
			const s = smokeOf(lowPower);
			const c = (lowPower ? lite : full).smokes[0]!;
			const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
			let worst = 0,
				raw = 0;
			// From the foot looking up, beside the column, and inside it at a few heights.
			for (const y of [2, 30, 120, 250, 380])
				for (const d of [0, 15, 40, 120])
					for (const look of [
						{ x: 0, y: 1, z: 0 },
						{ x: 1, y: 0, z: 0 },
						{ x: -1, y: 0, z: 0 },
						{ x: 0, y: 0, z: 1 }
					]) {
						const eye = { at: { x: c.x + d, y, z: c.z }, look, fov: 0.83, aspect: 16 / 9 };
						raw = Math.max(raw, overdraw(s.system, 0, eye));
						worst = Math.max(worst, overdraw(s.system, 0, eye, budget));
					}
			console.info(
				`smoke column overdraw, ${lowPower ? 'low power' : 'desktop'}: worst ${worst.toFixed(2)} screens under the budget, ${raw.toFixed(2)} without`
			);
			expect(worst).toBeLessThan(budget + 2);
		}
	});
});
