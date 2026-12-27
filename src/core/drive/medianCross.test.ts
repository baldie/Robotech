import { describe, expect, it } from 'vitest';
import { medianSpans } from '../city/median';
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { groundSurface } from '../city/surface';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { STEP_MS } from '../loop';
import { DRIVE, stepDrive, type Drive } from './drive';
import { driveFence, fenceWorld } from './fence';
import { GAS } from './gasButton.checks';

/**
 * The boulevard's grass median is level with the road (#2840): a car crosses
 * it either way, square on or at a shallow angle, as if it were road. No raised
 * edge to catch on, no bounce, no bump and no harm. Its trees still stand, so
 * each line here crosses the middle halfway between two of them.
 */
const search = '?biome=city&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const fence = fenceWorld(driveFence(sim.layout));
const street = sim.layout.streets.find((s) => s.median > 0)!;
const spans = medianSpans(sim.layout, street);

const CARS = {
	car: { hw: 0.99, hd: 2.25, h: 1.47 },
	sedan: { hw: 1.04, hd: 2.4, h: 1.47 },
	van: { hw: 1.19, hd: 2.52, h: 2.04 }
} as const;
type Cls = keyof typeof CARS;

/** Degrees off the boulevard's own line: square across, down to a shallow slant between two trees. */
const ANGLES = [90, 45, 20] as const;
/** How far (m) short of the median's edge, square to it, a run starts, and past the far edge it ends. */
const RUN_UP = 6;
const SPEED = 12;

/** Halfway between two of the median's trees (core/city/layout: every 14 m from 8 m in), on its grass. */
function gaps(): number[] {
	const out: number[] = [];
	for (let x = street.from + 15; x < street.to - 15; x += 14)
		if (spans.some(([a, b]) => x > a + 12 && x < b - 12)) out.push(x);
	return out;
}

const way = (angle: number, side: 1 | -1) => {
	const a = (angle * Math.PI) / 180;
	return { x: Math.cos(a), z: Math.sin(a) * side };
};

/** Whether nothing (a parked car, a wreck, a post) stands in the lane a run takes. */
function clear(x: number, angle: number, side: 1 | -1): boolean {
	const d = way(angle, side);
	const reach = (street.median / 2 + RUN_UP + 3) / Math.abs(d.z);
	for (let s = -reach; s <= reach; s += 1) {
		const px = x + d.x * s,
			pz = street.at + d.z * s;
		for (const b of world.near(px, pz, 1.7, 0.5, 2)) {
			// Its plan box, turned or not, within a van's half-width of the line.
			const r = Math.min(b.half.x, b.half.z);
			if (Math.hypot(b.center.x - px, b.center.z - pz) < r + 1.7) return false;
		}
	}
	return true;
}

/** Drives a car across, on the throttle: what it met on the way. */
function cross(cls: Cls, x: number, angle: number, side: 1 | -1) {
	const car = CARS[cls];
	const d = way(angle, side);
	const back = (street.median / 2 + RUN_UP) / Math.abs(d.z);
	let c: Drive = {
		id: 0,
		cls,
		x: x - d.x * back,
		y: 0,
		z: street.at - d.z * back,
		heading: Math.atan2(d.x, d.z),
		health: DRIVE.classes[cls].health,
		dead: false,
		vx: d.x * SPEED,
		vz: d.z * SPEED,
		vy: 0,
		steer: 0,
		seat: 'driver',
		roll: 0,
		pitch: 0,
		gas: 0,
		boost: 0
	};
	const start = c.heading;
	let bumps = 0,
		grass = 0,
		lift = 0,
		slowest = Infinity;
	const over = () => (c.z - street.at) * side > street.median / 2 + RUN_UP - 0.5;
	for (let i = 0; i < 60 * 8 && !over(); i++) {
		const r = stepDrive(c, car, GAS, world, STEP_MS, DRIVE, fence);
		c = r.drive;
		if (r.event.bump) bumps++;
		if (groundSurface(sim.layout, c) === 'grass') grass++;
		lift = Math.max(lift, Math.abs(c.y));
		slowest = Math.min(slowest, Math.hypot(c.vx, c.vz));
	}
	return { c, over: over(), bumps, grass, lift, slowest, turned: Math.abs(c.heading - start) };
}

describe('a car across the boulevard’s median (#2840)', () => {
	for (const angle of ANGLES)
		for (const side of [1, -1] as const)
			it(`crosses at ${angle} degrees toward ${side > 0 ? '+z' : '-z'}, all along it, like road`, () => {
				const free = gaps().filter((x) => clear(x, angle, side));
				// Points spread from one end of the boulevard to the other.
				const at = [0, 0.25, 0.5, 0.75, 1].map((k) => free[Math.round(k * (free.length - 1))]!);
				expect(new Set(at).size).toBe(5);
				expect(at[4]! - at[0]!).toBeGreaterThan((street.to - street.from) / 2);
				for (const x of at)
					for (const cls of Object.keys(CARS) as Cls[]) {
						const r = cross(cls, x, angle, side);
						const where = `${cls} at x ${x.toFixed(0)}`;
						expect(r.over, `${where} got across`).toBe(true);
						expect(r.grass, `${where} drove on the grass`).toBeGreaterThan(5);
						expect(r.bumps, `${where} bumps`).toBe(0);
						expect(r.c.health, `${where} health`).toBe(DRIVE.classes[cls].health);
						expect(r.lift, `${where} rise`).toBeLessThan(1e-6);
						expect(r.slowest, `${where} slowed`).toBeGreaterThan(SPEED - 0.5);
						expect(r.turned, `${where} turned`).toBeLessThan(1e-6);
					}
			});
});
