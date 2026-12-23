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
		park: 0,
		x: Math.cos(t * 0.29) * 812.3456789 + i * 53.21,
		y: 140.123456789 + Math.sin(t * 1.1) * 23.45,
		z: Math.sin(t * 0.29) * 812.3456789 - i * 31.7,
		qx: Math.sin(bank) * Math.cos(half) * 0.5,
		qy: Math.sin(half),
		qz: Math.sin(bank) * 0.5,
		qw: Math.cos(half) * Math.cos(bank)
	};
}

/**
 * Player `i` on foot at its tick (#1758): the pilot walking circles round the
 * craft they left parked, every number a full float. The parked craft stands
 * still, as a parked craft does, in a form partway nowhere (Guardian, settled)
 * and turned off true; `parked: false` leaves it out, the pose as it was
 * before #1737 sent the craft.
 */
export function walked(i: number, tick: number, options: { parked?: boolean } = {}): Pose {
	const t = tick / 60 + i * 1.37;
	const cx = -884.5123456789 + i * 53.21;
	const cz = -57.2123456789 - i * 31.7;
	const half = (t * 0.5 + i) / 2;
	const turn = 0.3123456789 + i * 0.7;
	return {
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: cx + Math.cos(t * 0.5) * 9.876543219,
		y: 7.9123456789 + i * 0.123456789,
		z: cz + Math.sin(t * 0.5) * 9.876543219,
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half),
		...(options.parked !== false && {
			parked: {
				form: 'guardian',
				progress: 1,
				stand: 0,
				park: 1,
				x: cx,
				y: 7.9123456789 + i * 0.123456789,
				z: cz,
				qx: 0.0123456789,
				qy: Math.sin(turn),
				qz: -0.0098765432,
				qw: Math.cos(turn)
			}
		})
	};
}

/** Player `i`'s hands at its tick on foot (#1758): walking and turning, the flight stick at rest. */
export function walking(i: number, tick: number): InputRecord {
	const t = tick / 60 + i * 0.91;
	return {
		v: NET_VERSION,
		tick,
		presses: [],
		stick: {
			intent: { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false },
			foot: {
				forward: 0.5 + Math.sin(t * 0.9) * 0.4123456789,
				right: Math.cos(t * 0.6) * 0.2345678912,
				turn: Math.sin(t * 1.7) * 0.6789123456,
				tilt: Math.cos(t * 0.4) * 0.1234567891,
				sprint: false
			}
		},
		held: {
			fire: false,
			transformDown: false,
			exitDown: false,
			look: 0,
			aim: {
				point: { x: Math.sin(t) * 0.12345678, y: Math.cos(t) * 0.0987654 },
				limits: { x: 0.4363323129985824, y: 0.3141592653589793 }
			}
		}
	};
}

/** What every seat does while it is measured: flies, or walks round its parked craft (#1758). */
export type Doing = 'flying' | 'walking' | 'walking, nothing parked';

/** Player `i`'s record and pose at its tick, doing `doing`. */
export function scripted(doing: Doing, i: number, tick: number) {
	if (doing === 'flying') return { record: flying(i, tick), pose: flown(i, tick) };
	return {
		record: walking(i, tick),
		pose: walked(i, tick, { parked: doing === 'walking' })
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
			transformDown: false,
			exitDown: false,
			look: 0,
			aim: {
				point: { x: Math.sin(t) * 0.12345678, y: Math.cos(t) * 0.0987654 },
				limits: { x: 0.4363323129985824, y: 0.3141592653589793 }
			}
		}
	};
}

/**
 * Snapshots from the room's first second are not measured (#1758): every seat
 * joins then, and a seat already on foot sends its parked craft the first
 * time, all in one snapshot, as eight pilots getting out on one tick would.
 * After it a parked craft rides only when it changes, and once a second
 * staggered by seat (core/net/mp/parked): the snapshot a second of play sends.
 */
const SETTLED = 60;

/**
 * The largest snapshot a seat is sent in a hosted second with `seats` players
 * flying (or on foot, #1758): the room's own `snap` message, as it leaves the room.
 */
export function snapBytes(seats: number, doing: Doing = 'flying'): number {
	const h = createHarness({
		players: seats,
		clock: 'host',
		script: (i, tick) => scripted(doing, i, tick)
	});
	let most = 0;
	h.links[0]!.onMessage((m) => {
		if (m.kind === 'snap' && m.data[0]! >= SETTLED) most = Math.max(most, wireBytes(m));
	});
	// Three seconds: the first to settle, two measured (each seat's parked craft rides again in each).
	h.run(3000);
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
	/** Flying (the default), or on foot round a parked craft (#1758). */
	readonly doing?: Doing;
}) {
	const doing = options.doing ?? 'flying';
	const seconds = options.seconds ?? 10;
	const sent: RoomUp[] = [];
	// `lossy` tells a client that repeats on its own (#1558) to do so; `withRepeats` fills any message still short.
	const link = Object.assign(captureLink(sent), { lossy: options.repeats });
	const client = createMpClient(link, { name: 'Pilot 1' });
	for (let tick = 0; tick < seconds * 60; tick++) {
		const { record, pose } = scripted(doing, 0, tick);
		client.send(record, pose);
	}
	const wire = options.repeats ? withRepeats(sent) : sent;
	const inputs = wire.filter((m) => m.kind === 'input');
	return inputs.reduce((sum, m) => sum + wireBytes(m), 0) / seconds;
}
