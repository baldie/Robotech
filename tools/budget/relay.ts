// `npm run budget:relay` (#1799, multiplayer spec section 11 rule 6): the
// relay's own cost. Milliseconds in node are a budget file, not a Vitest
// assertion: the room (core/net/mp/room, what `npm run mp:server` holds) is
// ticked with 8 seats sending as pages do, the median over many runs is
// compared with `tools/budget/relay.json`, and it fails at twice the stored
// figure, so a doubling is caught and a noisy runner is not. The heap for 8
// seats and for 8 rooms is recorded beside it, not judged.
//
//   npm run budget:relay                 (measure and judge)
//   npm run budget:relay -- --update     (store today's numbers)
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { MP_VERSION } from '../../src/core/net/mp/messages.ts';
import { createRoom } from '../../src/core/net/mp/room.ts';
import { line, record } from '../../src/core/net/mp/script.checks.ts';
import { toWire } from '../../src/core/net/mp/wire.ts';

export const RELAY_PATH = resolve(import.meta.dirname, 'relay.json');

export interface RelayMeasure {
	/** Median milliseconds one room tick takes with 8 seats. */
	readonly msPerTick: number;
	/** Heap bytes held by one room of 8 seats. */
	readonly heapRoom: number;
	/** Heap bytes held by 8 rooms of 8 seats. */
	readonly heapRooms: number;
}

export interface RelayBudget extends RelayMeasure {
	readonly seats: number;
	readonly note: string;
}

/** Past this many times the stored figure, the tick is over budget. */
export const RELAY_SLACK = 2;

export function judgeRelay(measured: RelayMeasure, budget: RelayBudget): string[] {
	const most = budget.msPerTick * RELAY_SLACK;
	return measured.msPerTick > most
		? [
				`The room takes ${round(measured.msPerTick)} ms a tick for ${budget.seats} seats, past ${RELAY_SLACK}x the stored ${budget.msPerTick} ms.`
			]
		: [];
}

const round = (ms: number) => Number(ms.toPrecision(3));

/** A room of `seats` seats, each welcomed: returns the room and a function sending one tick of every seat's hands. */
function seatedRoom(seats: number) {
	const room = createRoom({ seats });
	for (let s = 1; s <= seats; s++)
		room.receive(s, { kind: 'hello', v: MP_VERSION, name: `Pilot ${s}` });
	const batches = new Map<number, ReturnType<typeof toWire>[]>();
	/** Every seat's record for client tick `t`; every third goes as a message with its pose, as a page sends. */
	const send = (t: number) => {
		for (let s = 1; s <= seats; s++) {
			const batch = batches.get(s) ?? [];
			batch.push(toWire(record(t)));
			if (batch.length < 3) {
				batches.set(s, batch);
				continue;
			}
			room.receive(s, { kind: 'input', records: batch, pose: line(s - 1, t) });
			batches.set(s, []);
		}
	};
	return { room, send };
}

/** Ticks a room of `seats` seats for `ticks` ticks, each seat sending as a page does. Median ms a tick, its sends included. */
export function measureRelay(seats: number, ticks: number): number {
	const { room, send } = seatedRoom(seats);
	const times: number[] = [];
	for (let t = 1; t <= ticks; t++) {
		const start = performance.now();
		send(t);
		room.tick();
		times.push(performance.now() - start);
	}
	times.sort((a, b) => a - b);
	return times[Math.floor(times.length / 2)] ?? 0;
}

/** Heap bytes `rooms` rooms of 8 seats hold after a minute of play (needs `--expose-gc` to be steady). */
function measureHeap(rooms: number): number {
	const gc = (globalThis as { gc?: () => void }).gc;
	gc?.();
	const before = process.memoryUsage().heapUsed;
	const held = Array.from({ length: rooms }, () => seatedRoom(8));
	for (let t = 1; t <= 3600; t++)
		for (const r of held) {
			r.send(t);
			r.room.tick();
		}
	gc?.();
	const after = process.memoryUsage().heapUsed;
	return held.length ? Math.max(0, after - before) : 0;
}

/** The median of the medians of `runs` runs: the stopwatch's noise, mostly gone. */
export function measure(runs = 15): RelayMeasure {
	measureRelay(8, 600);
	const medians = Array.from({ length: runs }, () => measureRelay(8, 600)).sort((a, b) => a - b);
	return {
		msPerTick: round(medians[Math.floor(runs / 2)]!),
		heapRoom: measureHeap(1),
		heapRooms: measureHeap(8)
	};
}

function main(argv: readonly string[]) {
	const measured = measure();
	const line = `${round(measured.msPerTick)} ms a tick for 8 seats; heap ${(measured.heapRoom / 1e6).toFixed(2)} MB for a room, ${(measured.heapRooms / 1e6).toFixed(2)} MB for 8`;
	if (argv.includes('--update')) {
		const budget: RelayBudget = {
			seats: 8,
			...measured,
			note: 'npm run budget:relay -- --update (#1799). Fails past 2x msPerTick; the heap is recorded, not judged.'
		};
		writeFileSync(RELAY_PATH, `${JSON.stringify(budget, null, '\t')}\n`);
		console.log(`Stored: ${line}`);
		return 0;
	}
	const budget = JSON.parse(readFileSync(RELAY_PATH, 'utf8')) as RelayBudget;
	const over = judgeRelay(measured, budget);
	console.log(
		`Relay: ${line} (budget ${budget.msPerTick} ms, fails past ${round(budget.msPerTick * RELAY_SLACK)})`
	);
	for (const o of over) console.error(o);
	return over.length ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
	process.exit(main(process.argv.slice(2)));
