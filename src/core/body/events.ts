/**
 * One event log for what every foe's body does (#971 S4, audit #963): a foot
 * coming down or a landing, a hit, a wound, going down, an alert, a burst of
 * fire. `RunStep.events` carries them, built in one place (core/body/report)
 * from every foe's state before and after the step, so a foe of any kind, in
 * any slot (the wave's lead or an escort), reports what it did without a line
 * of code for its kind. Audio, the camera's shake, the street's decals and
 * the HUD read this log through one handler table typed on `BodyEventKind`
 * (main.ts), so a new kind of event fails the typecheck until it is heard.
 *
 * Engine-free.
 */
import type { Awareness } from '../guide/alert';
import type { Vec3 } from '../math';
import type { PlayerId } from '../players/id';
import type { FoeModelId } from '../foes/pods';

/**
 * Whose body it was: the foe's stable id (#1540, body/foes `idOf`; its slot in
 * `allFoes` is good only for the step, and the waves shift it as the step
 * ends), and the model it wears.
 */
export interface FoeRef {
	readonly foe: number;
	readonly model: FoeModelId;
}

interface Base {
	readonly who: FoeRef;
	/** Where its body was. */
	readonly at: Vec3;
}

/** A foot came down: a whole stride crossed on its legs (core/body/gait). */
export interface StepEvent extends Base {
	readonly kind: 'step';
	/** Its model's weight (FoeModel `weight`): how loud, how far felt. */
	readonly weight: number;
}

/** Its soles met the ground after a hop, a hover or a drop (core/body/gait). */
export interface LandEvent extends Base {
	readonly kind: 'land';
	readonly weight: number;
	/** How fast it came down, m/s. */
	readonly speed: number;
}

/** Its health went down this step, by any weapon or blow (core/body/hurt). */
export interface HitEvent extends Base {
	readonly kind: 'hit';
}

/** It is down to half its health or less, this step: it smokes from now on. */
export interface SmokingEvent extends Base {
	readonly kind: 'smoking';
}

/** Its health ran out this step: it is down, where it fell. */
export interface DownEvent extends Base {
	readonly kind: 'down';
	/** Whose kill it is (#2428): the last player to hurt it. Absent: nobody's. */
	readonly by?: PlayerId;
}

/** It went up an alert state this step (#449): heard you, or spotted you. */
export interface AlertEvent extends Base {
	readonly kind: 'alert';
	readonly level: Exclude<Awareness, 'unaware'>;
	/** The player it heard or spotted (#3031). Absent: the one there is. */
	readonly player?: PlayerId;
}

/**
 * It called to the others this step (#1257): shouted that it spotted you,
 * the officer's callout to the grunts near it going out (#910), or the boss
 * laying out its sweep for its escorts (#910). The Zentradi chatter plays at it.
 */
export interface CallEvent extends Base {
	readonly kind: 'call';
	readonly why: 'spotted' | 'callout' | 'sweep';
}

/**
 * The boss locked on to its target this step (#1395, core/foes/bossMoves):
 * its swarm leaves `lockMs` later. The player hears the lock warning.
 */
export interface LockEvent extends Base {
	readonly kind: 'lock';
	/** Where its target was as it locked. */
	readonly on: Vec3;
	/** The player it locked on to (#3031). Absent: the one there is. */
	readonly player?: PlayerId;
}

/** The boss's swarm salvo left this step (#1395): it backs away and up as it ripples out. */
export interface SalvoEvent extends Base {
	readonly kind: 'salvo';
}

/** It fired this step: rounds or shells left its guns. */
export interface FireEvent extends Base {
	readonly kind: 'fire';
}

export type BodyEvent =
	| StepEvent
	| LandEvent
	| HitEvent
	| SmokingEvent
	| DownEvent
	| AlertEvent
	| CallEvent
	| LockEvent
	| SalvoEvent
	| FireEvent;

export type BodyEventKind = BodyEvent['kind'];

/** The event of `kind`. */
export type BodyEventOf<K extends BodyEventKind> = Extract<BodyEvent, { readonly kind: K }>;

/**
 * Every kind, once, as an exhaustive Record: a test iterates it, so a new
 * kind is proven reported and heard, and this fails to compile without it.
 */
export const BODY_EVENT_KINDS: Readonly<Record<BodyEventKind, string>> = {
	step: 'a foot came down',
	land: 'came down from the air',
	hit: 'its health went down',
	smoking: 'wounded to half: it smokes',
	down: 'its health ran out',
	alert: 'heard or spotted the player',
	call: 'called to the others: a find, a callout, a sweep',
	lock: 'the boss locked on: its swarm follows',
	salvo: 'the boss’s swarm salvo left, backing away and up',
	fire: 'rounds or shells left its guns'
};

/** A handler for every kind (main.ts): a `Record`, so none goes unheard. */
export type BodyHandlers = { readonly [K in BodyEventKind]: (event: BodyEventOf<K>) => void };

/** Hands each of `events` to its kind's handler. */
export function dispatch(events: readonly BodyEvent[] | undefined, handlers: BodyHandlers): void {
	if (!events) return;
	for (const e of events) (handlers[e.kind] as (event: BodyEvent) => void)(e);
}

/** Whether an alert to `level` plays a model's sting (FoeModel `sting`): at its level or above. */
export function stings(sting: AlertEvent['level'] | null, level: AlertEvent['level']): boolean {
	return sting !== null && (sting === level || level === 'spotted');
}
