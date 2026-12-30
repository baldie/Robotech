/**
 * The Earth town's bushes and rocks, heard (#3466): pushing through a bush on
 * foot or on the Cyclone, and a shot, a wheel or a body meeting stone. Engine-free,
 * and only reads: the run, the step and what is drawn; src/ui/natureAudio plays
 * what this says. The sim is told nothing, and the Invid feel none of it.
 *
 * A bush is not in core's step because low power draws every other one: which
 * there is to push through is the page's own to know. A rock is the same for all.
 *
 * David brought no file for either and said to use the city's sounds (#3480 A), so
 * each take is cut from his own. A bush is his grass footsteps, close together and
 * slowed, with thin snaps from his wood splinters: lower and shorter than his
 * recordings for the Flowers of Life (./flowers), which stay theirs alone. A rock
 * is his concrete, sped up, its rumble taken off, with its own chips after it.
 *
 * Taste call (taste:audio): the cuts, the levels and how hard counts as a knock
 * are guesses, not yet heard by David.
 */
import type { Placement } from '../city/dressing';
import { itemSize } from '../city/kits';
import { natureLocalBoxes, type NatureId } from '../earth/naturePlans';
import type { Vec3 } from '../math';
import type { RunRules, RunStep } from '../run';
import { CITY_DISTANCE } from './city';

export const NATURE_CLIP_NAMES = [
	'footsteps_grass',
	'wood_splinter_1',
	'wood_splinter_2',
	'small_generic_damage',
	'concrete_damage',
	'heavy_concrete_damage'
] as const;
export type NatureClip = (typeof NATURE_CLIP_NAMES)[number];

/** One piece of a take: a stretch of a clip, and how it is played. */
export interface NaturePart {
	readonly clip: NatureClip;
	/** Where in the clip it starts, and how much of it is played (s of the clip). */
	readonly from: number;
	readonly take: number;
	readonly rate: number;
	/** Seconds into the take it starts, and those it fades out over at its end. */
	readonly delayS: number;
	readonly fadeS: number;
	/** Against the take's other parts. */
	readonly db: number;
}

export interface NatureTake {
	readonly parts: readonly NaturePart[];
	/**
	 * The mix as built from the shipped Oggs, past its high-pass: the loudest
	 * 400 ms (ffmpeg's ebur128, momentary LUFS), and its peak (dBFS).
	 */
	readonly lufs: number;
	readonly peakDb: number;
}

const part = (
	clip: NatureClip,
	from: number,
	take: number,
	rate: number,
	delayS: number,
	db: number,
	fadeS: number
): NaturePart => ({ clip, from, take, rate, delayS, db, fadeS });
/** One of his steps on grass (./steps STEP_SLICES.grass). */
const leaves = (from: number, rate: number, delayS: number, db = 0) =>
	part('footsteps_grass', from, 0.24, rate, delayS, db, 0.08);

export type NatureKind = 'bush' | 'rock';

export const NATURE_SOUND = {
	bush: {
		takes: [
			{
				parts: [
					leaves(1.0, 0.8, 0),
					leaves(0.3, 0.9, 0.06),
					leaves(2.06, 0.85, 0.13, 1),
					part('wood_splinter_2', 0.72, 0.06, 1.1, 0.1, -6, 0.03),
					part('wood_splinter_2', 0.45, 0.06, 1.2, 0.21, -10, 0.03)
				],
				lufs: -32.6,
				peakDb: -18.6
			},
			{
				parts: [
					leaves(1.36, 0.8, 0, 3),
					leaves(2.66, 0.85, 0.07),
					leaves(0, 0.9, 0.14),
					part('wood_splinter_1', 0.55, 0.09, 1, 0.05, -2, 0.04),
					part('wood_splinter_2', 0.54, 0.05, 1, 0.2, -5, 0.03)
				],
				lufs: -32,
				peakDb: -18.4
			},
			{
				parts: [
					leaves(2.36, 0.82, 0, 3),
					leaves(0.64, 0.9, 0.08, 3),
					leaves(1.0, 0.95, 0.15, -2),
					part('wood_splinter_2', 0.39, 0.05, 1.3, 0.03, -14, 0.03),
					part('wood_splinter_2', 0.72, 0.06, 1.3, 0.17, -8, 0.03)
				],
				lufs: -32.5,
				peakDb: -19.9
			}
		],
		/** Nothing under this (Hz). */
		highpass: 180,
		/** At the ear, going hard: over a footstep on grass (-36), just under the Flowers' own brush (-26). */
		lufs: -27,
		/** Slower than this (m/s) stirs nothing; at a sprint and over, all of it; between, down to `soft` (dB). */
		least: 0.8,
		full: 8.5,
		soft: -7,
		/** Two closer together than this (ms) are one, and this many sound at once. */
		gapMs: 110,
		voices: { desktop: 3, lowPower: 2 }
	},
	rock: {
		takes: [
			{
				parts: [
					part('heavy_concrete_damage', 1.195, 0.2, 1.25, 0, 0, 0.08),
					part('heavy_concrete_damage', 0.9, 0.3, 1.5, 0.05, -7, 0.12),
					part('heavy_concrete_damage', 1.74, 0.1, 1.3, 0.22, -4, 0.05)
				],
				lufs: -18.1,
				peakDb: -4.1
			},
			{
				parts: [
					part('small_generic_damage', 0, 0.14, 1.35, 0, -3, 0.08),
					part('heavy_concrete_damage', 1.08, 0.22, 1.4, 0.06, -3, 0.1),
					part('heavy_concrete_damage', 1.4, 0.09, 1.5, 0.2, -3, 0.04)
				],
				lufs: -19.8,
				peakDb: -7.1
			},
			{
				parts: [
					part('concrete_damage', 0, 0.13, 1.5, 0, 2, 0.07),
					part('heavy_concrete_damage', 1.195, 0.12, 1.5, 0.01, -3, 0.06),
					part('heavy_concrete_damage', 0.95, 0.3, 1.35, 0.07, -6, 0.12)
				],
				lufs: -19.6,
				peakDb: -2.2
			}
		],
		/** The concrete's rumble taken off: dry, and all of it there on a phone. */
		highpass: 260,
		/** As a round on the ground is (./city `ground`). */
		lufs: -24,
		/** Into it slower than this (m/s) is only leaning on it; this hard and over, all of it. */
		least: 2.5,
		full: 12,
		soft: -7,
		/** The armour's gun lands ten a second: most are heard. */
		gapMs: 110,
		voices: { desktop: 3, lowPower: 2 }
	}
} as const satisfies Record<
	NatureKind,
	{
		readonly takes: readonly NatureTake[];
		readonly highpass: number;
		readonly lufs: number;
		readonly least: number;
		readonly full: number;
		readonly soft: number;
		readonly gapMs: number;
		readonly voices: { readonly desktop: number; readonly lowPower: number };
	}
>;

const BUSHES: ReadonlySet<string> = new Set([
	'nature/bush-a',
	'nature/bush-b',
	'nature/desert-shrub-a',
	'nature/desert-shrub-b'
]);
const ROCKS: ReadonlySet<string> = new Set([
	'nature/boulder',
	'nature/rock-a',
	'nature/rock-b',
	'nature/rock-c',
	'nature/rock-flat',
	'nature/mesa-rock',
	'nature/rock-arch',
	'nature/sandstone-a',
	'nature/sandstone-b',
	'nature/sandstone-c'
]);
export const isBush = (item: string): boolean => BUSHES.has(item);
export const isRock = (item: string): boolean => ROCKS.has(item);

/** Solid stone, in its rock's own frame (m, scaled). */
interface Stone {
	readonly mid: Vec3;
	readonly half: Vec3;
}
interface Thing {
	readonly kind: NatureKind;
	readonly id: number;
	readonly at: Placement;
	/** As far from its middle as any of it reaches (m), and how tall it is. */
	readonly reach: number;
	readonly tall: number;
	readonly stones: readonly Stone[];
}

const CELL = 16;
/** Past anything's own reach: how far a body or a bolt is looked for from it (m). */
const LOOK = 3;
const key = (cx: number, cz: number) => (cx + 4096) * 8192 + cz + 4096;

/** The bushes and rocks of `placements` by where they stand, worked out once. */
const FIELDS = new WeakMap<readonly Placement[], ReadonlyMap<number, readonly Thing[]>>();
function fieldOf(placements: readonly Placement[]): ReadonlyMap<number, readonly Thing[]> {
	const known = FIELDS.get(placements);
	if (known) return known;
	const field = new Map<number, Thing[]>();
	for (const [id, at] of placements.entries()) {
		const kind = isBush(at.item) ? 'bush' : isRock(at.item) ? 'rock' : null;
		if (!kind) continue;
		const [w, h, d] = itemSize(at.item);
		const s = at.scale;
		const nature = at.item.slice('nature/'.length) as NatureId;
		const thing: Thing = {
			kind,
			id,
			at,
			// A bush is round: as wide as it is on the mean.
			reach: kind === 'bush' ? ((w + d) / 4) * s : (Math.hypot(w, d) / 2) * s,
			tall: h * s,
			stones: natureLocalBoxes(nature, w * s, h * s, d * s).map((b) => ({
				mid: b.center,
				half: b.half
			}))
		};
		const by = thing.reach + LOOK;
		for (let cx = Math.floor((at.x - by) / CELL); cx <= Math.floor((at.x + by) / CELL); cx++)
			for (let cz = Math.floor((at.z - by) / CELL); cz <= Math.floor((at.z + by) / CELL); cz++) {
				const k = key(cx, cz);
				const there = field.get(k);
				if (there) there.push(thing);
				else field.set(k, [thing]);
			}
	}
	FIELDS.set(placements, field);
	return field;
}
const near = (placements: readonly Placement[], { x, z }: { x: number; z: number }) =>
	fieldOf(placements).get(key(Math.floor(x / CELL), Math.floor(z / CELL))) ?? [];

/**
 * From `p`, `up` m tall from there, to the nearest of a rock's stone: how far on
 * plan, how far over or under it, and the way to it on plan (0, 0 from inside).
 */
function toStone(rock: Thing, p: Vec3, up = 0) {
	const { x, y, z, yaw } = rock.at;
	const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
	const [dx, dz] = [p.x - x, p.z - z];
	const [u, v] = [dx * c - dz * s, dx * s + dz * c];
	let best = { flat: Infinity, over: Infinity, x: 0, z: 0, top: -Infinity };
	for (const { mid, half } of rock.stones) {
		const du = mid.x + Math.min(half.x, Math.max(-half.x, u - mid.x)) - u;
		const dv = mid.z + Math.min(half.z, Math.max(-half.z, v - mid.z)) - v;
		const flat = Math.hypot(du, dv);
		const [low, top] = [y + mid.y - half.y, y + mid.y + half.y];
		const over = Math.max(p.y - top, low - (p.y + up), 0);
		if (Math.hypot(flat, over) >= Math.hypot(best.flat, best.over)) continue;
		const by = flat || 1;
		best = { flat, over, x: (du * c + dv * s) / by, z: (dv * c - du * s) / by, top };
	}
	return best;
}

/** Whether `at` is on a rock's stone, within `by` m: a bolt that landed there struck it. */
export function onRock(placements: readonly Placement[], at: Vec3, by: number): boolean {
	return near(placements, at).some((t) => {
		if (t.kind !== 'rock') return false;
		const { flat, over } = toStone(t, at);
		return Math.hypot(flat, over) <= by;
	});
}

/** A bolt lands right on what stopped it (./shotLand `ON`). */
const BOLT = 0.3;
/** A body pushed clear of a rock is this near it (m), its own width aside; up on one, its feet are. */
const TOUCH = 0.15;
/** Clear of a thing by this much (m), it can be met again. */
const CLEAR = 0.4;
/** A rock no higher over the feet than this is stepped up on, not run into (onfoot/pilot `stepUp`). */
const STEP = 0.45;
/** Moved further than this in a step (m), it was put there: no speed is read off it. */
const PUT = 2.5;

/** What the player is against, and how they were going. */
export interface NatureState {
	/** Whose body: `foot`, or the ridden car's id. */
	readonly who?: 'foot' | number;
	readonly at?: Vec3;
	/** m/s, over the last step. */
	readonly vx: number;
	readonly vz: number;
	/** The bushes and rocks heard and not yet left, by placement. */
	readonly met: readonly number[];
}
export const NATURE_IDLE: NatureState = { vx: 0, vz: 0, met: [] };

/** One thing met: what, where, how hard (0..1), and how long its bolt flies first. */
export interface NatureHit {
	readonly kind: NatureKind;
	readonly at: Vec3;
	readonly force: number;
	readonly delayMs: number;
}

const forceOf = (kind: NatureKind, speed: number) => {
	const { least, full } = NATURE_SOUND[kind];
	return Math.min(1, Math.max(0, (speed - least) / (full - least)));
};

type Step = Pick<RunStep, 'blaster' | 'armour' | 'foot' | 'drive'> & {
	readonly run: Pick<RunStep['run'], 'foot' | 'drive'>;
};

/** The step's shots that landed on a rock. */
export function rockShots(step: Step, placements: readonly Placement[]): NatureHit[] {
	return [step.blaster?.shot, step.armour?.shot].flatMap((shot) =>
		shot?.lands === 'world' && !shot.pane && onRock(placements, shot.to, BOLT)
			? [{ kind: 'rock' as const, at: shot.to, force: 1, delayMs: shot.travelMs }]
			: []
	);
}

/**
 * One step of the player among them: each bush as they come into it, moving, and
 * each rock as they run into it or come down on it, once until they are clear.
 */
export function stepNature(
	state: NatureState,
	step: Step,
	placements: readonly Placement[],
	rules: Pick<RunRules, 'drive'>,
	stepMs: number
): { readonly state: NatureState; readonly hits: readonly NatureHit[] } {
	const { drive, foot } = step.run;
	const at: Vec3 | null = drive ? { x: drive.x, y: drive.y, z: drive.z } : (foot?.position ?? null);
	if (!at) return { state: state.at || state.met.length ? NATURE_IDLE : state, hits: [] };
	const who = drive ? drive.id : 'foot';
	const same = state.who === who && state.at;
	const moved = same ? { x: at.x - same.x, z: at.z - same.z } : { x: 0, z: 0 };
	const put = Math.hypot(moved.x, moved.z) > PUT;
	const vx = put ? 0 : (moved.x * 1000) / stepMs;
	const vz = put ? 0 : (moved.z * 1000) / stepMs;
	const speed = Math.hypot(vx, vz);

	const car = drive ? rules.drive?.cars[drive.id] : undefined;
	const legs = drive?.armour && rules.drive?.tuning.classes[drive.cls].armour?.legs;
	const wide = legs ? legs.radius : (car?.hw ?? 0.3);
	const tall = car?.h ?? 1.6;
	// A bike is long: its nose and its tail meet things too, as well as its middle.
	const long = drive && car && !drive.armour ? Math.max(0, car.hd - car.hw) : 0;
	const [fx, fz] = drive ? [Math.sin(drive.heading), Math.cos(drive.heading)] : [0, 0];
	const body = (long ? [0, long, -long] : [0]).map((by) => ({
		x: at.x + fx * by,
		y: at.y,
		z: at.z + fz * by
	}));
	const landed = Math.max(
		step.foot?.landed ?? 0,
		step.armour?.landed ?? 0,
		step.drive?.step?.landed ?? 0
	);

	const hits: NatureHit[] = [];
	const met: number[] = [];
	for (const t of near(placements, at)) {
		const was = state.met.includes(t.id);
		if (t.kind === 'bush') {
			const { x, y, z } = t.at;
			const off = Math.min(...body.map((b) => Math.hypot(b.x - x, b.z - z))) - t.reach - wide;
			const among = off < 0 && at.y < y + t.tall;
			if (was) {
				if (off < CLEAR) met.push(t.id);
			} else if (among && speed >= NATURE_SOUND.bush.least) {
				met.push(t.id);
				hits.push({ kind: 'bush', at: { x, y, z }, force: forceOf('bush', speed), delayMs: 0 });
			}
			continue;
		}
		let into = 0;
		let touches = false;
		let off = Infinity;
		for (const b of body) {
			const to = toStone(t, b, tall);
			off = Math.min(off, Math.hypot(to.flat, to.over) - wide);
			// Come down on top of it.
			if (landed && to.flat < wide && Math.abs(at.y - to.top) < TOUCH)
				into = Math.max(into, landed);
			if (to.over > 0 || to.flat - wide > TOUCH || at.y > to.top - STEP) continue;
			touches = true;
			// As they came at it, before it stopped them: this step's own speed is what was left.
			// Never another body's: off the bike beside a rock is no knock.
			if (same) into = Math.max(into, state.vx * to.x + state.vz * to.z);
		}
		if (into >= NATURE_SOUND.rock.least && (!was || (landed && !touches))) {
			met.push(t.id);
			hits.push({ kind: 'rock', at, force: forceOf('rock', into), delayMs: 0 });
		} else if (was && off < CLEAR) met.push(t.id);
	}
	return { state: { who, at, vx, vz, met }, hits };
}

/** One sound to play. */
export interface NaturePlay {
	readonly kind: NatureKind;
	readonly take: number;
	/** Linear, over the whole take. */
	readonly gain: number;
}

/** The linear gain that lands `take` at its kind's level, met with `force` (0..1), `distance` m off. */
export function natureGain(kind: NatureKind, take: number, force: number, distance: number) {
	const { takes, lufs, soft } = NATURE_SOUND[kind];
	const { halfAt } = CITY_DISTANCE;
	const db = lufs - takes[take]!.lufs + soft * (1 - Math.min(1, Math.max(0, force)));
	return (10 ** (db / 20) * halfAt) / (halfAt + Math.max(0, distance));
}

/** Which take each kind played last. */
export type NatureTurns = Readonly<Partial<Record<NatureKind, number>>>;

/** The take that plays for a hit `distance` m off: never the one before it. */
export function naturePlay(
	turns: NatureTurns,
	{ kind, force }: Pick<NatureHit, 'kind' | 'force'>,
	distance: number,
	random: () => number
): { readonly turns: NatureTurns; readonly play: NaturePlay } {
	const n = NATURE_SOUND[kind].takes.length;
	const last = turns[kind];
	let take = Math.min(n - 1, Math.floor(random() * n));
	if (take === last) take = (take + 1 + Math.floor(random() * (n - 1))) % n;
	return {
		turns: { ...turns, [kind]: take },
		play: { kind, take, gain: natureGain(kind, take, force, distance) }
	};
}
