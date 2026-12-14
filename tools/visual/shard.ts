// Splits the visual shots across CI's parallel `visual` runners (#287).
// Greedy, longest first: each shot goes to the shard with the least work so
// far, weighed by its measured CI seconds. Deterministic, so every runner
// computes the same split on its own and no shot runs twice or not at all.
//
// With a budget (#1430), a shot goes to the lightest shard whose budgeted
// cost (its shots' capture deadlines) still fits under the budget's max, so
// the split stays even in real seconds and no shard can outrun its job's
// timeout even if every shot ran to its deadline. Only when none fits does it
// fall back to the lightest.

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

export interface ShardBudget<T> {
	/** What a shot costs against the budget (the capture's deadline, ms). */
	of(shot: T): number;
	/** The most a shard may hold. */
	max: number;
}

/** The shots shard `index` of `count` runs, in their listed order. */
export function shardOf<T extends { name: string; seconds: number }>(
	shots: readonly T[],
	index: number,
	count: number,
	budget?: ShardBudget<NoInfer<T>>
): T[] {
	const load = new Array<number>(count).fill(0);
	const spent = new Array<number>(count).fill(0);
	const home = new Map<string, number>();
	const heaviest = [...shots].sort((a, b) => b.seconds - a.seconds || a.name.localeCompare(b.name));
	for (const shot of heaviest) {
		const cost = budget?.of(shot) ?? 0;
		const fits = load.map((_, i) => i).filter((i) => !budget || spent[i]! + cost <= budget.max);
		const open = fits.length > 0 ? fits : load.map((_, i) => i);
		const lightest = open.reduce((best, i) => (load[i]! < load[best]! ? i : best), open[0]!);
		load[lightest]! += shot.seconds;
		spent[lightest]! += cost;
		home.set(shot.name, lightest + 1);
	}
	return shots.filter((s) => home.get(s.name) === index);
}
