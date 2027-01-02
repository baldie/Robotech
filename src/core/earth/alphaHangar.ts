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
import { seeded } from '../breach/random';
import { SIDEWALK, type Rect, type Street } from '../city/layout';
import { box, type Box } from '../collision/proxy';
import type { Quat, Vec3 } from '../math';
import type { PlayerId } from '../players/id';
import { once, rectApart, rectFrom, within } from './garage';
import { outwards } from './land';
import type { AlphaLevels, AlphaPart } from './alphaPile';
import type { HangarRaid } from './hangarRaid';
import { atMesa } from './mesa';
import { RUIN_BOUNDS } from './ruinBlocks';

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

/** No house or ruin stands nearer it than this (m): a Scout or a Shock Trooper goes by between them. */
export const HANGAR_GAP = 7;

/** How far it is from the town's two middle lines, at the least (m): so the other quarters are never near it. */
const OFF = { x: 25, z: 45 } as const;
/** Out among the ruins: this far out of the middle of town, from and to (m, ./land `outwards`). */
const OUT = [150, 310] as const;
/** Its front stands this far back from the pavement (m), and the spots tried along a street are this far apart. */
const BACK = [3, 7] as const;
const EVERY = 4;
/** The ride in from the mesa, west of this x and within this much of the main street (m), as the wrecked Alpha keeps off it (./alphaWreck). */
const WAY_IN = { x: -150, z: 110 } as const;
/** Room kept between it and the mesa (m). */
const MESA = 30;

/** The hangar's own random stream. */
const streamOf = (seed: number) => seeded((seed ^ 0x4362_a1f) >>> 0);
const quarterOf = (rnd: () => number) =>
	({ x: rnd() < 0.5 ? -1 : 1, z: rnd() < 0.5 ? -1 : 1 }) as const;

/**
 * Which quarter of the town the hangar is in, by the seed alone: the signs of its x
 * and z. For whatever must keep away from it and is laid before it, as the Invid
 * hive is (#4365): the other side of the town is never near it. Where it stands in
 * that quarter is `CityLayout.hangar`.
 */
export function hangarQuarter(seed: number): { readonly x: -1 | 1; readonly z: -1 | 1 } {
	return quarterOf(streamOf(seed));
}

/** Every spot along `streets`, and square across their ends, where it would look on one. */
function facings(streets: readonly Street[], rnd: () => number): HangarPlace[] {
	const out: HangarPlace[] = [];
	const half = ALPHA_HANGAR.deep / 2;
	for (const s of streets) {
		const on = (along: number, across: number, yaw: number): HangarPlace =>
			s.axis === 'x' ? { x: along, z: s.at + across, yaw } : { x: s.at + across, z: along, yaw };
		// The way `across` and `along` grow, as headings.
		const [acrossYaw, alongYaw] = s.axis === 'x' ? [0, Math.PI / 2] : [Math.PI / 2, 0];
		const off = s.width / 2 + SIDEWALK + half;
		for (let a = s.from + EVERY * rnd(); a < s.to; a += EVERY)
			for (const side of [-1, 1]) {
				const back = BACK[0] + (BACK[1] - BACK[0]) * rnd();
				out.push(on(a, side * (off + back), side > 0 ? acrossYaw + Math.PI : acrossYaw));
			}
		for (const [end, way] of [
			[s.from, -1],
			[s.to, 1]
		] as const)
			out.push(on(end + way * (half + BACK[1]), 0, way > 0 ? alongYaw + Math.PI : alongYaw));
	}
	return out.map(({ x, z, yaw }) => ({
		x: Math.round(x * 10) / 10,
		z: Math.round(z * 10) / 10,
		yaw
	}));
}

/** The hangar for `town`'s seed: always one. */
export function layHangar({ seed, streets, roads, built }: HangarTown): HangarPlace {
	const rnd = streamOf(seed);
	const q = quarterOf(rnd);
	const fits = (h: HangarPlace, gap: number): boolean => {
		if (h.x * q.x < OFF.x || h.z * q.z < OFF.z) return false;
		const out = outwards(h.x, h.z);
		if (out < OUT[0] || out > OUT[1] || atMesa(h.x, h.z, MESA)) return false;
		// Not seen on the way in from the mesa: it is to be found.
		if (h.x < WAY_IN.x && Math.abs(h.z) < WAY_IN.z) return false;
		const [plan, apron] = [hangarPlan(h), hangarApron(h)];
		const { x0, x1, z0, z1 } = RUIN_BOUNDS;
		if (plan.x0 < x0 || plan.x1 > x1 || plan.z0 < z0 || plan.z1 > z1) return false;
		return (
			roads.every((r) => rectApart(plan, r) >= 1) &&
			built.every((b) => rectApart(plan, b) >= gap && rectApart(apron, b) >= APRON_GAP)
		);
	};
	const spots = facings(streets, rnd).filter((h) => fits(h, HANGAR_GAP));
	if (spots.length) return spots[Math.floor(rnd() * spots.length)]!;
	// No street in that quarter has the room: on open ground there, looking in at the town.
	const yaw = q.z > 0 ? Math.PI : 0;
	for (let k = 0; k < 4000; k++) {
		const h = {
			x: Math.round(q.x * (OFF.x + 270 * rnd())),
			z: Math.round(q.z * (OFF.z + 250 * rnd())),
			yaw
		};
		if (fits(h, HANGAR_GAP)) return h;
	}
	return { x: q.x * 230, z: q.z * 230, yaw };
}
/** No building stands nearer what is kept clear before its doorway than this (m). */
const APRON_GAP = 1;

const HALF = { wide: ALPHA_HANGAR.wide / 2, deep: ALPHA_HANGAR.deep / 2 };

/** What `h` stands on. */
export const hangarPlan = once((h: HangarPlace) =>
	rectFrom(h, [-HALF.wide, HALF.wide], [-HALF.deep, HALF.deep])
);
/** ...and what is kept clear before its doorway. */
export const hangarApron = once((h: HangarPlace) => {
	const { out, half } = ALPHA_HANGAR.apron;
	return rectFrom(h, [-half, half], [HALF.deep, HALF.deep + out]);
});

/** Whether (x, z) is in the hangar or before its doorway, by `by` m. */
export const atHangar = (h: HangarPlace | undefined, x: number, z: number, by = 0): boolean =>
	!!h && (within(hangarPlan(h), x, z, by) || within(hangarApron(h), x, z, by));

/** Something in the hangar's own frame: `right` across its doorway, up, and `out` of it, from and to (m). */
export interface HangarBox {
	readonly right: readonly [number, number];
	readonly up: readonly [number, number];
	readonly out: readonly [number, number];
}

/** How high the round roof's underside is, `right` of the middle (m). */
export const roofAt = (right: number): number => {
	const { eaves, ridge } = ALPHA_HANGAR;
	return eaves + (ridge - eaves) * Math.sqrt(Math.max(0, 1 - (right / HALF.wide) ** 2));
};
/** The roof's flats across, by their edges (m, `right`): closer together where it is steep, and two of them over the doorway's jambs. */
export const ROOF_EDGES: readonly number[] = (() => {
	const half = [0, 2.5, ALPHA_HANGAR.door.wide / 2, 7, 8.3, HALF.wide];
	return [
		...half
			.slice(1)
			.reverse()
			.map((r) => -r),
		...half
	];
})();
/** How thick the roof is (m). */
export const ROOF_THICK = 0.2;

/** Its walls: the back one and the two sides, then the front's two cheeks and what is over the doorway, up to the roof. */
export const HANGAR_WALLS: readonly HangarBox[] = (() => {
	const { wall, eaves, door } = ALPHA_HANGAR;
	const [w, d, gap] = [HALF.wide, HALF.deep, door.wide / 2];
	const side = (s: number): HangarBox => ({
		right: s < 0 ? [-w, -w + wall] : [w - wall, w],
		up: [0, eaves],
		out: [-d + wall, d - wall]
	});
	/** An end wall's strips under the roof, each as high as the lower of its two edges. */
	const end = (out: readonly [number, number], doorway: boolean) =>
		[...ROOF_EDGES, ...(doorway ? [-gap, gap] : [])]
			.sort((a, b) => a - b)
			.flatMap((a, k, edges): HangarBox[] => {
				const b = edges[k + 1];
				if (b === undefined || b - a < 1e-6) return [];
				const open = doorway && Math.abs((a + b) / 2) < gap;
				const top = Math.min(roofAt(a), roofAt(b));
				return [{ right: [a, b], up: [open ? door.high : 0, top], out }];
			});
	return [...end([-d, -d + wall], false), side(-1), side(1), ...end([d - wall, d], true)];
})();

/** Its roof, a slab for each flat: as high as the flat's upper edge. */
const ROOF: readonly HangarBox[] = ROOF_EDGES.slice(1).map((b, k) => {
	const a = ROOF_EDGES[k]!;
	const [low, high] = [roofAt(a), roofAt(b)].sort((p, q) => p - q) as [number, number];
	return { right: [a, b], up: [low, high + ROOF_THICK], out: [-HALF.deep, HALF.deep] };
});

/** A box on both sides of a jet. */
const both = (b: HangarBox): HangarBox[] => [b, { ...b, right: [-b.right[1], -b.right[0]] }];
/** The Alpha as it stands on its wheels, from its own middle, nose to the doorway: its body, its nose, and a fin and a wing each side (render/city/alphaModel). */
export const ALPHA_BODY: readonly HangarBox[] = [
	{ right: [-1.75, 1.75], up: [0, 2.9], out: [-5.15, 1.5] },
	{ right: [-0.75, 0.75], up: [0, 2.3], out: [1.5, 5.13] },
	...both({ right: [0.75, 1.45], up: [2.9, 3.82], out: [-4.7, -3.1] }),
	...both({ right: [1.75, 3.86], up: [1.3, 1.95], out: [-4.5, -2.2] }),
	...both({ right: [1.75, 2.7], up: [1.3, 1.95], out: [-2.2, 0] })
];
/**
 * The Beta under its cloth, its wings folded up over its back (Scout's pick: they are
 * 19.5 m across): its body, its nose, and a wing each side, as the cloth hangs on them.
 */
export const BETA_BODY: readonly HangarBox[] = [
	{ right: [-3.1, 3.1], up: [0, 6.2], out: [-5.1, 2.9] },
	{ right: [-1, 1], up: [0, 3.5], out: [2.9, 5.1] },
	...both({ right: [3.1, 4.7], up: [0, 8.2], out: [-4.7, 0.4] })
];

/** The bench the Protoculture brought home stands on (#4368), to one side inside the doorway: clear of an Enforcer's way in, and seen from it. */
export const HANGAR_BENCH: HangarBox = { right: [-7.3, -5.4], up: [0, 0.9], out: [8.4, 9.4] };

/** What of it is solid: its walls, its roof, the bench, and the two jets, cloths and all. */
export interface HangarSolids {
	readonly walls: readonly Box[];
	readonly roof: readonly Box[];
	readonly bench: Box;
	readonly alpha: readonly Box[];
	readonly beta: readonly Box[];
}
const solids = new WeakMap<HangarPlace, HangarSolids>();
/** Worked out once for each place. */
export function hangarSolids(h: HangarPlace): HangarSolids {
	let all = solids.get(h);
	if (all) return all;
	const stood =
		(from = 0) =>
		({ right, up, out }: HangarBox): Box => {
			const r = rectFrom(h, right, [out[0] + from, out[1] + from]);
			return box(
				{ x: (r.x0 + r.x1) / 2, y: (up[0] + up[1]) / 2, z: (r.z0 + r.z1) / 2 },
				{ x: (r.x1 - r.x0) / 2, y: (up[1] - up[0]) / 2, z: (r.z1 - r.z0) / 2 }
			);
		};
	all = {
		walls: HANGAR_WALLS.map(stood()),
		roof: ROOF.map(stood()),
		bench: stood()(HANGAR_BENCH),
		alpha: ALPHA_BODY.map(stood(ALPHA_HANGAR.alpha)),
		beta: BETA_BODY.map(stood(ALPHA_HANGAR.beta))
	};
	solids.set(h, all);
	return all;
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
	/** The Alpha itself (#4473, ./alphaFlight), from the first time somebody gets in. Absent: in its stall, whole, its tank full. */
	readonly jet?: AlphaJet;
	/** The Protoculture brought home (#4368, ./alphaPile), in ticks as a belt's is. Absent: none yet. */
	readonly pile?: number;
	/** What of the jet has been made better with it. Absent: nothing. */
	readonly levels?: AlphaLevels;
	/** The last wave index on which a raid started (#4369): at most once per wave. */
	readonly raidedWave?: number;
	/** How long (ms) the hangar has sat unguarded with enough stored this wave (#4369). */
	readonly unguardedMs?: number;
	/** The Invid raid currently underway on the hangar (#4369). Absent: calm. */
	readonly raid?: HangarRaid;
	/** Run clock (ms) when raiders smashed the hangar doors (#4369). Absent: intact. */
	readonly doorSmashedAt?: number;
}

/** The Alpha Fighter once it has been flown (#4473): one for everybody. */
export interface AlphaJet {
	/** Its pivot, as the flight model has it, and how it lies. */
	readonly position: Vec3;
	readonly orientation: Quat;
	/** What is in its tank (s of cruising), and what it has taken (./alphaFlight `hull`). */
	readonly fuel: number;
	readonly harm: number;
	/** Back in its stall: it fills up and mends there. */
	readonly home?: true;
	/** Who is in it. Absent: nobody. */
	readonly by?: PlayerId;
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
	/** Protoculture put on the pile, in ticks (#4368), or a canister taken off it. */
	readonly stored?: number;
	readonly took?: true;
	/** The part of the jet just made better, and to what level. */
	readonly fitted?: { readonly part: AlphaPart; readonly level: number };
	/** Hangar raid events (#4369): warning begun, doors smashed, canister stolen, parked jet knocked a stage down, raid repelled, or canisters banked into the hive. */
	readonly raidWarn?: true;
	readonly breached?: true;
	readonly stolen?: true;
	readonly jetDamaged?: true;
	readonly defended?: true;
	readonly banked?: number;
}
