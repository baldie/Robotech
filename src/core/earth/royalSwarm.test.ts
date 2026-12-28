// A Royal Command Battloid's missiles in the air (#3432): out to the sides, then in; and how to be somewhere else.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../loop';
import { length, sub, type Vec3 } from '../math';
import { launched, stepSwarm, SWARM, type SwarmMissile } from './royalSwarm';
import { at } from './scout.checks';

const FROM = at(0, -30, 11);
const salvo = (aim: Vec3): SwarmMissile[] =>
	Array.from({ length: 10 }, (_, nth) =>
		launched({ id: 'a', nth, from: FROM, at: aim, heading: 0 }, 7)
	);
/** Till they are all gone: how near any came to where `where` has them (m), and where each ended. */
function flown(where: (ms: number) => Vec3, sees: (ms: number) => Vec3 | null = where) {
	let swarm: readonly SwarmMissile[] = salvo(where(0));
	const landed: Vec3[] = [];
	const paths: Vec3[][] = [];
	let near = Infinity;
	let ms = 0;
	for (; swarm.length && ms < 8000; ms += STEP_MS) {
		const step = stepSwarm(
			swarm,
			() => sees(ms),
			(_, to) => (to.y <= 0 ? { ...to, y: 0 } : null),
			STEP_MS
		);
		swarm = step.swarm;
		landed.push(...step.landed);
		for (const m of swarm) {
			(paths[m.nth] ??= []).push(m.at);
			near = Math.min(near, length(sub(m.at, where(ms))));
		}
	}
	return { near, landed, paths, ms };
}

describe('the swarm (#3432)', () => {
	it('fans out, curls in, and is on somebody who stands there', () => {
		const { near, landed, paths, ms } = flown(() => at(0, 0, 1));
		expect(near).toBeLessThan(1);
		expect(landed.length).toBe(10);
		expect(ms).toBeGreaterThan(1200);
		expect(Math.max(...paths.flat().map((p) => p.x))).toBeGreaterThan(5);
		expect(Math.min(...paths.flat().map((p) => p.x))).toBeLessThan(-5);
		// Never far over their heads, where nobody would see them coming.
		expect(Math.max(...paths.flat().map((p) => p.y))).toBeLessThan(FROM.y + 3);
	});

	it('is not on somebody who breaks to the side as it comes', () => {
		// They stand for it, and go at a sprint once the first is a second off.
		const { near, landed } = flown((ms) => at(Math.max(0, (ms - 900) / 1000) * 8.5, 0, 1));
		expect(landed.length).toBe(10);
		expect(near).toBeGreaterThan(1);
	});

	it.each([22, 28, 38, 55, 70])(
		'from %i m misses whoever runs to either side, soon or late, and never whoever stands',
		(off) => {
			/** How many strike somebody at a sprint to `side` once one is within `react` m. */
			const hits = (react: number, side: number) => {
				let swarm: readonly SwarmMissile[] = [];
				let [struck, x, sent, runs] = [0, 0, 0, false];
				for (let t = 0; t < 420; t++) {
					if (sent < SWARM.count && t * STEP_MS >= sent * 70) {
						const from = at(sent % 2 ? 1 : -1, -off, 9.4);
						const shot = { id: 'a', nth: sent++, from, at: at(x, 0, 1), heading: 0 };
						swarm = [...swarm, launched(shot, 7)];
					}
					runs ||= swarm.some((m) => Math.hypot(m.at.x - x, m.at.z) < react);
					if (runs) x += (side * 8.5 * STEP_MS) / 1000;
					swarm = stepSwarm(
						swarm,
						() => at(x, 0, 1),
						(a, b) => {
							for (const k of [0, 0.25, 0.5, 0.75, 1]) {
								const p = at(a.x + (b.x - a.x) * k, a.z + (b.z - a.z) * k, a.y + (b.y - a.y) * k);
								const on = Math.abs(p.x - x) < 0.65 && Math.abs(p.z) < 0.65 && p.y < 1.95;
								if (on) struck++;
								if (on || p.y <= 0) return p;
							}
							return null;
						},
						STEP_MS
					).swarm;
				}
				return struck;
			};
			for (const side of [-1, 1])
				for (const react of [60, 20, 14, 10]) expect(hits(react, side), `${react}`).toBe(0);
			expect(hits(0, 1)).toBeGreaterThan(4);
		}
	);

	it('goes on to where they were last seen, not where they went', () => {
		const went = (ms: number) => at(ms > 700 ? 25 : 0, 0, 1);
		const { near, landed } = flown(went, (ms) => (ms > 700 ? null : went(ms)));
		expect(landed.length).toBe(10);
		for (const p of landed) expect(Math.hypot(p.x, p.z)).toBeLessThan(12);
		expect(near).toBeLessThan(200);
	});

	it('never goes on for ever', () => {
		const up = flown(() => at(0, 0, 400));
		expect(up.landed.length).toBe(10);
		expect(up.ms).toBeLessThanOrEqual(SWARM.lifeMs + 2 * STEP_MS);
	});
});
