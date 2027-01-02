// A passenger's ride through a stalled connection (#2675): the car goes on
// from where it stopped, along the driver's way, and never jumps. Two pages in
// one room, each stepping its own run of the same real city, as main.ts does.
import { expect, it } from 'vitest';
import type { Box } from '../../collision/proxy';
import { driveCamera } from '../../drive/camera';
import type { Drive } from '../../drive';
import { STEP_MS } from '../../loop';
import { rotateVector } from '../../math';
import type { FootView } from '../../onfoot/camera';
import type { Run } from '../../run';
import { apart, carPages, quietCity, type Hands } from './carPages.checks';

export const rules = quietCity();
export const kit = rules.drive!;
export const pages = carPages(rules);

/** The tick `together` hands the pages back at: the drive starts then. */
export const FROM = 60;
export const DELAY = { delay: 40 };
/** A link that stalls `at` ticks into the drive, for `ms`. */
export const stalled = (at: number, ms: number) => ({
	...DELAY,
	stalls: [{ at: (FROM + at) * STEP_MS, ms }]
});

/** Up the street to 17 m/s, a quarter turn left into the next one, and on up it. */
const corner = (run: Run, tick: number): Hands => {
	const t = tick - FROM;
	// Held to the van's own 17 m/s, 12 through the corner; off late enough to come to it as the link stalls.
	const v = run.drive ? kit.code.forwardSpeed(run.drive) : 0;
	const turning = t >= 200 && t < 280;
	return {
		foot: { gas: t >= 38 && v < (turning ? 11.8 : 16.8), ...(turning ? { right: -1 } : {}) }
	};
};

/** The walls the car's body is in, a metre over the street, kept 15 cm in from its sides. */
function wallsIn(d: Drive): Box[] {
	const { hw, hd } = kit.cars[d.id]!;
	const [sin, cos] = [Math.sin(d.heading), Math.cos(d.heading)];
	const spots = [-1, 0, 1].flatMap((i) =>
		[-1, 0, 1].map((k) => [i * (hw - 0.15), k * (hd - 0.15)])
	);
	return rules.foot!.world.near(d.x, d.z, 6, d.y + 0.6, d.y + 1.4).filter((b) =>
		spots.some(([x = 0, z = 0]) => {
			const { x: qx, y: qy, z: qz, w } = b.orientation;
			const v = rotateVector(
				{ x: -qx, y: -qy, z: -qz, w },
				{
					x: d.x + cos * x + sin * z - b.center.x,
					y: d.y + 1 - b.center.y,
					z: d.z - sin * x + cos * z - b.center.z
				}
			);
			return (['x', 'y', 'z'] as const).every((a) => Math.abs(v[a]) < b.half[a]);
		})
	);
}

/** The corner driven, `pipes` the driver's link and the passenger's: how the passenger's screen took it. */
function ride(pipes: Parameters<typeof pages.together>[1]) {
	const s = pages.together('passenger', pipes);
	expect(s.h.ticks).toBe(FROM);
	s.a.hands = corner;
	const trail: { x: number; z: number }[] = [];
	const driversWalls = new Set<string>();
	const walls = new Map<string, Box>();
	let was = { ...s.b.run.drive! };
	let camera: FootView | null = null;
	let [jump, off, frozen, near, far] = [0, 0, 0, Infinity, 0];
	// 460 ticks (was 440): glancing past the corner lamp post (#4576) keeps 9 m more ground during a 2 s stall, taking ~10 more ticks to catch back up to < 5 m.
	s.run(460, () => {
		const d = s.a.run.drive!;
		const now = s.b.run.drive!;
		trail.push({ x: d.x, z: d.z });
		const step = apart(was, now);
		if (step < 1e-6) frozen++;
		jump = Math.max(jump, step);
		off = Math.max(off, Math.min(...trail.map((p) => apart(p, now))));
		for (const b of wallsIn(d)) driversWalls.add(JSON.stringify(b));
		for (const b of wallsIn(now)) walls.set(JSON.stringify(b), b);
		camera = driveCamera(s.b.run.foot!, camera, STEP_MS, []);
		// How far behind the car's middle the eye is, along the look.
		const { yaw } = s.b.run.foot!;
		const back = (now.x - camera.eye.x) * Math.sin(yaw) + (now.z - camera.eye.z) * Math.cos(yaw);
		near = Math.min(near, back);
		far = Math.max(far, back);
		was = { ...now };
	});
	// Only what the driver's own car never was in.
	const through = [...walls].filter(([k]) => !driversWalls.has(k)).map(([, b]) => b);
	return { jump, off, frozen, near, far, through, behind: apart(s.a.run.drive!, s.b.run.drive!) };
}

const smooth = (r: ReturnType<typeof ride>) => {
	// The link did stall under them, and at 17 m/s a tick is 0.28 m: at most twice that.
	expect(r.frozen).toBeGreaterThan(60);
	expect(r.jump).toBeLessThan(0.62);
	expect(r.near).toBeGreaterThan(6.9);
	expect(r.far).toBeLessThan(7.1);
	// Caught up by the end: the usual quarter second behind.
	expect(r.behind).toBeLessThan(5);
};

/** A passenger's ride through stalls of `lengths` ms, their own link's and the driver's. */
export function stallChecks(lengths: readonly number[]) {
	it.each(lengths)('of their own link for %i ms rides on along the driver’s path', (ms) => {
		const r = ride([DELAY, stalled(200, ms)]);
		smooth(r);
		expect(r.off).toBeLessThan(0.3);
		expect(r.through).toEqual([]);
	});

	it.each(lengths)('of the driver’s link for %i ms rounds the corner, through no wall', (ms) => {
		const r = ride([stalled(200, ms), DELAY]);
		smooth(r);
		expect(r.off).toBeLessThan(3);
		expect(r.through).toEqual([]);
	});
}
