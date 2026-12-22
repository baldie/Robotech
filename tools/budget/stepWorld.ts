// `npm run budget:world` (#2429, multiplayer spec section 11 rule 6). A stub.
export interface WorldBudget {
	/** Median milliseconds one tick of the world takes, by how many players it holds. */
	readonly msPerTick: Readonly<Record<number, number>>;
	/** Heap bytes one world of 8 holds, its city's rules with it. Recorded, not judged. */
	readonly heapWorld: number;
	readonly note: string;
}

/** Past this many times a stored figure, the tick is over budget. */
export const WORLD_SLACK = 2;

export function judgeWorld(
	_measured: Pick<WorldBudget, 'msPerTick'>,
	_budget: WorldBudget
): string[] {
	return [];
}

/** Steps a world of `players` scripted players for `ticks` ticks: the median ms a tick, and how far its clock went. */
export function measureWorld(_players: number, _ticks: number): { ms: number; clock: number } {
	return { ms: 0, clock: 0 };
}
