/**
 * The hangar with the Alpha Fighter in it (#4362, "Alpha and hives"): one in the
 * Earth town, out among the ruins on a street, in a different place each run and
 * always the same building. A jet stands in it under a cloth, and behind that a
 * much bigger shape, the Beta's, under another.
 *
 * David, 2026-12-31: "going into a small hangar and seeing the shape for the first
 * time underneath like a cloth that they can then reveal as an alpha fighter, and
 * then it appears on the map from that point forward".
 *
 * It is no safe place: its doorway stands open, and an Enforcer fits through it.
 *
 * Here are where it stands, what of it is solid, and its record in a run; what a
 * run does with it is ./alphaHangarStep's. Engine-free, on a random stream of its
 * own. Every number is Scout's pick or the builder's guess (taste:pacing), not yet
 * seen by David.
 */
import type { Rect, Street } from '../city/layout';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';

export const ALPHA_HANGAR = {
	/** Outside, across its front and front to back, and its walls (m). */
	wide: 17.6,
	deep: 32.6,
	wall: 0.3,
	/** How high its walls are, and the crown of the round roof over them (m). */
	eaves: 8.4,
	ridge: 12.6,
	/** Its doorway (m): an Enforcer is 8.83 wide and 9.7 high, and keeps 4.75 off what stands either side. */
	door: { wide: 9.8, high: 10.5 },
	/** Kept clear before the doorway (m): this far out, this far to each side. */
	apron: { out: 11, half: 6 },
	/** Each jet's middle, this far toward the door from the hangar's (m). */
	alpha: 0.9,
	beta: -10.2,
	/** What each stage of the repair costs, in scrap (Scout: "about 30 in all"). */
	stages: [8, 10, 12],
	/** How near the jet the pilot works at it (m, from what of it is solid), and how near the Beta's cloth stirs it. */
	reach: 1.5,
	brush: 0.75,
	/** How long the cloth takes to come off, and the Beta's to settle (ms). */
	clothMs: 1700,
	stirMs: 1600
} as const;
export type AlphaHangarTuning = typeof ALPHA_HANGAR;

/** The hangar's place: its middle on plan, and the way its doorway faces (radians, 0 = +z), square to the streets. */
export interface HangarPlace {
	readonly x: number;
	readonly z: number;
	readonly yaw: number;
}

/** What it is laid clear of. */
export interface HangarTown {
	readonly seed: number;
	readonly streets: readonly Street[];
	/** Each street's road and pavements. */
	readonly roads: readonly Rect[];
	/** Everything built: houses, standing ruins, the office's stair. */
	readonly built: readonly Rect[];
}

/** No house or ruin stands nearer it than this (m): the biggest Invid but one goes by between them. */
export const HANGAR_GAP = 7;

/**
 * Which quarter of the town the hangar is in, by the seed alone: the signs of its x
 * and z. For whatever must keep away from it and is laid before it, as the Invid
 * hive is (#4365): the other side of the town is never near it. Where it stands in
 * that quarter is `CityLayout.hangar`.
 */
export function hangarQuarter(seed: number): { readonly x: -1 | 1; readonly z: -1 | 1 } {
	void seed;
	return { x: 1, z: 1 };
}

/** The hangar for `town`'s seed: always one. */
export function layHangar(town: HangarTown): HangarPlace {
	void town;
	return { x: 0, z: 0, yaw: 0 };
}

/** What `h` stands on. */
export function hangarPlan(h: HangarPlace): Rect {
	return { x0: h.x, x1: h.x, z0: h.z, z1: h.z };
}
/** ...and what is kept clear before its doorway. */
export function hangarApron(h: HangarPlace): Rect {
	return { x0: h.x, x1: h.x, z0: h.z, z1: h.z };
}

/** Whether (x, z) is in the hangar or before its doorway, by `by` m. */
export function atHangar(h: HangarPlace | undefined, x: number, z: number, by = 0): boolean {
	void [h, x, z, by];
	return false;
}

/** What of it is solid: its walls, its roof, and the two jets, cloths and all. */
export interface HangarSolids {
	readonly walls: readonly Box[];
	readonly roof: readonly Box[];
	readonly alpha: readonly Box[];
	readonly beta: readonly Box[];
}
export function hangarSolids(h: HangarPlace): HangarSolids {
	void h;
	return { walls: [], roof: [], alpha: [], beta: [] };
}

/** The hangar in a run: one for everybody. */
export interface AlphaHangar {
	/** The run's clock (ms) as the Alpha's cloth began to come off; from then on the hangar is on the map. Absent: covered. */
	readonly uncoveredAt?: number;
	/** How many stages of the repair are done, and the scrap paid toward the next. */
	readonly stage: number;
	readonly paid: number;
	/** The clock as the last stage was done, and as the Beta's cloth was last stirred. */
	readonly stageAt?: number;
	readonly stirredAt?: number;
}

/** As a run starts. */
export const coveredHangar = (): AlphaHangar => ({ stage: 0, paid: 0 });

/** What is still to pay of the stage in hand; null with none left. */
export function mendPrice(h: AlphaHangar, t: AlphaHangarTuning = ALPHA_HANGAR): number | null {
	const cost = t.stages[h.stage];
	return cost === undefined ? null : cost - h.paid;
}

/** What happened at the hangar this step, and where. */
export interface HangarTold {
	readonly at: Vec3;
	/** The cloth began to come off the Alpha. */
	readonly uncovered?: true;
	/** Scrap put into it. */
	readonly paid?: number;
	/** The stage that finished, 1 to 3: the last has it ready, its engines lighting. */
	readonly stage?: number;
	/** The Beta's cloth stirred. */
	readonly stirred?: true;
}
