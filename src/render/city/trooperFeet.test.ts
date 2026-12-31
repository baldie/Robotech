// A walking Shock Trooper's feet (#4289): down, one stays dead still on the ground, whatever its body does over it.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../core/loop';
import { TROOPER } from '../../core/earth/trooper';
import { feetUnder, footPlaces, tread, TREAD, type Feet, type Stance } from './trooperFeet';

const { stride, walk } = TROOPER;
const DT = STEP_MS / 1000;

/** A body going as `speed` and `turn` say (m/s, radians a second) from second to second, and all its feet did. */
function goes(
	seconds: number,
	speed: (s: number) => number,
	turn: (s: number) => number = () => 0
) {
	let body: Stance = { x: 3, z: -8, heading: 0.4 };
	let walked = 31.3;
	const feet: Feet = feetUnder(body);
	const slid = { L: 0, R: 0 };
	const landed: number[] = [];
	let far = 0;
	let both = 0;
	let jumps = 0;
	for (let s = 0; s < seconds; s += DT) {
		const was = body;
		const v = speed(s);
		const heading = body.heading + turn(s) * DT;
		body = {
			x: body.x + Math.sin(heading) * v * DT,
			z: body.z + Math.cos(heading) * v * DT,
			heading
		};
		walked += v * DT;
		const before = { L: { ...feet.L }, R: { ...feet.R } };
		tread(feet, was, body, { steps: walked / stride, stride, speed: v }, STEP_MS);
		for (const side of ['L', 'R'] as const) {
			const [a, b] = [before[side], feet[side]];
			const moved = Math.hypot(b.at.x - a.at.x, b.at.z - a.at.z);
			jumps = Math.max(jumps, moved);
			if (!a.step && !b.step) slid[side] += moved + Math.abs(b.at.heading - a.at.heading);
			if (a.step && !b.step) landed.push(walked / stride);
			far = Math.max(far, Math.hypot(b.at.x - body.x, b.at.z - body.z));
		}
		if (feet.L.step && feet.R.step) both++;
	}
	return { feet, body, slid, landed, far, both, jumps };
}

describe('a Shock Trooper’s feet', () => {
	it.each([
		['patrolling', walk.rounds],
		['searching', walk.search],
		['chasing', walk.chase],
		['out on the sand', walk.sand]
	])('never slide while down, %s', (_, speed) => {
		const { slid, landed, far, jumps } = goes(6, () => speed);
		expect(slid).toEqual({ L: 0, R: 0 });
		// Never pulled further than the leg goes, nor from one place to another at once.
		expect(far).toBeLessThan(TREAD.reach * stride);
		expect(jumps).toBeLessThan(0.7);
		// Each comes down as it is heard to: core counts a footfall on every whole stride.
		const late = landed.slice(4).map((n) => n - Math.floor(n));
		expect(late.length).toBeGreaterThan((6 * speed) / stride - 6);
		expect(Math.max(...late)).toBeLessThan((speed * DT) / stride + 1e-6);
	});

	it('never slide as it sets off, pulls up, or turns on the spot, and end up under it', () => {
		const stops = goes(5, (s) => (s < 1 ? 0 : s < 1.4 ? (s - 1) * 14 : s < 3 ? walk.chase : 0));
		const turns = goes(
			4,
			() => 0,
			(s) => (s < 1.5 ? 2 : 0)
		);
		for (const { slid, feet, body } of [stops, turns]) {
			expect(slid).toEqual({ L: 0, R: 0 });
			for (const { x = 0, z = 0, yaw = 0, up = 0 } of Object.values(footPlaces(feet, body, 1))) {
				expect(Math.hypot(x, z)).toBeLessThan(TREAD.off + 1e-6);
				expect(Math.abs(yaw)).toBeLessThan(TREAD.round + 1e-6);
				expect(up).toBe(0);
			}
		}
		// Turning, it goes from one foot to the other.
		expect(turns.both).toBe(0);
	});

	it('go round with it as it walks in a ring', () => {
		const { slid, far } = goes(
			8,
			() => walk.rounds,
			() => 0.9
		);
		expect(slid).toEqual({ L: 0, R: 0 });
		expect(far).toBeLessThan(TREAD.reach * stride);
	});

	it('are where they were in the model’s own metres, however big it is drawn', () => {
		const feet = feetUnder({ x: 0, z: 1, heading: 0 });
		const at = footPlaces(feet, { x: 0, z: 0, heading: Math.PI / 2 }, 2).L;
		expect(at.x).toBeCloseTo(-0.5);
		expect(at.z).toBeCloseTo(0);
		expect(at.yaw).toBeCloseTo(-Math.PI / 2);
	});
});
