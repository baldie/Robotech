/**
 * What a search over Scout weights would take at a measured pace (#4051, ../colony-v2.md §9):
 * whether it fits its time, and by how much not. It opens no town and plays nothing.
 */

/** §9's least for the first search, and its provisional time. */
export const LEAST = {
	starts: 2,
	generations: 5,
	vectors: 8,
	towns: 2,
	wallMs: 2 * 3_600_000
} as const;

export interface Plan {
	/** Searches apart, generations in each, vectors in each of those, and towns each vector plays. */
	readonly starts: number;
	readonly generations: number;
	readonly vectors: number;
	readonly towns: number;
	/** Encounters of a vector in one town, by how many Invid are in them. */
	readonly perTown: Readonly<Record<number, number>>;
	/** Arms beside the vectors, played once for every town of a generation: today's Directed, the muted ones. */
	readonly controls: number;
	readonly wallMs: number;
	/** Kept back of the time, for what goes slower than it was measured. */
	readonly spare: number;
}
/** Encounters an hour, by how many Invid are in them, at the workers the search is to have: start-up and audits in it. */
export type Pace = Readonly<Record<number, number>>;

export interface Estimate {
	readonly encounters: number;
	readonly hours: number;
	/** The time there is once `spare` is taken off, h. */
	readonly within: number;
	readonly fits: boolean;
	/** Hours too many; 0 if it fits. */
	readonly short: number;
	/** Whole generations of one search in an hour of all the workers. */
	readonly generationsPerHour: number;
	/** The most encounters a vector could have in a town and fit, in the same shares: below 1 of a size is none. */
	readonly mostPerTown: number;
	/** What of the plan is less than §9 asks for. */
	readonly under: readonly string[];
}

export function estimate(plan: Plan, pace: Pace): Estimate {
	const { starts, generations, vectors, towns, perTown, controls, wallMs, spare } = plan;
	for (const [k, v] of Object.entries({ starts, generations, vectors, towns }))
		if (!(Number.isInteger(v) && v > 0)) throw new Error(`${k}: ${v} is no count`);
	if (!(Number.isInteger(controls) && controls >= 0)) throw new Error(`controls: ${controls}`);
	if (!(spare >= 0 && spare < 1)) throw new Error(`spare: ${spare} is no share`);
	if (!(wallMs > 0)) throw new Error(`wallMs: ${wallMs}`);
	const sizes = Object.entries(perTown).filter(([, n]) => n > 0);
	const each = sizes.reduce((n, [, m]) => n + m, 0);
	if (!each) throw new Error('No encounters in a town');
	const perVector = sizes.reduce((h, [size, n]) => {
		const rate = pace[Number(size)];
		if (!(rate && rate > 0 && Number.isFinite(rate)))
			throw new Error(`Nobody has measured ${size} Invid`);
		return h + n / rate;
	}, 0);
	const played = (vectors + controls) * towns;
	const generationHours = perVector * played;
	const hours = generationHours * starts * generations;
	const within = (wallMs / 3_600_000) * (1 - spare);
	return {
		encounters: each * played * starts * generations,
		...{ hours, within, fits: hours <= within, short: Math.max(0, hours - within) },
		generationsPerHour: 1 / generationHours,
		mostPerTown: Math.floor((each * within) / hours + 1e-9),
		under: (['starts', 'generations', 'vectors', 'towns'] as const)
			.filter((k) => plan[k] < LEAST[k])
			.map((k) => `${plan[k]} ${k}, not ${LEAST[k]}`)
	};
}
