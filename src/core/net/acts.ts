/**
 * What the client tells the server happened between steps (#835, the
 * no-amends slice; #813: state in core).
 *
 * Some of what changes the run is found on the client's side: the falling
 * buildings and the breaking glass (#2385) are render kits today, and a pause
 * is the page's. The protoculture's pickup (core/run `pickedUp`) and the
 * street's breakables (core/city/street) are the step's own since #2425: no
 * act. Before this slice main.ts wrote the
 * changed run itself and the loopback sent it whole (an `amend`, same thread
 * only). Now the client sends what happened, as plain data, and core applies
 * it on both sides the same way: `applyAct` is the one place each rule lives.
 */
import {
	endlessRun,
	quitRun,
	sharedCars,
	suspendRun,
	withBroken,
	type Run,
	type RunRules
} from '../run';
import { GLASS } from '../city/glass';
import { startCard, type CardEntry } from '../biomeCard/card';

const CARD_ENTRIES: readonly CardEntry[] = ['start', 'arrival'];
import type { MovedCar } from '../drive';
import type { Vec3 } from '../math';
import { buildingDownAt, type FallenBox } from '../worldStep';
import { killShot, ramCourse, shieldProbe, transfixAll } from './probes';

export type RunAct =
	/** Building `building` started to come down (#454): who and what was under its roof. */
	| { readonly kind: 'fell'; readonly building: number; readonly box: FallenBox }
	/**
	 * The drawn glass broke these panes (#2385, city/glass `taken`): a missile,
	 * the dumbfire, a slam, a car, a foot or a wounded building. The run's from
	 * now on (`Run.broken`), so a round flies in through them.
	 */
	| { readonly kind: 'glass'; readonly panes: readonly string[] }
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
	'fell',
	'glass',
	'card',
	'shown',
	'suspend',
	'strand',
	'endless',
	'quit',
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
export function strandRun(run: Run): Run {
	return { ...run, arrives: false };
}

/** The run after `act`: the same rule wherever it runs, the client's or the server's. */
export function applyAct(run: Run, rules: RunRules, act: RunAct): Run {
	switch (act.kind) {
		case 'fell':
			return buildingDownAt(run, rules, act.building, act.box);
		case 'glass':
			return withBroken(run, act.panes);
		case 'card':
			return { ...run, card: startCard(act.entry, act.cut) };
		case 'shown':
			return run.card ? { ...run, card: { ...run.card, shown: true } } : run;
		case 'suspend':
			return suspendRun(run);
		case 'strand':
			return strandRun(run);
		case 'endless':
			return endlessRun(run);
		case 'quit':
			return quitRun(run);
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

const SIDES = ['x0', 'x1', 'z0', 'z1'];

/** A fallen building's parts (#2059): a few plain plans and roofs, never an endless list. */
const isRoofs = (x: unknown) =>
	Array.isArray(x) &&
	x.length <= 64 &&
	x.every(
		(r) =>
			isRecord(r) &&
			isNumbers(['x0', 'x1', 'z0', 'z1', 'y0', 'y1'].map((k) => r[k])) &&
			(r['round'] === undefined || r['round'] === true) &&
			(r['chamfer'] === undefined || isNumbers([r['chamfer']])) &&
			(r['slope'] === undefined ||
				(isRecord(r['slope']) &&
					SIDES.includes(r['slope']['side'] as string) &&
					isNumbers([r['slope']['drop']])))
	);

/** Pane ids (city/glass Pane, `0.0.2.290.424`): never more than the glass may hold broken, each short. */
const isPaneIds = (x: unknown) =>
	Array.isArray(x) &&
	x.length <= GLASS.maxBroken.desktop &&
	x.every((id) => typeof id === 'string' && id.length <= 32);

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
					)))
	);
const isCarId = (x: unknown) => Number.isSafeInteger(x) && (x as number) >= 0;

/** True when `x` is an act of the right shape, as it comes off the wire. */
export function isRunAct(x: unknown): x is RunAct {
	if (!isRecord(x)) return false;
	switch (x['kind']) {
		case 'fell': {
			const b = x['box'];
			return (
				typeof x['building'] === 'number' &&
				isRecord(b) &&
				['x0', 'x1', 'z0', 'z1', 'top'].every((k) => typeof b[k] === 'number') &&
				(b['roofs'] === undefined || isRoofs(b['roofs']))
			);
		}
		case 'glass':
			return isPaneIds(x['panes']);
		case 'card':
			return CARD_ENTRIES.includes(x['entry'] as CardEntry) && typeof x['cut'] === 'boolean';
		case 'cars':
			return isMovedCars(x['cars']);
		case 'shown':
		case 'suspend':
		case 'strand':
		case 'endless':
		case 'quit':
			return true;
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
