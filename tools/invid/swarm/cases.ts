/**
 * What the swarm runner (./runner) plays (#3501): a case is plain data, and holds
 * everything that decides a run but the build. `caseOf` lays out the two baseline
 * scenarios on a town's own ground; a case written by hand is as good.
 */
import { seeded } from '../../../src/core/breach/random';
import type { Rect } from '../../../src/core/city/layout';
import { reachOf } from '../../../src/core/collision/reach';
import { BUNCH_MOST } from '../../../src/core/earth/bunchPose';
import { EDGE_WIDE, openGroundOf, STANDS, type Spot } from '../../../src/core/earth/openGround';
import { SCOUT, type ScoutWorld } from '../../../src/core/earth/scout';
import { SOLDIER, soldierGround } from '../../../src/core/earth/soldier';
import { readInstincts, type InstinctTable } from '../../../src/core/earth/instincts';
import { MINDS, type Mind } from '../../../src/core/earth/swarm';
import { clearLine } from '../../../src/core/guide/alert';
import { STEP_MS } from '../../../src/core/loop';
import type { FootIntent } from '../../../src/core/onfoot';
import { isGone } from '../../../src/core/world/world';
import { ARM_NAMES, isArm, type ColonyArm } from './colony.arms';

export type Role = 'scout' | 'soldier' | 'royalCommand';

/** Where one stands as the run begins, and which way it faces (radians, 0 is +z). Its id is its place in the list, from 1. */
export interface Pose extends Spot {
	readonly role: Role;
	readonly heading: number;
}

/** A scheduled leader kill in the harness (#3509), applied via `applyHit` before `stepRun` on `tick`. */
export interface ScheduledKill {
	readonly id: number;
	readonly tick: number;
}

/** Buttons the script may press: each is down for its beat's first tick alone. */
export const PRESSES = ['shoot', 'missile', 'transform', 'exit', 'drop'] as const;
export type Press = (typeof PRESSES)[number];

/** What the player's hands do from tick `from` for `ticks`. By the clock alone: a script never reads the run. */
export interface Beat {
	readonly from: number;
	readonly ticks: number;
	readonly foot?: Partial<FootIntent>;
	readonly press?: readonly Press[];
	/** The trigger held. */
	readonly fire?: true;
	/** The Use held: what throws a cell (#3504). Press `exit` the tick before. */
	readonly hold?: true;
}

export interface SwarmCase {
	readonly id: string;
	readonly scenario: string;
	/** `?cityseed`, and any more of the page's own words for the town (`&saddlegun=off`). */
	readonly town: number;
	readonly words: string;
	/** The run's random stream: what the town's cells and mines are drawn from. */
	readonly rng: number;
	/** Whose mind the Scouts have (#3507, core/earth/swarm). `shipped` is the control, and stays here whatever else joins it. */
	readonly mind: Mind;
	/** The weights of `A` and `B`. Absent: the hand-made reference. */
	readonly table?: InstinctTable;
	/** The Soldiers' words reach nobody, whatever the mind. */
	readonly orders?: 'muted';
	/** The colony (#4065, ./colony.arms): the whole of whose mind they have, so `mind` is `B` and there is no table or `orders`. Absent: none of it. */
	readonly colony?: ColonyArm;
	/** Whether a claw kills the player and so ends the run (`?death=`). */
	readonly death: boolean;
	/** How many of each, checked against `invid`: a list cut short is no case. */
	readonly scouts: number;
	readonly soldiers: number;
	/** Optional Royal Command Battloids (#3432, #3509), for higher-rank precedence fixtures. */
	readonly royals?: number;
	/** Optional scheduled harness kills (#3509), for matched commander-loss comparisons. */
	readonly kills?: readonly ScheduledKill[];
	/** The run is over after this many 60 Hz ticks, whatever has happened. */
	readonly horizon: number;
	/** Where the player starts: on foot, or on the Cyclone, its tank full, under way at `ride` m/s. */
	readonly player: Spot & {
		readonly yaw: number;
		readonly ride?: number;
		/** Canisters on their belt (#3504). */
		readonly cells?: number;
	};
	/** The control's twin of a stimulus (#3504, ./scenarios): a thrown cell that never calls, or a shot felt by all. */
	readonly cue?: 'sealed' | 'common';
	readonly invid: readonly Pose[];
	readonly script: readonly Beat[];
	/**
	 * A way that shuts (#3513): from this tick (0 the first) `rect` stands on the ground of
	 * every Invid, whatever its mind. Nothing in the game shuts one. They see past it, and fly over it.
	 */
	readonly shuts?: { readonly rect: Rect; readonly tick: number };
}

/** The longest a run may be asked to last: ten minutes. */
const LONGEST = 36_000;
export const SIZES = [1, 3, 5, 10, 16, 20, 50] as const;
/** More than the game ever has at once: offline alone, and says nothing of what it plays or draws like. */
export const isStress = (c: Pick<SwarmCase, 'scouts' | 'soldiers' | 'royals'>) =>
	c.scouts + c.soldiers + (c.royals ?? 0) > BUNCH_MOST;

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);
const at = (p: Spot) => `(${p.x}, ${p.z})`;

/** What is wrong with `c` as data. */
export function faultsOf(c: SwarmCase): string[] {
	const out: string[] = [];
	const count = (role: Role) => c.invid.filter((p) => p.role === role).length;
	for (const [role, asked] of [
		['scout', c.scouts],
		['soldier', c.soldiers],
		['royalCommand', c.royals ?? 0]
	] as const)
		if (count(role) !== asked) out.push(`${asked} ${role}s asked for, ${count(role)} placed`);
	if (!c.invid.length) out.push('nobody to run');
	if (!MINDS.includes(c.mind)) out.push(`no mind called ${String(c.mind)}`);
	if (c.orders !== undefined && c.orders !== 'muted')
		out.push(`orders are muted or left out, not ${String(c.orders)}`);
	if (c.colony !== undefined && !isArm(c.colony))
		out.push(`no colony called ${String(c.colony)}: ${ARM_NAMES.join(', ')}`);
	// An arm is the whole of whose mind they have: beside another, the record would name neither.
	else if (c.colony && (c.mind !== 'B' || c.orders || c.table !== undefined))
		out.push(`colony ${c.colony} has its own mind, table and orders`);
	// A bad table is the shipped Scout in the game. Here it is no case: it would be put down as what it is not.
	if (c.table !== undefined) {
		const read = readInstincts(c.table);
		if (c.mind === 'shipped') out.push('the shipped mind has no table');
		else if (!read.ok) out.push(`its table: ${read.why}`);
	}
	if (!(Number.isInteger(c.horizon) && c.horizon > 0 && c.horizon <= LONGEST))
		out.push(`a horizon of ${c.horizon} ticks: a whole number up to ${LONGEST}`);
	const seeds = [c.town, c.rng];
	if (!seeds.every((n) => Number.isSafeInteger(n) && n >= 0)) out.push('a seed is no whole number');
	const { x, z, yaw, ride = 0, cells = 0 } = c.player;
	if (c.cue !== undefined && !['sealed', 'common'].includes(c.cue))
		out.push(`no cue called ${String(c.cue)}`);
	if (
		![x, z, yaw, ride, cells, ...c.invid.flatMap((p) => [p.x, p.z, p.heading])].every(
			Number.isFinite
		)
	)
		out.push('a pose is not a number');
	for (const b of c.script) {
		if (![b.from, b.ticks].every((n) => Number.isInteger(n) && n >= 0))
			out.push('a beat is not on whole ticks');
		for (const p of b.press ?? []) if (!PRESSES.includes(p)) out.push(`no button called ${p}`);
	}
	for (const k of c.kills ?? []) {
		if (!(Number.isInteger(k.id) && k.id >= 1 && k.id <= c.invid.length))
			out.push(`kill id ${k.id} is not in the roster`);
		if (!(Number.isInteger(k.tick) && k.tick >= 0 && k.tick < c.horizon))
			out.push(`kill tick ${k.tick} is outside the horizon`);
	}
	if (c.shuts) {
		const { rect, tick } = c.shuts;
		if (!(Number.isInteger(tick) && tick >= 0 && tick < c.horizon))
			out.push(`it shuts on tick ${tick}, outside the horizon`);
		if (!(rect.x1 > rect.x0 && rect.z1 > rect.z0)) out.push('what shuts has no size');
	}
	return out;
}

/** What is wrong with where `c` puts them, in `world`: each on ground it can stand on, no two in one place. */
export function misplaced(c: SwarmCase, world: ScoutWorld): string[] {
	const out: string[] = [];
	c.invid.forEach((p, k) => {
		const off = apart(groundFor(p.role, world).free(p), p);
		if (off > 1e-6) out.push(`${p.role} ${k + 1} cannot stand at ${at(p)}`);
		c.invid.slice(k + 1).forEach((o, i) => {
			if (apart(o, p) < SCOUT.apart.least)
				out.push(`${k + 1} and ${k + 2 + i} are ${apart(o, p).toFixed(2)} m apart at ${at(p)}`);
		});
	});
	return out;
}
const groundFor = (role: Role, { layout, world }: ScoutWorld) =>
	role === 'soldier' ? soldierGround(layout, world) : openGroundOf(layout, world);

// ---- The baseline scenarios ----

export const SCENARIOS = {
	/** The player stands in the main street, in sight of all of them. */
	stand: { near: 25, far: 68, behind: false, lane: 2, speed: null, script: [] },
	/** They ride off down it from in front of all of them, flat out for 5 s, and then roll. */
	ride: {
		near: 30,
		far: 118,
		behind: true,
		lane: 260,
		speed: 25,
		script: [{ from: 0, ticks: 300, foot: { gas: true } }]
	}
} as const satisfies Record<string, Scenario>;
export type ScenarioName = keyof typeof SCENARIOS;
interface Scenario {
	/** They start this far from the player (m), in plain view... */
	readonly near: number;
	readonly far: number;
	/** ...and all behind them, or anywhere round them. */
	readonly behind: boolean;
	/** Metres of the street that have to be clear ahead of the player. */
	readonly lane: number;
	readonly speed: number | null;
	readonly script: readonly Beat[];
}

export interface Wanted {
	readonly scenario: ScenarioName;
	readonly town: number;
	readonly rng: number;
	readonly scouts: number;
	readonly soldiers?: number;
	readonly seconds?: number;
	readonly death?: boolean;
	readonly words?: string;
	readonly mind?: Mind;
	readonly table?: InstinctTable;
	readonly orders?: 'muted';
	readonly colony?: ColonyArm;
}

/** Between starts (m): more than what keeps two of them apart, so none is shoved on the first tick. */
const ROOM = 5;
/** Half as wide as the way a player needs (m), and what they roll over without a jolt. */
const LANE = { half: 1.2, kerb: 0.2 } as const;

/** Whether nothing stands in the player's way from `p` along x for `long` m, `way` 1 or -1. */
function laneClear({ world }: ScoutWorld, p: Spot, way: number, long: number): boolean {
	const [x0, x1] = way > 0 ? [p.x - 2, p.x + long] : [p.x - long, p.x + 2];
	return world.boxes.every((e) => {
		if (!(e.layers & STANDS) || isGone(world, e)) return true;
		const { x, y, z } = e.box.center;
		const r = reachOf(e.box);
		if (r.x > EDGE_WIDE || r.z > EDGE_WIDE) return true;
		if (y + r.y < LANE.kerb || y - r.y > 2.5) return true;
		return x + r.x < x0 || x - r.x > x1 || Math.abs(z - p.z) > LANE.half + r.z;
	});
}

const cm = (v: number) => Math.round(v * 100) / 100;
const facing = (a: Spot, b: Spot) => cm(Math.atan2(b.x - a.x, b.z - a.z));

/** `list` in an order of `rnd`'s. */
function shuffled<T>(list: readonly T[], rnd: () => number): T[] {
	const out = [...list];
	for (let k = out.length - 1; k > 0; k--) {
		const j = Math.floor(rnd() * (k + 1));
		[out[k], out[j]] = [out[j]!, out[k]!];
	}
	return out;
}

/**
 * `wanted` in its own town, whose Scouts' world is `world`: the same case for the
 * same words. Throws if the town has no such street, or not that many places to
 * start: never fewer Invid than were asked for.
 */
export function caseOf(wanted: Wanted, world: ScoutWorld): SwarmCase {
	const { scenario, town, rng, scouts, soldiers = 0, seconds = 90 } = wanted;
	const { death = false, words = '', mind = 'shipped', table, orders, colony } = wanted;
	const s: Scenario = SCENARIOS[scenario];
	const total = scouts + soldiers;
	const arm = `${mind === 'shipped' ? '' : `/${mind}`}${table ? `:${table.id}` : ''}${orders ? '/muted' : ''}${colony ? `/${colony}` : ''}`;
	const id = `${scenario}/t${town}${words}/r${rng}/n${scouts}l${soldiers}${death ? '/death' : ''}/${seconds}s${arm}`;
	const [street] = world.layout.streets
		.filter((o) => o.axis === 'x')
		.sort((a, b) => Math.abs(a.at) - Math.abs(b.at));
	if (!street) throw new Error(`${id}: town ${town} has no main street`);

	// Where the player starts does not depend on how many come: by the town and the stream alone.
	const rnd = seeded(rng);
	const spots: { x: number; z: number; way: number }[] = [];
	for (let x = street.from + 20; x <= street.to - 20; x += 5)
		for (const way of [1, -1]) spots.push({ x, z: street.at, way });
	let most = 0;
	let any = false;
	for (const p of shuffled(spots, rnd)) {
		if (!laneClear(world, p, p.way, s.lane)) continue;
		any = true;
		const poses = around(p, s, world, total, rnd);
		most = Math.max(most, poses.length);
		if (poses.length < total) continue;
		return {
			...{ id, scenario, town, words, rng, mind, death, scouts, soldiers },
			...(table ? { table } : {}),
			...(orders ? { orders } : {}),
			...(colony ? { colony } : {}),
			horizon: Math.round((seconds * 1000) / STEP_MS),
			player: {
				...{ x: p.x, z: p.z, yaw: cm((p.way * Math.PI) / 2) },
				...(s.speed === null ? {} : { ride: s.speed })
			},
			// The Soldiers last, as the game's own stages have them, and the furthest off: behind their crowd.
			invid: [...poses]
				.sort((a, b) => apart(a, p) - apart(b, p))
				.map((o, k) => ({ role: k < scouts ? 'scout' : 'soldier', ...o, heading: facing(o, p) })),
			script: s.script
		};
	}
	throw new Error(
		any
			? `${id}: ${total} Invid asked for, and room for ${most} at most in sight of the player`
			: `${id}: no ${s.lane} m of the main street are clear`
	);
}

/** Up to `total` places round `p` to start at. */
function around(
	p: Spot & { readonly way: number },
	s: Scenario,
	w: ScoutWorld,
	total: number,
	rnd: () => number
): Spot[] {
	const [scouts, soldiers] = [groundFor('scout', w), groundFor('soldier', w)];
	const grid: Spot[] = [];
	const n = Math.ceil(s.far / ROOM);
	for (let i = -n; i <= n; i++)
		for (let j = -n; j <= n; j++) {
			const o = { x: cm(p.x + i * ROOM), z: cm(p.z + j * ROOM) };
			const off = apart(o, p);
			if (off < s.near || off > s.far) continue;
			if (s.behind && (o.x - p.x) * p.way > -s.near / 2) continue;
			grid.push(o);
		}
	const out: Spot[] = [];
	for (const o of shuffled(grid, rnd)) {
		if (out.length === total) break;
		// Fit for either kind, so that whoever it turns out to be can stand there.
		if (apart(scouts.free(o), o) > 1e-6 || apart(soldiers.free(o), o) > 1e-6) continue;
		const eye = (q: Spot, up: number) => ({ x: q.x, y: scouts.height(q.x, q.z) + up, z: q.z });
		if (!clearLine(w.sight, eye(o, Math.min(SCOUT.eye, SOLDIER.eye)), eye(p, 1.2))) continue;
		out.push(o);
	}
	return out;
}
