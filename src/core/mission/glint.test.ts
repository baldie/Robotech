import { describe, expect, it } from 'vitest';
import {
	GLINT_MIN_PX,
	GLINT_MS,
	GLINT_PEAK_PX,
	GLINT_START,
	glintLook,
	pickGlint,
	stepGlint,
	type GlintState
} from './glint';

function run(frames: readonly { phase: string; visible: boolean }[], from = GLINT_START) {
	let state: GlintState = from;
	let fires = 0;
	for (const f of frames) {
		const step = stepGlint(state, { ...f, dtMs: 16 });
		state = step.state;
		if (step.fire) fires++;
	}
	return { state, fires };
}
const flight = { phase: 'free-flight', visible: false };
const seen = { phase: 'contact', visible: true };
const hidden = { phase: 'contact', visible: false };

describe('enemy glint', () => {
	it('is off unless asked for', () => {
		expect(pickGlint('')).toBe(false);
		expect(pickGlint('?glint=on')).toBe(true);
	});
	it('fires once on the free-flight to contact edge', () => {
		expect(run([flight, flight, seen, seen, seen, { phase: 'chase', visible: true }]).fires).toBe(
			1
		);
	});
	it('does not fire off screen, then catches the first on-screen frame in contact', () => {
		const a = run([flight, hidden, hidden]);
		expect(a.fires).toBe(0);
		expect(run([flight, hidden, hidden, seen, seen]).fires).toBe(1);
	});
	it('is skipped when contact ends unseen', () => {
		const r = run([flight, hidden, { phase: 'chase', visible: true }, seen]);
		expect(r.fires).toBe(0);
	});
	it('does not fire again in the same run', () => {
		const r = run([flight, seen, hidden, seen, { phase: 'chase', visible: true }, seen]);
		expect(r.fires).toBe(1);
	});
	it('a restart is a new run: it arms again and fires once more', () => {
		expect(run([flight, seen, flight, seen, seen]).fires).toBe(2);
	});
	it('never fires when the mission skips free flight', () => {
		expect(run([{ phase: 'entry', visible: true }, seen]).fires).toBe(0);
	});
	it('runs 300 ms, then is over', () => {
		let s = stepGlint(stepGlint(GLINT_START, { ...flight, dtMs: 16 }).state, {
			...seen,
			dtMs: 16
		});
		expect(s.fire).toBe(true);
		let frames = 0;
		while (s.state.age !== null) {
			s = stepGlint(s.state, { ...seen, dtMs: 16 });
			frames++;
		}
		expect(frames * 16).toBeGreaterThanOrEqual(GLINT_MS - 16);
		expect(frames * 16).toBeLessThanOrEqual(GLINT_MS + 16);
	});
	it('pops in two held steps, turns 15 degrees and shrinks away', () => {
		const sizes = [0, 50, 100, 150, 200, 250, 299].map((t) => glintLook(t)!.scale);
		expect(sizes[1]).toBe(sizes[0]);
		expect(Math.max(...sizes)).toBe(1);
		expect(sizes[6]).toBeLessThan(sizes[3]!);
		expect(glintLook(GLINT_MS)).toBeNull();
		expect(glintLook(299)!.angle).toBeCloseTo((15 * Math.PI) / 180, 1);
	});
	it('is at least 48 px across until it shrinks away', () => {
		for (let t = 0; t < 230; t += 5) {
			expect(glintLook(t)!.scale * GLINT_PEAK_PX).toBeGreaterThanOrEqual(GLINT_MIN_PX);
		}
	});
});
