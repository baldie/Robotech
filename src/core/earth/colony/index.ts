/**
 * World evidence for the Invid colony (#4052), put on a run's rules by a tool and by
 * `?colony=reference` (../colonyOption, #4065), and off without. core/run knows it by one call,
 * `sealed`, the last thing a step does. A new source is a producer in `PRODUCERS`, and
 * what each Invid senses is ./senses': neither needs a line of core/run.
 *
 * With it on, the Invid still do just as they did: `Scout.senses` is there for their
 * attention (#4059, ./attend), which goes on as well, and nothing else reads it.
 */
import { worldHeld, type Run, type RunRules, type RunStep } from '../../run';
import type { Scout } from '../scout';
import { aftermath } from './aftermath';
import { wentOff } from './bangs';
import type { Channel, ColonyRun, Fact, Occurrence, Sensed } from './evidence';
import { glassBroke } from './glass';
import { leftOf, NO_COLONY, sealTick } from './ledger';
import { flocksUp, losses } from './life';
import type { Producer } from './producers';
import { project, type Refusal } from './project';
import { calm, type Curiosity } from './attend';
import { acuityOf, mediumOf, type Trials } from './senses';
import { shown } from './shown';
import { cycloneDust } from './trails';
import { armourFired, blasterFired } from './weapons';

/** Every source the game has so far. The order is no matter: ids go by `SOURCES`. */
export const PRODUCERS: readonly Producer[] = [
	blasterFired,
	armourFired,
	glassBroke,
	wentOff,
	cycloneDust,
	aftermath,
	flocksUp,
	losses
];

export interface Colony {
	readonly producers: readonly Producer[];
	readonly trials: Trials;
	readonly code: typeof COLONY_CODE;
	/** What they do about it (#4059, ./attend). Absent: nothing. */
	readonly curious?: Curiosity;
}

/** Why one was told nothing of a thing, or nothing by some of the ways it could have come. */
export type Missed = Readonly<Partial<Record<Channel, Refusal>>> | 'senseless now' | 'its own';
/** Told what one made of each thing there was, and what it missed: a tool's trace (tools/invid/swarm/colony.trace). */
export type Asking = (o: Occurrence, sensed: Sensed | null, missed: Missed) => void;

/**
 * What `s` makes of the tick just sealed, and of what still lies about. `asking` only hears of
 * it: asked again once the step is done and before the next, this comes to `Scout.senses`.
 */
export function sensesOf(
	s: Scout,
	{ tick, sealed, patches }: ColonyRun,
	rules: RunRules,
	asking?: Asking
): Sensed[] {
	// One that began this tick is among `sealed`.
	const lying = patches.filter((p) => p.onset < tick);
	const acuity = acuityOf(s, rules.scouts!.colony!.trials);
	if (!acuity) {
		if (asking) for (const o of [...sealed, ...lying]) asking(o, null, 'senseless now');
		return [];
	}
	const place = mediumOf(s, rules);
	const out: Sensed[] = [];
	const take = (o: Occurrence, left = 1) => {
		if (o.by === s.id) return asking?.(o, null, 'its own');
		const missed: Partial<Record<Channel, Refusal>> | undefined = asking && {};
		const why = missed && ((way: Channel, no: Refusal) => void (missed[way] = no));
		const age = tick - o.onset;
		const sensed = project(o.cue, s.position, s.heading, acuity, place, age, left, why);
		if (sensed) out.push(sensed);
		if (missed) asking!(o, sensed, missed);
	};
	for (const o of sealed) take(o);
	for (const p of lying) take(p, leftOf(p, tick));
	return out;
}

/** `s` with `senses` in place of what it had. */
function sensing(s: Scout, senses: readonly Sensed[]): Scout {
	if (senses.length) return { ...s, senses };
	if (!s.senses) return s;
	const out: { -readonly [K in keyof Scout]: Scout[K] } = { ...s };
	delete out.senses;
	return out;
}

/**
 * `step` with what happened in it written down, and each Invid told what it could sense
 * of it from where the step leaves it, for the next step to go by. `was` is the run as
 * the step began. The same `step` where time stood still, in the opening, and in a
 * shared world, which this is not for.
 */
function sealed(was: Run, step: RunStep, rules: RunRules): RunStep {
	const { run } = step;
	const colony = rules.scouts?.colony;
	if (!colony || run.others || run.opening || worldHeld(was, rules)) return step;
	const before = run.colony ?? NO_COLONY;
	const tick = before.tick + 1;
	// Another wave: whoever is here now was not here for any of it, whatever their ids.
	const anew = was.waves?.index !== run.waves?.index;
	const facts: Fact[] = [];
	if (!anew) for (const p of colony.producers) facts.push(...p({ was, step, rules, tick }));
	const after = sealTick(anew ? { ...before, waiting: [], patches: [] } : before, facts);
	const quiet = !after.sealed.length && !after.patches.length;
	const scouts = run.scouts?.map((s) =>
		sensing(anew ? calm(s) : s, quiet ? [] : sensesOf(s, after, rules))
	);
	return { ...step, run: { ...run, colony: after, ...(scouts ? { scouts } : {}) } };
}

export const COLONY_CODE = { sealed, shown } as const;

/** `rules` with the evidence kept, by `producers`, and `trials` on; the same `rules` where there are no Scouts. */
export function withColony(
	rules: RunRules,
	producers: readonly Producer[] = PRODUCERS,
	trials: Trials = {}
): RunRules {
	if (!rules.scouts) return rules;
	return {
		...rules,
		scouts: { ...rules.scouts, colony: { producers, trials, code: COLONY_CODE } }
	};
}
