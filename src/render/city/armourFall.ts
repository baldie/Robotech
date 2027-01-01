// The Cyclone's armour lost with its rider in it (#4089, move 27): thrown over by the last blow,
// a boot out to catch it, it falls to its knees and its head goes down, burnt out, and stays there
// for as long as the MIA screen is up. Lost off the ground, it comes down on its knees first.
// ./driveView asks for it and ./cycloneStance poses the knees.
//
// Looks only: it reads the run core has already frozen. It has no clock of its own but the
// effects' (core/death miaFxClock), which stops with the picture, so all of it is over by then.
import { floorBelow } from '../../core/collision/floor';
import { MIA_TIMELINE, type Mia } from '../../core/death/death';
import { ARMOUR, inArmour } from '../../core/drive/armour';
import type { Drive } from '../../core/drive/drive';
import { clamp, smoothstep, type Vec3 } from '../../core/math';
import type { Run, RunRules } from '../../core/run';
import { catches, NO_MOVES, shareOf, type ArmourMoves } from './armourMoves';
import { salvoShare } from './armourSalvo';
import type { ArmourLook } from './cycloneArmour';
import { STANDING, type StancePose } from './cycloneStance';

// `view`: `?armourfall=off` lays it burnt out on its side at once, as before #4089.
export const pickArmourFall = (search: string): boolean =>
	new URLSearchParams(search).get('armourfall')?.trim().toLowerCase() !== 'off';

/** Guesses (Taste.md), not yet seen by David. Times are ms on screen since the blow: the picture stops at 1000 (MIA_TIMELINE.slowMs). */
export const ARMOUR_FALL = {
	/** What it was doing is gone by then, its change over and its paint burnt. */
	lets: 240,
	changed: 160,
	burnt: 320,
	/** Thrown over, held there, and coming back over its knees. */
	reel: [0, 130, 360, 620],
	/** The boot that catches it: leaves the ground, is down; then its knees take it. */
	boot: [40, 220, 400, 600],
	/** Down onto its knees, and its back and head after. */
	knees: [380, 640],
	bow: [580, 940],
	/** Off the ground: how fast it comes down (m/s²), the least and the most that may take, and from landing, its knees and its bow. */
	air: { pull: 16, ms: [180, 600], knees: [-90, 130], bow: [90, 370] },
	/** The eye comes down with it as it kneels (m), or it would leave the bottom of the picture. */
	eye: 0.85,
	/** The furthest under it that is looked for a floor (m). */
	reach: 80
} as const;

/** What of it the stance shows, each 0 .. 1. */
export interface FallPose {
	/** On both its knees. */
	readonly knees: number;
	/** Its back bent, its head down and its arms hanging. */
	readonly bow: number;
}

/** Ms until it is down from `high` metres up; 0 on the ground. */
export function landsIn(high: number): number {
	const { pull, ms } = ARMOUR_FALL.air;
	return high < 0.02 ? 0 : clamp(1000 * Math.sqrt((2 * high) / pull), ms[0], ms[1]);
}

/** How far it has come down (m), `ms` after the blow. */
export function fallenBy(ms: number, high: number): number {
	const lands = landsIn(high);
	return lands ? high * clamp(ms / lands, 0, 1) ** 2 : high;
}

/** How far down on its knees, and bowed over them, it is `ms` after a blow taken `high` metres up. */
export function kneltAt(ms: number, high: number): FallPose {
	const { air, knees, bow } = ARMOUR_FALL;
	const lands = landsIn(high);
	const by = ([from, to]: readonly [number, number]) => smoothstep(lands + from, lands + to, ms);
	return lands ? { knees: by(air.knees), bow: by(air.bow) } : { knees: by(knees), bow: by(bow) };
}

type Way = ArmourMoves['shove'];

/** How it stands `ms` after a blow that threw it `way`, `high` metres up; `was`: as last seen alive. */
export function fallingPose(was: StancePose, way: Way, ms: number, high: number): StancePose {
	const F = ARMOUR_FALL;
	const left = 1 - smoothstep(0, F.lets, ms);
	const lands = landsIn(high);
	const over = smoothstep(F.reel[0], F.reel[1], ms) * (1 - smoothstep(F.reel[2], F.reel[3], ms));
	const out = lands
		? 0
		: smoothstep(F.boot[0], F.boot[1], ms) * (1 - smoothstep(F.boot[2], F.boot[3], ms));
	const stepping = clamp((ms - F.boot[0]) / (F.boot[1] - F.boot[0]), 0, 1);
	const had = shareOf(was.moves ?? NO_MOVES, left);
	return {
		...was,
		ahead: was.ahead * left,
		right: was.right * left,
		lean: { ahead: was.lean.ahead * left, right: was.lean.right * left },
		pitch: was.pitch * left,
		aim: was.aim * left,
		brace: (was.brace ?? was.aim) * left,
		kick: 0,
		launch: was.launch * left,
		hurt: 0,
		air: lands ? 1 - smoothstep(lands - 60, lands + 60, ms) : (was.air ?? 0) * left,
		airStrafe: (was.airStrafe ?? 0) * left,
		squat: (was.squat ?? 0) * left,
		skid: (was.skid ?? 0) * left,
		hover: (was.hover ?? 0) * left,
		steps: (was.steps ?? 1 - (was.hover ?? 0)) * left,
		// A swing it was in goes on to its end.
		...(was.slash === undefined ? {} : { slash: was.slash + ms }),
		...(was.salvo ? { salvo: salvoShare(was.salvo, left) } : {}),
		moves: {
			...had,
			shove: {
				ahead: had.shove.ahead + way.ahead * over,
				right: had.shove.right + way.right * over
			},
			boot:
				had.boot.out > out
					? had.boot
					: { side: catches(way), way, out, up: lands ? 0 : Math.sin(Math.PI * stepping) },
			caught: Math.max(had.caught, smoothstep(0, 90, ms)),
			ready: had.ready * left,
			dip: had.dip * left
		},
		fall: kneltAt(ms, high)
	};
}

/** Which way a blow from `from` throws it, in its own frame: straight back, from nowhere. */
function thrownBy({ x, z, heading }: Drive, from: Vec3 | null): Way {
	const [dx, dz] = from ? [x - from.x, z - from.z] : [0, 0];
	const off = Math.hypot(dx, dz);
	if (off < 1e-3) return { ahead: -1, right: 0 };
	const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
	return { ahead: (dx * sin + dz * cos) / off, right: (dx * cos - dz * sin) / off };
}

/** How high over what is under it the armour was lost (m). */
function heightOf(run: Pick<Run, 'cars'>, d: Drive, rules: Pick<RunRules, 'foot' | 'drive'>) {
	const { foot, drive: kit } = rules;
	if (!d.air || !foot || !kit) return 0;
	const world = kit.code.carsWorld(foot.world, kit.cars, run.cars, d.id);
	const under = world.near(d.x, d.z, 1, d.y - ARMOUR_FALL.reach, d.y + 1);
	const high = d.y - floorBelow(under, d.x, d.y + 0.05, d.z);
	return high < ARMOUR_FALL.reach ? Math.max(0, high) : 0;
}

/** How far (m) the armour is drawn under where core has it, and the eye on top of that. */
export interface Fell {
	readonly body: number;
	readonly eye: number;
}
export const NOT_FELL: Fell = { body: 0, eye: 0 };

export function createArmourFall() {
	/** The death it is falling from: whose, how, and what it looked like as it came. */
	let fall: { mia: Mia; id: number; high: number; way: Way; ms: number } | null = null;
	/** Each Cyclone's armour as last seen with its rider alive. */
	const seen = new Map<number, ArmourLook | null>();
	return {
		/**
		 * Once a frame, before anything is drawn: how far it has come down from where core has it
		 * and the eye with it. `clock`: the effects'. None alive, and lost any other way than in the armour.
		 */
		at(run: Run, rules: Pick<RunRules, 'foot' | 'drive'>, clock: number): Fell {
			const { mia } = run.death;
			const d = run.drive;
			// Less than half changed, it takes no blows for its rider yet: that is a motorcycle lost.
			if (!mia || !d || !inArmour(d) || d.armour!.k < ARMOUR.guards) {
				fall = null;
				return NOT_FELL;
			}
			if (fall?.mia.atMs !== mia.atMs || fall.id !== d.id)
				fall = { mia, id: d.id, high: heightOf(run, d, rules), way: thrownBy(d, mia.from), ms: 0 };
			fall.ms = Math.max(0, (clock - mia.atMs) / MIA_TIMELINE.slowScale);
			const { ms, high } = fall;
			return { body: fallenBy(ms, high), eye: ARMOUR_FALL.eye * kneltAt(ms, high).knees };
		},
		/** What Cyclone `id`'s armour looks like: `alive`, as it is played, unless it is going down. */
		look(id: number, alive: ArmourLook | null): ArmourLook | null {
			if (fall?.id !== id) {
				seen.set(id, alive);
				return alive;
			}
			const { ms, way, high } = fall;
			const was = seen.get(id) ?? alive;
			const from = was?.k ?? 1;
			const k = from + (1 - from) * smoothstep(0, ARMOUR_FALL.changed, ms);
			return {
				k,
				stance: fallingPose(
					was?.stance ?? { ...STANDING, settle: smoothstep(0, ARMOUR_FALL.changed, ms) },
					way,
					ms,
					high
				),
				fell: smoothstep(0, ARMOUR_FALL.burnt, ms)
			};
		}
	};
}
