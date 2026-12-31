/**
 * Buildings that come down (#454, standard since #619, `?buildings=off`
 * the kill switch). David, 2026-12-09: buildings "take damage by size", burn and
 * smoke when badly hurt, and come down into rubble when finished off, "and
 * they all kind of get the same treatment."
 *
 * #10's model A: nothing is simulated as physics. Every building has a
 * toughness by its size and goes through the same stages:
 *
 *   standing  hits break its glass and scorch it (#363, #414), as before;
 *             since #1632 it shows four damage stages on the way down
 *             (DAMAGE_STAGES: light, medium, heavy, the last leg), each a
 *             core event, the heavy stage and the last leg shaking it;
 *   wounded   at RUIN_STAGES.wounded of its toughness left (the last leg;
 *             RUIN.wounded with `?ruinfloor=off`), all its glass goes at
 *             once and smoke pours from the empty windows;
 *   (floor)   finished off in its last leg, it holds until the last leg is
 *             RUIN_STAGES.floorS old (#1632): damage past it is wasted;
 *   rumbling  finished off, it rumbles and sheds dust for RUMBLE_S, the same
 *             for every building, so the player learns how long they have;
 *   fallen    it shudders and sinks into the ground for SINK_S (#581) under
 *             a rolling dust burst, its collision coming down with it; then
 *             it is swapped for a pile of rubble on its own footprint, which
 *             burns, then smokes, then goes quiet, and stays for the run.
 *
 * Engine-free: the toughness, the hits, the clock and the rubble's shape as
 * plain numbers. It is the run's own state (#2425, `Run.ruins`), hit and moved
 * on by the step (core/city/ruinSim); render/city/ruinView.ts draws it.
 *
 * `health` is what #193's scorer reads to bring a building down on a player
 * inside it; the scorer itself is not built here.
 */
import { drawFrom, seeded } from '../breach/random';
import { box, type Box, type BoxSlope } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { Bridge, Building, CityLayout, Rect } from './layout';
import type { FootWorld } from '../onfoot/world';
import type { PlayerId } from '../players/id';
import { fittingBoxes, GONE_Y } from './fittings';
import type { CollapseClock } from './collapseShake';

/** What hit it: the glass's causes that do a building harm. */
export type RuinCause = 'round' | 'missile' | 'dumbfire' | 'slam';

/**
 * The tuning, one place. Pacing guesses, not yet seen by David (Taste.md):
 * a corner shop falls to three or four missiles or a few seconds of the gun;
 * a high-rise takes a long, deliberate effort. (At full weight: the Veritech's
 * own since #638 take twice the missiles and eight times the rounds.)
 */
export const RUIN = {
	/**
	 * Toughness: `hpScale` times its volume (m³) to the `hpPower`, within `hp`.
	 * Macross City's smallest shop comes out about 60 (three missiles), the
	 * median building about 180, the biggest tower about 800.
	 */
	hpScale: 0.26,
	hpPower: 0.615,
	hp: [40, 900] as const,
	/**
	 * What one of each does at the wall it lands on, at full weight (the
	 * Zentraedi's fire, the dumbfire, a slam). A round at 20 a second; strength
	 * scales a slam. The Veritech's own rounds and missiles land at
	 * core/combat/damage VERITECH's share of these (#638): 1/8 and 1/2.
	 */
	damage: { round: 1, missile: 22, dumbfire: 260, slam: 12 } satisfies Record<RuinCause, number>,
	/**
	 * Metres from the hit to a building's nearest wall it still harms: full
	 * within the first, falling to none at the second. A round only what it hits.
	 */
	reach: {
		round: [1.5, 1.5],
		missile: [3, 9],
		dumbfire: [12, 70],
		slam: [3, 3]
	} satisfies Record<RuinCause, readonly [number, number]>,
	/** Share of its toughness left when it is badly hurt: every window goes, smoke pours out. */
	wounded: 0.45,
	/** Seconds it rumbles and sheds dust before it comes down: the same for every building. */
	rumbleS: 4,
	/**
	 * Coming down (#581, David: "it should shudder as it slowly sinks into
	 * the ground"): seconds it takes to sink, the same for every building,
	 * slow at first and gathering pace (its drop goes as the square of the
	 * time), until its top is `sinkPast` m under the ground. David's
	 * building_collapse sound is 3.5 s, loudest 1 to 1.75 s in.
	 */
	sinkS: 3.5,
	sinkPast: 12,
	/**
	 * Its shudder as it sinks: a small, fast shake on plan, `base` m plus
	 * `perM` of its height (at most `most`), dying away over `decayS`, at
	 * `hz` across and along. Pacing guesses, not yet seen by David (Taste.md).
	 */
	shudder: { base: 0.22, perM: 0.0025, most: 0.6, decayS: 1.4, hz: [9.3, 11.7] as const },
	/** Seconds the rubble burns, then (to `smokeS`) only smokes, then is quiet for the run. */
	burnS: 45,
	smokeS: 120,
	/** The pile's height: this share of the building's, plus `pileBase`, within `pile`. */
	pileShare: 0.06,
	pileBase: 1.5,
	pile: [2.5, 7] as const,
	/** The pilot's terraces up the pile (#454: a ruin can be walked over): under their step-up (0.45). */
	terrace: 0.4,
	/** What a craft lands on: this share of the pile's height. */
	craftShare: 0.6,
	/** What a loose thing lies on (#2721): this share of the pile's height where it lies, as its slabs do. */
	lieShare: 0.85
} as const;

export type RuinStage = 'standing' | 'wounded' | 'rumbling' | 'fallen';

/**
 * Four stages of visible damage by the share of toughness left (#1632, David:
 * "we need multiple levels of visible damage to a building ... a boss is able
 * to bring down a building in seconds"). Each is a core event carrying the
 * building's id; render/city/ruinStageView draws its smoke and fire, main.ts
 * its tremors.
 */
export const DAMAGE_STAGES = ['light', 'medium', 'heavy', 'lastLeg'] as const;
export type DamageStage = (typeof DAMAGE_STAGES)[number];

/**
 * The tuning of #1632, one place. Pacing guesses, not yet seen by David
 * (Taste.md): about twice the toughness, and the last leg holding at least
 * `floorS` however hard it is hit, so a pilot on the roof has time to get off.
 */
export const RUIN_STAGES = {
	/** Share of toughness left at or under which each stage starts. */
	share: { light: 0.85, medium: 0.6, heavy: 0.35, lastLeg: 0.15 } satisfies Record<
		DamageStage,
		number
	>,
	/** Every building (a depot's bunker too, #1074: still as tough as its shed) this many times as tough. */
	hpMul: 2,
	/** Seconds the last leg holds at the least: damage past the floor in that time is wasted. */
	floorS: 10,
	/**
	 * Share of toughness left at which a building is `wounded` (every window
	 * gone, its offices wrecked, its lights out): the last leg's, not
	 * RUIN.wounded's 45%. Windows are flavour now; the stages are the steps.
	 */
	wounded: 0.15,
	/**
	 * What can wreck a building but never bring it down (#3418, `Ruins.wear`) stops
	 * this share of its toughness over the last leg: a hair, so it is as badly hurt as it can be.
	 */
	short: 0.01,
	/** Seconds between tremors, a seeded pick in each range: heavy, then (more often) the last leg. */
	tremor: { heavy: [4.5, 7.5], lastLeg: [1.3, 2.4] } as const,
	/**
	 * A tremor felt inside or on the roof (main.ts, the graze jolt's metres of
	 * aim): the heavy stage's, the last leg's. The rumble's nearest is 1.8.
	 */
	tremorShake: { heavy: 0.7, lastLeg: 1.1 },
	/**
	 * Dust sifting from the ceiling inside a hurt building, perpetually
	 * (core/onfoot/ceilingDust): this shake every `every` seconds, by stage.
	 */
	dust: {
		medium: { shake: 0.45, every: 2.4 },
		heavy: { shake: 0.8, every: 1.4 },
		lastLeg: { shake: 1.3, every: 0.8 }
	},
	/** The rubble burns longer, and smokes far longer, than before (#1632): seconds. */
	burnS: 75,
	smokeS: 300
} as const;

/** How a run's buildings take their damage. */
export interface RuinOptions {
	/** `sim`: twice the toughness and the last leg's floor (#1632); false is #454's buildings. */
	readonly floor?: boolean;
	/** `view` only: the rubble's longer fire and smoke (#1632). */
	readonly longSmoke?: boolean;
	/**
	 * `sim`: the depots fall as #454 built them (`?depotfall=on`, comparison
	 * only). Off, the standard (#1955), a depot never takes harm.
	 */
	readonly depotFall?: boolean;
}

/** After it falls: the pile burns, then only smokes, then is quiet. */
export type RubblePhase = 'burning' | 'smoking' | 'quiet';

/** What #193's scorer reads: how much a building has left, and where it is in its fall. */
export interface RuinHealth {
	readonly hp: number;
	readonly max: number;
	readonly stage: RuinStage;
	/** Its damage stage (#1632), 0 untouched to 4 the last leg. */
	readonly level?: number;
	/** Share of toughness left at which it is `wounded`: RUIN.wounded, or the last leg's (#1632). */
	readonly wounded?: number;
}

/** Something that changed this step. */
export interface RuinEvent {
	/**
	 * `fall` starts it sinking (#581); `settle`, SINK_S later, it is rubble.
	 * `stage`, a new damage stage (#1632, `stage` names it); `tremor`, the
	 * building shaking in its heavy stage or last leg.
	 */
	readonly kind: 'wounded' | 'rumble' | 'fall' | 'settle' | 'stage' | 'tremor';
	readonly building: number;
	/** The stage it reached, on a `stage` event. */
	readonly stage?: DamageStage;
	/** Where the hit that wounded it landed, on a `wounded` event (#2386). */
	readonly where?: Vec3;
}

/** A building's volume, m³: every part's plan by its height (a cylinder's ellipse). */
export function volumeOf(b: Building): number {
	let v = 0;
	for (const p of b.parts) {
		const area = (p.x1 - p.x0) * (p.z1 - p.z0) * (p.shape === 'cylinder' ? Math.PI / 4 : 1);
		v += area * Math.max(0, p.y1 - p.y0);
	}
	return v;
}

/** A building's toughness: by its size, a shop's tens to a tower's hundreds. */
export function toughness(b: Building, { mul = 1 }: { mul?: number } = {}): number {
	// A depot's bunker (#1074): as tough as the shed it replaced, not its small blockhouse.
	if (b.bunker) return Math.round(b.bunker.hp * mul);
	const [lo, hi] = RUIN.hp;
	return Math.round(mul * Math.min(hi, Math.max(lo, RUIN.hpScale * volumeOf(b) ** RUIN.hpPower)));
}

/** The windows a hurt building burns from: core/city/burnWindows (#1710). */

/** Spots just off its top floor's windows (#1632): where its first smoke shows. */
export function topWindows(layout: CityLayout, id: number, n: number): Vec3[] {
	return wallSpots(layout, id, n, 0.82, 0.97, 0.5, 1633);
}

/** Its plan: every part's rect together, but for what lies out on the ground past it (`Part.outlying`). */
export const footprintOf = (b: Building): Rect => around(b.parts.filter((p) => !p.outlying));

/** All its parts cover on plan, what lies out on the ground past it too (#3495). */
export const coverOf = (b: Building): Rect => around(b.parts);

/** Its lot, less the ground its outlying parts reach over (#3495): `margin` m round its plan there. Grass grows under a fallen tree. */
export function builtOn(b: Building, margin = 0.5): Rect {
	if (!b.parts.some((p) => p.outlying)) return b.lot;
	const [plan, all] = [footprintOf(b), coverOf(b)];
	return {
		x0: all.x0 < plan.x0 ? plan.x0 - margin : b.lot.x0,
		x1: all.x1 > plan.x1 ? plan.x1 + margin : b.lot.x1,
		z0: all.z0 < plan.z0 ? plan.z0 - margin : b.lot.z0,
		z1: all.z1 > plan.z1 ? plan.z1 + margin : b.lot.z1
	};
}

function around(parts: readonly Rect[]): Rect {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const p of parts) {
		x0 = Math.min(x0, p.x0);
		x1 = Math.max(x1, p.x1);
		z0 = Math.min(z0, p.z0);
		z1 = Math.max(z1, p.z1);
	}
	return { x0, x1, z0, z1 };
}

const groundOf = (b: Building) => Math.min(...b.parts.map((p) => p.y0));
const topOf = (b: Building) => Math.max(...b.parts.map((p) => p.y1));

/**
 * The pile a building leaves (#454): on its own footprint, its top slumped
 * one way, and where its fires sit. One treatment for every building, varied
 * by its seed so two wrecks never match.
 */
export interface RubbleShape {
	/** The pile's foot: the building's footprint. */
	readonly foot: Rect;
	readonly ground: number;
	/** Its peak over the ground. */
	readonly height: number;
	/** Where its crest sits (the slump), and its half-size there. */
	readonly crest: {
		readonly x: number;
		readonly z: number;
		readonly hx: number;
		readonly hz: number;
	};
	/** Where it burns: on the pile, a few metres apart. */
	readonly fires: readonly Vec3[];
	/** 0..1, for the rest of the shape's detail. */
	readonly seed: number;
}

/** The seed a building's ruin is varied by: its city's and its own index. */
export const ruinSeed = (citySeed: number, id: number): number =>
	((citySeed * 7919 + id * 104729 + 454) >>> 0) % 2147483647;

export function rubbleShape(layout: CityLayout, id: number): RubbleShape {
	const b = layout.buildings[id]!;
	const rnd = seeded(ruinSeed(layout.seed, id));
	const foot = footprintOf(b);
	const ground = groundOf(b);
	const tall = topOf(b) - ground;
	const [lo, hi] = RUIN.pile;
	const height =
		Math.min(hi, Math.max(lo, RUIN.pileBase + RUIN.pileShare * tall)) * (0.85 + 0.3 * rnd());
	const w = foot.x1 - foot.x0,
		d = foot.z1 - foot.z0;
	// The crest: a third to a half of the foot, slumped toward one side.
	const share = 0.3 + 0.2 * rnd();
	const hx = (w * share) / 2,
		hz = (d * share) / 2;
	const slump = rnd() * Math.PI * 2;
	const room = (1 - share) * 0.45;
	const x = (foot.x0 + foot.x1) / 2 + Math.cos(slump) * w * room * rnd();
	const z = (foot.z0 + foot.z1) / 2 + Math.sin(slump) * d * room * rnd();
	const crest = { x, z, hx, hz };
	// Two or three fires, a big pile three: on its upper slopes, on the pile's
	// plan at their own height (#2387), never in the air beside it.
	const n = w * d > 900 ? 3 : 2;
	const fires: Vec3[] = [];
	for (let i = 0; i < n; i++) {
		const a = (i / n) * Math.PI * 2 + rnd() * 1.2;
		const k = 0.3 + 0.5 * rnd();
		const up = 0.85 - 0.35 * k;
		// The pile's plan at `up` (pileRectAt): its centre and half-size slide from the foot's to the crest's.
		const on = (lo: number, hi: number, mid: number, half: number, c: number) => {
			const base = { mid: (lo + hi) / 2, half: (hi - lo) / 2 };
			return base.mid + (mid - base.mid) * up + c * (base.half + (half - base.half) * up);
		};
		fires.push({
			x: on(foot.x0, foot.x1, x, hx, Math.cos(a)),
			y: ground + height * up,
			z: on(foot.z0, foot.z1, z, hz, Math.sin(a))
		});
	}
	return { foot, ground, height, crest, fires, seed: rnd() };
}

/**
 * Points just off a building's walls, for its smoke and dust (#454): `n` of
 * them, seeded, between `lo` and `hi` of each part's height (0 its foot, 1 its
 * top), `off` metres out of the wall.
 */
export function wallSpots(
	layout: CityLayout,
	id: number,
	n: number,
	lo: number,
	hi: number,
	off: number,
	salt = 0
): Vec3[] {
	const b = layout.buildings[id]!;
	const rnd = seeded(ruinSeed(layout.seed, id) + 31 * (salt + 1));
	// Parts by their wall area, so a tower's shaft gets most of them.
	const weights = b.parts.map((p) => (p.x1 - p.x0 + p.z1 - p.z0) * (p.y1 - p.y0));
	const total = weights.reduce((a, w) => a + w, 0) || 1;
	const out: Vec3[] = [];
	for (let i = 0; i < n; i++) {
		let pick = rnd() * total;
		let k = 0;
		while (k < b.parts.length - 1 && pick > weights[k]!) pick -= weights[k++]!;
		const p = b.parts[k]!;
		const side = Math.floor(rnd() * 4);
		const u = rnd();
		const y = p.y0 + (p.y1 - p.y0) * (lo + (hi - lo) * rnd());
		const x = side < 2 ? p.x0 + (p.x1 - p.x0) * u : side === 2 ? p.x0 - off : p.x1 + off;
		const z = side >= 2 ? p.z0 + (p.z1 - p.z0) * u : side === 0 ? p.z0 - off : p.z1 + off;
		out.push({ x, y, z });
	}
	return out;
}

/** Points over the pile's footprint, for the collapse's dust burst: a grid of about `n`. */
export function burstSpots(shape: RubbleShape, n: number): Vec3[] {
	const { foot, ground, height } = shape;
	const w = foot.x1 - foot.x0,
		d = foot.z1 - foot.z0;
	const across = Math.max(1, Math.round(Math.sqrt((n * w) / Math.max(d, 1))));
	const along = Math.max(1, Math.ceil(n / across));
	const out: Vec3[] = [];
	for (let i = 0; i < across; i++)
		for (let j = 0; j < along; j++)
			out.push({
				x: foot.x0 + (w * (i + 0.5)) / across,
				y: ground + height * 0.5,
				z: foot.z0 + (d * (j + 0.5)) / along
			});
	return out;
}

/** The pile's plan at `share` (0 its foot, 1 its crest) of the way up. */
export function pileRectAt(shape: RubbleShape, share: number): Rect {
	const { foot, crest } = shape;
	const k = Math.min(1, Math.max(0, share));
	const lerp = (a: number, b: number) => a + (b - a) * k;
	return {
		x0: lerp(foot.x0, crest.x - crest.hx),
		x1: lerp(foot.x1, crest.x + crest.hx),
		z0: lerp(foot.z0, crest.z - crest.hz),
		z1: lerp(foot.z1, crest.z + crest.hz)
	};
}

/**
 * Where a loose thing lies on the pile under (x, z), or null off its foot
 * (#2721): up its slopes to the crest, at the height its slabs lie. Its drawn
 * crest is uneven, RUIN.lieShare the middle of it.
 */
export function pileLieAt(shape: RubbleShape, x: number, z: number): number | null {
	const { foot, crest, ground, height } = shape;
	if (x < foot.x0 || x > foot.x1 || z < foot.z0 || z > foot.z1) return null;
	// How far in from each edge of the foot, against how far in the crest's edge is there.
	const up = (into: number, crestIn: number) => (crestIn > 0 ? into / crestIn : 1);
	const share = Math.min(
		1,
		up(x - foot.x0, crest.x - crest.hx - foot.x0),
		up(foot.x1 - x, foot.x1 - crest.x - crest.hx),
		up(z - foot.z0, crest.z - crest.hz - foot.z0),
		up(foot.z1 - z, foot.z1 - crest.z - crest.hz)
	);
	return ground + height * RUIN.lieShare * share;
}

/**
 * The pile as the pilot meets it (#454: a ruin can be walked over): terraces
 * each RUIN.terrace taller and narrower than the one below, each under the
 * pilot's step-up, from the foot to the crest.
 */
export function terraceBoxes(shape: RubbleShape): Box[] {
	const n = Math.max(1, Math.round(shape.height / RUIN.terrace));
	const out: Box[] = [];
	for (let i = 1; i <= n; i++) {
		const top = (shape.height * i) / n;
		const r = pileRectAt(shape, (i - 0.5) / n);
		out.push({
			...box(
				{ x: (r.x0 + r.x1) / 2, y: shape.ground + top / 2, z: (r.z0 + r.z1) / 2 },
				{ x: (r.x1 - r.x0) / 2, y: top / 2, z: (r.z1 - r.z0) / 2 }
			),
			rubble: true
		});
	}
	return out;
}

/** A collision box as it was, to put back on a new run. */
export interface SavedBox {
	readonly box: Box;
	readonly center: Vec3;
	readonly half: Vec3;
	/** Its slanted roof (#793), which the pile does without. */
	readonly slope?: BoxSlope;
	/** Its cut corners (#2111), which the pile does without. */
	readonly chamfer?: number;
}

/**
 * The building's collision boxes as they stand, to put back on a new run.
 * `boxes` is a `cityProxies` list, whose first boxes are the buildings' parts
 * in order.
 */
export function saveBoxes(layout: CityLayout, boxes: readonly Box[], id: number): SavedBox[] {
	// Its fittings too (#1699): the depot's mast, which goes with it.
	return [...partBoxes(layout, boxes, id), ...fittingBoxes(boxes, id)]
		.filter((bx) => bx !== undefined)
		.map((bx) => ({
			box: bx,
			center: { ...bx.center },
			half: { ...bx.half },
			...(bx.slope ? { slope: bx.slope } : {}),
			...(bx.chamfer ? { chamfer: bx.chamfer } : {})
		}));
}

/**
 * The building's collision boxes `drop` m down into the ground as it sinks
 * (#581), in place (the same objects every graze and sweep already holds):
 * each part as far down as the building, but never under the pile the craft
 * lands on (RUIN.craftShare of it). Infinity is the pile itself, level on top
 * (a slanted roof's slant, #793, is gone with the roof; restoreBoxes puts it back).
 * Its fittings (core/city/fittings: a depot's mast) leave the world at once.
 */
export function sinkBoxes(
	layout: CityLayout,
	boxes: readonly Box[],
	id: number,
	shape: RubbleShape,
	drop: number
): void {
	const floor = shape.ground + shape.height * RUIN.craftShare;
	const parts = layout.buildings[id]!.parts;
	partBoxes(layout, boxes, id).forEach((bx, k) => {
		const p = parts[k];
		if (!bx || !p) return;
		// What lies out past the pile (#3495) goes all the way down, to a skin on the ground.
		const top = Math.max(p.outlying ? shape.ground : floor, p.y1 - drop);
		const bottom = Math.min(top - (p.outlying ? 0.01 : 0), Math.max(shape.ground, p.y0 - drop));
		bx.center = { x: (p.x0 + p.x1) / 2, y: (top + bottom) / 2, z: (p.z0 + p.z1) / 2 };
		bx.half = { x: (p.x1 - p.x0) / 2, y: (top - bottom) / 2, z: (p.z1 - p.z0) / 2 };
		// The pile has no slanted roof (#793) or chamfered corners (#2111): its top is level.
		if (drop === Infinity) {
			delete bx.slope;
			delete bx.chamfer;
		}
	});
	// What stood on it (#1699, a depot's mast) is gone from the moment it starts down, as its mesh is.
	for (const bx of fittingBoxes(boxes, id)) {
		bx.center = { x: bx.center.x, y: GONE_Y, z: bx.center.z };
		bx.half = { x: 0.01, y: 0.01, z: 0.01 };
	}
}

/**
 * The building's collision boxes, brought down to the pile (in place).
 * Returns what it changed, to put back on a new run.
 */
export function collapseBoxes(
	layout: CityLayout,
	boxes: readonly Box[],
	id: number,
	shape: RubbleShape
): SavedBox[] {
	const was = saveBoxes(layout, boxes, id);
	sinkBoxes(layout, boxes, id, shape, Infinity);
	return was;
}

/**
 * Where a building is `t` seconds into coming down (#581): `drop` m into the
 * ground, and shuddering (dx, dz) on plan. `tall` is its height, `seed` 0..1
 * its own (RubbleShape seed), so two never shake in step.
 */
export function sinkPose(
	t: number,
	tall: number,
	seed: number
): { drop: number; dx: number; dz: number } {
	const k = Math.min(1, Math.max(0, t / RUIN.sinkS));
	const s = RUIN.shudder;
	const amp =
		Math.min(s.most, s.base + s.perM * tall) *
		Math.exp(-Math.max(0, t) / s.decayS) *
		(k < 1 ? 1 : 0);
	const a = seed * Math.PI * 2;
	return {
		drop: (tall + RUIN.sinkPast) * k * k,
		dx: amp * Math.sin(2 * Math.PI * s.hz[0] * t + a),
		dz: amp * Math.sin(2 * Math.PI * s.hz[1] * t + a * 1.7 + 1)
	};
}

/** A building's height, ground to top. */
export const heightOf = (b: Building): number => topOf(b) - groundOf(b);

/**
 * Whether a mark at `at` (a bullet hole, a scorch, #581) is on building `id`:
 * on its walls or its roof, within `margin` m of its plan and up to a metre
 * over its top. Such marks go when it comes down, so none is left in the air.
 */
export function onBuilding(layout: CityLayout, id: number, at: Vec3, margin = 0.6): boolean {
	const b = layout.buildings[id]!;
	const f = coverOf(b);
	return (
		at.x >= f.x0 - margin &&
		at.x <= f.x1 + margin &&
		at.z >= f.z0 - margin &&
		at.z <= f.z1 + margin &&
		at.y >= groundOf(b) - 0.5 &&
		at.y <= topOf(b) + 1
	);
}

/**
 * Whether someone at `at` feels building `id`'s tremors (#1632): inside it or
 * on its roof, within `over` m above its top (a pilot's feet 1, a machine more).
 */
export function feelsTremor(layout: CityLayout, id: number, at: Vec3, over = 1): boolean {
	const b = layout.buildings[id];
	if (!b) return false;
	return b.parts.some(
		(p) =>
			at.x >= p.x0 &&
			at.x <= p.x1 &&
			at.z >= p.z0 &&
			at.z <= p.z1 &&
			at.y >= p.y0 - 0.5 &&
			at.y <= p.y1 + over
	);
}

/** Puts back what collapseBoxes or sinkBoxes changed. */
export function restoreBoxes(was: readonly SavedBox[]): void {
	for (const w of was) {
		w.box.center = { ...w.center };
		w.box.half = { ...w.half };
		if (w.slope) w.box.slope = w.slope;
		if (w.chamfer) w.box.chamfer = w.chamfer;
	}
}

/**
 * What else goes down with a building (#454), for the renderer: the buildings
 * a thing at (x, y, z) belongs to. On its roof (inside its plan, up off its
 * ground): its roof's dressing, its headhouse, its beacon. Against its walls,
 * within `margin` on plan and under its top: its awnings and signs. A walkway
 * between two belongs to both, and goes with either.
 */
export function ownersOf(layout: CityLayout) {
	const plans = layout.buildings.map((b) => ({
		f: footprintOf(b),
		ground: groundOf(b),
		top: topOf(b)
	}));
	const grid = new Map<number, number[]>();
	plans.forEach(({ f }, id) => {
		for (let cx = Math.floor(f.x0 / CELL); cx <= Math.floor(f.x1 / CELL); cx++)
			for (let cz = Math.floor(f.z0 / CELL); cz <= Math.floor(f.z1 / CELL); cz++) {
				const k = key(cx, cz);
				const list = grid.get(k);
				if (list) list.push(id);
				else grid.set(k, [id]);
			}
	});
	const candidates = (r: Rect, margin: number) => {
		const out = new Set<number>();
		for (
			let cx = Math.floor((r.x0 - margin) / CELL);
			cx <= Math.floor((r.x1 + margin) / CELL);
			cx++
		)
			for (
				let cz = Math.floor((r.z0 - margin) / CELL);
				cz <= Math.floor((r.z1 + margin) / CELL);
				cz++
			)
				for (const id of grid.get(key(cx, cz)) ?? []) out.add(id);
		return [...out];
	};
	const gap = (a: Rect, b: Rect) =>
		Math.hypot(Math.max(a.x0 - b.x1, 0, b.x0 - a.x1), Math.max(a.z0 - b.z1, 0, b.z0 - a.z1));
	return {
		/** On a roof: the building whose plan holds (x, z), if (x, y, z) is up off its ground. */
		roof(x: number, y: number, z: number): number[] {
			const at = { x0: x, x1: x, z0: z, z1: z };
			return candidates(at, 0).filter((id) => {
				const p = plans[id]!;
				return gap(p.f, at) === 0 && y >= p.ground + 1.5 && y <= p.top + 30;
			});
		},
		/** Against its walls: every building within `margin` on plan of `r`, `y` under its top. */
		against(r: Rect, y: number, margin: number): number[] {
			return candidates(r, margin).filter((id) => {
				const p = plans[id]!;
				return gap(p.f, r) <= margin && y <= p.top + 1 && y >= p.ground - 1;
			});
		},
		/** The buildings footbridge `b` joins: it goes with either, drawn and solid alike (#4221). */
		bridge(b: Bridge): number[] {
			return this.against(b, b.y, 1.5);
		}
	};
}

/**
 * The foot world with the fallen buildings' rubble (#454): a fallen
 * building's shell boxes (brought down to the craft's pile by collapseBoxes)
 * give way to the pilot's terraces up its pile, so a ruin can be walked
 * over. `terraces` maps each fallen building to its terraces; `shells` to its
 * part boxes as the foot world holds them.
 */
export function ruinedWorld(
	world: FootWorld,
	terraces: ReadonlyMap<number, readonly Box[]>,
	shells: ReadonlySet<Box>
): FootWorld {
	const out: Box[] = [];
	return {
		...world,
		near(x, z, reach, y0, y1) {
			const all = world.near(x, z, reach, y0, y1);
			if (!terraces.size) return all;
			out.length = 0;
			for (const b of all) if (!shells.has(b)) out.push(b);
			for (const boxes of terraces.values())
				for (const b of boxes)
					if (
						Math.abs(b.center.x - x) <= b.half.x + reach &&
						Math.abs(b.center.z - z) <= b.half.z + reach &&
						b.center.y - b.half.y <= y1 &&
						b.center.y + b.half.y >= y0
					)
						out.push(b);
			return out;
		}
	};
}

/** The part boxes of building `id` in a `cityProxies` list (its parts come first, in order). */
export function partBoxes(layout: CityLayout, boxes: readonly Box[], id: number): Box[] {
	let first = 0;
	for (let i = 0; i < id; i++) first += layout.buildings[i]!.parts.length;
	return boxes.slice(first, first + layout.buildings[id]!.parts.length);
}

/** Grid cell (m) for finding the buildings near a hit. */
const CELL = 48;

/** A hit in flight: it lands at `at`. */
export interface Pending {
	readonly at: number;
	readonly building: number;
	readonly damage: number;
	/** Where it landed: for the ceiling lights (#626), which go out nearest it first. */
	readonly where: Vec3;
	/** Whose it is (`Ruins.hit`). */
	readonly by?: PlayerId | null;
	/** It can wreck the building, and never bring it down (#3418, `Ruins.wear`). */
	readonly spares?: true;
}

/** Where a building's hits landed, the first this many kept (#626). */
export const HITS_KEPT = 16;

/**
 * What one building has been through (#2425): plain data. A field left out has
 * not happened yet; every time is seconds on the run's clock.
 */
export interface Hurt {
	readonly hp: number;
	/** Its damage stage (#1632): 0 untouched, 1..4 DAMAGE_STAGES. */
	readonly level: number;
	/** Badly hurt: its windows gone, its offices wrecked. */
	readonly wound?: true;
	/** When its last leg started (#1632). */
	readonly lastLegAt?: number;
	/** When it started to rumble, and fell. */
	readonly rumbleAt?: number;
	readonly fallAt?: number;
	/** Its sink is over and it is rubble (#581). */
	readonly settled?: true;
	/** The floor waived for it (a capture's `?shotruin=`): finished off, it rumbles at once. */
	readonly waived?: true;
	/** When its next tremor is due (#1632), and its place in the sequence their gaps are drawn from. */
	readonly tremorAt?: number;
	readonly draws?: number;
	/** Where its hits landed, the first HITS_KEPT, oldest first (#626). */
	readonly hits: readonly Vec3[];
	/** In a world of several (#3033), the player whose blow was its last, up to the one that finished it. Absent: nobody's. */
	readonly by?: PlayerId;
}

/**
 * What a run's buildings have been through (#2425, `Run.ruins`), as plain
 * records by building id: serialisable, replaced and never written in place.
 */
export interface RuinState {
	/** Every building a hit has landed on; one left out stands untouched. */
	readonly hurt: Readonly<Record<number, Hurt>>;
	/** Hits on their way, in the order they were sent. */
	readonly pending: readonly Pending[];
}

/** Every building standing: a new run's. */
export const ALL_STAND: RuinState = { hurt: {}, pending: [] };

/**
 * `state` with every time still to come put back `s` seconds on the clock: a
 * cutscene holds the buildings as it holds the pilot (#3987), so a rumble, a
 * last leg, the next tremor and a hit on its way have as much left after it. A
 * building already sinking goes on down. The same record when nothing waits.
 */
export function ruinsDelayed(state: RuinState, s: number): RuinState {
	let { hurt, pending } = state;
	for (const [id, h] of Object.entries(state.hurt)) {
		const { lastLegAt, rumbleAt, tremorAt, fallAt } = h;
		if (fallAt !== undefined) continue;
		if (lastLegAt === undefined && rumbleAt === undefined && tremorAt === undefined) continue;
		const later: Hurt = {
			...h,
			...(lastLegAt === undefined ? {} : { lastLegAt: lastLegAt + s }),
			...(rumbleAt === undefined ? {} : { rumbleAt: rumbleAt + s }),
			...(tremorAt === undefined ? {} : { tremorAt: tremorAt + s })
		};
		hurt = { ...hurt, [id]: later };
	}
	if (pending.length) pending = pending.map((p) => ({ ...p, at: p.at + s }));
	return hurt === state.hurt && pending === state.pending ? state : { hurt, pending };
}

/**
 * A run's buildings: what each has left, and its stage. Times are seconds on
 * the run's clock.
 *
 * Everything the run changes is in `state` (#2425), one plain record replaced
 * as it changes, so core/city/ruinSim stands this at any run's, and the
 * renderer keeps one of its own to read (render/city/ruinView).
 */
export class Ruins {
	/** Each building's toughness, by its size. */
	readonly max: readonly number[];
	/** The record this stands at: a run's (`Run.ruins`), or none hurt. */
	state: RuinState = ALL_STAND;
	/**
	 * The buildings that never take harm (#1955, David: depots are
	 * "underground bunkers basically"): every depot, unless `depotFall`.
	 */
	private readonly bunker: boolean[];
	/** Whether the floor and the doubled toughness are on (#1632, `?ruinfloor=off` sim). */
	readonly floor: boolean;
	private readonly longSmoke: boolean;
	/** Share of toughness left at which a building is `wounded`. */
	readonly woundedShare: number;
	/** Counts the runs: a new one (`reset`) puts every building back as it was. */
	private runs = 0;
	private readonly grid = new Map<number, number[]>();
	private events: RuinEvent[] = [];

	constructor(
		readonly layout: CityLayout,
		{ floor = true, longSmoke = true, depotFall = false }: RuinOptions = {}
	) {
		this.floor = floor;
		this.longSmoke = longSmoke;
		this.woundedShare = floor ? RUIN_STAGES.wounded : RUIN.wounded;
		const mul = floor ? RUIN_STAGES.hpMul : 1;
		this.max = layout.buildings.map((b) => toughness(b, { mul }));
		this.bunker = layout.buildings.map((b) => !depotFall && !!b.depot);
		layout.buildings.forEach((b, id) => {
			const f = coverOf(b);
			for (let cx = Math.floor(f.x0 / CELL); cx <= Math.floor(f.x1 / CELL); cx++)
				for (let cz = Math.floor(f.z0 / CELL); cz <= Math.floor(f.z1 / CELL); cz++) {
					const k = key(cx, cz);
					const list = this.grid.get(k);
					if (list) list.push(id);
					else this.grid.set(k, [id]);
				}
		});
	}

	/** Building `id`'s record: one never hit, whole. */
	private of(id: number): Hurt {
		return this.state.hurt[id] ?? { hp: this.max[id]!, level: 0, hits: [] };
	}

	private set(id: number, change: Partial<Hurt>): void {
		const { hurt } = this.state;
		this.state = { ...this.state, hurt: { ...hurt, [id]: { ...this.of(id), ...change } } };
	}

	/** Every building hurt so far, by id. */
	hurtIds(): number[] {
		return Object.keys(this.state.hurt).map(Number);
	}

	/** Metres from `at` to the nearest of the building's parts (0 inside one). */
	distance(id: number, at: Vec3): number {
		let best = Infinity;
		for (const p of this.layout.buildings[id]!.parts) {
			const dx = Math.max(p.x0 - at.x, 0, at.x - p.x1);
			const dz = Math.max(p.z0 - at.z, 0, at.z - p.z1);
			const dy = Math.max(p.y0 - at.y, 0, at.y - p.y1);
			best = Math.min(best, Math.hypot(dx, dy, dz));
		}
		return best;
	}

	/** The buildings within `reach` m of `at`, with how far each is. */
	near(at: Vec3, reach: number): { id: number; d: number }[] {
		const out: { id: number; d: number }[] = [];
		const seen = new Set<number>();
		for (let cx = Math.floor((at.x - reach) / CELL); cx <= Math.floor((at.x + reach) / CELL); cx++)
			for (
				let cz = Math.floor((at.z - reach) / CELL);
				cz <= Math.floor((at.z + reach) / CELL);
				cz++
			)
				for (const id of this.grid.get(key(cx, cz)) ?? []) {
					if (seen.has(id)) continue;
					seen.add(id);
					const d = this.distance(id, at);
					if (d <= reach) out.push({ id, d });
				}
		return out.sort((a, b) => a.d - b.d || a.id - b.id);
	}

	/**
	 * A hit at `at` at `now`, landing `delayS` later (a round's flight): harms
	 * the building it lands on, or for a blast every building in reach, less
	 * with distance. `weight` scales its damage: the Veritech's own rounds and
	 * missiles land at core/combat/damage VERITECH's share (#638), anything
	 * else at 1. `spare`, a building it never harms (#927: the roof the
	 * targeting beacon stands on). A depot it never harms either (#1955),
	 * unless `depotFall`. `by`, in a world of several (#3033): the player whose
	 * it is, or null for a foe's or the barrage's; absent, nobody can say (a car
	 * that blew), and whoever hit it last still did. Returns the buildings it will harm.
	 */
	hit(
		cause: RuinCause,
		at: Vec3,
		now: number,
		strength = 1,
		delayS = 0,
		weight = 1,
		spare = -1,
		by?: PlayerId | null,
		spares?: boolean
	): number[] {
		const [full, none] = RUIN.reach[cause];
		const k = cause === 'slam' ? Math.min(1, Math.max(0, strength)) : 1;
		const base = RUIN.damage[cause] * k * Math.max(0, weight);
		if (base <= 0) return [];
		const near = this.near(at, none);
		// A round, a slam: the one building it lands on, never the one across the street.
		const hit = cause === 'round' || cause === 'slam' ? near.slice(0, 1) : near;
		const sent: Pending[] = [];
		for (const { id, d } of hit) {
			if (id === spare || this.bunker[id] || this.of(id).rumbleAt !== undefined) continue;
			const fall = none > full ? Math.min(1, Math.max(0, (none - d) / (none - full))) : 1;
			const damage = base * fall;
			if (damage <= 0) continue;
			sent.push({
				at: now + delayS,
				building: id,
				damage,
				where: { x: at.x, y: at.y, z: at.z },
				...(by === undefined ? {} : { by }),
				...(spares ? { spares: true as const } : {})
			});
		}
		if (sent.length) this.state = { ...this.state, pending: [...this.state.pending, ...sent] };
		return sent.map((p) => p.building);
	}

	/**
	 * `damage` at `now` to the one building within `reach` of `at` (#3418, the
	 * Invid's). What does not `fell` stops just short of the last leg, however
	 * long it goes on; what it took still counts towards the fall.
	 */
	wear(at: Vec3, damage: number, reach: number, now: number, fells: boolean, by?: null): void {
		const id = this.near(at, reach)[0]?.id;
		if (id === undefined || !(damage > 0) || this.bunker[id]) return;
		if (this.of(id).rumbleAt !== undefined) return;
		const hit: Pending = {
			at: now,
			building: id,
			damage,
			where: { x: at.x, y: at.y, z: at.z },
			...(by === undefined ? {} : { by }),
			...(fells ? {} : { spares: true })
		};
		this.state = { ...this.state, pending: [...this.state.pending, hit] };
	}

	/** Building `id` finished off at `now`, its last leg not held (#4019, a gas station's last pump): it rumbles, then comes down, as any does. */
	finish(id: number, now: number, where: Vec3, by?: PlayerId): void {
		if (this.bunker[id] || this.of(id).rumbleAt !== undefined) return;
		this.waive(id);
		const hit: Pending = {
			at: now,
			building: id,
			damage: this.max[id]!,
			where,
			...(by === undefined ? {} : { by })
		};
		this.state = { ...this.state, pending: [...this.state.pending, hit] };
	}

	/** The least `hp` what never fells it leaves building `id`: still over its last leg, and its windows. */
	private wreckHp(id: number): number {
		return this.max[id]! * (this.woundedShare + RUIN_STAGES.short);
	}

	/** Lands what is due by `now` and moves every building on through its stages. */
	step(now: number): readonly RuinEvent[] {
		this.events = [];
		const { pending } = this.state;
		if (pending.some((p) => p.at <= now)) {
			this.state = { ...this.state, pending: pending.filter((p) => p.at > now) };
			for (const p of pending) {
				if (p.at > now || !this.harm(p, now)) continue;
				this.woundedBy(p.building, p.where);
				const { hits } = this.of(p.building);
				if (hits.length < HITS_KEPT) this.set(p.building, { hits: [...hits, p.where] });
				if (this.of(p.building).hp <= 0 && this.floorOver(p.building, now))
					this.startRumble(p.building, now);
			}
		}
		const ids = this.hurtIds();
		for (const id of ids) {
			const h = this.of(id);
			// Its heavy stage or last leg, standing: it shakes.
			if (h.tremorAt === undefined || h.rumbleAt !== undefined) continue;
			// Finished off in its last leg: it comes down once the floor has held.
			if (h.hp <= 0 && this.floorOver(id, now)) this.startRumble(id, now);
			else if (now >= h.tremorAt) {
				this.events.push({ kind: 'tremor', building: id });
				this.set(id, this.nextTremor(id, now));
			}
		}
		for (const id of ids) {
			const { rumbleAt, fallAt } = this.of(id);
			if (rumbleAt === undefined || fallAt !== undefined || now - rumbleAt < RUIN.rumbleS) continue;
			this.set(id, { fallAt: rumbleAt + RUIN.rumbleS });
			this.events.push({ kind: 'fall', building: id });
		}
		for (const id of ids) {
			const { fallAt, settled } = this.of(id);
			if (fallAt === undefined || settled || now - fallAt < RUIN.sinkS) continue;
			this.set(id, { settled: true });
			this.events.push({ kind: 'settle', building: id });
		}
		return this.events;
	}

	/** Harms it: false if it was already coming down, or this can hurt it no further. */
	private harm({ building: id, damage, by, spares }: Pending, now: number): boolean {
		const was = this.of(id);
		if (was.rumbleAt !== undefined) return false;
		const max = this.max[id]!;
		const least = spares ? this.wreckHp(id) : 0;
		if (spares && was.hp <= least) return false;
		const hp = Math.max(least, was.hp - damage);
		this.set(id, { hp });
		if (was.hp > 0 && by !== undefined) this.blame(id, by);
		// Its damage stages (#1632), each once and in order, however big the hit.
		for (let level = was.level; level < DAMAGE_STAGES.length; level++) {
			const stage = DAMAGE_STAGES[level]!;
			if (hp > max * RUIN_STAGES.share[stage]) break;
			this.set(id, { level: level + 1 });
			this.events.push({ kind: 'stage', building: id, stage });
			if (stage === 'lastLeg') this.set(id, { lastLegAt: now });
			if (stage === 'heavy' || stage === 'lastLeg') {
				const next = this.nextTremor(id, now);
				this.set(id, {
					...next,
					tremorAt: Math.min(this.of(id).tremorAt ?? Infinity, next.tremorAt)
				});
			}
		}
		return true;
	}

	/** Its last blow was `by`'s, or nobody's (null). */
	private blame(id: number, by: PlayerId | null): void {
		if (by !== null) return this.set(id, { by });
		if (this.of(id).by === undefined) return;
		const rest = { ...this.of(id) };
		delete (rest as { by?: PlayerId }).by;
		this.state = { ...this.state, hurt: { ...this.state.hurt, [id]: rest } };
	}

	/** Badly hurt by the hit at `where`, if that is what it did: said once. */
	private woundedBy(id: number, where: Vec3): void {
		const { wound, hp } = this.of(id);
		if (wound || hp > this.max[id]! * this.woundedShare) return;
		this.set(id, { wound: true });
		this.events.push({ kind: 'wounded', building: id, where });
	}

	private startRumble(id: number, now: number) {
		this.set(id, { rumbleAt: now });
		this.events.push({ kind: 'rumble', building: id });
	}

	/** Whether its last leg has held as long as the floor asks (#1632): always, with the floor off. */
	private floorOver(id: number, now: number): boolean {
		const { waived, lastLegAt } = this.of(id);
		return (
			!this.floor || !!waived || (lastLegAt !== undefined && now - lastLegAt >= RUIN_STAGES.floorS)
		);
	}

	/** Its next tremor: a seeded pick in its stage's range, and its place in the sequence after it. */
	private nextTremor(id: number, now: number): { tremorAt: number; draws: number } {
		const { level, draws = (ruinSeed(this.layout.seed, id) + 1632) >>> 0 } = this.of(id);
		const [lo, hi] = RUIN_STAGES.tremor[level >= 4 ? 'lastLeg' : 'heavy'];
		const { value, next } = drawFrom(draws);
		return { tremorAt: now + lo + (hi - lo) * value, draws: next };
	}

	/** Its damage stage (#1632), or null while untouched. */
	damageStage(id: number): DamageStage | null {
		const n = this.of(id).level;
		return n > 0 ? DAMAGE_STAGES[n - 1]! : null;
	}

	/** Seconds into its last leg (#1632), or null when not in it (or already coming down). */
	lastLeg(id: number, now: number): number | null {
		const { lastLegAt, rumbleAt } = this.of(id);
		return lastLegAt !== undefined && rumbleAt === undefined ? now - lastLegAt : null;
	}

	/** `finish`'s, and a capture's `?shotruin=` (sim, capture only): building `id` comes down as soon as it is finished off. */
	waive(id: number): void {
		this.set(id, { waived: true });
	}

	/** Where its hits have landed this run, the first HITS_KEPT, oldest first (#626). */
	hits(id: number): readonly Vec3[] {
		return this.of(id).hits;
	}

	/** Which run this is: goes up by one at every `reset`. */
	get run(): number {
		return this.runs;
	}

	stage(id: number): RuinStage {
		const { fallAt, rumbleAt, wound } = this.of(id);
		if (fallAt !== undefined) return 'fallen';
		if (rumbleAt !== undefined) return 'rumbling';
		return wound ? 'wounded' : 'standing';
	}

	/** #193's read: what a building has left, and its stage. */
	health(id: number): RuinHealth {
		const { hp, level } = this.of(id);
		return { hp, max: this.max[id]!, stage: this.stage(id), level, wounded: this.woundedShare };
	}

	/** Whether it can never be harmed (#1955): a depot, unless `depotFall`. */
	indestructible(id: number): boolean {
		return this.bunker[id]!;
	}

	/** Whether it stands: neither fallen nor coming down. */
	standing(id: number): boolean {
		return this.state.hurt[id]?.rumbleAt === undefined;
	}

	fallen(id: number): boolean {
		return this.state.hurt[id]?.fallAt !== undefined;
	}

	/** The player who brought it down, or is about to (#3033); undefined for nobody. */
	felledBy(id: number): PlayerId | undefined {
		return this.state.hurt[id]?.by;
	}

	/** The buildings that started down after `from` and by `to`, to a rounding of either. */
	fellIn(from: number, to: number): number[] {
		return this.fallenIds().filter((id) => {
			const at = this.of(id).fallAt!;
			return at > from - 1e-6 && at <= to + 1e-6;
		});
	}

	/** Seconds into its rumble (0 to RUMBLE_S), or null when not rumbling. */
	rumbling(id: number, now: number): number | null {
		const { rumbleAt, fallAt } = this.of(id);
		return rumbleAt !== undefined && fallAt === undefined ? now - rumbleAt : null;
	}

	/** Seconds into its sink (0 to RUIN.sinkS), or null when not sinking (#581). */
	sinking(id: number, now: number): number | null {
		const { fallAt, settled } = this.of(id);
		return fallAt !== undefined && !settled ? now - fallAt : null;
	}

	/**
	 * Where it is in its fall for the collapse shake (#1869): seconds into its
	 * rumble, and since it started to sink (counting on past the settle), each
	 * null when not.
	 */
	collapseClock(id: number, now: number): CollapseClock {
		const { fallAt } = this.of(id);
		return {
			rumbleT: this.rumbling(id, now),
			fallT: fallAt !== undefined ? now - fallAt : null
		};
	}

	/** Its pile now: burning, smoking, or quiet; null while it stands. */
	phase(id: number, now: number): RubblePhase | null {
		const { fallAt } = this.of(id);
		if (fallAt === undefined) return null;
		const s = now - fallAt;
		const long = this.longSmoke;
		const burn = long ? RUIN_STAGES.burnS : RUIN.burnS;
		const smoke = long ? RUIN_STAGES.smokeS : RUIN.smokeS;
		return s < burn ? 'burning' : s < smoke ? 'smoking' : 'quiet';
	}

	/** The buildings fallen so far. */
	fallenIds(): number[] {
		return this.hurtIds().filter((id) => this.fallen(id));
	}

	/** A new run: the city stands again (the layout is the run's, the damage is not). */
	reset(): void {
		this.state = ALL_STAND;
		this.runs++;
		this.events = [];
	}
}

const key = (cx: number, cz: number) => (cx + 2048) * 4096 + (cz + 2048);

/** Building destruction (#454, standard since #619): `?buildings=off` is the kill switch. */
export function pickRuins(search: string): boolean {
	const raw = new URLSearchParams(search).get('buildings')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * The last leg's floor and the doubled toughness (#1632, standard): `sim`, it
 * changes the rules. `?ruinfloor=off` is the kill switch: #454's toughness and
 * no floor.
 */
export function pickRuinFloor(search: string): boolean {
	const raw = new URLSearchParams(search).get('ruinfloor')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Depots fall as #454 built them (#1955 reversed that: they are bunkers and
 * never take harm): `sim`, it changes the rules. Off by default;
 * `?depotfall=on` brings the falling depots back, for comparison only.
 */
export function pickDepotFall(search: string): boolean {
	const raw = new URLSearchParams(search).get('depotfall')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/**
 * The four stages' smoke, fire and tremors, and the rubble's longer smoke
 * (#1632, standard): `view`, it only looks. `?ruinstages=off` is the kill
 * switch: today's look.
 */
export function pickRuinStages(search: string): boolean {
	const raw = new URLSearchParams(search).get('ruinstages')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}

/**
 * Smoke and dust under every floor's ceiling from a building's heavy stage,
 * fire on every floor in its last leg (#1709, standard): `view`, it only
 * looks. Goes with the stages (`?ruinstages=off` takes it too);
 * `?insidesmoke=off` is its own kill switch: #531's haze at the last leg.
 */
export function pickInsideSmoke(search: string): boolean {
	const raw = new URLSearchParams(search).get('insidesmoke')?.trim().toLowerCase();
	return pickRuinStages(search) && !(raw === 'off' || raw === '0' || raw === 'false');
}
