/**
 * What a script does to the colony (#4053), and when. Each is a thing the town already
 * has, put where it goes off by itself: nobody throws, tears or plants it, and from then on the
 * game's own step does all the rest.
 *
 * | Kind | What happens | What a Scout has to go by today |
 * |---|---|---|
 * | `cell` | A Protoculture cell drops a metre and cracks | It feels the open cell, `FEEL.engine` m off, while it calls |
 * | `flower` | A Flower of Life tears | It feels the plant from anywhere in town |
 * | `blast` | A mine goes off, out of harm's way of them all | Nothing: Scouts are deaf, and no eye is on it. Birds go up. A control until #4057 and #4058 |
 */
import type { Spot } from '../../../../src/core/earth/openGround';
import { callsFor } from '../../../../src/core/earth/decoy';
import { FLOWERS } from '../../../../src/core/earth/flowers';
import { MINE } from '../../../../src/core/earth/mines';
import { scoutUp } from '../../../../src/core/earth/scout';
import type { Vec3 } from '../../../../src/core/math';
import type { Run, RunRules } from '../../../../src/core/run';

export type Kind = 'cell' | 'flower' | 'blast';
export interface Disturbance {
	readonly kind: Kind;
	/** Seconds in. */
	readonly at: number;
}

/** The scripts by name. In each, everything has time to settle before the next thing, and before the end. */
export const SCRIPTS = {
	quiet: [],
	cell: [{ kind: 'cell', at: 90 }],
	flower: [{ kind: 'flower', at: 90 }],
	blast: [{ kind: 'blast', at: 90 }],
	mixed: [
		{ kind: 'blast', at: 20 },
		{ kind: 'cell', at: 45 },
		{ kind: 'flower', at: 140 }
	]
} as const satisfies Readonly<Record<string, readonly Disturbance[]>>;
export type ScriptName = keyof typeof SCRIPTS;

/** One that was done. */
export interface Done extends Disturbance {
	readonly where: Vec3;
	/** Metres to the nearest and the furthest Scout then. */
	readonly near: number;
	readonly far: number;
	/** How long it calls for, ms. */
	readonly lastsMs: number;
	/** Nowhere was as far from them as wanted, and it went to the furthest there was. */
	readonly fallback: boolean;
}

/** No nearer any Scout than this (m): nobody is hurt or trodden on, and it is somewhere to go. */
export const LEAST = 25;
/** ...nor any house, car or plant by this (m), so a blast is one blast. */
const CLEAR = 6;

const apart = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.z - b.z);

/** Of `spots`, the one nearest a Scout that is still `LEAST` from them all. */
function pick(spots: readonly Spot[], run: Run) {
	const up = (run.scouts ?? []).filter(scoutUp).map((s) => s.position);
	const near = (p: Spot) => Math.min(...up.map((s) => apart(s, p)));
	const by = spots.map((p, k) => ({ p, k, near: near(p) })).sort((a, b) => a.near - b.near);
	const good = by.find((o) => o.near >= LEAST);
	const took = good ?? by.at(-1);
	if (!took) throw new Error('This town has nowhere for it');
	return {
		k: took.k,
		p: took.p,
		where: {
			near: Math.round(took.near * 10) / 10,
			far: Math.round(Math.max(...up.map((s) => apart(s, took.p))) * 10) / 10,
			fallback: !good
		}
	};
}

/** The open ground of the town its Scouts know, clear of all that a blast could set off. */
function openSpots(run: Run, rules: RunRules): readonly Spot[] {
	const { places, layout } = rules.scouts!.world;
	const cars = [...(run.cars ?? []), ...(rules.drive?.cars ?? [])];
	return places.rounds.filter(
		(p) =>
			p.plant === undefined &&
			cars.every((c) => apart(c, p) > CLEAR) &&
			(rules.flowers?.at ?? []).every((f) => apart(f, p) > CLEAR) &&
			layout.buildings.every(({ lot: r }) => {
				const dx = Math.max(r.x0 - p.x, 0, p.x - r.x1);
				const dz = Math.max(r.z0 - p.z, 0, p.z - r.z1);
				return Math.hypot(dx, dz) > CLEAR;
			})
	);
}

/** `run` with `d` done to it, just before a step. */
export function disturb(run: Run, rules: RunRules, d: Disturbance) {
	const { clock } = run;
	const did = (where: Vec3, lastsMs: number, how: ReturnType<typeof pick>['where']): Done => ({
		...d,
		...{ where, lastsMs },
		...how
	});
	if (d.kind === 'flower') {
		const plants = rules.flowers?.at ?? [];
		const { k, where } = pick(plants, run);
		const { x, z } = plants[k]!;
		if (!run.flowers) throw new Error('No Flowers of Life in this run');
		const torn = run.flowers.torn.map((was, i) => (i === k ? clock : was));
		return { run: { ...run, flowers: { torn } }, did: did({ x, y: 0, z }, FLOWERS.callMs, where) };
	}
	const { p, where } = pick(openSpots(run, rules), run);
	const at = { x: p.x, y: 0, z: p.z };
	if (d.kind === 'blast') {
		if (!run.mines) throw new Error('No mines in this run');
		const { set } = run.mines;
		const id = Math.max(-1, ...set.map((m) => m.id)) + 1;
		const mine = { id, at, yaw: 0, setAt: clock - MINE.armMs, goesAt: clock };
		return {
			run: { ...run, mines: { ...run.mines, set: [...set, mine] } },
			did: did(at, 0, where)
		};
	}
	if (!run.cells) throw new Error('No cells in this run');
	const thrown = run.cells.thrown ?? [];
	const over = { ...at, y: 1 };
	const cell = {
		...{ id: (thrown.at(-1)?.id ?? -1) + 1, at: over, before: over, yaw: 0 },
		...{ v: { x: 0, y: -1, z: 0 }, thrownAt: clock }
	};
	return {
		run: { ...run, cells: { ...run.cells, thrown: [...thrown, cell] } },
		did: did(at, callsFor(cell), where)
	};
}
