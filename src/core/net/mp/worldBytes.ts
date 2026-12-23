/**
 * A stepped world's bytes, measured (#2433; multiplayer spec section 11 rule
 * 6): what one client is sent and sends a second, in a real city of scripted
 * players (./crowd). Deterministic: a manual clock, simulated pipes, and JSON
 * on the wire. `worldBytes.test.ts` holds the budgets.
 *
 * Nobody predicts here: what a client works out for itself is not on the wire,
 * and stepping it would double the time this takes.
 */
import { STEP_MS } from '../../loop';
import { createWorld, joinWorld, seatOf, stepWorld } from '../../players/world';
import { stepReads, type RunRules } from '../../run';
import { sampleInput } from '../input';
import { createSnapReceiver, createSnapSender, type Snapshot } from '../snapshots';
import { viewOf } from '../view';
import { wireBytes } from './bytes';
import { createManualClock } from './clock';
import { cityRules, hands, starts } from './crowd';
import type { WireRecord } from './messages';
import { createSimTransport } from './sim';
import { toWire } from './wire';

/** A home connection to the host: 100 ms there and back, so the word for a snapshot is some two behind. */
const PIPE = { delay: 50 };
/** Ticks a snapshot, and records a message (spec section 4.3). */
const EVERY = 3;

export interface WorldBytes {
	/** Down, a second, the client sent most: every snapshot after its first. */
	readonly down: number;
	/** The largest first snapshot, whole: what joining costs. */
	readonly join: number;
	/** Up, a second, the client that sends most. */
	readonly up: number;
	/** Whole snapshots sent after a client's first, all clients'. */
	readonly keyframes: number;
}

interface Up {
	readonly kind: 'input';
	readonly records: readonly WireRecord[];
	readonly snap: number | null;
}
interface Down {
	readonly kind: 'snap';
	readonly ack: number;
	readonly snap: Snapshot;
}

export function measureWorldBytes(
	players: number,
	seconds: number,
	rules: RunRules = cityRules()
): WorldBytes {
	const clock = createManualClock();
	const id = (k: number) => `p${k}`;
	let world = createWorld(starts(rules, 0), id(0));
	for (let k = 1; k < players; k++) world = joinWorld(world, id(k), starts(rules, k));
	const seats = Array.from({ length: players }, (_, k) => {
		const pipe = createSimTransport<Up, Down>(clock, { ...PIPE, seed: k + 1 });
		const [sender, receiver] = [createSnapSender(), createSnapReceiver()];
		pipe.server.onMessage((m) => sender.acked(m.snap));
		pipe.client.onMessage((m) => void receiver.take(m.snap));
		return { pipe, sender, receiver, records: [] as WireRecord[], down: 0, join: 0, up: 0 };
	});
	let keyframes = 0;
	for (let t = 1; t <= seconds * 60; t++) {
		clock.advance(STEP_MS);
		// The crowd's hands, and the mouse's aim they do without.
		const aim = { x: Math.sin(t / 41) * 0.2, y: Math.cos(t / 31) * 0.1 };
		const inputs = Object.fromEntries(seats.map((_, k) => [id(k), hands(k, t)]));
		seats.forEach((s, k) => {
			const record = toWire(sampleInput(hands(k, t), t, stepReads(seatOf(world, id(k)), rules)));
			s.records.push({ ...record, held: { ...record.held, aim } });
			if (t % EVERY) return;
			const up: Up = { kind: 'input', records: s.records.splice(0), snap: s.receiver.tick };
			s.up += wireBytes(up);
			s.pipe.client.send(up);
		});
		const out = stepWorld(world, inputs, rules);
		world = out.world;
		seats.forEach((s, k) => {
			s.sender.happened(t, out.events);
			if (t % EVERY) return;
			const snap = s.sender.send(t, viewOf(world, id(k), rules));
			const down: Down = { kind: 'snap', ack: t, snap };
			const bytes = wireBytes(down);
			if (!s.join) s.join = bytes;
			else {
				s.down += bytes;
				if (snap.base === null) keyframes++;
			}
			s.pipe.server.send(down);
		});
	}
	const most = (of: (s: (typeof seats)[number]) => number) => Math.max(...seats.map(of));
	return {
		down: most((s) => s.down) / seconds,
		join: most((s) => s.join),
		up: most((s) => s.up) / seconds,
		keyframes
	};
}
