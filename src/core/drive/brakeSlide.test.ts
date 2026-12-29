// The Cyclone's brake slide (#3587): brake and full steer together, at speed, turn it right round as it goes on.
import { describe, expect, it } from 'vitest';
import { box, type Box } from '../collision/proxy';
import { CYCLONE_TAKES_IDLE, cycloneRideCues } from '../audio/cycloneRide';
import { driveCues } from '../audio/drive';
import { STEP_MS } from '../loop';
import type { FootIntent } from '../onfoot/pilot';
import { createArmour } from './armour';
import { BRAKE_SLIDE } from './brakeSlide';
import { CYCLONE_FLAT_OUT, cycloneAt } from './cyclone';
import {
	boardCar,
	DRIVE,
	forwardSpeed,
	STILL,
	stepDrive,
	type Drive,
	type DriveEvent,
	type DriveTuning,
	type ParkedCar
} from './drive';
import { GAS } from './gasButton.checks';

const street: Box = box({ x: 0, y: -1, z: 0 }, { x: 4000, y: 1, z: 4000 });
const ON: DriveTuning = { ...DRIVE, slide: BRAKE_SLIDE };
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);
const hatch: ParkedCar = { ...bike, cls: 'car', hw: 0.9, hd: 2, h: 1.4 };
/** S and D, as the keys have it; `side` -1 for A. */
const hands = (side = 1): FootIntent => ({ ...STILL, forward: -1, right: side });
const SLIDE = hands();
const BRAKE: FootIntent = { ...STILL, forward: -1 };
const STEER: FootIntent = { ...STILL, right: 1 };

/** Going `speed` along +z. */
const going = (speed: number, car: ParkedCar = bike): Drive => ({
	...boardCar({ car, runs: true }, []),
	vz: speed
});
const speedOf = (d: Drive) => Math.hypot(d.vx, d.vz);
interface Seen {
	readonly d: Drive;
	readonly event: DriveEvent;
}
/** `ticks` of `intent`: each step of it. */
function ride(
	d: Drive,
	intent: FootIntent,
	ticks: number,
	{ t = ON, car = bike, boxes = [street] }: { t?: DriveTuning; car?: ParkedCar; boxes?: Box[] } = {}
): Seen[] {
	const out: Seen[] = [];
	for (let i = 0; i < ticks; i++) {
		const { drive, event } = stepDrive(d, car, intent, { near: () => boxes }, STEP_MS, t);
		out.push({ d: (d = drive), event });
	}
	return out;
}
const end = (seen: readonly Seen[]) => seen.at(-1)!.d;
/** Part way round: at least `by` radians turned, still going. */
const turned = (speed: number, by: number) => {
	const at = ride(going(speed), SLIDE, 60).find((s) => s.d.heading >= by);
	expect(at, `turned ${by} from ${speed} m/s`).toBeDefined();
	return at!.d;
};

describe('the Cyclone’s brake slide (#3587)', () => {
	it('turns right round within about 15 m and under a second, either way, at any speed it starts at', () => {
		for (const speed of [13, 20, 34, CYCLONE_FLAT_OUT])
			for (const side of [1, -1]) {
				const seen = ride(going(speed), hands(side), 60);
				const at = seen.findIndex((s) => s.d.heading * side > Math.PI - 0.05);
				expect(at, `${speed} m/s, ${side}`).toBeGreaterThan(20);
				expect(at, `${speed} m/s, ${side}`).toBeLessThan(57);
				expect(Math.hypot(seen[at]!.d.x, seen[at]!.d.z), `${speed} m/s`).toBeLessThan(16);
			}
	});

	it('held on, it stops facing back the way it came, and stays there', () => {
		const seen = ride(going(34), SLIDE, 240);
		const stop = seen.findIndex((s) => speedOf(s.d) === 0);
		expect(stop).toBeGreaterThan(30);
		expect(stop).toBeLessThan(100);
		expect(end(seen).heading).toBeCloseTo(Math.PI, 6);
		expect([end(seen).x, end(seen).z]).toEqual([seen[stop]!.d.x, seen[stop]!.d.z]);
	});

	it('keeps moving the way it was going while it turns, leaning away from it', () => {
		const side = turned(34, Math.PI / 2);
		expect(Math.abs(side.vx)).toBeLessThan(1e-6);
		expect(side.vz).toBeGreaterThan(3);
		// Going to its left now, its right side is down.
		expect(side.roll).toBeLessThan(-0.35);
		const other = ride(going(34), hands(-1), 60).find((s) => s.d.heading <= -Math.PI / 2)!.d;
		expect(other.roll).toBeGreaterThan(0.35);
		expect(end(ride(side, SLIDE, 180)).roll).toBeCloseTo(0, 2);
	});

	it('let go, it grips again and goes on the way it was left pointing', () => {
		const part = turned(34, 0.6);
		for (const release of [BRAKE, STILL]) {
			// A third of a second: the tyres' own grip (CYCLONE_HANDLING) takes the rest of the slide off.
			const after = end(ride(part, release, 22));
			expect(Math.abs(after.heading - part.heading)).toBeLessThan(0.05);
			expect(Math.atan2(after.vx, after.vz)).toBeCloseTo(after.heading, 1);
			expect(forwardSpeed(after)).toBeGreaterThan(1);
			expect(after).not.toHaveProperty('slide');
		}
	});

	it('let go most of the way round, by the bars or the brake, it stops there: never off backward, nor turned back', () => {
		const back = turned(CYCLONE_FLAT_OUT, 2.4);
		expect(forwardSpeed(back)).toBeLessThan(-3);
		for (const release of [STILL, STEER, BRAKE]) {
			const seen = ride(back, release, 30);
			const grip = seen.find((s) => !s.d.slide)!.d;
			expect(grip).toBeDefined();
			expect(Math.abs(grip.heading - back.heading)).toBeLessThan(0.05);
			expect(Math.abs(forwardSpeed(grip))).toBeLessThan(1);
			expect(Math.hypot(grip.x - back.x, grip.z - back.z)).toBeLessThan(5);
		}
	});

	it('Accelerate takes it off again the other way', () => {
		const back = end(ride(going(34), SLIDE, 55));
		expect(Math.abs(back.heading)).toBeGreaterThan(3);
		const off = end(ride(back, GAS, 60));
		expect(off.vz).toBeLessThan(-15);
		expect(off).not.toHaveProperty('slide');
	});

	it('takes a pad’s or a thumb’s stick into the corner as it takes the keys', () => {
		const corner = Math.SQRT1_2;
		for (const [forward, right] of [
			[-corner, corner],
			[-0.8, 0.6],
			[-0.6, 0.8]
		] as const) {
			const seen = ride(going(34), { ...STILL, forward, right }, 60);
			expect(end(seen).heading, `${forward}, ${right}`).toBeCloseTo(Math.PI, 1);
		}
	});

	it('leaves the brake alone, steering alone, a half-held stick, a crawl and a held Accelerate as they are', () => {
		expect(end(ride(going(34), SLIDE, 20)).slide).toBeDefined();
		const asIs: [string, number, FootIntent][] = [
			['brake', 34, BRAKE],
			['steer', 34, STEER],
			['a thumb steering a little low', 34, { ...STILL, forward: -0.4, right: 0.91 }],
			['a thumb braking a little aside', 34, { ...STILL, forward: -0.91, right: 0.4 }],
			['half held', 34, { ...STILL, forward: -0.55, right: 0.55 }],
			['too slow', 12, SLIDE],
			['Accelerate held', 34, { ...SLIDE, gas: true }]
		];
		for (const [name, speed, intent] of asIs)
			expect(end(ride(going(speed), intent, 90)), name).toEqual(
				end(ride(going(speed), intent, 90, { t: DRIVE }))
			);
	});

	it('is the Cyclone’s alone: every car drives as before', () => {
		expect(end(ride(going(20), SLIDE, 20)).slide).toBeDefined();
		for (const cls of ['car', 'sedan', 'van'] as const) {
			const car = { ...hatch, cls };
			expect(end(ride(going(20, car), SLIDE, 90, { car }))).toEqual(
				end(ride(going(20, car), SLIDE, 90, { car, t: DRIVE }))
			);
		}
	});

	it('needs its wheels on the road and its own; run dry, the bars and the brake still do it', () => {
		expect(end(ride({ ...going(34), dry: true }, SLIDE, 60)).heading).toBeCloseTo(Math.PI, 1);
		const flying = { ...going(34), y: 60, air: true as const };
		expect(end(ride(flying, SLIDE, 30)).heading).toBe(0);
		const folding = { ...going(34), armour: { ...createArmour(), up: true } };
		expect(end(ride(folding, SLIDE, 30))).not.toHaveProperty('slide');
	});

	it('stops at a wall, sideways or not, and never goes into it', () => {
		for (const gap of [3, 5, 7, 9]) {
			const wall = box({ x: 0, y: 5, z: gap + 1 }, { x: 40, y: 10, z: 1 });
			const seen = ride(going(34), SLIDE, 90, { boxes: [street, wall] });
			expect(seen.some((s) => s.d.slide)).toBe(true);
			for (const { d } of seen) {
				const reach = bike.hw + (bike.hd - bike.hw) * Math.abs(Math.cos(d.heading));
				expect(d.z + reach, `${gap} m off`).toBeLessThan(gap + 0.05);
			}
			expect(
				seen.some((s) => (s.event.bump ?? 0) > 3),
				`${gap} m off`
			).toBe(true);
		}
	});

	it('in a gap narrower than its length, never freezes in place while recorded as moving fast (#3703)', () => {
		// Two walls 1.2 m apart along +z (inner faces at x = -0.6 and x = +0.6): wider than the bike, narrower than its length.
		const walls = [
			street,
			box({ x: -1.6, y: 5, z: 0 }, { x: 1, y: 10, z: 80 }),
			box({ x: 1.6, y: 5, z: 0 }, { x: 1, y: 10, z: 80 })
		];
		for (const side of [1, -1] as const) {
			const seen = ride(going(34), hands(side), 90, { boxes: walls });
			let stuckAt = -1;
			for (let i = 1; i < seen.length; i++) {
				const was = seen[i - 1]!.d;
				const { d, event } = seen[i]!;
				const moved = Math.hypot(d.x - was.x, d.z - was.z);
				// Never goes through either wall.
				const reach = bike.hw + (bike.hd - bike.hw) * Math.abs(Math.sin(d.heading));
				expect(Math.abs(d.x) + reach, `side ${side}, tick ${i}`).toBeLessThan(0.6 + 0.05);
				// Standing still in place must agree with its recorded speed and tyre squeal.
				if (moved < 1e-4) {
					if (stuckAt < 0) stuckAt = i;
					expect(speedOf(d), `side ${side}, tick ${i}: speed while frozen`).toBeLessThan(0.05);
					expect(event.slide, `side ${side}, tick ${i}: squeal while frozen`).toBeLessThan(0.05);
					expect(event.loose, `side ${side}, tick ${i}: loose while frozen`).toBeUndefined();
				}
			}
			expect(stuckAt, `side ${side}: reached the narrow-gap stop`).toBeGreaterThan(0);
			// Letting go right after it stops in the gap must not launch it on leftover speed.
			const released = ride(seen[stuckAt]!.d, STILL, 30, { boxes: walls });
			expect(
				Math.hypot(end(released).x - seen[stuckAt]!.d.x, end(released).z - seen[stuckAt]!.d.z),
				`side ${side}: no leftover launch`
			).toBeLessThan(0.05);
			expect(speedOf(end(released)), `side ${side}: still stopped after release`).toBeLessThan(
				0.05
			);
			// Pressing Accelerate afterwards still lets it straighten and ride out of the gap.
			const out = ride(end(released), GAS, 90, { boxes: walls });
			expect(end(out).z - end(released).z, `side ${side}: rides back out`).toBeGreaterThan(5);
			for (const { d } of out) {
				const reach = bike.hw + (bike.hd - bike.hw) * Math.abs(Math.sin(d.heading));
				expect(Math.abs(d.x) + reach, `side ${side}: stays inside walls riding out`).toBeLessThan(
					0.6 + 0.05
				);
			}
		}
		// With the toggle off (or with non-slide inputs), driving in the gap is unchanged and never crosses a wall.
		const off = ride(going(34), SLIDE, 90, { t: DRIVE, boxes: walls });
		expect(off.every((s) => !s.d.slide && Math.abs(s.d.x) < 0.6)).toBe(true);
		for (const intent of [BRAKE, STEER])
			expect(ride(going(34), intent, 90, { boxes: walls })).toEqual(
				ride(going(34), intent, 90, { t: DRIVE, boxes: walls })
			);
	});

	it('is told to the ear as tyres sliding, heard once: its own squeal on road, a scrub on sand (#3450)', () => {
		const { event, d } = ride(going(34), SLIDE, 10).at(-1)!;
		expect(event).toMatchObject({ loose: true });
		// The hardest of the step's short moves, so a little over where it ends.
		expect(Math.abs(event.slide - speedOf(d))).toBeLessThan(1.5);
		const heard = { bike: true, step: event } as const;
		const kinds = (on: 'road' | 'sand') =>
			cycloneRideCues(heard, on, CYCLONE_TAKES_IDLE, 0).cues.map((c) => c.kind);
		expect(kinds('road')).toEqual(['skidRoad']);
		expect(kinds('sand')).toEqual(['skidDirt']);
		// The cars' squeal it borrowed till then stays out of it, or the road would hear two.
		expect(driveCues(heard, 0).cues).toEqual([]);
		expect(JSON.parse(JSON.stringify(d))).toEqual(d);
	});
});
