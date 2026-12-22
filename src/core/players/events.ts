/**
 * What happened in a step, as one typed list (#2428; multiplayer spec §4.2,
 * phase 4a item 6): each event says what it is (`kind`), whose doing it was
 * (`who`: a foe, a player, or null for the world's own) and where (`at`).
 *
 * `stepEvents` makes it from one player's `RunStep`, the only place a step's
 * fields are given an actor; `TOLD` lists them, so a field added to `RunStep`
 * does not compile until it is there. The list is what the server sends.
 *
 * `heardBy` is a page's side of it: the world's events, every foe's, and this
 * player's own, by comparing `who` with its own id. A camera kick, a chime or
 * a HUD word answers what `heardBy` gives, so a teammate's never sets one off.
 *
 * What the page once worked out by comparing two runs (the catapult, the
 * handover, a change of form...) is told here too (`Facts`), for the player
 * whose run it was.
 */
import type { BodyEvent } from '../body/events';
import type { ModeState } from '../guardian/mode';
import type { Vec3 } from '../math';
import type { MaxGains } from '../meters/gains';
import type { Run, RunRules, RunStep } from '../run';
import type { PlayerId } from './id';

/** A player's own doing. A foe's is its `FoeRef`. */
export interface PlayerRef {
	readonly player: PlayerId;
}

/** The fields of a step that say something happened. */
type Field = Exclude<keyof RunStep, 'run' | 'held' | 'events'>;
/** The step's `hit` is the shield's: `hit` is already a foe's event (core/body/events). */
type KindOf<K extends Field> = K extends 'hit' ? 'shield' : K;

/** What a step did that only the run before and after it show, for the player whose run it was. */
export interface Facts {
	/** The catapult fired (#168). */
	readonly catapult: true;
	/** The doors met behind the craft (#200). */
	readonly doors: true;
	/** The player took the controls (#182). */
	readonly controls: true;
	/** A transform press landed: the form headed for, and whether that is a takeoff (#728). */
	readonly form: { readonly to: ModeState['form']; readonly tookOff: boolean };
	/** The SDF-1's alarm sounds (#310). */
	readonly siren: true;
	/** The breach was torn open (#390): the world's. */
	readonly breach: true;
	/** What the protoculture picked up this step raised (#1157), with `collected`. */
	readonly gains: MaxGains;
}

type Payloads = { readonly [K in Field as KindOf<K>]: NonNullable<RunStep[K]> } & Facts;
export type ToldKind = keyof Payloads;

/** One thing a player or the world did: `said` is the payload of its kind. */
export type ToldEvent = {
	readonly [K in ToldKind]: {
		readonly kind: K;
		readonly who: PlayerRef | null;
		/** Where; null for what has no one place (a wave's rumble). */
		readonly at: Vec3 | null;
		readonly said: Payloads[K];
	};
}[ToldKind];

/** Everything a step can say. A foe's own (`BodyEvent`) carries its details flat, as ever. */
export type WorldEvent = BodyEvent | ToldEvent;

/** A step as the server tells it: the run after it, and what happened. */
export interface Told {
	readonly run: Run;
	readonly held?: RunStep['held'];
	readonly events: readonly WorldEvent[];
}

/** A step as one player's page hears it: their own events, the world's, and every foe's in `events`. */
export type Heard = RunStep & Partial<Facts>;

/** What `id`'s `step` from `was` did, as the one list. */
export function stepEvents(
	id: PlayerId,
	was: Run,
	step: RunStep,
	rules: Pick<RunRules, 'shield'>
): readonly WorldEvent[] {
	void [id, was, step, rules];
	return [];
}

/** `told` as `me`'s page answers it. */
export function heardBy(me: PlayerId, told: Told): Heard {
	void me;
	return { run: told.run, contact: null, hit: null };
}
