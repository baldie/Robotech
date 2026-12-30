// What the Cyclone over a heap of rubble is checked by (#3827): its real rules
// over the Earth town's real heaps, for a sample (rubbleRamp.test) and for all
// of them (rubbleRamp.sweep.test).
import { citySim } from '../city/simCity';
import { simFootWorld } from '../city/simFoot';
import { defaultGrazeTuning as GRAZE } from '../collision/graze';
import { boardCar, cycloneAt, DRIVE, stepDrive, type Drive } from '../drive';
import { crawl } from '../drive/gasButton.checks';
import { heapsIn, rideFloor } from '../drive/rubbleRamp';
import { STEP_MS } from '../loop';
import type { Mound } from './land';

const search = '?biome=earth&cityseed=5';
const sim = citySim(search, 5, { lowPower: true, graze: GRAZE });
const world = simFootWorld(sim, search, true);
const bike = cycloneAt(0, { x: 0, y: 0, z: 0 }, 0);

export const HEAPS: readonly Mound[] = sim.layout.land!.filter((m) => m.kind === 'heap');
/** Straight at it from this many sides, none of them square to anything. */
export const ways = (n: number): number[] =>
	Array.from({ length: n }, (_, k) => (k * Math.PI * 2) / n + 0.3);

/** Where a ride starts and ends, off the heap's middle (m): clear of its foot, short of the next heap. */
const OUT = 9;

export interface Crossing {
	/** The heap and the way over it, to name it by. */
	readonly it: string;
	readonly crossed: boolean;
	/** The hardest it ran into anything (m/s): 0, nothing. */
	readonly bump: number;
	/** The least of its speed it had on the way, and how far it came out off its line (m). */
	readonly kept: number;
	readonly veer: number;
	/** Its longest time off the ground (s), and the most air under it (m). */
	readonly air: number;
	readonly clear: number;
	/** The most its body rose or fell in a tick on its wheels, as a share of how far it went. */
	readonly jolt: number;
	/** Its speed as it came down, as a share. */
	readonly landed: number | null;
}

/** Ridden over heap `m` at `speed` m/s, holding that. */
export function ridden(m: Mound, heading: number, speed: number): Crossing {
	const [s, c] = [Math.sin(heading), Math.cos(heading)];
	const { x, z } = m.box.center;
	let d: Drive = {
		...boardCar({ car: bike, runs: true }, undefined),
		...{ x: x - s * OUT, y: 0, z: z - c * OUT, heading, vx: s * speed, vz: c * speed }
	};
	// On whatever is there: some heaps lie two to a lot.
	const boxes = world.near(d.x, d.z, 2, -2, 9);
	d = { ...d, y: rideFloor(boxes, heapsIn(boxes), d.x, 9, d.z) };
	const along = () => (d.x - x) * s + (d.z - z) * c;
	const body = (q: Drive) => q.y + (q.tilt?.lift ?? 0);
	let [bump, kept, veer, now, air, clear, jolt] = [0, 1, 0, 0, 0, 0, 0];
	let landed: number | null = null;
	const ticks = Math.ceil((OUT * 2 * 60 * 3) / speed) + 200;
	for (let i = 0; i < ticks && (along() < OUT || d.air); i++) {
		const was = d;
		const step = stepDrive(d, bike, crawl(d, speed), world, STEP_MS, DRIVE);
		d = step.drive;
		const share = Math.hypot(d.vx, d.vz) / speed;
		// Past the heap it only comes down: what else stands out there is not the heap's.
		if (along() < OUT) {
			bump = Math.max(bump, step.event.bump ?? 0);
			kept = Math.min(kept, share);
			veer = Math.abs((d.x - x) * c - (d.z - z) * s);
		} else if (step.event.bump) break;
		now = d.air ? now + STEP_MS / 1000 : 0;
		air = Math.max(air, now);
		if (d.air) clear = Math.max(clear, d.y - m.box.center.y - m.box.half.y);
		if (was.air && !d.air) landed = share;
		// Once its springs have found the ground it was set down on.
		if (!d.air && i > 12)
			jolt = Math.max(jolt, Math.abs(body(d) - body(was)) / ((speed * STEP_MS) / 1000));
	}
	const it = `heap at ${x.toFixed(0)},${z.toFixed(0)}, heading ${heading.toFixed(1)}, ${speed} m/s`;
	return { it, crossed: along() >= OUT, bump, kept, veer, air, clear, jolt, landed };
}

/** What is wrong with the rides over `heaps` at `speed`: over every one, straight, into nothing, at its own speed. */
export function rough(heaps: readonly Mound[], n: number, speed: number): string[] {
	return heaps.flatMap((m) =>
		ways(n).flatMap((way) => {
			const r = ridden(m, way, speed);
			return [
				...(r.crossed ? [] : [`${r.it}: never got over`]),
				...(r.bump ? [`${r.it}: ran into it at ${r.bump.toFixed(1)}`] : []),
				...(r.kept < 0.9 ? [`${r.it}: down to ${r.kept.toFixed(2)} of its speed`] : []),
				...(r.veer > 0.3 ? [`${r.it}: ${r.veer.toFixed(1)} m off its line`] : [])
			];
		})
	);
}
