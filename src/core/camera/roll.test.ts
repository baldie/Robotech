import { expect, it } from 'vitest';
import { leanOrientation, pickRoll, stepLean } from './roll';
import { rotateVector } from '../flight/model';

it('rolls the world by default, with a 10 degree lean', () => {
	expect(pickRoll('')).toEqual({ mode: 'world', leanDeg: 10 });
	expect(pickRoll('?roll=nonsense')).toEqual({ mode: 'world', leanDeg: 10 });
	expect(pickRoll('?roll=WORLD')).toEqual({ mode: 'world', leanDeg: 10 });
});

it('switches back to rolling the model, which needs no lean', () => {
	expect(pickRoll('?roll=model')).toEqual({ mode: 'model', leanDeg: 0 });
	expect(pickRoll('?roll=model&lean=20')).toEqual({ mode: 'model', leanDeg: 0 });
});

it('takes a lean in degrees, clamped to a sane range', () => {
	expect(pickRoll('?lean=20').leanDeg).toBe(20);
	expect(pickRoll('?lean=0').leanDeg).toBe(0);
	expect(pickRoll('?lean=90').leanDeg).toBe(45);
	expect(pickRoll('?lean=-5').leanDeg).toBe(0);
	expect(pickRoll('?lean=abc').leanDeg).toBe(10);
});

it('eases the lean toward the held roll and back to level on release', () => {
	const max = (10 * Math.PI) / 180;
	let lean = 0;
	lean = stepLean(lean, 1, 1000 / 60, max);
	expect(lean).toBeLessThan(0);
	expect(lean).toBeGreaterThan(-max);
	for (let i = 0; i < 120; i++) lean = stepLean(lean, 1, 1000 / 60, max);
	expect(lean).toBeCloseTo(-max, 4);
	for (let i = 0; i < 120; i++) lean = stepLean(lean, 0, 1000 / 60, max);
	expect(lean).toBeCloseTo(0, 4);
	expect(stepLean(0, -1, 1000, max)).toBeGreaterThan(0);
});

it('eases the same at 30 and 120 display frames per second', () => {
	const max = 0.3;
	function at(rate: number) {
		let lean = 0;
		for (let i = 0; i < rate / 10; i++) lean = stepLean(lean, 1, 1000 / rate, max);
		return lean;
	}
	expect(at(30)).toBeCloseTo(at(120), 10);
});

it('leans the model about its own nose, the same way the flight model rolls', () => {
	// Holding D (roll +1) rolls the craft about body Z by a negative angle (arcade.ts),
	// so the lean must turn the wings the same way.
	const level = { x: 0, y: 0, z: 0, w: 1 };
	const leaned = leanOrientation(level, stepLean(0, 1, 10_000, 0.2));
	const up = rotateVector(leaned, { x: 0, y: 1, z: 0 });
	const nose = rotateVector(leaned, { x: 0, y: 0, z: 1 });
	expect(nose.z).toBeCloseTo(1);
	expect(up.x).toBeCloseTo(Math.sin(0.2));
	expect(up.y).toBeCloseTo(Math.cos(0.2));
	expect(leanOrientation(level, 0)).toEqual(level);
});

it('honours a changed default mode, so answering #84 is a one-line edit (#85 review)', () => {
	const modelFirst = { mode: 'model', leanDeg: 10 } as const;
	expect(pickRoll('', modelFirst)).toEqual({ mode: 'model', leanDeg: 0 });
	expect(pickRoll('?roll=world', modelFirst)).toEqual({ mode: 'world', leanDeg: 10 });
	expect(pickRoll('?roll=world&lean=20', modelFirst)).toEqual({ mode: 'world', leanDeg: 20 });
});
