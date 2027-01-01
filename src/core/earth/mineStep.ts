/**
 * The mines' part of `stepRun` (#2901; the rules are ./mines): the hold that
 * plants one, those that go off this step and whom they hurt, and what this
 * step's blasts and falls set going. `stepRun` calls these; the order is its own.
 */
import { applyHit, lyingWorld, occludersOf, type Run, type RunRules, type RunStep } from '../run';
import type { FallenBox } from '../worldStep';
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { drop, dropSpot, HAND, settled, type Hand } from '../hand/hand';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { bodyTarget, exposure, pilotTarget } from '../world/occlusion';
import {
	mineArmed,
	mineBlast,
	mineDamage,
	mineFeels,
	NO_MINES,
	plantMine,
	setGoing,
	type Mine,
	type Mines
} from './mines';
import { buried, SCOUT, scoutUp, type Scout } from './scout';

/** The mines as a run starts: none planted, and the town's own lying at `spots`. */
export function minesAtStart(spots: readonly Vec3[], hand: Hand) {
	return {
		mines: NO_MINES,
		hand: spots.reduce((h, at) => drop(h, { kind: 'mine' }, at, 0), hand)
	};
}

/** The plant's hold (core/hold `mine`): timed from the press, so nothing for core to keep. */
export const mineHoldNow = (): Hold => ({ action: 'mine', heldMs: 0 });

/**
 * The short hold that plants the mine in hand, as the beacon's (#1868,
 * beacon/step `beaconHold`): the Use pressed while one can be planted
 * (`offered`) arms it, and the hold from that press plants it. A tap plants nothing.
 */
export function mineHold(
	run: Run,
	offered: boolean,
	pressed: boolean,
	held: boolean,
	tapped: boolean
): { run: Run; plants: boolean } {
	const m = run.mines;
	if (!m) return { run, plants: false };
	const holding = offered && !tapped && (pressed || !!m.pressed);
	const plants = holding && stepHold(fromPress(mineHoldNow()), held, STEP_MS).done;
	const keep = holding && !plants;
	if (keep === !!m.pressed) return { run, plants };
	const { held: inHand, set, next } = m;
	return {
		run: { ...run, mines: { held: inHand, set, next, ...(keep ? { pressed: true } : {}) } },
		plants
	};
}

/** The mine in hand set down a step ahead of the crouching pilot, or at their feet with something in the way. */
export function setMine(step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const t = rules.mines?.tuning;
	const pilot = run.foot;
	if (!t || !run.mines?.held || !pilot) return step;
	const at = dropSpot(pilot, lyingWorld(run, rules), { ...HAND, ahead: t.ahead });
	return {
		...step,
		run: { ...run, mines: plantMine(run.mines, at, pilot.facing, run.clock) },
		mines: { ...step.mines, planted: true }
	};
}

/** The pilot is still down from setting one. */
export function settingMine(run: Run, rules: RunRules): boolean {
	const last = run.mines?.set.at(-1);
	return (
		!!last && !last.rode && !!rules.mines && run.clock - last.setAt < rules.mines.tuning.crouchMs
	);
}

/** A Scout's middle, and how far either way of it a blast has to reach. */
const middleOf = ({ position: p }: Scout): Vec3 => ({ ...p, y: p.y + SCOUT.size.y / 2 });
const scoutTarget = (s: Scout) => bodyTarget(middleOf(s), 1);
/** A Shock Trooper under the ground (#3425): right under a mine where its ridge runs, and no other way. */
const under = (m: Mine, { position: p, trooper }: Scout, t: { readonly under: number }) =>
	!!trooper?.ridge &&
	Math.hypot(p.x - m.at.x, p.z - m.at.z) <= t.under &&
	Math.abs(p.y - m.at.y) < 0.6;

const off = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

/**
 * The mines that arm or go off this step, once everybody has moved: set going a
 * moment ago, or armed with an Invid beside them. Each hurts the Invid and the
 * pilot it reaches, by the one damage path; the city takes `RunStep.mines`
 * after. Any mine that crosses `armMs` this tick without going off is reported
 * in `step.mines.armed` so its click lands as its light comes on (#3458).
 */
export function minesGo(
	step: RunStep,
	rules: RunRules,
	prevClock = step.run.clock - STEP_MS
): RunStep {
	const t = rules.mines?.tuning;
	const { mines, clock, scouts, death } = step.run;
	if (!t || !mines?.set.length || death.mia) return step;
	const occluders = occludersOf(rules);
	const share = (at: Vec3, target: Parameters<typeof exposure>[2]) =>
		occluders ? exposure(occluders, at, target) : 1;
	const up = (scouts ?? []).filter(scoutUp);
	const goes = (m: Mine) =>
		(m.goesAt !== undefined && m.goesAt <= clock) ||
		(mineArmed(m, clock, t) &&
			up.some((s) =>
				buried(s)
					? under(m, s, t)
					: mineFeels(m, s.position, t) && share(mineBlast(m, t), scoutTarget(s)) > 0
			));
	const gone = mines.set.filter(goes);
	const armed = mines.set
		.filter((m) => !gone.includes(m) && !mineArmed(m, prevClock, t) && mineArmed(m, clock, t))
		.map((m) => m.at);
	if (!gone.length) return armed.length ? { ...step, mines: { ...step.mines, armed } } : step;
	const blew = gone.map((m) => mineBlast(m, t));
	const left: Run = {
		...step.run,
		mines: { ...mines, set: mines.set.filter((m) => !gone.includes(m)) }
	};
	return {
		...blastsOf({ ...step, run: left }, blew, rules),
		mines: { ...step.mines, ...(armed.length ? { armed } : {}), blew }
	};
}

/** What blasts of a mine's strength at `ats` do to the Invid and the pilot, each with only what is solid for shelter: the mines', and the gas pumps' (#4019). */
export function blastsOf(step: RunStep, ats: readonly Vec3[], rules: RunRules): RunStep {
	const t = rules.mines?.tuning;
	if (!t) return step;
	const occluders = occludersOf(rules);
	const share = (at: Vec3, target: Parameters<typeof exposure>[2]) =>
		occluders ? exposure(occluders, at, target) : 1;
	const up = (step.run.scouts ?? []).filter(scoutUp);
	let { run } = step;
	for (const at of ats) {
		for (const s of up) {
			// The ground over a buried one is no shelter where its ridge is; deep under, it feels nothing.
			const damage = buried(s)
				? s.trooper?.ridge
					? mineDamage(off(at, s.position), t)
					: 0
				: mineDamage(off(at, middleOf(s)), t) * share(at, scoutTarget(s));
			if (damage > 0)
				run = applyHit(run, { victim: { kind: 'scout', id: s.id }, damage, source: at }, rules).run;
		}
		run = blastOnPilot(run, at, rules);
	}
	return blasted(step, run);
}

/** ...and to the pilot of `step` alone, the Invid having had theirs (#4345). */
export function blastsOnPilot(step: RunStep, ats: readonly Vec3[], rules: RunRules): RunStep {
	return blasted(
		step,
		ats.reduce((run, at) => blastOnPilot(run, at, rules), step.run)
	);
}

/** `run` with its pilot killed by a blast at `at`, if it is near enough, with nothing solid between. */
function blastOnPilot(run: Run, at: Vec3, rules: RunRules): Run {
	const t = rules.mines?.tuning;
	const soles = run.foot?.position;
	if (!t || !soles || run.death.mia) return run;
	const target = pilotTarget(soles);
	if (off(at, target.center) > t.pilot) return run;
	const occluders = occludersOf(rules);
	if (occluders && exposure(occluders, at, target) <= 0) return run;
	return applyHit(run, { victim: { kind: 'pilot' }, damage: 1, source: at }, rules).run;
}

/** `step` left as `run` by its blasts, the pilot's death told if that is what they did. */
function blasted(step: RunStep, run: Run): RunStep {
	const died = !step.run.death.mia && run.death.mia;
	return {
		...step,
		run,
		...(died ? { death: { hull: !!step.death?.hull, mia: true } } : {}),
		...(died && run.noMachine && !step.run.drive && !run.drive
			? { pilotDown: { blast: true } }
			: {})
	};
}

/**
 * What the whole step sets going, last of all: a mine near a blast (another
 * mine's, a car's, one of the armour's missiles') and one in or beside a house
 * that has begun to come down. And each rests on what is under it now, as a
 * dropped thing does (#1681).
 */
export function minesShaken(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.mines;
	const { run } = step;
	const was = run.mines;
	if (!kit || !was?.set.length || run.death.mia) return step;
	const t = kit.tuning;
	const blasts = [
		...(step.mines?.blew ?? []),
		// The Cyclone armour's missiles (#3318), those that burst on an Invid too.
		...(step.armour?.bursts ?? []).map((b) => b.at),
		...(step.carBlasts ?? []).map((b) => b.at),
		...(step.street?.blasts ?? []).map((b) => b.at)
	];
	const near = (m: Mine) => blasts.some((at) => off(at, m.at) <= t.chain);
	const falls = (step.ruins?.events ?? []).flatMap((e) =>
		e.kind === 'fall' ? (kit.house(e.building) ?? []) : []
	);
	const under = ({ at }: Mine) => falls.some((f) => within(f, at, t.fall));
	let mines: Mines = blasts.length ? setGoing(was, near, run.clock + t.chainMs) : was;
	if (falls.length) mines = setGoing(mines, under, run.clock + t.fallMs);
	const world = lyingWorld(run, rules);
	const still = lyingWorld(run, rules, false);
	const set = mines.set.map((m) => {
		const at = settled(m.at, world, HAND, still);
		return at === m.at ? m : { ...m, at };
	});
	if (set.some((m, k) => m !== mines.set[k])) mines = { ...mines, set };
	return mines === was ? step : { ...step, run: { ...run, mines } };
}

const within = (f: FallenBox, p: Vec3, by: number) =>
	p.x > f.x0 - by && p.x < f.x1 + by && p.z > f.z0 - by && p.z < f.z1 + by;
