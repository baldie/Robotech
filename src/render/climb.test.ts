// The pilot climbs out of the Veritech and back in (#4084). David, 2026-12-30:
// "Yes, and reverse for climb in", at under half a second each way.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../core/collision/proxy';
import type { FlightState } from '../core/flight/model';
import { createMode, defaultGuardianTuning, type ModeState } from '../core/guardian/mode';
import { STEP_MS } from '../core/loop';
import { rotateVector, sub, type Vec3 } from '../core/math';
import { exitPilot, soleOf } from '../core/onfoot/exit';
import { PILOT } from '../core/onfoot/pilot';
import { machineSolids } from '../core/onfoot/shape';
import { levelAt } from '../core/spare/takeoff';
import {
	CLIMB,
	CLIMB_MS,
	climbed,
	createClimber,
	SEAT,
	standing,
	type Climbed,
	type Climber,
	type Climbing
} from './climb';

const T = defaultGuardianTuning;
const guardian: ModeState = {
	...createMode(),
	form: 'guardian',
	progress: 1,
	park: 1,
	grounded: true
};
const FORMS: Readonly<Record<string, ModeState>> = {
	'the Fighter on its wheels': createMode(),
	Guardian: guardian,
	Battloid: { ...guardian, form: 'battloid', stand: 1 }
};
const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 });

/** The machine stood on the street, turned, and its pilot beside it with `walls` round about. */
function parked(mode: ModeState, walls: readonly Box[] = []) {
	const craft: FlightState = {
		position: { x: 10, y: 0, z: 20 },
		orientation: levelAt(0.7),
		speed: 0
	};
	const at = { x: 10, y: -soleOf(craft, mode, T), z: 20 };
	const stood = { ...craft, position: at };
	const pilot = exitPilot(stood, mode, T, PILOT, { near: () => [street, ...walls] })!;
	const machine: Climbed = { at, turn: craft.orientation, stand: mode.stand };
	return { machine, afoot: { at: pilot.position, facing: pilot.facing }, craft: stood };
}
type Afoot = ReturnType<typeof parked>['afoot'];

/** Every frame of a climb from here, at `frame` ms each, until none is left. */
function play(
	c: Climber,
	machine: Climbed,
	pilot: (i: number) => Afoot | null,
	frame = STEP_MS,
	most = 200
): Climbing[] {
	const out: Climbing[] = [];
	for (let i = 0; i < most; i++) {
		const now = c.step(machine, pilot(i), frame);
		if (!now) break;
		out.push(now);
	}
	return out;
}
const outOf = (machine: Climbed, afoot: Afoot, frame = STEP_MS) => {
	const c = createClimber();
	c.go('out');
	return play(c, machine, () => afoot, frame);
};
const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const largest = (all: readonly Vec3[]) =>
	Math.max(...all.slice(1).map((p, i) => apart(p, all[i]!)));

describe.each(Object.entries(FORMS))('out of %s and back in (#4084)', (_, mode) => {
	const { machine, afoot } = parked(mode);

	it('drops from the seat and lands where they stand in under half a second, then rises out of the crouch', () => {
		const all = outOf(machine, afoot);
		expect(CLIMB.flyMs + CLIMB.bendMs).toBeLessThan(500);
		expect(all.length * STEP_MS).toBeLessThan(CLIMB_MS + STEP_MS);
		expect(all.length * STEP_MS).toBeGreaterThan(300);
		const seat = mode.stand ? SEAT.battloid : SEAT.guardian;
		const at = rotateVector(machine.turn, seat);
		expect(apart(sub(all[0]!, machine.at), at)).toBeLessThan(0.9);
		expect(all[0]!.air).toBe(1);
		const last = all.at(-1)!;
		expect(apart(last, afoot.at)).toBeLessThan(1e-9);
		expect(last.air).toBe(0);
		expect(last.land).toBeLessThan(0.1);
		// Down into the crouch once they are on the ground, not before.
		const lands = all.filter((c) => c.land > 0.9);
		expect(lands.length).toBeGreaterThan(1);
		for (const c of lands) expect(apart(c, afoot.at)).toBeLessThan(1e-9);
		for (const c of all) expect(c.y).toBeGreaterThan(-1e-9);
	});

	it('bends the knees from touchdown and not before, off a seat of any height (#4490)', () => {
		for (const up of [-2, 0, 3, 6]) {
			const at = { ...machine.at, y: machine.at.y + up };
			const all = outOf({ ...machine, at }, afoot, 5);
			const down = all.findIndex((c) => apart(c, afoot.at) < 1e-9);
			expect(down).toBeGreaterThan(0);
			for (const c of all.slice(0, down)) expect(c.land).toBe(0);
			for (const c of all.slice(down)) expect(c.air).toBe(0);
			expect(all[down + 1]!.land).toBeGreaterThan(0);
			// Down once, then up once, never with a jump in it.
			const bend = all.slice(down).map((c) => c.land);
			const deepest = bend.indexOf(Math.max(...bend));
			bend.slice(1).forEach((k, i) => {
				if (i < deepest) expect(k).toBeGreaterThanOrEqual(bend[i]!);
				else expect(k).toBeLessThanOrEqual(bend[i]!);
				expect(Math.abs(k - bend[i]!)).toBeLessThan(0.12);
			});
		}
	});

	it('does the same every time they get out and in (#4490)', () => {
		const c = createClimber();
		const rounds = Array.from({ length: 4 }, () => {
			c.go('out');
			const out = play(c, machine, () => afoot);
			c.go('in');
			return { out, back: play(c, machine, () => null) };
		});
		for (const r of rounds) expect(r).toEqual(rounds[0]);
	});

	it('climbs in by the same way run back, from where they last stood', () => {
		const c = createClimber();
		c.step(machine, afoot, STEP_MS);
		c.go('in');
		const frame = 5;
		const all = play(c, machine, () => null, frame);
		expect(all.length * frame).toBeLessThan(500);
		// The crouch first, for `pushMs`, and off the ground at the end of it (#4490).
		const push = CLIMB.pushMs / frame;
		for (const p of all.slice(0, push - 1)) expect(apart(p, afoot.at)).toBeLessThan(1e-9);
		expect(Math.max(...all.slice(0, push).map((p) => p.land))).toBeGreaterThan(0.9);
		for (const p of all.slice(push)) expect(p.land).toBe(0);
		expect(all[push + 2]!.y).toBeGreaterThan(afoot.at.y);
		const up = all.slice(push).reverse();
		const down = outOf(machine, afoot, frame).slice(0, up.length);
		expect(up.length).toBeGreaterThan(50);
		down.forEach((d, i) => {
			expect(apart(d, up[i]!)).toBeLessThan(1e-6);
			expect(up[i]!.vy).toBeCloseTo(-d.vy, 6);
		});
		// And it is over: nothing is left of them in the air.
		expect(c.step(machine, null, STEP_MS)).toBeNull();
	});

	it('comes clear of the machine at once, to whichever side they are set down', () => {
		const { craft } = parked(mode);
		const solids = machineSolids(craft, mode, T);
		const wall = (x: number, z: number): Box => {
			const p = rotateVector(craft.orientation, { x, y: 0, z });
			const at = { x: craft.position.x + p.x, y: 3, z: craft.position.z + p.z };
			return box(at, { x: 1, y: 3, z: 1 });
		};
		const blocked: Box[] = [];
		const sides = new Set<string>();
		for (let i = 0; i < 6; i++) {
			const got = parked(mode, blocked);
			const all = outOf(got.machine, got.afoot, 5);
			expect(all.length).toBeGreaterThan(80);
			const inside = all.filter(({ x, y, z }) =>
				solids.some((s) => {
					const { orientation: q, half } = s;
					const d = rotateVector(
						{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
						sub({ x, y: y + PILOT.height / 2, z }, s.center)
					);
					return (
						Math.abs(d.x) < half.x - 0.3 && Math.abs(d.y) < half.y && Math.abs(d.z) < half.z - 0.3
					);
				})
			);
			const { x, z } = rotateVector(
				{ ...craft.orientation, y: -craft.orientation.y },
				sub(got.afoot.at, craft.position)
			);
			sides.add(`${x.toFixed(1)},${z.toFixed(1)}`);
			expect(inside.length * 5, `to ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(170);
			blocked.push(wall(x, z));
		}
		expect(sides.size).toBe(6);
	});
});

describe('the climb, interrupted (#4084)', () => {
	const { machine, afoot } = parked(FORMS['Battloid']!);

	it('turns back where it is when the button is pressed twice, and leaves nobody in the air', () => {
		for (let pressed = 1; pressed < CLIMB_MS / STEP_MS; pressed++) {
			const c = createClimber();
			c.go('out');
			const down = Array.from({ length: pressed }, () => c.step(machine, afoot, STEP_MS));
			c.go('in');
			const up = play(c, machine, () => null);
			const all = [...down, ...up].filter((p) => p !== null);
			expect(down.at(-1)).not.toBeNull();
			expect(largest(all), `after ${pressed}`).toBeLessThan(largest(outOf(machine, afoot)) + 0.01);
			expect(c.step(machine, null, STEP_MS)).toBeNull();
		}
	});

	it('goes on from there when they get out again on the other side before they are in', () => {
		const other = parked(FORMS['Battloid']!, [
			box({ x: afoot.at.x, y: 3, z: afoot.at.z }, { x: 1, y: 3, z: 1 })
		]).afoot;
		expect(apart(other.at, afoot.at)).toBeGreaterThan(3);
		for (let pressed = 1; pressed < 27; pressed++) {
			const c = createClimber();
			c.step(machine, afoot, STEP_MS);
			c.go('in');
			const up = Array.from({ length: pressed }, () => c.step(machine, null, STEP_MS)!);
			expect(up.at(-1)).not.toBeNull();
			c.go('out');
			const down = play(c, machine, () => other);
			// Still in the crouch they went up from: out again is just to stand there.
			if (pressed * STEP_MS < 100) continue;
			expect(apart(up.at(-1)!, down[0]!), `after ${pressed}`).toBeLessThan(3);
			expect(apart(down.at(-1)!, other.at), `after ${pressed}`).toBeLessThan(0.7);
		}
	});

	it('keeps with them as they run off, into the run', () => {
		const c = createClimber();
		c.go('out');
		const runs = (i: number): Afoot => ({
			...afoot,
			at: { ...afoot.at, z: afoot.at.z + Math.max(0, i - 5) * 0.12 }
		});
		const all = play(c, machine, runs);
		expect(all.length).toBeGreaterThan(20);
		expect(apart(all.at(-1)!, runs(all.length - 1).at)).toBeLessThan(1e-9);
	});

	it('is over at once with the machine gone, the pilot down, or either far off', () => {
		const begun = () => {
			const c = createClimber();
			c.go('out');
			expect(c.step(machine, afoot, 100)).not.toBeNull();
			return c;
		};
		const gone = begun();
		expect(gone.step(null, afoot, STEP_MS)).toBeNull();
		expect(gone.step(machine, afoot, STEP_MS)).toBeNull();
		const down = begun();
		down.clear();
		expect(down.step(machine, afoot, STEP_MS)).toBeNull();
		const far = { ...afoot, at: { ...afoot.at, x: afoot.at.x + 40 } };
		expect(begun().step(machine, far, STEP_MS)).toBeNull();
		// A new run begun in the seat.
		expect(begun().step(machine, null, STEP_MS)).toBeNull();
	});
});

describe('the climb over the pose they would have had (#4084)', () => {
	const pose = { x: 1, y: 0, z: 2, facing: 0, stride: 3, gait: 1, vy: 0, floor: 0 };
	const at = { x: 5, y: 6, z: 7, facing: 1, air: 1, vy: -3, land: 0 };

	it('flies in the air, and lands with the knees bent (#4490), less of it on the run', () => {
		expect(climbed(pose, at)).toMatchObject({ x: 5, y: 6, z: 7, facing: 1, air: 1, vy: -3 });
		expect(climbed(pose, at).absorb).toBeUndefined();
		const down = { ...at, y: 0, air: 0, land: 1 };
		expect(climbed({ ...pose, pace: 0 }, down).absorb).toBe(1);
		const run = climbed({ ...pose, pace: 6 }, down).absorb!;
		expect(run).toBeGreaterThan(0.2);
		expect(run).toBeLessThan(0.6);
	});

	it('climbs in with nothing in the hands and no stride', () => {
		const seen = standing({ ...pose, blaster: 'R', aim: 1, carry: 1 });
		expect(seen).toEqual({ x: 1, y: 0, z: 2, facing: 0, stride: 3, gait: 0, floor: 0 });
	});
});
