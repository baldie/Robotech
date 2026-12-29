/**
 * The garages of the Earth town (#2902; the design is #2746): a few small
 * lock-ups by its streets, shut. Lose the Cyclone while you are off it and one
 * of them opens, the furthest from the wreck, with the run's one spare inside.
 *
 * David: "If it's destroyed... maybe a garage door opens up in the city with a
 * spare." And: "maybe just 1 spare could suffice per run. I'll have to see how
 * it feels through play."
 *
 * They stand clear of every house, so none is ever under one that comes down,
 * and are laid after everything else with nothing drawn at random, so nothing
 * else in the town moves. What the run does with them is ./garageStep's.
 *
 * Engine-free. Every number is Scout's pick or the builder's guess
 * (taste:pacing), to change by playing it.
 */
import type { Prop, Rect, Street } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import type { Vec3 } from '../math';
import type { WorldBox } from '../world/world';
import type { Mound } from './land';

export const GARAGE = {
	/** Spare Cyclones a run (David: one, for now). No more than there are garages. */
	spares: 1,
	/** What a spare has in its tank, in ticks: next to nothing (Scout). A run starts with 3.5. */
	tank: 1,
	/** From the wreck blowing to the door starting up, and how long it takes to roll up (ms). */
	waitMs: 1500,
	doorMs: 4000,
	/** A house coming down takes a Cyclone left this near its walls (m), this long after it starts to (ms). */
	crush: 3,
	crushMs: 1500,
	/** How many stand in the town (#3435: three roadside stops, each with a truck and a repair kit). */
	count: 3,
	/** A garage, outside (m): across its door, front to back, up; and its walls. Wide and tall enough that an open door lets an Invid Scout straight in (#3435). */
	wide: 5.8,
	deep: 6,
	tall: 3.55,
	wall: 0.2,
	/** Its door is this high (above an Invid Scout's walk clearance), and as wide as there is room for between the walls (m). */
	door: 3.15,
	/** The outdoor repair kit workbench on the garage's +right side wall facing Lunk's truck (#3435, m). */
	rack: { deep: 0.65, wide: 1.2, tall: 0.78, out: 1.7 },
	/** The open corrugated awning overhanging the workbench (#3435, m): high enough that Invid see straight under it. */
	awning: { out: 0.95, from: 0.8, to: 2.6, low: 2.55, high: 2.75 },
	/** Its front stands this far back from the pavement (m), with this much kept clear before the door. */
	back: 0.3,
	apron: 8,
	/** No house stands nearer than this (m), nor any tree or heap than the next. */
	houses: 5,
	things: 1.5,
	/** A street light this near could have fallen across the door (m). */
	lamps: 10,
	/** Nor does one stand this near where the pilot starts (m). */
	start: 25
} as const;

export type GarageTuning = Pick<
	typeof GARAGE,
	'waitMs' | 'doorMs' | 'crush' | 'crushMs' | 'tank'
> & { readonly spares: number };

/** One garage: its middle on plan, and the way its door faces (radians, 0 = +z), square to the streets. */
export interface Garage {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

/** (x, z) in `g`'s own frame, `out` of its door and `right` across it, on the plan. */
export function spotFrom(g: Garage, right: number, out: number): { x: number; z: number } {
	// Square to the streets: whole numbers, so no wall is a hair out of true.
	const [s, c] = [Math.round(Math.sin(g.yaw)), Math.round(Math.cos(g.yaw))];
	return { x: g.x + s * out + c * right, z: g.z + c * out - s * right };
}

/** A rect of `g`'s own frame on the plan: `right` and `out` from and to. */
export function rectFrom(
	g: Garage,
	right: readonly [number, number],
	out: readonly [number, number]
) {
	const a = spotFrom(g, right[0], out[0]);
	const b = spotFrom(g, right[1], out[1]);
	return {
		x0: Math.min(a.x, b.x),
		x1: Math.max(a.x, b.x),
		z0: Math.min(a.z, b.z),
		z1: Math.max(a.z, b.z)
	};
}

const HALF = { wide: GARAGE.wide / 2, deep: GARAGE.deep / 2 };

/** What `g` stands on, including its side workbench and awning (#3435). */
export const garagePlan = (g: Garage): Rect =>
	rectFrom(g, [-HALF.wide, HALF.wide + GARAGE.awning.out], [-HALF.deep, HALF.deep]);

/** Just `g`'s four walls on plan, without the side awning. */
export const garageShellPlan = (g: Garage): Rect =>
	rectFrom(g, [-HALF.wide, HALF.wide], [-HALF.deep, HALF.deep]);

/** Where `g`'s outdoor repair kit workbench sits, on its +right wall facing the truck (#3435). */
export const garageRack = (g: Garage): Vec3 => {
	const { x, z } = spotFrom(g, HALF.wide + GARAGE.rack.deep / 2, GARAGE.rack.out);
	return { x, y: 0, z };
};

/** The repair kit racks for every garage in the town (#3435). */
export const garageRacks = (garages: readonly Garage[]) =>
	garages.map((g, building) => ({ building, at: garageRack(g) }));

/** ...and what is kept clear before its door. */
export const garageApron = (g: Garage): Rect =>
	rectFrom(g, [-HALF.wide, HALF.wide], [HALF.deep, HALF.deep + GARAGE.apron]);

/** Where one walks to, to stand before its door. */
export const garageFront = (g: Garage, off = 3) => spotFrom(g, 0, HALF.deep + off);

/** Whether (x, z) is in a garage of `garages` or before its door, by `by` m. */
export const atGarage = (
	garages: readonly Garage[] | undefined,
	x: number,
	z: number,
	by = 0
): boolean =>
	!!garages?.some((g) => within(garagePlan(g), x, z, by) || within(garageApron(g), x, z, by));

export const within = (r: Rect, x: number, z: number, by: number) =>
	x > r.x0 - by && x < r.x1 + by && z > r.z0 - by && z < r.z1 + by;

/** How far apart two rects stand on plan: negative where they overlap. */
export const rectApart = (a: Rect, b: Rect) =>
	Math.max(a.x0 - b.x1, b.x0 - a.x1, a.z0 - b.z1, b.z0 - a.z1);
/** How far (x, z) is from `r`: 0 inside. */
export const toRect = (r: Rect, x: number, z: number) =>
	Math.hypot(Math.max(r.x0 - x, 0, x - r.x1), Math.max(r.z0 - z, 0, z - r.z1));

/** What a mound covers on plan. */
export function moundRect({ box: b }: Mound): Rect {
	const r = reachOf(b);
	const { x, z } = b.center;
	return { x0: x - r.x, x1: x + r.x, z0: z - r.z, z1: z + r.z };
}

/** What the garages are laid clear of. */
export interface GarageTown {
	readonly streets: readonly Street[];
	/** Each street's road and pavements. */
	readonly roads: readonly Rect[];
	readonly houses: readonly Rect[];
	readonly props: readonly Prop[];
	readonly land: readonly Mound[];
	readonly pavement: number;
	readonly start: { readonly x: number; readonly z: number };
}

/** The town's garages: of everywhere one could front a street, the few that stand furthest apart. */
export function layGarages(town: GarageTown): Garage[] {
	const mounds = town.land.map(moundRect);
	const free = (g: Garage) => {
		const plan = garagePlan(g);
		const apron = garageApron(g);
		const clear = (r: Rect, by: number) => rectApart(r, plan) >= by && rectApart(r, apron) >= by;
		const off = (x: number, z: number) => Math.min(toRect(plan, x, z), toRect(apron, x, z));
		return (
			off(town.start.x, town.start.z) >= GARAGE.start &&
			town.roads.every((r) => rectApart(r, plan) >= 0) &&
			town.houses.every((r) => clear(r, GARAGE.houses)) &&
			mounds.every((r) => clear(r, GARAGE.things)) &&
			town.props.every(
				(p) => p.y > 0 || off(p.x, p.z) >= (p.kind === 'lamp' ? GARAGE.lamps : GARAGE.things + 1)
			)
		);
	};
	const spots = town.streets.flatMap((s) => {
		const out: Garage[] = [];
		const reach = s.width / 2 + town.pavement + GARAGE.back + HALF.deep;
		for (let a = s.from + HALF.wide; a <= s.to - HALF.wide; a += 2)
			for (const side of [-1, 1]) {
				const across = s.at + side * reach;
				out.push(
					s.axis === 'x'
						? { x: a, z: across, yaw: side > 0 ? Math.PI : 0 }
						: { x: across, z: a, yaw: (-side * Math.PI) / 2 }
				);
			}
		return out.filter(free);
	});
	const kept: Garage[] = [];
	while (kept.length < GARAGE.count && spots.length) {
		const from = kept.length ? kept : [town.start];
		const least = (g: Garage) => Math.min(...from.map((k) => Math.hypot(k.x - g.x, k.z - g.z)));
		const far = spots.reduce((a, b) => (least(b) > least(a) ? b : a));
		if (kept.length && least(far) < GARAGE.wide * 2) break;
		kept.push(far);
	}
	return kept;
}

/** A garage's walls, roof, side workbench and awning, and its door, shut. */
export function garageBoxes(g: Garage): { shell: Box[]; door: Box; bench: Box; awning: Box } {
	const { wall, tall, door, rack, awning } = GARAGE;
	const made = (
		right: readonly [number, number],
		out: readonly [number, number],
		up: readonly [number, number]
	): Box => {
		const r = rectFrom(g, right, out);
		return box(
			{ x: (r.x0 + r.x1) / 2, y: (up[0] + up[1]) / 2, z: (r.z0 + r.z1) / 2 },
			{ x: (r.x1 - r.x0) / 2, y: (up[1] - up[0]) / 2, z: (r.z1 - r.z0) / 2 }
		);
	};
	const [w, d, half] = [HALF.wide, HALF.deep, HALF.wide - wall];
	const front = [d - wall, d] as const;
	const bench = made(
		[w, w + rack.deep],
		[rack.out - rack.wide / 2, rack.out + rack.wide / 2],
		[0, rack.tall]
	);
	const canopy = made([w, w + awning.out], [awning.from, awning.to], [awning.low, awning.high]);
	return {
		shell: [
			made([-w, w], [-d, -d + wall], [0, tall - wall]),
			made([-w, -w + wall], [-d + wall, d], [0, tall - wall]),
			made([w - wall, w], [-d + wall, d], [0, tall - wall]),
			made([-half, half], front, [door, tall - wall]),
			made([-w, w], [-d, d], [tall - wall, tall]),
			bench,
			canopy
		],
		door: made([-half, half], [d - wall * 0.75, d - wall * 0.25], [0, door]),
		bench,
		awning: canopy
	};
}

/** One that has opened: which, and the run's clock (ms) as its door started up. */
export interface Opened {
	readonly garage: number;
	readonly atMs: number;
}

/** The garages this run (#2902). */
export interface Garages {
	/** Spares still behind a shut door. */
	readonly spares: number;
	/** Those that have opened, in order; they stay open. */
	readonly open: readonly Opened[];
}

export const shutGarages = (t: GarageTuning = GARAGE): Garages => ({ spares: t.spares, open: [] });

/** How far up an opened one's door is at `clock`: 0 shut, 1 open. */
export function doorUp(o: Opened, clock: number, t: GarageTuning = GARAGE): number {
	return Math.min(1, Math.max(0, (clock - o.atMs) / t.doorMs));
}

/** The garage that opens for a Cyclone lost at `wreck`: the furthest from it still shut. Null with none. */
export function garageFor(
	at: readonly Garage[],
	wreck: { readonly x: number; readonly z: number },
	open: readonly Opened[] = []
): number | null {
	const off = (k: number) => Math.hypot(at[k]!.x - wreck.x, at[k]!.z - wreck.z);
	const shut = at.map((_, k) => k).filter((k) => !open.some((o) => o.garage === k));
	return shut.length ? shut.reduce((a, b) => (off(b) > off(a) ? b : a)) : null;
}

/** Where a spare stands in `g`: in the middle, its nose to the door. */
export const spareSpot = (g: Garage): Vec3 & { heading: number } => ({
	x: g.x,
	y: 0,
	z: g.z,
	heading: g.yaw
});

/**
 * Stands the doors of a world's garages where a run has them: solid until one is
 * all the way up, then out of the way, under the ground. Boxes are moved in
 * place, as a fallen house's are (core/city/ruin `sinkBoxes`): runs share a world.
 */
export function garageDoors(boxes: readonly WorldBox[]) {
	const doors = boxes.flatMap(({ box: b, garage }) =>
		garage === undefined ? [] : [{ box: b as { center: Vec3; half: Vec3 }, garage }]
	);
	return (run: Garages | undefined, clock: number, t: GarageTuning = GARAGE): void => {
		for (const { box: b, garage } of doors) {
			const o = run?.open.find((d) => d.garage === garage);
			const y = o && doorUp(o, clock, t) >= 1 ? -b.half.y - 0.5 : b.half.y;
			if (b.center.y !== y) b.center = { ...b.center, y };
		}
	};
}
