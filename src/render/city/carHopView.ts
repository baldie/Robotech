// Car hop (#2404), drawn: each mecha footfall makes the parked cars near it
// jolt up on their springs, rock once and settle (core/city/carHop). This
// nudges each hopping car's drawn matrix in the props' own thin instances
// (props.ts, kitView.ts `Nudge`). No mesh, no material, no draw call of its
// own; a still car is drawn as it always was, and only a hopping car's item
// is written again, on the step's clock.
//
// View only: it reacts to the footfalls main.ts reads off the `RunStep` and
// never changes a car's state, box or alarm. A dented, burning, blown, driven
// or carried car does not hop (`still`). The shadow casters are not nudged, so
// the City shadows' cache (#795) keeps its maps while a mech walks: a car
// lifts a hand's width off its own shadow, which reads as the hop itself.
import type { Placement } from '../../core/city/dressing';
import { isCar, itemSize, type ItemRef } from '../../core/city/kits';
import { CAR_HOP, CarHops, hopAmp, hopReach } from '../../core/city/carHop';
import type { Vec3 } from '../../core/math';
import type { CityProps } from './props';

export interface CarHopView {
	/** A mecha's foot came down at `at` (its sole), weighing `weight` (a Regult's step, the VF-1's, 1). */
	kick(at: Vec3, weight?: number): void;
	/** Every fixed step (#813): `dtMs` of game time (0 once MIA freezes or paused). */
	step(dtMs: number): void;
	/** A new run: every car still. */
	reset(): void;
	/** The hops themselves, for the tests and a headless check. */
	readonly hops: CarHops<Placement>;
	/** Footfalls kicked and cars hopped this run, for a headless check (body data-car-hops). */
	readonly counts: { kicks: number; cars: number };
}

/** The grid the cars are bucketed in for a footfall's look-up (m). */
const CELL = 32;
const cellKey = (cx: number, cz: number) => `${cx},${cz}`;

/**
 * Nudges `p`'s matrix in slot `at` of `out` by `lift` (m) and `roll` (rad
 * about its own front-to-back axis), pivoted on its low side's wheels so
 * neither side sinks into the street. Babylon's row layout: each row the image
 * of a local axis, then the origin.
 */
export function hopMatrix(
	out: Float32Array,
	at: number,
	p: Placement,
	lift: number,
	roll: number
): void {
	const o = at * 16;
	if (roll) {
		const c = Math.cos(roll),
			s = Math.sin(roll);
		for (let k = 0; k < 3; k++) {
			const x = out[o + k]!,
				y = out[o + 4 + k]!;
			out[o + k] = c * x + s * y;
			out[o + 4 + k] = -s * x + c * y;
		}
		// The low side's wheels stay where they were: the high side lifts.
		const half = (itemSize(p.item)[0] * p.scale * (p.stretch ?? 1)) / 2;
		lift += half * Math.abs(s);
	}
	out[o + 13] = out[o + 13]! + lift;
}

export function createCarHopView(
	props: CityProps,
	{
		still = () => true
	}: {
		/** Whether a car stands whole and parked: not dented, burning, blown, driven or carried. */
		still?: (car: Placement) => boolean;
	} = {}
): CarHopView {
	const cars = props.placements.filter((p) => isCar(p.item) && !p.tip);
	const grid = new Map<string, Placement[]>();
	for (const p of cars) {
		const key = cellKey(Math.floor(p.x / CELL), Math.floor(p.z / CELL));
		const list = grid.get(key);
		if (list) list.push(p);
		else grid.set(key, [p]);
	}
	const hops = new CarHops<Placement>();
	/** Whether a car's item was written hopping last step: written once more as it settles. */
	let drawn = new Set<ItemRef>();
	props.setNudge((p, out, at) => {
		if (!hops.size) return;
		const h = hops.at(p);
		if (h && (h.lift || h.roll)) hopMatrix(out, at, p, h.lift, h.roll);
	});
	const near = (at: Vec3, reach: number): Placement[] => {
		const found: Placement[] = [];
		const x0 = Math.floor((at.x - reach) / CELL),
			x1 = Math.floor((at.x + reach) / CELL);
		const z0 = Math.floor((at.z - reach) / CELL),
			z1 = Math.floor((at.z + reach) / CELL);
		for (let cx = x0; cx <= x1; cx++)
			for (let cz = z0; cz <= z1; cz++)
				for (const p of grid.get(cellKey(cx, cz)) ?? []) found.push(p);
		return found;
	};
	const counts = { kicks: 0, cars: 0 };
	const view: CarHopView = {
		hops,
		counts,
		kick(at, weight = 1) {
			if (!cars.length || weight <= 0) return;
			counts.kicks++;
			const struck: { p: Placement; amp: number }[] = [];
			for (const p of near(at, hopReach(weight))) {
				const amp = hopAmp(at, p, weight);
				if (amp > 0 && still(p)) struck.push({ p, amp });
			}
			struck.sort((a, b) => b.amp - a.amp);
			for (const { p, amp } of struck.slice(0, CAR_HOP.most)) {
				// Its near side lifts first: which side of it (its own x) the foot came down on.
				const right = (at.x - p.x) * Math.cos(p.yaw) - (at.z - p.z) * Math.sin(p.yaw);
				if (hops.kick(p, amp, right < 0 ? -1 : 1)) counts.cars++;
			}
		},
		step(dtMs) {
			if (!hops.size && !drawn.size) return;
			hops.step(dtMs / 1000);
			// A car dented, driven off or carried mid-hop stops hopping at once.
			for (const p of [...hops.keys()]) if (!still(p)) hops.stop(p);
			const now = new Set<ItemRef>();
			for (const p of hops.keys()) now.add(p.item);
			// Written again while any hops, and once more as the last of an item comes to rest.
			const items = new Set<ItemRef>([...now, ...drawn]);
			drawn = now;
			if (items.size) props.refresh(items);
		},
		reset() {
			const items = new Set<ItemRef>([...drawn, ...hops.reset().map((p) => p.item)]);
			drawn = new Set();
			counts.kicks = counts.cars = 0;
			if (items.size) props.refresh(items);
		}
	};
	// A headless check's hand on them (tools): kick them, read them. Dev and test builds only.
	if (import.meta.env.MODE !== 'production')
		(globalThis as { __robotechCarHop?: CarHopView }).__robotechCarHop = view;
	return view;
}
