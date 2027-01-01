/**
 * Protoculture that comes to you (#3436) in `stepRun`: what flies to the pilot
 * or their tank, the droplets lying about, and the hold beside the Cyclone that
 * pours what they carry (the rules are ./pickups). `stepRun` calls these; the
 * order is its own.
 *
 * None of it is ever lost on the way: it is on the ground, in the air, on the
 * belt or in the tank, and what one has no room for goes back to the first.
 */
import { settled } from '../hand/hand';
import { holdMs, stepHold, type Hold } from '../hold/hold';
import { groundTop } from '../city/ground';
import { raycast, type Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import type { FootSurroundings } from '../onfoot/exit';
import {
	besideBike,
	lyingWorld,
	repairNow,
	windowed,
	type Run,
	type RunRules,
	type RunStep
} from '../run';
import { fallenBox } from '../worldStep';
import { ALPHA_FLIGHT } from './alphaFlight';
import { ALPHA_PILE } from './alphaPile';
import { CELLS, tankFull, withCells, type Cells } from './cells';
import { beadsOf, BELT, fits, PICKUP, spent, strewn, type Droplet, type Flying } from './pickups';

// ---- Filling the tank ----

/** Whether the pilot, beside the Cyclone, has something to pour in it and there is room. With a repair kit in hand beside a hurt Cyclone (#3435), repair goes first. */
export function fillNow(run: Run, rules: RunRules): boolean {
	const { cells, tank } = run;
	if (!cells || !tank || tankFull(tank)) return false;
	if (repairNow(run, rules) === 'repair') return false;
	return (cells.belt > 0 || !!cells.pod) && besideBike(run, rules);
}

/** The pour's hold (core/hold `fill`), round again for each canister, while there is one to do. */
export const fillHold = (run: Run, rules: RunRules): Hold | null =>
	fillNow(run, rules) ? { action: 'fill', heldMs: run.cells?.pourMs ?? 0 } : null;

/** What the Use did toward filling the tank this step. */
export interface Filling {
	readonly run: Run;
	/** The Use is the tank's to hold, so a press waits to see which it is. */
	readonly offered: boolean;
	/** It was let go early: a tap, for what else there is. */
	readonly taps: boolean;
	/** A canister began to go in, or was in. */
	readonly told: { readonly poured?: true; readonly filled?: true };
}

/** The Use at the tank, one step: held, it pours, the pod in hand first and then the belt, till the tank is full or they are out. */
export function holdFill(
	run: Run,
	rules: RunRules,
	use: {
		readonly used: boolean;
		readonly holding: boolean;
		readonly tapped: boolean;
		readonly up: boolean;
	},
	/** Something else has the Use (#3438). */
	taken = false
): Filling {
	const { cells, tank } = run;
	if (!cells || !tank) return { run, offered: false, taps: false, told: {} };
	const { used, holding, tapped, up } = use;
	// Down since it did something else: not till it is let go.
	const { deaf: was } = cells;
	const over = used || up || (was === 'held' && !holding);
	const deaf = !was || over ? undefined : holding ? 'held' : was;
	const offered = !taken && fillNow(run, rules);
	const taps = offered && tapped;
	if (!offered || !holding || deaf) {
		const still = cells.pourMs === undefined && was === deaf;
		const let_ = still ? run : { ...run, cells: withCells(cells, { pourMs: undefined, deaf }) };
		return { run: let_, offered, taps, told: {} };
	}
	const rate = (CELLS.cell * STEP_MS) / holdMs('fill');
	const pod = cells.pod ?? 0;
	const amount = Math.min(rate, pod || cells.belt, tank.max - tank.level);
	const fromPod = pod ? amount : 0;
	const belt = clean(cells.belt - (amount - fromPod));
	const left = clean(pod - fromPod);
	const { hold, done } = stepHold({ action: 'fill', heldMs: cells.pourMs ?? 0 }, true, STEP_MS);
	const level = tank.level + amount;
	const poured: Run = {
		...run,
		tank: { ...tank, level: tank.max - level < 1e-6 ? tank.max : level },
		cells: withCells(cells, {
			belt,
			// What came in canisters goes first.
			whole: Math.max(0, Math.min(belt, clean(cells.whole - (amount - fromPod)))),
			pod: left || undefined,
			pourMs: hold.heldMs,
			deaf
		})
	};
	// Refuelling never mends the Cyclone (#3435): only fills the tank; a repair kit mends it.
	const last = !fillNow(poured, rules);
	return {
		run: poured,
		offered,
		taps,
		told: {
			...(cells.pourMs === undefined || cells.pourMs === 0 ? { poured: true } : {}),
			...(done || last ? { filled: true } : {})
		}
	};
}

/** `ticks` with the dust of the sums off it. */
const clean = (ticks: number): number => (ticks < 1e-6 ? 0 : ticks);

// ---- What comes to the pilot ----

/** Where it flies to, from how far off, and whether it is a tank there. */
interface Taker {
	readonly to: Vec3;
	readonly feet: Vec3;
	readonly reach: number;
	readonly riding: boolean;
	/** How far over or under it that may lie (m). Absent: `PICKUP.level`. */
	readonly level?: number;
}

function takerOf(run: Run, rules: RunRules): Taker | null {
	const { drive: d, foot } = run;
	if (rules.alphaHangar?.flight.inAlpha(run) && !run.death.mia) {
		const { position: to } = run.craft;
		const { gathers: reach } = ALPHA_FLIGHT;
		return { to, feet: to, reach, riding: true, level: reach };
	}
	if (!foot || run.death.mia || run.tramRide || run.lift) return null;
	if (!d) {
		const { x, y, z } = foot.position;
		return { to: { x, y: y + 0.95, z }, feet: foot.position, reach: PICKUP.foot, riding: false };
	}
	if (!rules.drive?.tuning.classes[d.cls].bike || d.dead) return null;
	const { x, y, z } = d;
	return { to: { x, y: y + 0.7, z }, feet: { x, y, z }, reach: PICKUP.ride, riding: true };
}

/** Whether `b` has the point `p` inside it. */
function inside(b: Box, p: Vec3): boolean {
	const r = reachOf(b);
	return (
		Math.abs(p.x - b.center.x) < r.x &&
		Math.abs(p.z - b.center.z) < r.z &&
		Math.abs(p.y - b.center.y) < b.half.y
	);
}

/** Whether nothing of `world` stands between two points; what the first is in already (a pile come down on it) is no wall. */
function clearWay(world: FootSurroundings, from: Vec3, to: Vec3): boolean {
	const [dx, dy, dz] = [to.x - from.x, to.y - from.y, to.z - from.z];
	const far = Math.hypot(dx, dy, dz);
	if (far < 1e-3) return true;
	const boxes = world
		.near(
			(from.x + to.x) / 2,
			(from.z + to.z) / 2,
			far / 2 + 0.5,
			Math.min(from.y, to.y) - 0.1,
			Math.max(from.y, to.y) + 0.1
		)
		.filter((b) => !inside(b, from));
	return raycast(boxes, from, { x: dx / far, y: dy / far, z: dz / far }, far) === null;
}

/** Off the face it lies on (m): its own middle. */
const UP = 0.12;
const lifted = (p: Vec3): Vec3 => ({ x: p.x, y: p.y + UP, z: p.z });

/** The floor for a droplet at (x, z), as high as `y` or a step over; null where something stands there or it is another level. */
function floorAt(world: FootSurroundings, x: number, y: number, z: number): Vec3 | null {
	const top = { x, y: y + 0.5, z };
	const near = world.near(x, z, 1, y - 2, top.y + 0.5);
	if (near.some((b) => inside(b, top))) return null;
	const at = settled(top, { near: () => near });
	return Math.abs(at.y - y) < 0.5 - 1e-3 ? at : null;
}

/** What is straight under `at`, however far down. A world may hand out one list over and over, and `settled` reads two at once: each is a copy. */
const landed = (at: Vec3, world: FootSurroundings): Vec3 =>
	settled(at, { near: (...by) => [...world.near(...by)] });

/** `amounts` loose on the ground round `about`, on its own level and with nothing between. */
function strew(
	world: FootSurroundings,
	about: Vec3,
	amounts: readonly number[],
	clock: number,
	/** No nearer it than this (m). */
	clear = 0,
	/** Extra guard on where a droplet may land. */
	allow: (x: number, z: number) => boolean = () => true
): Droplet[] {
	const from = lifted(about);
	const open = (x: number, z: number) => {
		if (!allow(x, z)) return null;
		const at = floorAt(world, x, about.y, z);
		return at && clearWay(world, { ...from, y: from.y + 0.4 }, lifted(at)) ? at : null;
	};
	const spots = strewn(about, amounts.length, open, clear);
	return amounts.map((ticks, k) => ({ at: spots[k]!, from, ticks, downAt: clock }));
}

/** `ticks` there was no room for, loose round `feet` or on what is under them (#3546). */
function looseBy(world: FootSurroundings, feet: Vec3, ticks: number, clock: number): Droplet[] {
	const from = lifted(feet);
	return strew(world, landed(feet, world), beadsOf(ticks), clock).map((d) => ({ ...d, from }));
}

/** `run` with `ticks` it had no room for loose at the pilot's feet, or by the Cyclone they ride (#3966). */
export function spilled(run: Run, rules: RunRules, ticks: number): Run {
	const by = run.drive ?? run.foot?.position;
	if (!run.cells || !by || ticks < 1e-6) return run;
	const world = windowed(lyingWorld(run, rules, false), run, rules);
	const loose = looseBy(world, { x: by.x, y: by.y, z: by.z }, ticks, run.clock);
	return {
		...run,
		cells: withCells(run.cells, { droplets: [...(run.cells.droplets ?? []), ...loose] })
	};
}

/** Building whose lot (or fallen rubble pile) covers `(x, z)` within `pad` m, or -1. */
function buildingAt(x: number, z: number, rules: RunRules, pad = 0): number {
	const layout = rules.scouts?.world.layout;
	if (!layout) return -1;
	return layout.buildings.findIndex(({ lot }, id) => {
		const l = rules.ruins?.fallen(id) ? (fallenBox(layout, id) ?? lot) : lot;
		return x > l.x0 - pad && x < l.x1 + pad && z > l.z0 - pad && z < l.z1 + pad;
	});
}

/** Where what a dead Invid leaves comes down: under it, or past the side of the house it is on, in or under. */
function groundBy(at: Vec3, rules: RunRules): Vec3 | null {
	const layout = rules.scouts?.world.layout;
	if (!layout) return null;
	let { x, z } = at;
	const out = 0.9;
	// Twice over, for two houses side by side.
	for (let pass = 0; pass < 3; pass++) {
		const hit = buildingAt(x, z, rules, 0.3);
		if (hit < 0) break;
		const { lot } = layout.buildings[hit]!;
		const l = rules.ruins?.fallen(hit) ? (fallenBox(layout, hit) ?? lot) : lot;
		const sides = [
			[x - l.x0, () => (x = l.x0 - out)],
			[l.x1 - x, () => (x = l.x1 + out)],
			[z - l.z0, () => (z = l.z0 - out)],
			[l.z1 - z, () => (z = l.z1 + out)]
		] as const;
		sides.reduce((a, b) => (b[0] < a[0] ? b : a))[1]();
	}
	return { x, y: groundTop(layout, x, z), z };
}

/** What the Scouts that went down this step leave (#3436): always the same, whatever it was that killed them. */
function left(step: RunStep, rules: RunRules, world: () => FootSurroundings): Droplet[] {
	const each = Array.from({ length: PICKUP.scoutBeads }, () => PICKUP.scout / PICKUP.scoutBeads);
	const outside = (x: number, z: number) => buildingAt(x, z, rules) < 0;
	return (step.scouts?.down ?? []).flatMap((body) => {
		const about = groundBy(body, rules);
		if (!about) return [];
		// Out of the body itself, wherever that is.
		const from = { ...body, y: body.y + 0.8 };
		return strew(world(), about, each, step.run.clock, PICKUP.scoutOff, outside).map((d) => ({
			...d,
			from
		}));
	});
}

/**
 * The step's Protoculture, once everything has moved: what the Invid leave
 * comes down, what is near enough and fits leaves the ground, and what was on
 * its way arrives.
 */
export function gather(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const { cells, tank, hand, clock } = run;
	if (!cells || !tank || !hand) return step;
	// In the Alpha Fighter (#4473) it is its tank's.
	const jet = rules.alphaHangar?.flight;
	const alpha = jet?.tankOf(run);
	const store = alpha ?? tank;
	const taker = takerOf(run, rules);
	let seen: FootSurroundings | null = null;
	const world = () => (seen ??= windowed(lyingWorld(run, rules, false), run, rules));

	const had = cells.droplets ?? [];
	const lay = [...had.filter((d) => !spent(d, clock)), ...left(step, rules, world)];
	const cans = hand.dropped;
	let dropped = cans;
	let next = hand.next;
	let level = store.level;
	let { belt, whole } = cells;
	const riding = !!taker?.riding;
	// A canister the Alpha comes near goes home on the belt (#4368), unless its tank is low.
	const room = (can: boolean) =>
		(riding ? store.max - level : 0) + (!riding || (alpha && can) ? BELT - belt : 0);
	const got = { cans: 0, beads: 0 };

	// What is on its way.
	const flying: Flying[] = [];
	for (const f of cells.flying ?? []) {
		const k = Math.min(1, (clock - f.since) / PICKUP.flyMs);
		const way = k * k;
		const along = (a: 'x' | 'y' | 'z') => f.from[a] + ((taker?.to[a] ?? f.at[a]) - f.from[a]) * way;
		const at = { x: along('x'), y: along('y'), z: along('z') };
		if (!taker || !clearWay(world(), f.at, at)) {
			// Something has come between: it falls where it had got to.
			const down = landed(f.at, world());
			if (f.downAt !== undefined)
				lay.push({ at: down, from: f.at, ticks: f.ticks, downAt: f.downAt });
			else {
				const item = { kind: 'cell' } as const;
				dropped = [...dropped, { id: next++, item, at: down, yaw: 0, downAt: clock }];
			}
			continue;
		}
		if (k < 1) {
			flying.push({ ...f, before: f.at, at });
			continue;
		}
		const can = f.downAt === undefined;
		const taken = Math.min(f.ticks, Math.max(0, room(can)));
		const home = alpha && can && level >= ALPHA_PILE.low;
		const fills = riding ? Math.min(home ? taken - (BELT - belt) : taken, store.max - level) : 0;
		const kept = taken - Math.max(0, fills);
		level += taken - kept;
		belt += kept;
		if (can) whole += kept;
		if (can) got.cans++;
		else got.beads++;
		// The rest of one that only part fitted is loose at their feet.
		const rest = f.ticks - taken;
		if (rest > 1e-6) {
			lay.push(...looseBy(world(), taker.feet, rest, clock));
		}
	}

	// What comes to them now, with the room there is once all that has arrived.
	let coming = flying.reduce((n, f) => n + f.ticks, 0);
	const comes = (at: Vec3, ticks: number, can: boolean): boolean => {
		if (!taker || !fits(ticks, can, room(can) - coming)) return false;
		const { feet, reach, to } = taker;
		if (Math.abs(at.y - feet.y) > (taker.level ?? PICKUP.level)) return false;
		if (Math.hypot(at.x - feet.x, at.z - feet.z) > reach) return false;
		if (!clearWay(world(), lifted(at), to)) return false;
		coming += ticks;
		return true;
	};
	const leaves = (at: Vec3, ticks: number, downAt?: number) => {
		const from = lifted(at);
		const since = { ticks, since: clock, ...(downAt === undefined ? {} : { downAt }) };
		flying.push({ from, at: from, before: from, ...since });
	};
	const lying = lay.filter((d) => {
		if (clock - d.downAt < PICKUP.popMs || !comes(d.at, d.ticks, false)) return true;
		leaves(d.at, d.ticks, d.downAt);
		return false;
	});
	const stays = dropped.filter(({ item, at }) => {
		if (item.kind !== 'cell' || item.pod || !comes(at, CELLS.cell, true)) return true;
		leaves(at, CELLS.cell);
		return false;
	});

	const same = had.length === lying.length && had.every((d, k) => d === lying[k]);
	if (same && !flying.length && !cells.flying?.length && stays.length === cans.length) return step;
	const now: Cells = withCells(cells, {
		belt,
		whole,
		droplets: lying.length ? lying : undefined,
		flying: flying.length ? flying : undefined
	});
	const out: Run = {
		...run,
		cells: now,
		...(alpha || level === tank.level ? {} : { tank: { ...tank, level } }),
		...(stays.length === cans.length && dropped === cans
			? {}
			: { hand: { ...hand, dropped: stays, next } })
	};
	const told = {
		...(got.cans || got.beads ? { gathered: got } : {}),
		...(stays.length < dropped.length ? { lifted: true as const } : {})
	};
	const says = told.gathered || told.lifted ? { cells: { ...step.cells, ...told } } : {};
	return {
		...step,
		run: alpha && level !== alpha.level ? jet!.withTank(out, level) : caught(out),
		...says
	};
}

/** Run dry and still rolling, the engine catches once there is enough in the tank for it to be worth it. */
export function caught(run: Run): Run {
	const { drive: d, tank } = run;
	if (!d?.dry || !tank || tank.level < PICKUP.catches) return run;
	const { dry, ...drive } = d;
	void dry;
	return { ...run, drive };
}
