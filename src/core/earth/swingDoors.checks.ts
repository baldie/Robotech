// What the swing doors' tests share (#3366): the town, a pilot sent through one
// of its doors the way a player holding W would go, and what every way through
// must keep to.
import { STEP_MS } from '../loop';
import { STAND_STILL } from '../onfoot/pilot';
import { placePilot } from '../onfoot/placePilot';
import { hands } from '../players/hands.checks';
import { stepRun, type Run, type RunRules, type RunStep } from '../run';
import { SKIN } from '../city/stairFrame';
import { begin, rules, rulesFor, sim } from './flowers.checks';
import { townDoors } from './swingDoorStep';
import { fromLeaf, SHUT, type TownDoor } from './swingDoors';

export { begin, rules, rulesFor };
export const doors: readonly TownDoor[] = townDoors(sim.layout);

/** Feet `out` m outside door `k` (inside, below 0) and `along` m off its middle. */
export function spotAt(k: number, out: number, along = 0) {
	const { a, b, out: o } = doors[k]!.door;
	const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
	const u = [(b[0] - a[0]) / wide, (b[1] - a[1]) / wide] as const;
	return {
		x: (a[0] + b[0]) / 2 + o[0] * out + u[0] * along,
		z: (a[1] + b[1]) / 2 + o[1] * out + u[1] * along
	};
}

/** A pilot stood at `from`, looking at `to`, nobody else about. */
export function stoodAt(
	k: number,
	from: { x: number; z: number },
	to: { x: number; z: number },
	r: RunRules = rules
): Run {
	const y = doors[k]!.door.y0;
	const run = placePilot(begin(r), r, { ...from, y }, Math.atan2(to.x - from.x, to.z - from.z));
	return { ...run, scouts: [] };
}

export const running = (sprint = false) =>
	hands({ foot: () => ({ ...STAND_STILL, forward: 1, sprint }) });
export const idle = hands();

export function play(run: Run, ticks: number, input = idle, r: RunRules = rules): RunStep[] {
	const steps: RunStep[] = [];
	for (let t = 0; t < ticks; t++) steps.push(stepRun(steps.at(-1)?.run ?? run, input, r));
	return steps;
}

export const leavesOf = (run: Run, k: number) =>
	run.swingDoors?.find((d) => d.at === k)?.leaves ?? ([SHUT, SHUT] as const);

/** How far the pilot's middle is from the nearer leaf of door `k` (m), as both stand. */
export function gapAt(run: Run, k: number): number {
	const { x, z } = run.foot!.position;
	const { door } = doors[k]!;
	const leaves = leavesOf(run, k);
	return Math.min(...([0, 1] as const).map((s) => fromLeaf(door, s, leaves[s].angle, x, z).off));
}

/** How far out of its wall the pilot is (m): negative, inside. */
export function outOf(run: Run, k: number): number {
	const { a, out } = doors[k]!.door;
	const { x, z } = run.foot!.position;
	return (x - a[0]) * out[0] + (z - a[1]) * out[1];
}

/**
 * As near as a leaf may come to the middle of somebody 0.3 m round (m): the
 * hinge is on the jamb, and whoever cuts the corner tightest squeezes past it.
 */
const BRUSH = 0.21;

/**
 * A run straight at door `k` from `out` m off its wall (inside, below 0), at
 * `slant` degrees off square, crossing its middle: what went wrong, if anything.
 */
export function throughDoor(k: number, out: number, slant: number, sprint: boolean): string[] {
	const bad: string[] = [];
	const turn = (slant * Math.PI) / 180;
	const mid = -SKIN / 2;
	const from = spotAt(k, out, (out - mid) * Math.tan(turn));
	const run = stoodAt(k, from, spotAt(k, mid));
	const far = (Math.abs(out) + 1.6) / Math.cos(turn);
	const ticks = Math.ceil((far / 5 / STEP_MS) * 1000) + 12;
	const what = `door ${k} from ${out} at ${slant}${sprint ? ' sprinting' : ''}`;
	const steps = play(run, ticks, running(sprint));
	const plain = play(run, ticks, running(sprint), { ...rules, swingDoors: null });
	const end = steps.at(-1)!.run;
	const { x, z } = end.foot!.position;
	const p = plain.at(-1)!.run.foot!.position;
	if (Math.hypot(x - p.x, z - p.z) > 1e-9) bad.push(`${what}: turned aside`);
	// What stands in the house may stop them short of it, door or no door.
	const over = steps.find((s) => Math.sign(outOf(s.run, k)) !== Math.sign(out))?.run.foot!.position;
	const middle = spotAt(k, 0);
	// ...or turn them out by a broken window beside it.
	const crossed = !!over && Math.hypot(over.x - middle.x, over.z - middle.z) < 1.2;
	if (crossed && !steps.some((s) => s.run.swingDoors)) bad.push(`${what}: through a shut door`);
	const worst = Math.min(...steps.map((s) => gapAt(s.run, k)));
	if (worst < BRUSH) bad.push(`${what}: ${worst.toFixed(3)} m from a leaf`);
	return bad;
}

/** The town's doors dealt into this many parts, for its doors grew with it (#3815): one at a time is a long test. */
export const PARTS = 8;
/** Every door of `part` of the town's, run at from `out` m off, square and at a slant, at a jog and a sprint: all that went wrong. */
export function throughEvery(out: number, part: number): string {
	const bad: string[] = [];
	for (let k = part; k < doors.length; k += PARTS)
		for (const slant of [0, 30, -30, 45, -45, 60, -60])
			for (const sprint of [false, true]) bad.push(...throughDoor(k, out, slant, sprint));
	return bad.join('\n');
}
