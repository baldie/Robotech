import { describe, expect, it } from 'vitest';
import { createHarness } from './harness';
import { createPoseTrack } from './interp';
import type { Pose } from './messages';
import { SPEED, flight, line } from './script.checks';
import type { SimOptions } from './sim';

const FRAME = 1000 / 60;
/** A drawn pose's distance along the scripted line, in the sender's ticks. */
const tickOf = (z: number) => (z * 60) / SPEED;

/**
 * Two players on `pipes`; player 0's page draws player 1 every frame for
 * `ms`. Returns each frame's drawn tick of player 1 and that player's own tick then.
 */
function watch(pipes: SimOptions, ms: number) {
	const h = createHarness({ players: 2, clock: 'host', pipes, seed: 11, script: flight });
	const frames: { at: number; drawn: number | null; lag: number | null }[] = [];
	for (let at = FRAME / 2; at < ms; at += FRAME) {
		h.run(at - h.clock.now);
		const them = h.clients[0]!.remotes(at).find((r) => r.id === h.clients[1]!.you);
		const sent = Math.floor(at / FRAME) - 1;
		const drawn = them ? tickOf(them.pose.z) : null;
		frames.push({ at, drawn, lag: drawn === null ? null : sent - drawn });
	}
	return frames;
}

/** The largest step between frames, in ticks of the sender's flight. */
const largestStep = (frames: { drawn: number | null }[]) => {
	let most = 0;
	for (let i = 1; i < frames.length; i++) {
		const a = frames[i - 1]!.drawn;
		const b = frames[i]!.drawn;
		if (a !== null && b !== null) most = Math.max(most, Math.abs(b - a));
	}
	return most;
};

describe('drawing another seat (#1556, spec section 10)', () => {
	it('on 150 ms with 50 ms jitter, the drawn pose stays continuous and settles about 100 ms behind what arrives', () => {
		const frames = watch({ delay: 150, jitter: 50 }, 6000);
		const settled = frames.filter((f) => f.at > 2000 && f.lag !== null);
		expect(settled.length).toBeGreaterThan(200);
		// Never more than twice real speed in a frame: one frame's flight is one tick.
		expect(largestStep(frames.filter((f) => f.at > 1000))).toBeLessThanOrEqual(2.05);
		// 150 ms of pipe, up to 50 ms waiting for a batch and a snap, 100 ms of delay: about 20 ticks.
		for (const f of settled) {
			expect(f.lag!).toBeGreaterThan(12);
			expect(f.lag!).toBeLessThan(30);
		}
	});

	it('through a 400 ms stall, the drawn pose holds without a jump and converges within two seconds after', () => {
		const stall = { at: 3000, ms: 400 };
		const frames = watch({ delay: 150, stalls: [stall] }, 7000);
		const before = frames.filter((f) => f.at > 2000 && f.at < 3000).map((f) => f.lag!);
		const steady = before.reduce((a, b) => a + b, 0) / before.length;
		expect(largestStep(frames.filter((f) => f.at > 1000))).toBeLessThanOrEqual(2.05);
		const during = frames.filter((f) => f.at > 3200 && f.at < 3500);
		expect(Math.max(...during.map((f) => f.lag!))).toBeGreaterThan(steady + 15);
		for (const f of frames.filter((f) => f.at > stall.at + stall.ms + 2000))
			expect(Math.abs(f.lag! - steady)).toBeLessThan(3);
	});
});

describe('a pose track (#1556)', () => {
	it('draws nothing before a pose, and the first pose once it has one', () => {
		const track = createPoseTrack();
		expect(track.sample(0)).toBeNull();
		track.push(line(0, 10));
		expect(track.sample(5)).toEqual(line(0, 10));
	});

	it('interpolates between the poses either side, 100 ms behind the newest', () => {
		const track = createPoseTrack({ delayMs: 100 });
		for (let t = 0; t <= 30; t += 3) track.push(line(0, t));
		const drawn = track.sample(1000)!;
		expect(drawn).not.toBeNull();
		expect(drawn.tick).toBeCloseTo(24, 6);
		expect(drawn.z).toBeCloseTo(line(0, 24).z, 6);
		const later = track.sample(1000 + FRAME / 2)!;
		expect(later.z).toBeCloseTo(line(0, 24.5).z, 6);
	});

	it('turns the shortest way between orientations and keeps the quaternion unit', () => {
		const track = createPoseTrack({ delayMs: 0 });
		const a = {
			tick: 0,
			body: 'craft' as const,
			form: 'fighter' as const,
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 0,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		const b = { ...a, tick: 2, qy: -Math.sin(0.25), qw: -Math.cos(0.25) };
		track.push(a);
		track.sample(0);
		track.push(b);
		const mid = track.sample(FRAME)!;
		expect(mid).not.toBeNull();
		expect(Math.hypot(mid.qx, mid.qy, mid.qz, mid.qw)).toBeCloseTo(1, 9);
		expect(Math.abs(mid.qw)).toBeGreaterThan(0.99);
	});

	it('draws the body it has reached, never a blend of a craft and a pilot (#1607)', () => {
		const track = createPoseTrack({ delayMs: 0 });
		const craft = {
			tick: 0,
			body: 'craft' as const,
			form: 'fighter' as const,
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 8,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		const pilot = { ...craft, tick: 6, body: 'pilot' as const, x: 12, y: 0 };
		track.push(craft);
		track.sample(0);
		track.push(pilot);
		// Halfway in time between the parked craft and the pilot who got out of it.
		const mid = track.sample(50)!;
		expect(mid.body).toBe('pilot');
		expect([mid.x, mid.y]).toEqual([12, 0]);
		const walk = { ...pilot, tick: 12, x: 24 };
		track.push(walk);
		const on = track.sample(100)!;
		expect(on.body).toBe('pilot');
		expect(on.x).toBeGreaterThan(12);
		expect(on.x).toBeLessThan(24);
	});

	it('keeps the parked craft of a pilot on foot between poses (#1737)', () => {
		const track = createPoseTrack({ delayMs: 0 });
		const parked = {
			form: 'guardian' as const,
			progress: 1,
			stand: 0,
			park: 0,
			x: 5,
			y: 3,
			z: 1,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		const walk = {
			tick: 0,
			body: 'pilot' as const,
			form: 'fighter' as const,
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 0,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1,
			parked
		};
		track.push(walk);
		track.sample(0);
		track.push({ ...walk, tick: 6, x: 6 });
		const mid = track.sample(50)!;
		expect(mid.x).toBeGreaterThan(0);
		expect(mid.x).toBeLessThan(6);
		expect(mid.parked).toEqual(parked);
	});

	it("turns a pilot's look between poses, and straightens it out (#4080)", () => {
		const track = createPoseTrack({ delayMs: 0 });
		const walk: Pose = { ...line(0, 0), body: 'pilot' };
		track.push(walk);
		track.sample(0);
		track.push({ ...walk, tick: 6, look: 0.6 });
		const looks: number[] = [];
		for (let now = 0; now <= 200; now += 10) looks.push(track.sample(now)?.look ?? 0);
		expect(looks.some((l) => l > 0.1 && l < 0.5)).toBe(true);
		expect(Math.max(...looks)).toBeCloseTo(0.6, 6);
	});

	it('keeps what a pilot reacts to between poses, and a shove with it (#4082)', () => {
		const track = createPoseTrack({ delayMs: 0 });
		const walk: Pose = { ...line(0, 0), body: 'pilot' };
		track.push(walk);
		track.sample(0);
		track.push({ ...walk, tick: 6, reacts: 'claw', shove: 0.5 });
		const between = [10, 30, 50].map((now) => track.sample(now));
		expect(between.map((p) => [p?.reacts, p?.shove])).toEqual(between.map(() => ['claw', 0.5]));
	});

	it("keeps what a pilot's hands are at between poses (#4083)", () => {
		const track = createPoseTrack({ delayMs: 0 });
		const still: Pose = { ...line(0, 0), body: 'pilot' };
		track.push(still);
		track.sample(0);
		track.push({ ...still, tick: 6, job: 'beacon' });
		expect([10, 30, 50].map((now) => track.sample(now)?.job)).toEqual(Array(3).fill('beacon'));
	});

	it("keeps a pilot's stance between poses: the newer pose's, never lost (#2348)", () => {
		const track = createPoseTrack({ delayMs: 0 });
		const walk = {
			tick: 0,
			body: 'pilot' as const,
			form: 'fighter' as const,
			progress: 0,
			stand: 0,
			park: 0,
			x: 0,
			y: 0,
			z: 0,
			qx: 0,
			qy: 0,
			qz: 0,
			qw: 1
		};
		track.push({ ...walk, stance: 'crouch' });
		track.sample(0);
		track.push({ ...walk, tick: 6, x: 6, stance: 'crouch' });
		expect(track.sample(50)!.stance).toBe('crouch');
		// Stood up: the newer pose has none, so the drawn pose has none.
		track.push({ ...walk, tick: 12, x: 12 });
		const up = track.sample(150)!;
		expect(up.x).toBeGreaterThan(6);
		expect(up).not.toHaveProperty('stance');
	});

	it('plays a transform between poses rather than snapping to the newest (#1644)', () => {
		const track = createPoseTrack({ delayMs: 0 });
		const fighter = line(0, 0);
		const guardian = { ...line(0, 2), form: 'guardian' as const, progress: 1 };
		track.push(fighter);
		track.sample(0);
		track.push(guardian);
		const mid = track.sample(FRAME)!;
		expect(mid.form).toBe('guardian');
		// Partway, in step with the position between the two poses.
		const along = (mid.z - fighter.z) / (guardian.z - fighter.z);
		expect(along).toBeGreaterThan(0);
		expect(along).toBeLessThan(1);
		expect(mid.progress).toBeCloseTo(along, 9);
		expect(mid.stand).toBe(0);
		// Standing up into Battloid: the second unfolding plays too.
		const battloid = { ...line(0, 4), form: 'battloid' as const, progress: 1, stand: 1 };
		track.push(battloid);
		const up = track.sample(3 * FRAME)!;
		expect(up.form).toBe('battloid');
		expect(up.progress).toBe(1);
		// Partway up, in step with the position between the Guardian and Battloid poses.
		const upAlong = (up.z - guardian.z) / (battloid.z - guardian.z);
		expect(upAlong).toBeGreaterThan(0);
		expect(upAlong).toBeLessThan(1);
		expect(up.stand).toBeCloseTo(upAlong, 9);
	});

	it('holds the newest pose when the poses run dry, never guessing past it', () => {
		const track = createPoseTrack({ delayMs: 100 });
		for (let t = 0; t <= 12; t += 3) track.push(line(0, t));
		let at = 0;
		track.sample(at);
		for (let i = 0; i < 120; i++) track.sample((at += FRAME));
		expect(track.sample(at)).toEqual(line(0, 12));
	});

	/** A car driven along +z at 20 m/s, its pose at `tick`. */
	const driven = (tick: number, over: Partial<Pose> = {}): Pose => ({
		...line(0, tick, 20),
		body: 'pilot',
		car: {
			key: 7,
			seat: 'driver',
			pitch: 0,
			roll: 0,
			lift: 0,
			health: 3,
			dead: false,
			blown: false
		},
		...over
	});
	/** Drawn each frame through `ticks` of nothing, then their poses in a burst, then as they come. */
	function gap(ticks: number, poseOf: (tick: number) => Pose) {
		const track = createPoseTrack();
		let last = 0;
		const drawn: Pose[] = [];
		for (let t = 0; t < 900; t++) {
			if (t < 60 || t >= 60 + ticks) for (; last <= t; last += 3) track.push(poseOf(last));
			drawn.push(track.sample(t * FRAME)!);
		}
		const steps = drawn.slice(1).map((p, i) => p.tick - drawn[i]!.tick);
		return { drawn, most: Math.max(...steps), least: Math.min(...steps) };
	}

	it.each([72, 120])('a car catches up %i ticks at twice real time, no jump (#2675)', (ticks) => {
		const { drawn, most, least } = gap(ticks, driven);
		expect(most).toBeLessThanOrEqual(2.05);
		expect(least).toBeGreaterThanOrEqual(0);
		const back = drawn[60 + 2 * ticks + 90]!;
		expect(60 + 2 * ticks + 90 - back.tick).toBeLessThan(12);
	});

	it('a car 2 s behind is followed; 3 s behind, a rejoin or a long-hidden tab, it is at the present at once (#2675)', () => {
		expect(gap(120, driven).most).toBeLessThanOrEqual(2.05);
		const { drawn } = gap(180, driven);
		expect(drawn[238]!.tick).toBeLessThan(62);
		expect(240 - drawn[240]!.tick).toBeLessThan(12);
	});

	it('only a car is followed so long: a craft still jumps after a second (#2675)', () => {
		expect(gap(72, driven).most).toBeLessThanOrEqual(2.05);
		const { drawn } = gap(72, (t) => line(0, t));
		expect(132 - drawn[132]!.tick).toBeLessThan(12);
	});

	it("rounds the corner a car took while its driver's own link was down (#2675)", () => {
		// A quarter circle of 15 m, left to +z then along +x: only its two ends arrive.
		const at = (turn: number, tick: number) =>
			driven(tick, {
				x: 15 - 15 * Math.cos(turn),
				z: 15 * Math.sin(turn),
				qy: Math.sin(turn / 2),
				qw: Math.cos(turn / 2)
			});
		const track = createPoseTrack({ delayMs: 0 });
		track.push(at(0, 0));
		track.sample(0);
		track.push(at(Math.PI / 2, 45));
		for (let t = 1; t < 45; t++) {
			const p = track.sample(t * FRAME)!;
			expect(Math.abs(Math.hypot(p.x - 15, p.z) - 15)).toBeLessThan(1);
		}
	});
});
