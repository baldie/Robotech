// Splits the visual shots across CI's parallel `visual` runners (#287).
// Greedy, longest first: each shot goes to the shard with the least work so
// far, weighed by its measured CI seconds. Deterministic, so every runner
// computes the same split on its own and no shot runs twice or not at all.

export interface Shard {
	/** 1-based. */
	index: number;
	count: number;
}

export function parseShard(text: string): Shard {
	const m = /^(\d+)\/(\d+)$/.exec(text);
	const index = Number(m?.[1]);
	const count = Number(m?.[2]);
	if (!m || count < 1 || index < 1 || index > count) {
		throw new Error(`--shard wants i/n with 1 <= i <= n, got "${text}"`);
	}
	return { index, count };
}

/** The shots shard `index` of `count` runs, in their listed order. */
export function shardOf<T extends { name: string; seconds: number }>(
	shots: readonly T[],
	index: number,
	count: number
): T[] {
	const load = new Array<number>(count).fill(0);
	const home = new Map<string, number>();
	const heaviest = [...shots].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
	for (const shot of heaviest) {
		const lightest = load.indexOf(Math.min(...load));
		load[lightest]! += shot.seconds;
		home.set(shot.name, lightest + 1);
	}
	return shots.filter((s) => home.get(s.name) === index);
}
