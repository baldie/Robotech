/**
 * The Earth town's streets, years after everyone left (#2893): what is still
 * there of what the city's own rules set out (core/city/dressing), and how it
 * stands now. Where things stand is the city's; this only takes most of them
 * away and lets the rest go. Read where a place is `abandoned` (core/world/locale).
 *
 * Engine-free, on random streams of its own, so nothing the city places moves.
 * Every number is Scout's pick or the builder's guess (taste:materials).
 */
import { drawFrom, seeded } from '../breach/random';
import type { Placement } from '../city/dressing';
import { isCar, isTreeItem, itemSize, type ItemRef } from '../city/kits';
import type { CityLayout } from '../city/layout';
import { isLampItem } from '../city/streetProps';
import { atFlowers } from './flowers';
import { atHangar } from './alphaHangar';
import { atGarage } from './garage';
import { atTruck } from './trucks';

export const LEFT = {
	/** Cars still standing: one to a side street, and on the main street, this many (#3815). */
	mainCars: 3,
	/** On flat tyres: the car sits this much lower (m), and leans up to this far to one side (radians). */
	flat: 0.07,
	list: [0.012, 0.028],
	/** A leaning street light, radians off upright. */
	lean: [0.1, 0.24],
	/** A fallen one rests on its own post, this far up (m). */
	felled: 0.12,
	/** ...and lies this far off the line of its kerb, radians: clear of the houses and the cars. */
	askew: [-0.25, 0.25],
	/** ...with this much room to anything else (m): more than its base is wide. */
	room: 0.5
} as const;

type Rnd = () => number;
const between = (rnd: Rnd, [a, b]: readonly [number, number]) => a + (b - a) * rnd();
const either = (rnd: Rnd) => (rnd() < 0.5 ? -1 : 1);

/** What became of a street light. */
export type LampFate = 'upright' | 'leaning' | 'down' | 'gone';
const FATES: readonly LampFate[] = ['upright', 'leaning', 'down', 'gone'];

/** `n` street lights' fates: one in every four of each, in no order. */
export function lampFates(seed: number, n: number): LampFate[] {
	const rnd = seeded((seed ^ 0x2893_1a) >>> 0);
	const out: LampFate[] = [];
	while (out.length < n) {
		const four = [...FATES];
		while (four.length) out.push(four.splice(Math.floor(rnd() * four.length), 1)[0]!);
	}
	return out.slice(0, n);
}

/** A car where it stopped for good: rusted, dead, down on its tyres. By where it stands, so every list of cars agrees. */
export function leftCar(c: Placement): Placement {
	const { value, next } = drawFrom(Math.round(c.x * 8) * 7919 + Math.round(c.z * 8));
	const [lo, hi] = LEFT.list;
	const roll = (drawFrom(next).value < 0.5 ? -1 : 1) * (lo + (hi - lo) * value);
	return { ...c, left: true, rise: -LEFT.flat, roll };
}

/** A bin on its side, or a shop's board on its face: it lies there, and nothing topples it again. */
function onItsSide(p: Placement, item: ItemRef, yaw: number): Placement {
	return {
		item,
		x: p.x,
		y: p.y,
		z: p.z,
		yaw,
		scale: 1,
		prop: p.prop,
		left: true,
		tip: Math.PI / 2,
		// Lying on its front, half its depth would be in the ground.
		rise: itemSize(item)[2] / 2
	};
}

/**
 * A street light over on its side, along the kerb or nearly, its arm flat on
 * the ground: the way it leans if nothing stands there, else the other way,
 * else it is gone.
 */
function felled(p: Placement, yaw: number, way: number, others: readonly Placement[]): Placement[] {
	const long = itemSize(p.item)[1] * p.scale;
	for (const side of [way, -way]) {
		// Rolled about its own z, its top goes down its own x: -side of it.
		const ux = -side * Math.cos(yaw),
			uz = side * Math.sin(yaw);
		const free = others.every((o) => {
			if (o === p) return true;
			const [w, , d] = itemSize(o.item);
			const t = Math.min(Math.max((o.x - p.x) * ux + (o.z - p.z) * uz, 0), long);
			const off = Math.hypot(o.x - p.x - ux * t, o.z - p.z - uz * t);
			return off > (isTreeItem(o.item) ? 0.5 : Math.hypot(w, d) / 2) + LEFT.room;
		});
		if (free)
			return [
				{ ...p, left: true, still: true, yaw, roll: (side * Math.PI) / 2, rise: LEFT.felled }
			];
	}
	return [];
}

/**
 * The city's dressing as the years left it: the cars and trees as they are,
 * the street lights by their fates, the bins knocked over, the shops' things on
 * the pavement down to a board on its face, and nothing else.
 */
export function leftStreets(layout: CityLayout, dressing: readonly Placement[]): Placement[] {
	const rnd = seeded((layout.seed ^ 0x2893_2b) >>> 0);
	// By the layout's prop, so a device that draws every other light leaves the same ones standing.
	const lights = layout.props.flatMap((p, i) => (p.kind === 'lamp' ? [i] : []));
	const fates = lampFates(layout.seed, lights.length);
	const out: Placement[] = [];
	for (const p of dressing) {
		if (isLampItem(p.item)) {
			const fate = fates[lights.indexOf(p.prop)];
			if (fate === 'upright') out.push({ ...p, left: true });
			else if (fate === 'leaning')
				out.push({ ...p, left: true, roll: either(rnd) * between(rnd, LEFT.lean) });
			else if (fate === 'down')
				out.push(...felled(p, p.yaw + between(rnd, LEFT.askew), either(rnd), dressing));
		} else if (isCar(p.item) || p.prop >= 0) out.push(p);
		else if (p.item === 'megaprops/bin' || p.item === 'street/bin')
			out.push(onItsSide(p, p.item, rnd() * Math.PI * 2));
		else if (p.item === 'jsprops/plants')
			out.push(onItsSide(p, 'street/aboard', rnd() * Math.PI * 2));
	}
	// Nothing left in the way of a garage's door (#2902), nor behind a truck (#2903), nor in a Flower of Life (#3227).
	return out.filter(
		(p) =>
			isCar(p.item) ||
			!(
				atGarage(layout.garages, p.x, p.z, 1) ||
				atTruck(layout.trucks, p.x, p.z, 1) ||
				atHangar(layout.hangar, p.x, p.z, 1) ||
				atFlowers(layout.flowers, p.x, p.z, 1)
			)
	);
}
