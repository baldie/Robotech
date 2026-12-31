/**
 * Blasts that somebody can see (#4065, ./colony.mode.md): ./v2/disturb puts one well away from
 * them all, and in a town of houses hardly any of those is in anybody's sight. These are a mine
 * going off by itself on open ground before one Scout, each in its turn. Nothing here needs Node,
 * so the page's pose viewer (src/render/invidPoses/colonyReplay) shows the very same.
 */
import { MINE } from '../../../src/core/earth/mines';
import { openGroundOf, type Spot } from '../../../src/core/earth/openGround';
import { SCOUT, scoutUp, type Scout } from '../../../src/core/earth/scout';
import { clearLine } from '../../../src/core/guide/alert';
import { STEP_MS } from '../../../src/core/loop';
import type { Run, RunRules } from '../../../src/core/run';
import { LEAST } from './v2/disturb';

/** Seconds in: each has a minute to be got over, and the last one half as long again. */
export const SEEN_AT = [20, 80, 140, 200] as const;

/** Metres ahead of it, and radians to either side: the first there is. */
const FAR = [28, 32, 36, 40, 46, 52];
const ROUND = [0, 0.25, -0.25, 0.5, -0.5];

/** Open ground in plain view of `s`, out of harm's way of `all`; null where it looks at a wall. */
function before(s: Scout, all: readonly Scout[], rules: RunRules): Spot | null {
	const { world } = rules.scouts!;
	const ground = openGroundOf(world.layout, world.world, rules.ruins?.fallen);
	const { x, y, z } = s.position;
	for (const far of FAR)
		for (const by of ROUND) {
			const way = s.heading + by;
			const p = { x: x + Math.sin(way) * far, z: z + Math.cos(way) * far };
			const free = ground.free(p);
			if (Math.hypot(free.x - p.x, free.z - p.z) > 1e-6) continue;
			const near = (o: Scout) => Math.hypot(o.position.x - p.x, o.position.z - p.z);
			if (all.some((o) => near(o) < LEAST)) continue;
			const eye = { x, y: y + SCOUT.eye, z };
			if (clearLine(world.sight, eye, { ...p, y: 1.5 })) return p;
		}
	return null;
}

/** `run` with a mine at `at` that goes off in its next step. */
export function mineAt(run: Run, at: Spot): Run {
	const { clock, mines } = run;
	if (!mines) throw new Error('No mines in this run');
	const id = Math.max(-1, ...mines.set.map((m) => m.id)) + 1;
	const spot = { x: at.x, y: 0, z: at.z };
	const mine = { id, at: spot, yaw: 0, setAt: clock - MINE.armMs, goesAt: clock };
	return { ...run, mines: { ...mines, set: [...mines.set, mine] } };
}

/** `run` with a mine about to go off in sight of the first of them that can see one, from the `turn`th on; and which. */
export function blastSeen(
	run: Run,
	rules: RunRules,
	turn: number
): { readonly run: Run; readonly by: number; readonly at: Spot } | null {
	const up = (run.scouts ?? []).filter((s) => scoutUp(s) && !s.kind && !s.flight);
	for (let k = 0; k < up.length; k++) {
		const s = up[(turn + k) % up.length]!;
		const at = before(s, up, rules);
		if (at) return { run: mineAt(run, at), by: s.id, at };
	}
	return null;
}

/** What the script does just before tick `t`, from 0; null for nothing. */
export function seenAt(run: Run, rules: RunRules, t: number) {
	const turn = SEEN_AT.findIndex((s) => Math.round((s * 1000) / STEP_MS) === t);
	return turn < 0 ? null : blastSeen(run, rules, turn);
}
