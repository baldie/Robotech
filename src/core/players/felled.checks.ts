/** What the tests of a building coming down on players share (#3033): one block of the shipped city a blow from its end, and who strikes that blow. */
import { expect } from 'vitest';
import { footprintOf, RUIN, RUIN_STAGES } from '../city/ruin';
import type { Ruined } from '../city/ruinSim';
import { NO_TEARS } from '../city/reliefRuin';
import type { Vec3 } from '../math';
import * as onFoot from '../onfoot';
import type { Run, RunRules, RunStep } from '../run';
import type { PlayerId } from './id';
import { hands } from './hands.checks';
import { afoot, calm, sim } from './stepWorld.checks';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld, withSeat, type World } from './world';

const { layout } = sim;

/** A plain block tall enough to fall further inside than anyone lives through (onfoot/fall). */
export const BLOCK = layout.buildings.findIndex((b) => {
	const p = b.parts[0]!;
	const plain = b.parts.length === 1 && p.shape === 'box' && !p.slope && !b.depot && !b.prefab;
	return plain && p.y1 - p.y0 > 30 && p.y1 - p.y0 < 45;
});
const part = layout.buildings[BLOCK]!.parts[0]!;
const plan = footprintOf(layout.buildings[BLOCK]!);
const wall: Vec3 = { x: part.x0 + 0.5, y: part.y0 + 6, z: (part.z0 + part.z1) / 2 };
/** In its middle, `up` metres over its floor. */
export const inside = (up = 0.1): Vec3 => ({
	x: (part.x0 + part.x1) / 2,
	y: part.y0 + up,
	z: (part.z0 + part.z1) / 2
});
/** On the street, well clear of it. */
export const outside: Vec3 = { x: plan.x0 - 60, y: 0.2, z: plan.z0 };

/** One blow from finished, its last leg held long enough. */
const worn = (clock: number, hp: number): Ruined => ({
	buildings: {
		hurt: {
			[BLOCK]: { hp, level: 4, hits: [], lastLegAt: clock / 1000 - RUIN_STAGES.floorS - 1 }
		},
		pending: []
	},
	tears: NO_TEARS,
	thrown: []
});

const calmly = afoot(calm);
/** A player on foot at `at`, the block `hp` from its end. */
export function standing(at: Vec3, hp = 0.05): Run {
	const base = calmly;
	const foot = onFoot.createPilot(at, 0);
	return { ...base, foot, footBefore: foot, ruins: worn(base.clock, hp) };
}
/** One in their Veritech, clear of it. */
export function flown(hp?: number): Run {
	const run = standing(outside, hp);
	const position = { ...outside, y: 120 };
	const craft = { ...run.craft, position, speed: 0 };
	return { ...run, foot: null, footBefore: null, craft, craftBefore: craft };
}

type Said = Partial<RunStep>;
const at = wall;
const shot = { from: { ...at, x: at.x - 60 }, to: at, travelMs: 0, lands: 'world' as const };
/** A blow on its wall, as each step that strikes one says it. */
export const BLOWS = {
	round: { gun: { from: shot.from, shots: [shot], events: [] } },
	missile: {
		missiles: {
			launched: 0,
			salvo: false,
			load: 'dumbfire',
			bursts: [{ at, onTarget: false, dumb: true }],
			events: []
		}
	},
	foe: { intruderFire: { shots: [], blasts: [at] } },
	barrage: { beacon: { landed: [at] } }
} as unknown as Readonly<Record<'round' | 'missile' | 'foe' | 'barrage', Said>>;

/** A foe thrown into its wall by `by`, as `stepRun` says it: always by name, a player alone's too. */
export const thrownBy = (by: PlayerId): Said => ({ slammed: [{ at, wall: at, by }] });

export interface Blow {
	/** Whose step strikes it; null: the world's own, in whichever step moves it. */
	readonly by: string | null;
	readonly on: number;
	readonly said: Said;
}

/** `calm`, its buildings struck by each of `blows` on its tick. */
export function struck(blows: readonly Blow[]): RunRules {
	const ruins = calm.ruins!;
	let clock = -1;
	let tick = 0;
	return {
		...calm,
		ruins: {
			stand: (ruined, now) => ruins.stand(ruined, now),
			fallen: (id) => ruins.fallen(id),
			rumbles: () => ruins.rumbles(),
			open: (world, feet) => ruins.open(world, feet),
			softens: (feet, who) => ruins.softens(feet, who),
			beaconOn: (run) => ruins.beaconOn(run),
			step(was, step, r) {
				if (was.clock > clock) {
					clock = was.clock;
					tick++;
				}
				const mover = !was.others?.worldMoved;
				const now = blows.filter((b) => b.on === tick && (b.by ? b.by === was.you : mover));
				return ruins.step(was, Object.assign({ ...step }, ...now.map((b) => b.said)), r);
			}
		}
	};
}

/** Seconds it takes to come down once it is finished: to start, and until whoever was in it has landed. */
export const FALLS = RUIN.rumbleS + 0.5;
export const LANDS = RUIN.rumbleS + RUIN.sinkS + 1;

export interface Play {
	readonly seconds?: number;
	/** The world before each tick. */
	readonly between?: (world: World, tick: number) => World;
}

/** Everybody lost `seconds` after it is finished, `runs` stepped in that order. */
export function lost(
	runs: Readonly<Record<string, Run>>,
	blows: readonly Blow[],
	{ seconds = FALLS, between = (w) => w }: Play = {}
): string[] {
	const rules = struck(blows);
	const [first, ...rest] = Object.entries(runs);
	let world = rest.reduce(
		(w, [id, run]) => joinWorld(w, id, run),
		createWorld(first![1], first![0])
	);
	const inputs = Object.fromEntries(Object.keys(runs).map((id) => [id, hands()]));
	const gone = new Set<string>();
	// Once it has everybody there is no more to see.
	for (let t = 0; t < 6 + seconds * 60 && gone.size < rest.length + 1; t++) {
		world = stepWorld(between(world, t), inputs, rules).world;
		for (const [id, p] of Object.entries(world.players)) if (p.mia) gone.add(id);
	}
	expect(world.ruins!.buildings.hurt[BLOCK]!.fallAt, 'it came down').toBeDefined();
	return [...gone].sort();
}
/** The same, whoever of the two is stepped first. */
export const either = (ada: () => Run, ben: () => Run, blows: readonly Blow[], how?: Play) => [
	lost({ ada: ada(), ben: ben() }, blows, how),
	lost({ ben: ben(), ada: ada() }, blows, how)
];

export const under = () => standing(inside());
/** Over eight storeys up: further than a fall anyone lives through. */
export const upstairs = () => standing(inside(24.1));

/** `id` out of their Veritech and into the building, `up` metres over its floor, on tick 10. */
export const goesIn =
	(id: string, up = 0.1) =>
	(world: World, t: number): World => {
		if (t !== 10) return world;
		const { foot } = standing(inside(up));
		return withSeat(world, id, { ...seatOf(world, id), foot, footBefore: foot });
	};

/** Hurt enough that a slam (12) leaves it up, and a shell or the barrage after it does not. */
export const HURT = 20;

/** One alone, `up` metres over the floor as a blow of `kind` finishes it, is lost: thrown a foe into it before, or not. */
export function alone(kind: 'foe' | 'barrage', up: number, seconds: number): void {
	const how = { seconds, between: goesIn(SOLO, up) };
	const finish = { by: null, on: 14, said: BLOWS[kind] };
	const gone = (blows: readonly Blow[]) => lost({ [SOLO]: flown(HURT) }, blows, how);
	expect(gone([finish]), 'with no throw').toEqual([SOLO]);
	expect(gone([{ by: null, on: 3, said: thrownBy(SOLO) }, finish])).toEqual([SOLO]);
}
