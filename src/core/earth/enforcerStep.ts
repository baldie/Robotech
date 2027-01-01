/**
 * The Enforcer (#3426, ./enforcer) in the run: what its beam meets for as long as it is on.
 * `core/run` steps it among the Scouts.
 *
 * It ends at the first solid thing in its way, found afresh each step (`stopped`, #4293). It
 * hurts whoever is in it short of that, its quarry and its own side alike, and the house it
 * ends on, which it can bring down (./houseHarm `FELLS`). It shakes the ground where it
 * ends, and with every step it takes (./tremors). Killed, its body hits
 * the ground once (#4167), which is told as its `crash` and felt.
 */
import { footprintOf } from '../city/ruin';
import { length, scale, sub, type Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { applyHit, streetWorld, type Run, type RunRules } from '../run';
import type { AirTarget, InvidBlow } from './airHunt';
import { AIR } from './airTuning';
import { ENFORCER, muzzleOf, stepEnforcer, type EnforcerMind, type EnforcerStep } from './enforcer';
import { ENFORCER_FALL, outOf, type Fell } from './enforcerBody';
import { inBeam, spared, type BeamLine } from './enforcerBeam';
import type { Pulse } from './feel';
import type { Shelter } from './flowers';
import { beamHarm, beside, type InvidHit } from './houseHarm';
import { buried, scoutUp, type Scout, type ScoutQuarry, type ScoutWorld } from './scout';
import type { Tremor } from './tremors';

/** What an Enforcer did this step, for what is seen and heard of it. */
export interface HeavyStep {
	/** A foot came down here. */
	readonly steps?: readonly Vec3[];
	/** A round came on in each of its guns, the first, second or third. */
	readonly lit?: { readonly at: Vec3; readonly n: 1 | 2 | 3 };
	/** Its beam, this step; and whether it has just come on. */
	readonly beam?: BeamLine;
	readonly begins?: true;
	/** Whose beam it is, by id. */
	readonly by?: number;
	/** The body of one that was killed hit the ground, its middle here (#4167): once a fall. */
	readonly crash?: readonly Vec3[];
	/** ...and how it lies, where that hurts whatever is under it (#4461, ./enforcerCrush). Absent: it hurts nothing. */
	readonly fell?: readonly Fell[];
}

/** Whether `s` is an Enforcer killed and not yet down: its `crash` is still to come, and stands for any landing. */
export const goingDown = (s: Scout): boolean =>
	!!s.enforcer && !scoutUp(s) && !s.enforcer.fall?.hit;

/** `s`'s own, going down, a step further over; `hit` once its body is on the ground. In the air it goes over sooner, and waits. */
function over(s: Scout): EnforcerMind {
	const { hitMs, air } = ENFORCER_FALL;
	const was = s.enforcer!.fall?.ms ?? 0;
	const ms = Math.min(hitMs, was + STEP_MS * (s.drop ? air : 1));
	return { ...s.enforcer!, fall: { ms, hit: ms >= hitMs && !s.drop } };
}

/** One Enforcer a step on. */
export const stepOne = (
	s: Scout,
	quarry: ScoutQuarry | null,
	world: ScoutWorld,
	pulses: readonly Pulse[],
	fallen?: (building: number) => boolean,
	shelter?: Shelter,
	players: readonly Vec3[] = []
): EnforcerStep =>
	stepEnforcer(s, quarry, world, STEP_MS, {
		pulses,
		players,
		...(fallen ? { fallen } : {}),
		...(shelter ? { shelter } : {})
	});

/** What there is between two spots, as every other shot of theirs meets it: walls, rooms, cars, and windows. */
type Trace = (from: Vec3, to: Vec3) => { readonly at: Vec3; readonly pane?: string } | null;
function traceIn(run: Run, rules: RunRules): Trace {
	const kit = rules.foot;
	if (!kit) return () => null;
	const world = streetWorld(run, rules);
	const broken = run.broken?.length ? new Set(run.broken) : null;
	return (from, to) => {
		const way = sub(to, from);
		const far = length(way);
		if (far < 1e-6) return null;
		const dir = scale(way, 1 / far);
		const met = kit.code.traceBeam(from, dir, far, world, rules.windows ?? null, broken, []);
		return met.lands === 'none' ? null : met;
	};
}

/** `line` as far as the first solid thing on it (#4293), and the house that is, if it is one. */
function stopped(line: BeamLine, trace: Trace, rules: RunRules): BeamLine {
	const met = trace(line.from, line.to);
	if (!met) return line;
	const { at: to, pane } = met;
	const building = rules.scouts!.world.layout.buildings.findIndex(
		(b, id) => beside(footprintOf(b), to, 0.1) && !rules.ruins?.fallen(id)
	);
	return {
		from: line.from,
		to,
		...(building >= 0 ? { building } : {}),
		...(pane ? { pane } : {})
	};
}

/** The heaviest of whoever is in it: as wide and as tall as a body of the Invid's is taken to be (m). */
const INVID = { wide: 1.2, tall: 2.5 } as const;

/** `run` with what the Enforcers did in `went` done to it: whoever was in a beam hurt, and what the houses and the ground take. */
export function heaving(
	run: Run,
	went: readonly EnforcerStep[],
	quarry: ScoutQuarry,
	rules: RunRules,
	/** Who else there is to be hit, with a jet up in a shared world (#4364, ./airHunt). */
	others: readonly AirTarget[] = []
): {
	readonly run: Run;
	readonly blows: readonly InvidBlow[];
	readonly harm: readonly InvidHit[];
	readonly tremors: readonly Tremor[];
	readonly heavy?: HeavyStep;
} {
	const harm: InvidHit[] = [];
	const blows: InvidBlow[] = [];
	const tremors: Tremor[] = [];
	const steps: Vec3[] = [];
	const crash: Vec3[] = [];
	const fell: Fell[] = [];
	let heavy: HeavyStep = {};
	for (const { scout, step, landed, lit, sweeps, begins } of went) {
		if (!scout.enforcer) continue;
		if (goingDown(scout)) {
			const enforcer = over(scout);
			run = {
				...run,
				scouts: run.scouts!.map((s) => (s.id === scout.id ? { ...s, enforcer } : s))
			};
			if (!enforcer.fall?.hit) continue;
			const at = outOf(scout, { x: 0, y: 0, z: ENFORCER_FALL.ahead });
			crash.push(at);
			fell.push({ position: scout.position, heading: scout.heading });
			tremors.push({ kind: 'crash', who: 'enforcer', at });
			continue;
		}
		// Down out of the air it lands instead, with a thud of its own (`touched`: ./skyfall, ./enforcer).
		if (step && !scout.flight && !landed) {
			steps.push(step);
			tremors.push({ kind: 'step', who: 'enforcer', at: step });
		}
		if (lit) heavy = { ...heavy, lit: { at: muzzleOf(scout), n: lit } };
		if (!sweeps) continue;
		const trace = traceIn(run, rules);
		const line = stopped(sweeps, trace, rules);
		const { to: at, building } = line;
		heavy = { ...heavy, beam: line, by: scout.id, ...(begins ? { begins } : {}) };
		run = {
			...run,
			scouts: run.scouts!.map((s) =>
				s.id === scout.id && s.enforcer ? { ...s, enforcer: { ...s.enforcer, line } } : s
			)
		};
		const burns = burnt(run, scout, line, trace, [quarry, ...others], rules);
		run = burns.run;
		blows.push(...burns.blows);
		if (building !== undefined) {
			const less = spared([building], run.ruins?.buildings).length ? { spares: true as const } : {};
			harm.push({ who: 'enforcer', at, damage: beamHarm(STEP_MS), ...less });
		}
		tremors.push({ kind: 'beam', who: 'enforcer', at });
	}
	if (steps.length) heavy = { ...heavy, steps };
	if (crash.length) heavy = { ...heavy, crash, ...(rules.scouts?.crush ? { fell } : {}) };
	return { run, blows, harm, tremors, ...(Object.keys(heavy).length ? { heavy } : {}) };
}

/** `run` with whoever is in the beam of `by` burnt: its quarry now and then, one of its own for as long as it is in it. */
function burnt(
	run: Run,
	by: Scout,
	line: BeamLine,
	trace: Trace,
	marks: readonly AirTarget[],
	rules: RunRules
): { readonly run: Run; readonly blows: readonly InvidBlow[] } {
	const open = (from: Vec3, to: Vec3) => !trace(from, to);
	for (const s of run.scouts ?? []) {
		if (s.id === by.id || !scoutUp(s) || buried(s) || s.flight?.sky) continue;
		if (!inBeam(line, s.position, INVID.wide, INVID.tall, open)) continue;
		const damage = (ENFORCER.burns * STEP_MS) / 1000;
		run = applyHit(run, { victim: { kind: 'scout', id: s.id }, damage, burns: true }, rules).run;
	}
	const blows: InvidBlow[] = [];
	if (by.enforcer!.burntMs > 0) return { run, blows };
	for (const m of marks) {
		const mine = m.id === undefined;
		if (mine && run.death.mia) continue;
		const { wide, tall } = m.flying ? AIR.body : bodyOf(m.afoot && !(mine && run.drive));
		// A jet is where its middle is.
		const at = m.flying ? { ...m.position, y: m.position.y - tall / 2 } : m.position;
		if (!inBeam(line, at, wide, tall, open)) continue;
		const hit = {
			victim: { kind: 'pilot' as const },
			damage: 1,
			source: line.from,
			invid: 'enforcer' as const
		};
		// From its record as it is now, not `by`'s: that one still has the line nothing stopped (#4308).
		const scouts = run.scouts?.map((s) =>
			s.id === by.id && s.enforcer
				? { ...s, enforcer: { ...s.enforcer, burntMs: ENFORCER.everyMs } }
				: s
		);
		if (scouts) run = { ...run, scouts };
		if (m.id === undefined) run = applyHit(run, hit, rules).run;
		else blows.push({ to: m.id, hit });
	}
	return { run, blows };
}
const bodyOf = (walks: boolean) => (walks ? { wide: 0.35, tall: 1.8 } : { wide: 0.55, tall: 2 });

/** What `RunRules.scouts.enforcers` brings with it, where one may come. */
export const ENFORCER_CODE = { stepOne, heaving, goingDown } as const;
