import { describe, expect, it } from 'vitest';
import { add, dot, scale, sub, type Vec3 } from '../math';
import { SDF1_BREACH } from '../mission/breach';
import type { ChaseView } from './chase';
import { HOLD_OUT, holdLine, holdOutside } from './hold';

const { center: C, normal: N } = SDF1_BREACH;
const at = (out: number, across = 0): Vec3 => add(add(C, scale(N, out)), { x: 0, y: 0, z: across });
const view = (eye: Vec3): ChaseView => ({
	eye,
	target: at(-50),
	up: { x: 0, y: 1, z: 0 },
	boomOrientation: { x: 0, y: 0, z: 0, w: 1 }
});
const out = (v: ChaseView) => dot(sub(v.eye, C), N);

describe('holding the chase seat outside the breach (#200)', () => {
	it('leaves a view well clear of the hold line exactly as it was', () => {
		const v = view(at(900, 40));
		expect(holdOutside(v, SDF1_BREACH, { line: 300, soft: 40 })).toBe(v);
	});

	it('never lets the eye past the hold line, however far the craft goes', () => {
		for (const o of [250, 200, 100, 0, -500, -5000]) {
			expect(out(holdOutside(view(at(o)), SDF1_BREACH, { line: 200, soft: 40 }))).toBeGreaterThan(
				200 - 1e-9
			);
		}
	});

	it('slows the eye to a stop rather than hitting a wall', () => {
		let last = Infinity;
		let lastStep = Infinity;
		for (let o = 400; o > -400; o -= 5) {
			const held = out(holdOutside(view(at(o, 30)), SDF1_BREACH, { line: 200, soft: 40 }));
			const step = last - held;
			if (last !== Infinity) {
				expect(step).toBeGreaterThanOrEqual(0);
				expect(step).toBeLessThanOrEqual(5 + 1e-9);
				if (lastStep !== Infinity) expect(step).toBeLessThanOrEqual(lastStep + 1e-9);
			}
			lastStep = last === Infinity ? Infinity : step;
			last = held;
		}
	});

	it('moves only along the normal: the eye keeps its place across the opening and its aim', () => {
		const v = view(at(50, 30));
		const held = holdOutside(v, SDF1_BREACH, { line: 200, soft: 40 });
		expect(held.eye.z).toBeCloseTo(v.eye.z, 9);
		expect(held.eye.y).toBeCloseTo(v.eye.y, 9);
		expect(held.target).toBe(v.target);
		expect(held.up).toBe(v.up);
	});

	it('takes its line from where the eye is when it starts, so starting never jumps', () => {
		expect(holdLine(view(at(2000)), SDF1_BREACH).line).toBe(HOLD_OUT);
		const close = view(at(120));
		const line = holdLine(close, SDF1_BREACH);
		expect(line.line).toBeLessThan(120);
		expect(holdOutside(close, SDF1_BREACH, line)).toBe(close);
	});

	it('starts without a jump even with the eye close to the plane, then eases (#234 review)', () => {
		for (const start of [32, 20, 10, 0]) {
			const first = view(at(start, 30));
			const line = holdLine(first, SDF1_BREACH);
			expect(holdOutside(first, SDF1_BREACH, line).eye).toEqual(first.eye);
			let last = out(first);
			let lastStep = Infinity;
			for (let o = start - 2; o > start - 400; o -= 2) {
				const held = out(holdOutside(view(at(o, 30)), SDF1_BREACH, line));
				const step = last - held;
				expect(step).toBeGreaterThanOrEqual(0);
				expect(step).toBeLessThanOrEqual(2 + 1e-9);
				expect(step).toBeLessThanOrEqual(lastStep + 1e-9);
				lastStep = step;
				last = held;
			}
			// It comes to rest, no more than one full run-out on from where it started.
			expect(start - last).toBeLessThanOrEqual(40);
		}
	});
});
