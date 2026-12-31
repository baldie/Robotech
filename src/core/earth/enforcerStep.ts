/**
 * The Enforcer (#3426, ./enforcer) in the run: what its beam meets for as long as it is on.
 * `core/run` steps it among the Scouts.
 *
 * It hurts whoever is in it, its quarry and its own side alike, and every house it goes
 * through, which it can bring down (./houseHarm `FELLS`). It shakes the ground where it
 * goes in and where it ends, and with every step it takes (./tremors).
 */
import type { Vec3 } from '../math';
import { STEP_MS } from '../loop';
import { applyHit, type Run, type RunRules } from '../run';
import { ENFORCER, muzzleOf, stepEnforcer, type EnforcerStep } from './enforcer';
import { inBeam, spared, type BeamLine } from './enforcerBeam';
import type { Pulse } from './feel';
import type { Shelter } from './flowers';
import { beamHarm, type InvidHit } from './houseHarm';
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

/** The heaviest of whoever is in it: as wide and as tall as a body of the Invid's is taken to be (m). */
const INVID = { wide: 1.2, tall: 2.5 } as const;

/** `run` with what the Enforcers did in `went` done to it: whoever was in a beam hurt, and what the houses and the ground take. */
export function heaving(
	run: Run,
	went: readonly EnforcerStep[],
	quarry: ScoutQuarry,
	rules: RunRules
): {
	readonly run: Run;
	readonly harm: readonly InvidHit[];
	readonly tremors: readonly Tremor[];
	readonly heavy?: HeavyStep;
} {
	const harm: InvidHit[] = [];
	const tremors: Tremor[] = [];
	const steps: Vec3[] = [];
	let heavy: HeavyStep = {};
	for (const { scout, step, landed, lit, sweeps, begins } of went) {
		if (!scout.enforcer) continue;
		// Down out of the sky it lands instead (./skyfall).
		if (step && !scout.flight && !landed) {
			steps.push(step);
			tremors.push({ kind: 'step', who: 'enforcer', at: step });
		}
		if (lit) heavy = { ...heavy, lit: { at: muzzleOf(scout), n: lit } };
		if (!sweeps) continue;
		heavy = { ...heavy, beam: sweeps, ...(begins ? { begins } : {}) };
		run = burnt(run, scout, sweeps, quarry, rules);
		const spares = spared(
			sweeps.through.map((t) => t.building),
			run.ruins?.buildings
		);
		for (const { building, in: at } of sweeps.through) {
			const damage = beamHarm(STEP_MS);
			const less = spares.includes(building) ? { spares: true as const } : {};
			harm.push({ who: 'enforcer', at, damage, ...less });
			tremors.push({ kind: 'beam', who: 'enforcer', at });
		}
		tremors.push({ kind: 'beam', who: 'enforcer', at: sweeps.to });
	}
	if (steps.length) heavy = { ...heavy, steps };
	return { run, harm, tremors, ...(Object.keys(heavy).length ? { heavy } : {}) };
}

/** `run` with whoever is in the beam of `by` burnt: its quarry now and then, one of its own for as long as it is in it. */
function burnt(run: Run, by: Scout, line: BeamLine, quarry: ScoutQuarry, rules: RunRules): Run {
	for (const s of run.scouts ?? []) {
		if (s.id === by.id || !scoutUp(s) || buried(s) || s.flight?.sky) continue;
		if (!inBeam(line, s.position, INVID.wide, INVID.tall)) continue;
		const damage = (ENFORCER.burns * STEP_MS) / 1000;
		run = applyHit(run, { victim: { kind: 'scout', id: s.id }, damage }, rules).run;
	}
	const afoot = quarry.afoot && !run.drive;
	const tall = afoot ? 1.8 : 2;
	if (run.death.mia || by.enforcer!.burntMs > 0) return run;
	if (!inBeam(line, quarry.position, afoot ? 0.35 : 0.55, tall)) return run;
	const hit = {
		victim: { kind: 'pilot' as const },
		damage: 1,
		source: line.from,
		invid: 'enforcer' as const
	};
	const enforcer = { ...by.enforcer!, burntMs: ENFORCER.everyMs };
	const scouts = run.scouts?.map((s) => (s.id === by.id ? { ...s, enforcer } : s));
	return applyHit(scouts ? { ...run, scouts } : run, hit, rules).run;
}

/** What `RunRules.scouts.enforcers` brings with it, where one may come. */
export const ENFORCER_CODE = { stepOne, heaving } as const;
