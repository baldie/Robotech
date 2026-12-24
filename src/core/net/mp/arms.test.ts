/**
 * Another player's Battloid stood idle, holding a car and throwing it (#3006):
 * its arms' part of every pose reached nobody, so the other page drew the car
 * over a Battloid with both arms down. Both rooms: the relay and one world.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { CAR_THROW, shownThrow, throwReach } from '../../guardian/carThrow';
import { standsIdle } from '../../guardian/arms';
import { add, scale, sub, type Vec3 } from '../../math';
import { headingOf } from '../../onfoot/shape';
import { armReach, blendArms } from './arms';
import { ROOMS, stock, CAR, watched, type Frame, type Own } from './carThrower.checks';
import type { Pose, PoseArms } from './messages';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';

const lerp3 = (a: Vec3, b: Vec3, k: number) => add(a, scale(sub(b, a), k));
const apart = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Where the thrower's own page puts the left hand. */
const handOf = ({ mode, at, orientation }: Own) =>
	throwReach(shownThrow(mode, 0), at, headingOf({ position: at, orientation, speed: 0 }));
/** The frames whose moment falls between two of the thrower's ticks that both pass. */
const during = (frames: readonly Frame[], is: (o: Own) => boolean) =>
	frames.filter((f) => f.own.every(is));

describe.each(ROOMS)("another player's Battloid and a car, %s on %s (#3006)", (room, _, pipe) => {
	let frames: readonly Frame[];
	beforeAll(() => {
		frames = watched(room, pipe);
	});

	it('stands idle before the lift and again after the throw, and not between', () => {
		const idle = during(frames, (o) => standsIdle(o.mode));
		expect(idle.length).toBeGreaterThan(60);
		expect(idle.every((f) => f.pose.arms?.idle)).toBe(true);
		const last = frames.at(-1)!;
		expect(last.own[1].mode.carry ?? last.own[1].mode.threw).toBeUndefined();
		expect(last.pose.arms?.idle).toBe(true);
		const busy = during(frames, (o) => !!o.mode.carry || !!o.mode.threw);
		expect(busy.some((f) => f.pose.arms?.idle)).toBe(false);
	});

	it('holds the car up, winds up, throws and follows through as its own page has it', () => {
		for (const is of [
			(o: Own) => !!o.mode.carry && o.mode.carry.throwMs === undefined,
			(o: Own) => (o.mode.carry?.throwMs ?? 0) > 0,
			(o: Own) => !!o.mode.threw
		]) {
			const seen = during(frames, is);
			expect(seen.length).toBeGreaterThan(20);
			for (const { pose, own, k } of seen) {
				const got = armReach(pose);
				expect(got, `tick ${pose.tick}`).not.toBeNull();
				const [a, b] = own.map((o) => handOf(o)!) as [
					NonNullable<typeof got>,
					NonNullable<typeof got>
				];
				const by = (key: 'amount' | 'gun' | 'twist' | 'bend') => a[key] + (b[key] - a[key]) * k;
				expect(apart(got!.target, lerp3(a.target, b.target, k))).toBeLessThan(0.25);
				expect(got!.amount).toBeCloseTo(by('amount'), 1);
				expect(got!.gun).toBeCloseTo(by('gun'), 1);
				expect(Math.abs(got!.twist - by('twist'))).toBeLessThan(0.06);
				expect(Math.abs(got!.bend - by('bend'))).toBeLessThan(0.06);
			}
		}
	});

	it('has the car on the palm till the release, walking and turning too', () => {
		const holding = frames.filter((f) => f.pose.arms?.carry);
		expect(holding.length).toBeGreaterThan(100);
		for (const { pose, car } of holding) {
			const { target } = armReach(pose)!;
			expect(apart(car!, { ...target, y: target.y - CAR_THROW.floor })).toBeLessThan(1e-6);
		}
	});

	it('draws the car leaving the hand and flying where its thrower had it, with no jump', () => {
		const gone = frames.findIndex((f) => f.pose.arms?.threw !== undefined);
		expect(gone).toBeGreaterThan(0);
		// It leaves the hand on the thrower's own release.
		expect(
			Math.abs(frames[gone]!.own[1].mode.threw!.ms - frames[gone]!.pose.arms!.threw!)
		).toBeLessThan(20);
		for (let i = gone; i < frames.length; i++) {
			const { car, own, k, pose } = frames[i]!;
			const truth = lerp3(own[0].car!, own[1].car!, k);
			// Snapshots are 2.75 m of flight apart: the corner where it comes down is cut by up to a quarter of that.
			expect(apart(car!, truth), `tick ${pose.tick}`).toBeLessThan(0.8);
			const was = frames[i - 1]!;
			// 55 m/s, and up to twice as fast while the drawing catches up.
			if (i > gone) expect(apart(car!, was.car!), `tick ${pose.tick}`).toBeLessThan(2.2);
		}
	});

	it('draws the lift on the same clock: the car stands till the drawn hand takes it, then rises', () => {
		const before = frames.filter((f) => f.car && !f.own[0].car);
		for (const { car } of before) expect(apart(car!, stock[CAR]!)).toBeLessThan(0.25);
		const lifting = during(frames, (o) => (o.mode.carry?.ms ?? Infinity) < CAR_THROW.liftMs);
		expect(lifting.length).toBeGreaterThan(20);
		for (const { car, own, k } of lifting)
			expect(apart(car!, lerp3(own[0].car!, own[1].car!, k))).toBeLessThan(0.25);
	});
});

const battloid: Pose = {
	tick: 90,
	body: 'craft',
	form: 'battloid',
	progress: 1,
	stand: 1,
	park: 0,
	x: 1,
	y: 11.4,
	z: 2,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1
};
const from = { x: 1, y: 0, z: 10, heading: 0.5 };
const ARMS: Record<string, PoseArms> = {
	idle: { idle: true, fired: 12 },
	lifting: { idle: false, fired: 0, carry: { key: 500_000_123, ms: 100, from } },
	winding: { idle: false, fired: 3, carry: { key: 7, ms: 500, throwMs: 216.7 } },
	thrown: { idle: false, fired: 3, threw: 33.3 }
};

describe("a Battloid's arms on the wire (#3006)", () => {
	it.each(Object.entries(ARMS))(
		'%s: the door lets it in and a snapshot brings it back',
		(_, arms) => {
			const pose = { ...battloid, arms };
			expect(isPose(pose)).toBe(true);
			const snap = {
				tick: 90,
				players: [
					{ id: 1, pose },
					{ id: 2, pose: battloid }
				]
			};
			expect(decodeSnap(encodeSnap(snap))).toEqual(snap);
		}
	);

	it('refuses arms that are not', () => {
		expect(isPose({ ...battloid, arms: ARMS['idle'] })).toBe(true);
		for (const arms of [
			{},
			{ idle: 1, fired: 0 },
			{ idle: true, fired: -1 },
			{ idle: true, fired: 0, threw: -5 },
			{ idle: true, fired: 0, carry: { key: 1.5, ms: 0 } },
			{ idle: true, fired: 0, carry: { key: 1, ms: NaN } },
			{ idle: true, fired: 0, carry: { key: 1, ms: 0, from: { x: 0, y: 0, z: 0 } } }
		])
			expect(isPose({ ...battloid, arms }), JSON.stringify(arms)).toBe(false);
	});

	it('refuses a snapshot cut off inside them', () => {
		const data = encodeSnap({
			tick: 1,
			players: [{ id: 1, pose: { ...battloid, arms: ARMS['lifting']! } }]
		});
		const plain = encodeSnap({ tick: 1, players: [{ id: 1, pose: battloid }] });
		expect(data.length).toBeGreaterThan(plain.length);
		for (let n = plain.length; n < data.length; n++)
			expect(decodeSnap(data.slice(0, n))).toBeNull();
	});
});

describe('between two poses (#3006)', () => {
	const { winding, thrown, idle } = ARMS as Record<'winding' | 'thrown' | 'idle', PoseArms>;
	it('the car is in the hand till the moment of the release, not the next pose', () => {
		// Let go 33.3 ms before the newer pose: 50 ms before it, the arm is still driving.
		const still = blendArms(winding, thrown, 0, 50)!;
		expect(still.threw).toBeUndefined();
		expect(still.carry!.throwMs).toBeCloseTo(CAR_THROW.windMs + CAR_THROW.driveMs - 16.7, 1);
		expect(blendArms(winding, thrown, 0.9, 10)!.threw).toBeCloseTo(23.3, 1);
	});
	it('a throw that ended between them follows through to its end', () => {
		const end = { ...thrown, threw: 580 };
		expect(blendArms(end, idle, 0.2, 40)!.threw).toBeCloseTo(590, 0);
		expect(blendArms(end, idle, 0.8, 10)!.threw).toBeUndefined();
	});
});
