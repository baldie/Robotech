import { describe, expect, it } from 'vitest';
import { createTiltCentre, defaultTiltCentreTuning } from './tiltCentre';
import { defaultTouchTuning, type Attitude } from './touch';

/**
 * Simulated sensor streams for a phone turned between portrait and landscape
 * (#325). A grip is described in the screen's own terms (how far the screen
 * is tipped back from flat, how far it is banked, and how far the device is
 * turned about the screen's normal), then read out as the beta and gamma a
 * browser would report.
 */
const deg = Math.PI / 180;
type Convention = 'android' | 'ios';

/**
 * World up in device coordinates, for a screen tipped back `pitch` degrees
 * and banked `bank`, with the device turned `turn` degrees counter-clockwise
 * (screen.orientation.angle's sense: 90 is landscape with the top at left).
 */
function up(pitch: number, bank: number, turn: number) {
	const p = pitch * deg,
		b = bank * deg,
		a = turn * deg;
	// Up in the screen's frame: x across, y up the screen, z out of it.
	const sx = -Math.sin(b);
	const sy = Math.cos(b) * Math.sin(p);
	const sz = Math.cos(b) * Math.cos(p);
	// The screen's frame back into the device's (the inverse of screenAttitude's turn).
	return { x: sx * Math.cos(a) + sy * Math.sin(a), y: -sx * Math.sin(a) + sy * Math.cos(a), z: sz };
}

/**
 * Beta and gamma for that up vector. Android Chrome reports the W3C ranges
 * (beta round the full circle, gamma within +/-90); the other Euler split
 * (beta within +/-90, gamma round the circle) describes the same attitude, and
 * is what a WebKit build reporting outside the spec ranges would send. Both
 * must give the same centre.
 */
function sensor(u: { x: number; y: number; z: number }, convention: Convention): Attitude {
	if (convention === 'android') {
		const c = Math.sign(u.z || 1) * Math.hypot(u.x, u.z);
		return { beta: Math.atan2(u.y, c) / deg, gamma: Math.atan(-u.x / (u.z || 1e-9)) / deg };
	}
	return {
		beta: Math.asin(Math.max(-1, Math.min(1, u.y))) / deg,
		gamma: Math.atan2(-u.x, u.z) / deg
	};
}

/** Small, repeatable hand tremor, under a degree. */
const tremor = (t: number) => 0.6 * Math.sin(t / 37) + 0.3 * Math.sin(t / 11);

interface Turn {
	convention: Convention;
	/** Screen angles before and after, as the browser reports them (iOS's window.orientation says -90). */
	from: number;
	to: number;
	/** When the OS commits the rotation and the browser's angle changes, ms. */
	commitMs: number;
	/** When the turn event fires; null for a browser that sends none. */
	eventMs: number | null;
	/** When the hand comes to rest in the new grip, ms. */
	restMs: number;
}

/**
 * Fly a turn at 60 Hz: steady in the old grip, the device turning over
 * 0..restMs (overshooting a little past the new grip before it rests), then
 * steady. Returns the yaw and pitch tilt gave at each reading.
 */
function fly(turn: Turn, endMs = 3000) {
	const centre = createTiltCentre();
	const pitchBack = 50;
	const physical = (t: number) => {
		if (t <= 0) return turn.from;
		if (t >= turn.restMs) return turn.to;
		// Swing through to the new grip with an overshoot of 12 degrees, then ease back.
		const k = t / turn.restMs;
		const swing = turn.from + (turn.to - turn.from) * Math.min(1, k * 1.4);
		const over = k > 0.7 ? 12 * Math.sin(((k - 0.7) / 0.3) * Math.PI) : 0;
		return swing + Math.sign(turn.to - turn.from) * over;
	};
	const out: { t: number; pitch: number; yaw: number; settling: boolean }[] = [];
	let fired = false;
	for (let t = -1000; t <= endMs; t += 1000 / 60) {
		if (!fired && turn.eventMs !== null && t >= turn.eventMs) {
			centre.turned(t);
			fired = true;
		}
		const angle = t >= turn.commitMs ? turn.to : turn.from;
		const grip = physical(t);
		centre.reading(
			sensor(up(pitchBack + tremor(t), tremor(t + 500), grip), turn.convention),
			angle,
			t
		);
		const stick = centre.stick(angle, t, defaultTouchTuning);
		out.push({ t, ...stick, settling: centre.settling });
	}
	return out;
}

const turns: [string, Turn][] = [
	[
		'Android, landscape to portrait, event on the commit',
		{ convention: 'android', from: 90, to: 0, commitMs: 250, eventMs: 250, restMs: 900 }
	],
	[
		'Android, portrait to landscape, event on the commit',
		{ convention: 'android', from: 0, to: 90, commitMs: 250, eventMs: 250, restMs: 900 }
	],
	[
		'iOS, portrait to landscape right (-90), the event before the angle',
		{ convention: 'ios', from: 0, to: -90, commitMs: 380, eventMs: 250, restMs: 1000 }
	],
	[
		'iOS, landscape right (-90) to portrait, the event before the angle',
		{ convention: 'ios', from: -90, to: 0, commitMs: 380, eventMs: 250, restMs: 1000 }
	],
	[
		'a browser that sends no turn event at all',
		{ convention: 'android', from: 0, to: 270, commitMs: 300, eventMs: null, restMs: 800 }
	]
];

describe('a turned screen re-centres tilt (#325)', () => {
	it.each(turns)('%s: level through the turn, then centred in the new axes', (_, turn) => {
		const run = fly(turn);
		const commit = Math.min(turn.commitMs, turn.eventMs ?? Infinity);
		// Before the turn: centred.
		for (const r of run.filter((r) => r.t < 0)) expect(r).toMatchObject({ pitch: 0, yaw: 0 });
		// From the commit until the hand rests: level, never a pull.
		for (const r of run.filter((r) => r.t >= commit && r.t <= turn.restMs))
			expect(r).toMatchObject({ pitch: 0, yaw: 0 });
		// It does settle, and not long after the hand rests.
		const settled = run.find((r) => r.t > turn.restMs && !r.settling)!;
		expect(settled).toBeDefined();
		expect(settled.t - turn.restMs).toBeLessThan(
			defaultTiltCentreTuning.stillMs + defaultTiltCentreTuning.minMs
		);
		// After it: flies straight, the tremor inside the deadzone.
		for (const r of run.filter((r) => r.t >= settled.t))
			expect(r).toMatchObject({ pitch: 0, yaw: 0 });
	});

	it.each(turns)('%s: a deliberate tilt afterwards steers in the new axes', (_, turn) => {
		const centre = createTiltCentre();
		const read = (t: number, angle: number, grip: number, pitch = 50, bank = 0) =>
			centre.reading(sensor(up(pitch, bank, grip), turn.convention), angle, t);
		for (let t = 0; t < 500; t += 16) read(t, turn.from, turn.from);
		if (turn.eventMs !== null) centre.turned(600);
		for (let t = 600; t < 2000; t += 16) read(t, turn.to, turn.to);
		// Lower the screen's right edge: a right turn, not a pitch.
		read(2000, turn.to, turn.to, 50, 12);
		const right = centre.stick(turn.to, 2000, defaultTouchTuning);
		expect(right.yaw).toBeGreaterThan(0.2);
		expect(Math.abs(right.pitch)).toBe(0);
		// Pull the top edge back: nose up, not a turn.
		read(2016, turn.to, turn.to, 62, 0);
		const back = centre.stick(turn.to, 2016, defaultTouchTuning);
		expect(back.pitch).toBeGreaterThan(0.2);
		expect(back.yaw).toBe(0);
	});

	it('the old fixed 300 ms would have centred mid-turn: this waits for the hand', () => {
		// The hand is still swinging 300 ms after the event; the grip rests at 1200.
		const run = fly({
			convention: 'android',
			from: 90,
			to: 0,
			commitMs: 250,
			eventMs: 250,
			restMs: 1200
		});
		expect(run.find((r) => r.t > 250 && !r.settling)!.t).toBeGreaterThan(1200);
	});

	it('a hand that never rests still gets a centre, after maxMs', () => {
		const centre = createTiltCentre();
		centre.reading({ beta: 50, gamma: 0 }, 0, 0);
		centre.turned(100);
		let t = 100;
		for (; centre.settling && t < 5000; t += 16)
			centre.reading({ beta: 50 + 20 * Math.sin(t / 60), gamma: 0 }, 0, t);
		expect(t - 100).toBeLessThanOrEqual(defaultTiltCentreTuning.maxMs + 32);
	});

	it('recentre() mid-turn leaves the centre to the settle', () => {
		const centre = createTiltCentre();
		centre.reading({ beta: 50, gamma: 0 }, 0, 0);
		centre.turned(10);
		centre.reading({ beta: 50, gamma: 40 }, 0, 20);
		centre.recentre();
		expect(centre.settling).toBe(true);
		expect(centre.stick(0, 30, defaultTouchTuning)).toEqual({ pitch: 0, yaw: 0 });
	});

	it('the first reading is the centre, and recentre() takes the latest', () => {
		const centre = createTiltCentre();
		expect(centre.stick(0, 0, defaultTouchTuning)).toEqual({ pitch: 0, yaw: 0 });
		centre.reading({ beta: 40, gamma: 0 }, 0, 0);
		centre.reading({ beta: 40, gamma: 20 }, 0, 16);
		expect(centre.stick(0, 16, defaultTouchTuning).yaw).toBeGreaterThan(0.3);
		centre.recentre();
		expect(centre.stick(0, 32, defaultTouchTuning)).toEqual({ pitch: 0, yaw: 0 });
	});

	it('-90 and 270 are one orientation, not a turn', () => {
		const centre = createTiltCentre();
		centre.reading({ beta: 0, gamma: 40 }, 270, 0);
		centre.reading({ beta: 0, gamma: 40 }, -90, 16);
		expect(centre.settling).toBe(false);
	});
});
