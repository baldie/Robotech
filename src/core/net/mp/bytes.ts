/**
 * The room's bytes, measured (#1559, spec section 4.5 and section 11 rule 6):
 * a snapshot's bytes for a number of seats, and the bytes a second one client
 * sends up, with and without the repeats. Deterministic: the real room and the
 * real client, on the manual clock, with scripted flight whose numbers are
 * full-precision floats (the worst JSON case). `bytes.test.ts` holds the budgets.
 *
 * The wire is JSON (phase 1b's WebSocket sends `JSON.stringify`); a
 * SharedWorker's port copies the object, so JSON's bytes are the measure that
 * carries over.
 */
import { NET_VERSION, type InputRecord } from '../messages';
import { createMpClient } from './client';
import { createHarness } from './harness';
import type { Pose, RoomDown, RoomUp, WireRecord } from './messages';
import type { Link } from './sim';
import { RECORDS_MAX } from './wire';

const encoder = new TextEncoder();

/** A message's bytes on the wire: its JSON, as UTF-8. */
export function wireBytes(message: unknown): number {
	return encoder.encode(JSON.stringify(message)).length;
}

/**
 * Player `i`'s craft at its tick: banking circles over the city, every number
 * a full float (a pose of round numbers would measure short).
 */
export function flown(i: number, tick: number): Pose {
	const t = tick / 60 + i * 1.37;
	const half = (t * 0.41) / 2;
	const bank = Math.sin(t * 0.73) * 0.35;
	return {
		tick,
		body: 'craft',
		form: 'fighter',
		progress: 0,
		stand: 0,
		x: Math.cos(t * 0.29) * 812.3456789 + i * 53.21,
		y: 140.123456789 + Math.sin(t * 1.1) * 23.45,
		z: Math.sin(t * 0.29) * 812.3456789 - i * 31.7,
		qx: Math.sin(bank) * Math.cos(half) * 0.5,
		qy: Math.sin(half),
		qz: Math.sin(bank) * 0.5,
		qw: Math.cos(half) * Math.cos(bank)
	};
}

/** Player `i`'s hands at its tick in flight: the stick moving, the aim on screen. */
export function flying(i: number, tick: number): InputRecord {
	const t = tick / 60 + i * 0.91;
	return {
		v: NET_VERSION,
		tick,
		presses: [],
		stick: {
			intent: {
				pitch: Math.sin(t * 1.3) * 0.61,
				yaw: Math.cos(t * 0.7) * 0.33,
				roll: Math.sin(t * 2.1) * 0.87,
				throttle: 0.5 + Math.sin(t * 0.2) * 0.37,
				boost: false
			},
			foot: null
		},
		held: {
			fire: false,
			exitHeld: false,
			look: 0,
			aim: {
				point: { x: Math.sin(t) * 0.12345678, y: Math.cos(t) * 0.0987654 },
				limits: { x: 0.4363323129985824, y: 0.3141592653589793 }
			}
		}
	};
}

/**
 * The largest snapshot a seat is sent in a hosted second with `seats` players
 * flying: the room's own `snap` message, as it leaves the room.
 */
export function snapBytes(seats: number): number {
	const h = createHarness({
		players: seats,
		clock: 'host',
		script: (i, tick) => ({ record: flying(i, tick), pose: flown(i, tick) })
	});
	let most = 0;
	h.links[0]!.onMessage((m) => {
		if (m.kind === 'snap') most = Math.max(most, wireBytes(m));
	});
	h.run(1000);
	return most;
}

/** One end of a link that keeps what is sent on it and never answers. */
function captureLink(sent: RoomUp[]): Link<RoomUp, RoomDown> {
	return {
		send: (m) => void sent.push(m),
		onMessage: () => () => {},
		onClose: () => {},
		close: () => {},
		open: true
	};
}

/**
 * A message as a lossy pipe sends it at worst (spec section 4.3): the room has
 * acknowledged nothing, so it carries as many earlier records as fit ahead of
 * its own, up to the most a message holds (`RECORDS_MAX`).
 */
export function withRepeats(sent: readonly RoomUp[]): RoomUp[] {
	const earlier: WireRecord[] = [];
	return sent.map((m) => {
		if (m.kind !== 'input') return m;
		const room = Math.max(0, RECORDS_MAX - m.records.length);
		const repeats = room > 0 ? earlier.slice(-room) : [];
		earlier.push(...m.records);
		return { ...m, records: [...repeats, ...m.records] };
	});
}

/**
 * Bytes a second one client sends up while flying, its 60 records a second
 * three to a message with its pose: without the repeats (an ordered, reliable
 * pipe) or with them (a lossy pipe, nothing acknowledged).
 */
export function upBytesPerSecond(options: {
	readonly repeats: boolean;
	readonly seconds?: number;
}) {
	const seconds = options.seconds ?? 10;
	const sent: RoomUp[] = [];
	// `lossy` tells a client that repeats on its own (#1558) to do so; `withRepeats` fills any message still short.
	const link = Object.assign(captureLink(sent), { lossy: options.repeats });
	const client = createMpClient(link, { name: 'Pilot 1' });
	for (let tick = 0; tick < seconds * 60; tick++) client.send(flying(0, tick), flown(0, tick));
	const wire = options.repeats ? withRepeats(sent) : sent;
	const inputs = wire.filter((m) => m.kind === 'input');
	return inputs.reduce((sum, m) => sum + wireBytes(m), 0) / seconds;
}
