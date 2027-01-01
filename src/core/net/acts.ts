/**
 * What the client tells the server happened between steps (#835, the
 * no-amends slice; #813: state in core).
 *
 * Some of what changes the run is found on the client's side: a pause is the
 * page's. Everything that happens in the city is the step's own since #2425,
 * no act: the protoculture's pickup (core/run `pickedUp`), the street's
 * breakables (core/city/street), the falling buildings (core/city/ruinSim)
 * and the breaking glass (core/city/glassSim). Before this slice main.ts wrote the
 * changed run itself and the loopback sent it whole (an `amend`, same thread
 * only). Now the client sends what happened, as plain data, and core applies
 * it on both sides the same way: `applyAct` is the one place each rule lives.
 */
import {
	endlessRun,
	inCutscene,
	quitRun,
	sharedCars,
	suspendRun,
	type Run,
	type RunRules
} from '../run';
import { startCard, type CardEntry } from '../biomeCard/card';

const CARD_ENTRIES: readonly CardEntry[] = ['start', 'arrival'];
import type { MovedCar } from '../drive';
import { setFullTank } from '../earth/fullTank';
import type { Vec3 } from '../math';
import { killShot, ramCourse, shieldProbe, transfixAll } from './probes';

export type RunAct =
	/**
	 * The biome card raised (#1756, #2426): the title's launch, the boot with no
	 * title, or the arrival into the city. The player's: it holds their run
	 * until it opens. `cut`, reduced motion: no fade.
	 */
	| { readonly kind: 'card'; readonly entry: CardEntry; readonly cut: boolean }
	/** The renderer drew the biome under the card (render/biomeReady): it may fade. */
	| { readonly kind: 'shown' }
	/** A pause (blur, a hidden tab, the menu): the stick let go, the craft drawn where it stands. */
	| { readonly kind: 'suspend' }
	/**
	 * The arrival's city could not load or be built (#904, core/arrival/flow):
	 * the run drops its arrival and the replay prompt shows.
	 */
	| { readonly kind: 'strand' }
	/** The Victory screen's "Go for high score (Endless wave)" (#1590): the waves go on. */
	| { readonly kind: 'endless' }
	/** The ESC menu's End run in an endless run (#1590): the run over, its score to keep. */
	| { readonly kind: 'quit' }
	/** The menu's Skip opening (#2913, earth/openingStep): straight to the Earth town, wherever it had got to. */
	| { readonly kind: 'skipOpening' }
	/** The Dev section's Keep Protoculture Full (#4044, earth/fullTank): the Cyclone's tank kept full, or burning again. */
	| { readonly kind: 'fullTank'; readonly on: boolean }
	/**
	 * Cars other players moved or are driving (#2489, core/net/mp/cars), as the
	 * room has them: the run's own moved cars from now on.
	 */
	| { readonly kind: 'cars'; readonly cars: readonly MovedCar[] }
	// The capture and test probes (core/net/probes), never sent in play:
	/** `?shieldprobe=1` (#796's card): `hits` full hits on the shield from ahead. */
	| { readonly kind: 'shieldProbe'; readonly hits: number }
	/** `__robotechRamCourse` (#903): the craft `back` metres short of the space intruder. */
	| { readonly kind: 'ramCourse'; readonly back: number }
	/** `__robotechTransfix` (#761): every foe held by the song, `ahead` metres on or where it stands (null). */
	| { readonly kind: 'transfix'; readonly ahead: number | null }
	/** `__robotechKill` (#771): an intruder's killing shot from `from`, an offset off the body. */
	| { readonly kind: 'kill'; readonly from: Vec3 };

export const ACTS = [
	'card',
	'shown',
	'suspend',
	'strand',
	'endless',
	'quit',
	'skipOpening',
	'fullTank',
	'cars',
	'shieldProbe',
	'ramCourse',
	'transfix',
	'kill'
] as const satisfies readonly RunAct['kind'][];

/** The probes' acts (core/net/probes): test-only, for a hosted server to refuse. */
export const PROBE_ACTS = [
	'shieldProbe',
	'ramCourse',
	'transfix',
	'kill'
] as const satisfies readonly RunAct['kind'][];

/** The run with its arrival dropped (#904): the city could not come. */
export function strandRun<R extends Run>(run: R): R {
	return { ...run, arrives: false };
}

/** The run after `act`: the same rule wherever it runs, the client's or the server's. */
export function applyAct(run: Run, rules: RunRules, act: RunAct): Run {
	switch (act.kind) {
		case 'card':
			return { ...run, card: startCard(act.entry, act.cut, inCutscene(run)) };
		case 'shown':
			return run.card ? { ...run, card: { ...run.card, shown: true } } : run;
		case 'suspend':
			return suspendRun(run);
		case 'strand':
			return strandRun(run);
		// Where the waves go on by themselves (#3034), neither is anybody's to say.
		case 'endless':
			return rules.waves?.onward ? run : endlessRun(run);
		case 'quit':
			return rules.waves?.onward ? run : quitRun(run);
		case 'skipOpening':
			return rules.opening?.code.skipped(run, rules) ?? run;
		case 'fullTank':
			return setFullTank(run, act.on);
		case 'cars':
			return sharedCars(run, rules, act.cars);
		case 'shieldProbe':
			return shieldProbe(run, rules, act.hits);
		case 'ramCourse':
			return ramCourse(run, act.back);
		case 'transfix':
			return transfixAll(run, act.ahead);
		case 'kill':
			return killShot(run, rules, act.from);
	}
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null;
const isNumbers = (x: unknown) =>
	Array.isArray(x) && x.every((n) => typeof n === 'number' && Number.isFinite(n));

/** A small whole number: a probe's hits, never a loop a stranger can make endless. */
const isCount = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 1000;

/** Moved cars (#2489): plain records, never more than a city parks. */
const isMovedCars = (x: unknown) =>
	Array.isArray(x) &&
	x.length <= 1024 &&
	x.every(
		(c) =>
			isRecord(c) &&
			isCarId(c['id']) &&
			isNumbers(['x', 'y', 'z', 'heading', 'health'].map((k) => c[k])) &&
			typeof c['dead'] === 'boolean' &&
			(c['blown'] === undefined || c['blown'] === true) &&
			(c['drivenBy'] === undefined || isCarId(c['drivenBy'])) &&
			[undefined, 'driver', 'passenger'].includes(c['seatFree'] as undefined) &&
			(c['speed'] === undefined || isNumbers([c['speed']])) &&
			(c['tilt'] === undefined ||
				(isRecord(c['tilt']) &&
					isNumbers(
						['pitch', 'roll', 'lift'].map((k) => (c['tilt'] as Record<string, unknown>)[k])
					) &&
					(c['tilt']['mid'] === undefined || isNumbers([c['tilt']['mid']]))))
	);
const isCarId = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;

/** True when `x` is an act of the right shape, as it comes off the wire. */
export function isRunAct(x: unknown): x is RunAct {
	if (!isRecord(x)) return false;
	switch (x['kind']) {
		case 'card':
			return CARD_ENTRIES.includes(x['entry'] as CardEntry) && typeof x['cut'] === 'boolean';
		case 'cars':
			return isMovedCars(x['cars']);
		case 'shown':
		case 'suspend':
		case 'strand':
		case 'endless':
		case 'quit':
		case 'skipOpening':
			return true;
		case 'fullTank':
			return typeof x['on'] === 'boolean';
		case 'shieldProbe':
			return isCount(x['hits']);
		case 'ramCourse':
			return isNumbers([x['back']]);
		case 'transfix':
			return x['ahead'] === null || isNumbers([x['ahead']]);
		case 'kill': {
			const f = x['from'];
			return isRecord(f) && isNumbers([f['x'], f['y'], f['z']]);
		}
		default:
			return false;
	}
}
