// How many workers run at once (#3487). Keel sets the numbers in the `workers`
// block of `pace.json` on the `keel-data` branch (docs/direction/pace.md), with
// no PR; dispatch reads them here. The limits stay in code, so the file can
// only move the numbers inside them, and it has no say over LOCAL_CAP.

/** Building slots (fixers included) by who builds, and review slots. */
export interface WorkerCounts {
	claude: number;
	agy: number;
	review: number;
}

export interface Workers extends WorkerCounts {
	/** Where the numbers came from, in words; dispatch prints it. */
	from: string;
}

/** Limits on the numbers the file sets; `building` is `claude` + `agy`. */
export const WORKER_LIMITS = {
	building: { min: 3, max: 8 },
	agy: { min: 0, max: 2 },
	review: { min: 2, max: 5 }
} as const;

/** The branch and file Keel sets them in. */
export const PACE_BRANCH = 'keel-data';
export const PACE_FILE = 'pace.json';
const WHERE = `${PACE_FILE} on ${PACE_BRANCH}`;

/** A pace older than this counts for nothing, as for the other roles. */
export const PACE_MAX_AGE_MS = 24 * 3_600_000;
/** How far ahead of now `changed_at` may be: clocks differ, but a typo must not last for ever. */
const PACE_MAX_AHEAD_MS = 3_600_000;

const clamp = (n: number, { min, max }: { min: number; max: number }) =>
	Math.min(max, Math.max(min, n));

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

/** The numbers in the code, and why they are used. */
export function codeWorkers(code: WorkerCounts, why: string): Workers {
	return { ...code, from: `the code, because ${why}` };
}

/**
 * The worker numbers in a pace file's text, each pulled back inside its limits;
 * or the ones in the code, saying why, when the file or its block is missing,
 * broken or more than 24 hours old. `text` is null when there is no file. Pure.
 */
export function readWorkers(text: string | null, now: Date, code: WorkerCounts): Workers {
	const fallback = (why: string) => codeWorkers(code, why);
	if (text === null) return fallback(`${WHERE} is missing`);
	let pace: unknown;
	try {
		pace = JSON.parse(text);
	} catch {
		return fallback(`${WHERE} is not valid JSON`);
	}
	if (!isRecord(pace)) return fallback(`${WHERE} is not a JSON object`);
	const block = pace['workers'];
	if (block === undefined) return fallback(`${WHERE} has no workers block`);
	if (!isRecord(block)) return fallback(`the workers block of ${WHERE} is not an object`);
	const { claude, agy, review } = block;
	if (!Number.isInteger(claude) || !Number.isInteger(agy) || !Number.isInteger(review)) {
		return fallback(`the workers block of ${WHERE} needs whole numbers for claude, agy and review`);
	}
	const changed = pace['changed_at'];
	const at = typeof changed === 'string' ? Date.parse(changed) : NaN;
	if (Number.isNaN(at)) return fallback(`${WHERE} has no valid changed_at`);
	const age = now.getTime() - at;
	if (age > PACE_MAX_AGE_MS) return fallback(`${WHERE} is over 24 h old (${String(changed)})`);
	if (age < -PACE_MAX_AHEAD_MS) {
		return fallback(`${WHERE} has a changed_at in the future (${String(changed)})`);
	}

	const asked = { claude, agy, review } as WorkerCounts;
	// AGY first: Claude then fills what the building limits leave.
	const agyIn = clamp(asked.agy, WORKER_LIMITS.agy);
	const { min, max } = WORKER_LIMITS.building;
	const used: WorkerCounts = {
		claude: clamp(asked.claude, { min: min - agyIn, max: max - agyIn }),
		agy: agyIn,
		review: clamp(asked.review, WORKER_LIMITS.review)
	};
	const pulled = (['claude', 'agy', 'review'] as const)
		.filter((k) => used[k] !== asked[k])
		.map((k) => `${k} ${asked[k]} to ${used[k]}`);
	return {
		...used,
		from:
			`${WHERE}, changed ${String(changed)}` +
			(pulled.length ? `; pulled back inside the limits: ${pulled.join(', ')}` : '')
	};
}
