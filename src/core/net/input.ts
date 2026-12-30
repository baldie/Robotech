/**
 * Today's pull-style `RunInput` as a per-tick record, and back (#835).
 *
 * The client side (`sampleInput`) reads the devices once per tick in the order
 * `stepRun` reads them, draining every press latch into the record's edges.
 * The server side keeps those edges in its own latch (`createLatch`) and hands
 * the step a `RunInput` (`replayInput`) whose presses consume that latch: a
 * press waits there until a step reads it, as it waited on the device before.
 */
import { isDefaultCameraZoom } from '../camera/zoom';
import { STAND_STILL } from '../onfoot';
import type { InputIntent } from '../input/intent';
import type { RunInput } from '../run';
import { STORE_ITEMS, TRUCK_ITEMS, type Goods } from '../economy/economy';
import type { PlayerId } from '../players/id';
import { clampFlight, clampWalk } from './axes';
import { NET_VERSION, PRESSES, type InputRecord, type Press } from './messages';

/** What the coming step reads (core/run `stepReads`). */
export interface Reads {
	readonly stick: boolean;
	readonly skip: boolean;
}

/** A step that reads a stick no record carried (never, while `stepReads` matches): hands off. */
const NO_STICK: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };

/**
 * One tick of the player, read from the devices. `aim` first and the stick
 * before the presses, as `stepRun` reads them. Two buttons tap and hold: the
 * record says that they are down and that they were let go, and the run times
 * them (#2430, core/input/tapHold).
 */
export function sampleInput(source: RunInput, tick: number, reads: Reads): InputRecord {
	const aim = source.aim?.() ?? null;
	const intent = reads.stick ? source.intent() : null;
	const pressed = new Set<Press>();
	const press = (key: Press, read: (() => boolean) | undefined) => {
		if (read?.()) pressed.add(key);
	};
	press('exit', source.exit);
	const foot = reads.stick ? (source.foot?.() ?? null) : null;
	const exitDown = source.exitDown?.() ?? false;
	press('drop', source.drop);
	press('exitUp', source.exitUp);
	const fire = source.fire?.() ?? false;
	press('transform', source.transform);
	const transformDown = source.transformDown?.() ?? false;
	press('transformUp', source.transformUp);
	press('battloid', source.battloid);
	press('missile', source.missile);
	press('shoot', source.shoot);
	const look = source.look?.() ?? 0;
	const zoom = source.zoom?.();
	press('launch', source.launch);
	if (reads.skip) press('skip', source.skip);
	// The store's presses (#1616), as `stepRun` reads them after the waves step.
	for (const item of [...STORE_ITEMS, ...TRUCK_ITEMS])
		if (source.buy?.(item)) pressed.add(BUY_PRESS[item]);
	press('ready', source.ready);
	return {
		v: NET_VERSION,
		tick,
		presses: PRESSES.filter((p) => pressed.has(p)),
		stick: intent ? { intent, foot } : null,
		held: {
			fire,
			transformDown,
			exitDown,
			look,
			aim,
			...(zoom && !isDefaultCameraZoom(zoom) ? { zoom } : {})
		}
	};
}

/** A tick nobody's hands were on (#3029): the step flies it as it does a player no record came from. */
export function handsOff(tick: number): InputRecord {
	return {
		v: NET_VERSION,
		tick,
		presses: [],
		stick: null,
		held: { fire: false, transformDown: false, exitDown: false, look: 0, aim: null }
	};
}

/** Each store item's press (#1616). */
export const BUY_PRESS = {
	swarm: 'buySwarm',
	rockets: 'buyRockets',
	beacon: 'buyBeacon',
	rate: 'buyRate',
	capacity: 'buyCapacity',
	damage: 'buyDamage',
	armour: 'buyArmour',
	// The Earth town's trucks' (#2903, #3439).
	tank: 'buyTank',
	blaster: 'buyBlaster',
	gun: 'buyGun',
	missiles: 'buyMissiles',
	canister: 'buyCanister',
	mines: 'buyMines'
} as const satisfies Record<Goods, Press>;

/** The server's press latch: the edges no step has read yet. */
export interface Latch {
	readonly pending: Set<Press>;
}

export function createLatch(): Latch {
	return { pending: new Set() };
}

/** Every seat's own latch, by its player (#2429). */
export interface Latches {
	/** `id`'s latch, made when first asked for. */
	of(id: PlayerId): Latch;
	/** `id`'s device was cleared: their waiting presses are dropped. */
	clear(id: PlayerId): void;
}

export function createLatches(): Latches {
	const seats = new Map<PlayerId, Latch>();
	return {
		of(id) {
			let own = seats.get(id);
			if (!own) seats.set(id, (own = createLatch()));
			return own;
		},
		clear: (id) => void seats.delete(id)
	};
}

/** A record's edges into the latch: a press already waiting stays one press. */
export function latch(into: Latch, record: InputRecord): void {
	for (const p of record.presses) into.pending.add(p);
}

/** The step's input from the latch and the record: a press read once, then gone. */
export function replayInput(from: Latch, record: InputRecord): RunInput {
	const take = (key: Press) => () => from.pending.delete(key);
	const { held, stick } = record;
	return {
		launch: take('launch'),
		intent: () => stick?.intent ?? NO_STICK,
		transform: take('transform'),
		transformDown: () => held.transformDown,
		transformUp: take('transformUp'),
		battloid: take('battloid'),
		fire: () => held.fire,
		aim: () => held.aim,
		look: () => held.look,
		zoom: () => held.zoom,
		missile: take('missile'),
		shoot: take('shoot'),
		exit: take('exit'),
		exitDown: () => held.exitDown,
		drop: take('drop'),
		exitUp: take('exitUp'),
		skip: take('skip'),
		buy: (item) => from.pending.delete(BUY_PRESS[item]),
		ready: take('ready'),
		// A device with no feet (a record's `foot: null`) leaves the step none, as before.
		...(stick && !stick.foot ? {} : { foot: () => stick?.foot ?? STAND_STILL })
	};
}

/**
 * The record as the local server steps it (#1977, spec section 4.4): the stick's
 * axes clamped as the relay room clamps them (core/net/axes), so a hosted room
 * and the page's prediction step the same record. The pilot's look and the aim
 * stay as they came (phase 1a); `speedBonus` is dropped in the step (core/run).
 */
export function handsOnly(record: InputRecord): InputRecord {
	const { stick } = record;
	if (!stick) return record;
	return {
		...record,
		stick: { intent: clampFlight(stick.intent), foot: stick.foot && clampWalk(stick.foot) }
	};
}
