/**
 * The messages between the client and the local server (#835, Decision 0019).
 *
 * Single player is a client talking to a server that happens to run in the
 * same browser; multiplayer will only move the server. These are the one
 * protocol for both, so everything on the wire is plain data: no closures, no
 * references into render objects, safe through `structuredClone` and JSON (a
 * WebSocket). #813's input records and core events are
 * these messages.
 */
import type { FootIntent } from '../onfoot';
import type { InputIntent } from '../input/intent';
import type { CameraZoom } from '../camera/zoom';
import type { Sight } from '../gun/aim';
import type { Told } from '../players/events';
import type { RunRules } from '../run';
import type { RulesData } from './rules';
import type { RunAct } from './acts';
import type { RunStart } from './start';
import type { View } from './view';

/**
 * The protocol's version: bumped when a message changes shape. 2 (#2430): a
 * record says which buttons are down and let go, no more what was a tap or a hold.
 */
export const NET_VERSION = 2;

/**
 * The presses a record carries as edges: each true at most once per press on
 * the device. The server latches them until the step reads them, as the device
 * latch does in the direct loop, so a press is never lost or counted twice.
 */
export const PRESSES = [
	'launch',
	'transform',
	// Transform's button let go: a tap, or a hold's end, by the run's own timer (core/input/tapHold).
	'transformUp',
	'battloid',
	'missile',
	'exit',
	'drop',
	// The Use let go, timed the same.
	'exitUp',
	'skip',
	// The depot's store (#1616, #1822): one press an item, in STORE_ITEMS order, then Ready.
	'buySwarm',
	'buyRockets',
	'buyBeacon',
	'buyRate',
	'buyCapacity',
	'buyDamage',
	'buyArmour',
	'ready',
	// The pilot's hand blaster (#2896), on foot on Earth: one press, one shot.
	'shoot',
	// The Earth town's trucks (#2903, #3439), in TRUCK_ITEMS order.
	'buyTank',
	'buyBlaster',
	'buyGun',
	'buyMissiles',
	'buyCanister',
	'buyMines'
] as const;
export type Press = (typeof PRESSES)[number];

/** What the player did over one fixed tick: the input to one `stepRun`. */
export interface InputRecord {
	readonly v: typeof NET_VERSION;
	/** The client's tick: one record per fixed step. */
	readonly tick: number;
	/** The press edges since the last record, in `PRESSES` order. */
	readonly presses: readonly Press[];
	/**
	 * The stick, sampled once: the flight intent and the on-foot intent (whose
	 * hop, jump and use are edges already; null for a client with no feet). Null on a step that reads neither,
	 * the deck's rails (core/run `stepReads`).
	 */
	readonly stick: { readonly intent: InputIntent; readonly foot: FootIntent | null } | null;
	/** Levels, read as often as the step likes. */
	readonly held: {
		readonly fire: boolean;
		/** Transform's button is down, however long (#2430): the run times it. */
		readonly transformDown: boolean;
		/** The Use's is. */
		readonly exitDown: boolean;
		readonly look: number;
		readonly aim: Sight | null;
		/** The camera's zoom (#3396), which the guns' lines follow. Absent: the default camera. */
		readonly zoom?: CameraZoom;
	};
}

/** Client to server, on the wire. */
export type ClientMessage =
	| { readonly kind: 'input'; readonly input: InputRecord }
	/**
	 * What the rules are made of (#835 slice 3, core/net/rules): the server
	 * builds its own rules from it, since rules are code and never cross.
	 * A hosted one takes no `world`.
	 */
	| { readonly kind: 'world'; readonly world: RulesData }
	/**
	 * A new run (core/net/start): the boot, a replay, the arrival's handoff.
	 * The server builds it itself from the rules it holds.
	 */
	| { readonly kind: 'start'; readonly start: RunStart }
	/** The device was cleared (a new run, a suspend): drop the latched presses. */
	| { readonly kind: 'clear' }
	/**
	 * What happened between steps that the client found (core/net/acts): a
	 * pause, the biome drawn. The server applies it to its run before the next
	 * record.
	 */
	| { readonly kind: 'act'; readonly act: RunAct };

/** Server to client, on the wire: the player's view after the step (`step.run`, core/net/view) and what happened, one list (core/players/events). */
export type ServerMessage = TickMessage | ViewMessage;
export interface TickMessage {
	readonly kind: 'tick';
	readonly tick: number;
	readonly step: Told;
}
/** The view after a `start` or an `act` (#2431): no tick went by. */
export interface ViewMessage {
	readonly kind: 'view';
	readonly view: View;
}

/**
 * Same thread only, never on the wire: main.ts swapped the rules (the
 * arrival's city). Rules are code (the flight model, the proxies): across the
 * wire the client sends `world`, their data, instead. (Slice 1's `amend`, the
 * run replaced between steps, is gone: every change the page makes to the run
 * is a `start` or an `act` now, #835's no-amends slices.)
 */
export type LocalSync = { readonly kind: 'rules'; readonly rules: RunRules };
