/**
 * The hangar's part of `stepRun` (#4362; it is ./alphaHangar): the hold that pulls
 * the cloth off the Alpha, the holds that pay for its repair out of the pilot's
 * scrap, and the Beta's cloth, which only stirs. `stepRun` calls these; the order
 * is its own.
 *
 * The Invid neither feel nor hear any of it, as they do not a salvage (./scrapStep).
 */
import type { Box } from '../collision/proxy';
import { fromPress, stepHold, type Hold } from '../hold/hold';
import { STEP_MS } from '../loop';
import { clamp, type Vec3 } from '../math';
import { facesPlace, handNow, type Run, type RunRules, type RunStep } from '../run';
import {
	ALPHA_HANGAR,
	coveredHangar,
	hangarSolids,
	mendPrice,
	type AlphaHangar,
	type AlphaHangarTuning,
	type HangarPlace,
	type HangarTold
} from './alphaHangar';
import type { AIR_CODE } from './airHunt';
import type { ALPHA_FLIGHT_CODE } from './alphaFlightStep';
import { NO_ALPHA_LEVELS, pileCans } from './alphaPile';
import { benchAt, broughtHome, canTaken, partNow, pileNow } from './alphaPileStep';
import { hangarDoorState, hangarRaidAlert } from './hangarRaid';
import { raidStep, stepThief } from './hangarRaidStep';
import { CELLS, withCells } from './cells';
import { spotFrom } from './garage';
import type { ScrapTold } from './scrapStep';

/** The hangar's rules, on Earth alone. */
export interface AlphaHangarRules {
	readonly tuning: AlphaHangarTuning;
	/** Its own code, as the trucks' is: only a run on Earth loads it. */
	readonly code: typeof ALPHA_HANGAR_CODE;
	readonly at: HangarPlace;
	/** The jet's own (#4473). */
	readonly flight: typeof ALPHA_FLIGHT_CODE;
	/** The Invid that go up after it (#4364). Absent: none does. */
	readonly air?: typeof AIR_CODE;
}

/** What the Use would do at the Alpha: pull its cloth off, put scrap into it, or make a part of it better (#4368); and at the bench, take a canister. */
export type HangarOffer = 'uncover' | 'mendAlpha' | 'upgrade' | 'takeCan';

/** The player's own hold there (`Run.hangarHold`): on which, and how long so far. */
export interface HangarHold {
	readonly on: HangarOffer;
	readonly heldMs: number;
}

/** What the Use did there this step, as a salvage says it (./scrapStep `Salvaging`). */
export interface AtHangar {
	readonly run: Run;
	readonly offered: boolean;
	readonly taps: boolean;
	readonly working: boolean;
	readonly told: { readonly alphaHangar?: HangarTold; readonly scrap?: ScrapTold } | null;
}

/** What the prompt says is still to pay; null while it is covered, or done. */
export const hangarOfferPrice = (h: AlphaHangar | undefined): number | null =>
	h?.uncoveredAt === undefined ? null : mendPrice(h);

/** The nearest of `boxes` to `at` on plan: where, and how far (m). */
function nearest(boxes: readonly Box[], at: Vec3): { x: number; z: number; d: number } | null {
	let best: { x: number; z: number; d: number } | null = null;
	for (const { center: c, half } of boxes) {
		const x = clamp(at.x, c.x - half.x, c.x + half.x);
		const z = clamp(at.z, c.z - half.z, c.z + half.z);
		const d = Math.hypot(at.x - x, at.z - z);
		if (!best || d < best.d) best = { x, z, d };
	}
	return best;
}

/** Where on the jet the hands of the pilot working at it are: the nearest of it to them. */
function hangarAtHand({ foot: pilot, hangarHold: hold }: Run, { alphaHangar: kit }: RunRules) {
	if (kit && hold?.on === 'takeCan') return benchAt(kit.at);
	const by = kit && pilot && nearest(hangarSolids(kit.at).alpha, pilot.position);
	return by ? { x: by.x, y: pilot.position.y + 1.2, z: by.z } : null;
}

/** Half as wide as what the pilot faces is (m): the jet beside them, whichever part. */
const WIDE = 0.8;

/**
 * What there is to do at the jet now, `short` with no scrap to do it with: the pilot
 * on their feet beside it, facing it. Once at it they may look round, as at a salvage
 * (./scrapStep).
 */
function atAlpha(run: Run, rules: RunRules): 'uncover' | 'mendAlpha' | 'short' | null {
	const kit = rules.alphaHangar;
	const { alphaHangar: h, foot: pilot } = run;
	if (!kit || !h || !pilot?.grounded) return null;
	if (run.drive || run.tramRide || run.lift || run.opening || run.death.mia) return null;
	const price = mendPrice(h, kit.tuning);
	const covered = h.uncoveredAt === undefined;
	if (!covered && price === null) return null;
	const { position: at } = pilot;
	const by = nearest(hangarSolids(kit.at).alpha, at);
	if (!by || by.d > kit.tuning.reach || at.y > 1) return null;
	if (!run.hangarHold && !facesPlace(run, rules, by, WIDE)) return null;
	if (covered) return 'uncover';
	// The cloth is still coming off it.
	if (run.clock < h.uncoveredAt + kit.tuning.clothMs) return null;
	return (run.scrap?.have ?? 0) > 0 ? 'mendAlpha' : 'short';
}

/** What the Use would do at the jet now, or at the bench. */
function hangarOffer(run: Run, rules: RunRules): HangarOffer | null {
	const on = atAlpha(run, rules);
	if (on) return on === 'short' ? null : on;
	// With no taps (`?usekey=old`) the press gets in, and nothing else.
	const part = rules.useAtOnce ? null : partNow(run, rules);
	if (part) return part.short ? null : 'upgrade';
	return pileNow(run, rules) === 'takeCan' ? 'takeCan' : null;
}

const PICK = {
	uncover: 'pickUncover',
	mendAlpha: 'pickMend',
	upgrade: 'pickUpgrade',
	takeCan: 'pickTakeCan'
} as const;

/** What the prompt says of it: the hold alone, or a tap for what lies at the pilot's feet as well (#4468). */
function hangarPrompt(run: Run, rules: RunRules) {
	const on = hangarOffer(run, rules);
	return on && handNow(run, rules) && !rules.useAtOnce ? PICK[on] : on;
}

/** What there is to say with nothing to do: at the jet with no scrap for it (#4437), or at the bench (#4368). A hint, which takes the Use from nothing. */
function hangarHint(run: Run, rules: RunRules): 'mendShort' | 'pileIs' | null {
	if (atAlpha(run, rules) === 'short') return 'mendShort';
	return pileNow(run, rules) === 'pileIs' ? 'pileIs' : null;
}

const ACTION = { uncover: 'uncover', mendAlpha: 'mend', upgrade: 'mend', takeCan: 'take' } as const;

/** The hold there (core/hold), while there is one to do. */
function hangarHold(run: Run, rules: RunRules): Hold | null {
	const on = hangarOffer(run, rules);
	if (!on) return null;
	return { action: ACTION[on], heldMs: run.hangarHold?.on === on ? run.hangarHold.heldMs : 0 };
}

/** `run` with the pilot at no hold there. */
function leftBe(run: Run): Run {
	if (!run.hangarHold) return run;
	const out: { -readonly [K in keyof Run]: Run[K] } = { ...run };
	delete out.hangarHold;
	return out;
}

/** Where the jet stands, its middle. */
const jetAt = ({ at }: AlphaHangarRules): Vec3 => ({
	...spotFrom(at, 0, ALPHA_HANGAR.alpha),
	y: 1.5
});

/** One step of the Use at the jet: held, the cloth comes off, or what scrap there is goes in. Let go, it starts again from nothing. */
function holdHangar(run: Run, rules: RunRules, holding: boolean, tapped: boolean): AtHangar {
	const kit = rules.alphaHangar;
	const on = hangarOffer(run, rules);
	const idle = { offered: !!on, taps: !!on && tapped, working: false, told: null };
	if (!kit || !run.alphaHangar) return { ...idle, run };
	// The Use still down from something else (./cells `deaf`) begins nothing here.
	if (!on || !holding || run.cells?.deaf) return { ...idle, run: leftBe(run) };
	const was = run.hangarHold?.on === on ? run.hangarHold.heldMs : 0;
	const { hold, done } = stepHold(fromPress({ action: ACTION[on], heldMs: was }), true, STEP_MS);
	const at = jetAt(kit);
	// Heard as a part being worked loose is.
	const noise = on === 'mendAlpha' || on === 'upgrade' ? { scrap: { working: at } } : {};
	if (!done)
		return {
			...idle,
			run: { ...run, hangarHold: { on, heldMs: hold.heldMs } },
			working: true,
			told: noise
		};
	// The same press goes on to nothing else.
	const spent: Run = {
		...leftBe(run),
		...(run.cells ? { cells: withCells(run.cells, { deaf: 'held' }) } : {})
	};
	const h = run.alphaHangar;
	if (on === 'takeCan') {
		const took = canTaken(leftBe(run));
		// Kept down, it goes on to the next, till there is none or no room.
		const more = pileNow(took, rules) === 'takeCan';
		return {
			...idle,
			run: more ? took : { ...took, cells: withCells(took.cells!, { deaf: 'held' }) },
			working: true,
			told: { alphaHangar: { at: benchAt(kit.at), took: true } }
		};
	}
	if (on === 'upgrade') {
		const { part, cans, scrap: price } = partNow(run, rules)!;
		const levels = { ...NO_ALPHA_LEVELS, ...h.levels };
		const level = levels[part] + 1;
		const pile = Math.max(0, (h.pile ?? 0) - cans * CELLS.cell);
		return {
			...idle,
			run: {
				...spent,
				...(price ? { scrap: { ...run.scrap!, have: run.scrap!.have - price } } : {}),
				alphaHangar: { ...h, pile, levels: { ...levels, [part]: level } }
			},
			working: true,
			told: {
				alphaHangar: { at, fitted: { part, level } },
				...(price ? { scrap: { out: { at, pieces: price } } } : {})
			}
		};
	}
	if (on === 'uncover')
		return {
			...idle,
			run: { ...spent, alphaHangar: { ...h, uncoveredAt: run.clock + STEP_MS } },
			working: true,
			told: { alphaHangar: { at, uncovered: true } }
		};
	const scrap = run.scrap!;
	const price = mendPrice(h, kit.tuning)!;
	const paid = Math.min(scrap.have, price);
	const stage = h.stage + 1;
	const next: AlphaHangar =
		paid < price
			? { ...h, paid: h.paid + paid }
			: { ...h, stage, paid: 0, stageAt: run.clock + STEP_MS };
	return {
		...idle,
		run: { ...spent, scrap: { ...scrap, have: scrap.have - paid }, alphaHangar: next },
		working: true,
		told: {
			alphaHangar: { at, paid, ...(paid < price ? {} : { stage }) },
			scrap: { out: { at, pieces: paid } }
		}
	};
}

/** The Beta's cloth stirs as the pilot, on their feet, comes up against it: no more than that. And what they bring in joins the pile (#4368). */
function hangarStep(step: RunStep, rules: RunRules): RunStep {
	const kit = rules.alphaHangar;
	step = broughtHome(step, rules);
	if (kit) {
		const run = kit.flight.filled(step.run);
		if (run !== step.run) step = { ...step, run };
	}
	step = raidStep(step, rules);
	const { alphaHangar: h, foot: pilot, clock } = step.run;
	if (!kit || !h || !pilot || step.run.drive || step.run.death.mia) return step;
	const { beta } = hangarSolids(kit.at);
	const at = nearest(beta, pilot.position);
	if (!at || at.d > kit.tuning.brush || pilot.position.y > 1) return step;
	// Once as they come up against it, not for as long as they stand there.
	const before = step.run.footBefore && nearest(beta, step.run.footBefore.position);
	if (!before || before.d <= kit.tuning.brush) return step;
	return {
		...step,
		run: { ...step.run, alphaHangar: { ...h, stirredAt: clock } },
		alphaHangar: { ...step.alphaHangar, at: { x: at.x, y: 1.2, z: at.z }, stirred: true }
	};
}
/** Where the hangar is, for the radar: nowhere until the cloth has come off; `alert` while under Invid raid (#4369). */
function hangarOnRadar(
	{ alphaHangar: h }: Run,
	{ alphaHangar: kit }: RunRules
): (Vec3 & { readonly alert?: true }) | null {
	return kit && h?.uncoveredAt !== undefined
		? { x: kit.at.x, y: 0, z: kit.at.z, ...(h.raid ? { alert: true as const } : {}) }
		: null;
}

/** What `RunRules.alphaHangar` brings with it, for `stepRun` and the page. */
export const ALPHA_HANGAR_CODE = {
	coveredHangar,
	hangarOfferPrice,
	hangarOffer,
	hangarPrompt,
	hangarHint,
	hangarHold,
	holdHangar,
	hangarStep,
	hangarOnRadar,
	hangarAtHand,
	partNow,
	pileCans,
	stepThief,
	hangarRaidAlert,
	hangarDoorState
} as const;
