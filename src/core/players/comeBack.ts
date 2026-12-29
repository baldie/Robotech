/**
 * Back from missing in action in a world of several (#2424; multiplayer spec
 * section 8.2, phase 5): when, and as what. A pilot who is lost waits for the
 * wave they were lost in to end, then comes back in the one Veritech they have
 * (#1774): up its hangar's lift if it waits down there, else in through the
 * doors, in a fresh one if theirs was lost. `core/players/world` does it.
 */
import { afterDeath, bayAfterDeath } from '../economy/economy';
import { canRetry } from '../death/death';
import { bayOf, createRun, hullMax, standHeight, type Run, type RunRules } from '../run';
import type { Meters } from '../meters/meters';
import { createLift, deckTop, machineBelow } from '../spacy/lift';
import { untouched } from '../spare/spare';

/** How fast they come down through the doors, m/s: what a run's first way in defaults to (main.ts). */
const RETURN_SPEED = 150;

/**
 * Whether the pilot of `run`, who is MIA, is due back: the MIA screen has been
 * seen, and the wave they were lost in is over. Lost between two waves, they
 * are due at once, and so with nobody left up to end it (#3648). Not once the
 * run is over, or won, but in a shared world, where no Victory comes after the
 * last wave and the world goes on (#3032, `coopRules`).
 */
export function dueBack(run: Run, rules: RunRules): boolean {
	const w = run.waves;
	const { mia } = run.death;
	if (!mia || !w || w.over || w.quit || !rules.death || !rules.arrival) return false;
	if (!canRetry(run.death, run.clock, rules.death, true)) return false;
	if (mia.deserted) return true;
	if (w.phase === 'fighting') return mia.wave !== undefined && mia.wave < w.index;
	return w.phase !== 'won' || rules.waves?.victoryMs === Infinity;
}

/** The hangar their Veritech waits down in, by its index; null for in the street, or lost. */
export function waitsBelow(run: Run): number | null {
	if (!run.death.mia?.afoot) return null;
	if (untouched(run.hangar)) return run.hangar!.deck ?? null;
	return machineBelow(run.spacy) ? run.spacy!.hangar : null;
}

/**
 * The run of `run`'s pilot as they come back, one of `seated` in the world.
 * Their Veritech is `kept` if it was not lost with them: its hull, its shield
 * and its bars as they were, so a death mends and loads nothing. With the
 * economy on, their bay holds only what was found of what it held as they
 * died, in a fresh machine too (#1688). The world's part of it is not to be used.
 */
export function comeBack(
	run: Run,
	seated: number,
	rules: RunRules
): { readonly run: Run; readonly kept: boolean } {
	const kept = !!run.death.mia?.afoot;
	const below = waitsBelow(run);
	const fresh = createRun(rules, below === null ? 'arrival' : 'chase', RETURN_SPEED);
	const { hangar } = run;
	const back: Run = {
		...fresh,
		// A button held since before is let go by its release, which does nothing (#1564).
		...(run.tapOwed ? { tapOwed: true as const } : {}),
		...(run.wallet ? { wallet: afterDeath(run.wallet, seated) } : {}),
		meters: bayLeft(run, fresh.meters),
		hangar: hangar && { spares: hangar.spares, bay: null, wreck: hangar.wreck, firedAt: null }
	};
	if (!kept) return { run: back, kept };
	// A level of armour lost leaves a hull that was down to it one hit from gone, never gone.
	const hits = Math.min(run.death.hits, Math.max(0, hullMax(back, rules) - 1));
	const theirs: Run = {
		...back,
		shield: run.shield,
		meters: bayLeft(run, run.meters),
		death: { hits, hitAt: run.death.hitAt, mia: null }
	};
	return { run: below === null ? theirs : upLift(theirs, run, below, rules), kept };
}

/** The bars `m` of the machine `was`'s pilot returns in, its bay what their death left them (#1688). */
function bayLeft(was: Run, m: Meters | null): Meters | null {
	if (!m || !was.meters || !was.wallet) return m;
	const { kind, level } = bayAfterDeath(was.wallet, bayOf(was.meters));
	return { ...m, bay: kind, missiles: { ...m.missiles, level: Math.min(level, m.missiles.max) } };
}

/** `back` in the Veritech `was` left waiting in hangar `i`: on the lowered deck, riding up. */
function upLift(back: Run, was: Run, i: number, rules: RunRules): Run {
	const h = rules.spacy!.hangars[i]!;
	const rider = standHeight(was, rules);
	const { position } = was.craft;
	const craft = { ...was.craft, position: { ...position, y: deckTop(h, 1) + rider }, speed: 0 };
	return {
		...back,
		craft,
		craftBefore: craft,
		mode: was.mode,
		gear: was.gear,
		...(was.wheels === undefined ? {} : { wheels: was.wheels }),
		hangar: {
			...back.hangar!,
			...(was.hangar?.deck === undefined ? {} : { deck: was.hangar.deck, untouched: false })
		},
		// `latched`: a Use held since before does not send it down again at the top.
		spacy: { ...createLift(i), deck: 1, ride: 'up', inside: true, rider, latched: true }
	};
}
