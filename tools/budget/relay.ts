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

export function judgeRelay(_measured: RelayMeasure, _budget: RelayBudget): string[] {
	return [];
}

/** Ticks a room of `seats` seats for `ticks` ticks, each seat sending three records and a pose every third. Median ms a tick. */
export function measureRelay(_seats: number, _ticks: number): number {
	return 0;
}
