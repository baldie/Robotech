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

// AGY's own allowances (#4512). AGY builds on two: Gemini, and the Claude
// models it falls back to. When neither can start a job its launcher starts
// nothing, so dispatch sets AGY's slots to 0 rather than hold a ticket for it.
// Tower's `usage.json` on `keel-data` carries the percent REMAINING.

export const USAGE_FILE = 'usage.json';

/** The launcher's floors, percent remaining, read from it on 2027-01-02. A job starts only when BOTH its window and its week are at or over the floor. */
export const AGY_FLOOR_FIVE_HOUR = 15;
export const AGY_FLOOR_WEEK = 15;
/** Gemini's week only: when it resets within this long (and has not reset), its floor is lower. */
export const GEMINI_WEEK_RESET_SOON_MS = 48 * 3_600_000;
export const GEMINI_WEEK_FLOOR_RESET_SOON = 5;
/** Used when `usage.json` gives no `stale_after_minutes`. */
const DEFAULT_STALE_MINUTES = 60;

interface Window {
	remaining: number;
	resetsAt: number;
}

function readWindow(v: unknown): Window | null {
	if (!isRecord(v)) return null;
	const remaining = v['remaining_percentage'];
	const at = typeof v['resets_at'] === 'string' ? Date.parse(v['resets_at']) : NaN;
	if (typeof remaining !== 'number' || !Number.isFinite(remaining)) return null;
	return { remaining, resetsAt: at };
}

/** Whether a window is under its floor now. Unreadable, or past its reset: not low. */
function windowLow(w: Window | null, floor: number, now: Date): boolean {
	if (w === null) return false;
	if (!Number.isNaN(w.resetsAt) && w.resetsAt <= now.getTime()) return false;
	return w.remaining < floor;
}

/** Why an allowance cannot start a job, or null when it can (or cannot be told). */
function lowReason(
	name: string,
	five: Window | null,
	week: Window | null,
	weekFloor: number,
	now: Date
): string | null {
	const parts: string[] = [];
	if (windowLow(five, AGY_FLOOR_FIVE_HOUR, now)) {
		parts.push(`5 h ${five!.remaining}% under ${AGY_FLOOR_FIVE_HOUR}%`);
	}
	if (windowLow(week, weekFloor, now)) parts.push(`week ${week!.remaining}% under ${weekFloor}%`);
	return parts.length ? `${name} ${parts.join(', ')}` : null;
}

/**
 * The reason AGY's slots should be 0: the text of `usage.json` says neither
 * Gemini nor the Claude models can start a job. Null when either can, or when
 * the file is missing, broken, has no `agy` block or is past its
 * `stale_after_minutes`: then the pace file's number stands. Pure.
 */
export function agyLowReason(text: string | null, now: Date): string | null {
	if (text === null) return null;
	let usage: unknown;
	try {
		usage = JSON.parse(text);
	} catch {
		return null;
	}
	if (!isRecord(usage)) return null;
	const agy = usage['agy'];
	if (!isRecord(agy)) return null;
	const stamp = agy['updated_at'] ?? usage['updated_at'];
	const at = typeof stamp === 'string' ? Date.parse(stamp) : NaN;
	if (Number.isNaN(at)) return null;
	const minutes = usage['stale_after_minutes'];
	const stale =
		(typeof minutes === 'number' && minutes > 0 ? minutes : DEFAULT_STALE_MINUTES) * 60_000;
	if (now.getTime() - at > stale) return null;

	const geminiWeek = readWindow(agy['seven_day']);
	const soon =
		geminiWeek !== null &&
		!Number.isNaN(geminiWeek.resetsAt) &&
		geminiWeek.resetsAt > now.getTime() &&
		geminiWeek.resetsAt - now.getTime() <= GEMINI_WEEK_RESET_SOON_MS;
	const gemini = lowReason(
		'Gemini',
		readWindow(agy['five_hour']),
		geminiWeek,
		soon ? GEMINI_WEEK_FLOOR_RESET_SOON : AGY_FLOOR_WEEK,
		now
	);
	const models = agy['claude_models'];
	const claude = isRecord(models)
		? lowReason(
				'Claude models',
				readWindow(models['five_hour']),
				readWindow(models['seven_day']),
				AGY_FLOOR_WEEK,
				now
			)
		: null;
	if (gemini === null || claude === null) return null;
	return `${gemini}; ${claude}`;
}

/** The workers with AGY at 0 when both its allowances are low, saying when and why. Pure. */
export function withAgyUsage(workers: Workers, usageText: string | null, now: Date): Workers {
	const why = agyLowReason(usageText, now);
	if (why === null || workers.agy === 0) return workers;
	return {
		...workers,
		agy: 0,
		from: `${workers.from}; AGY set to 0 at ${now.toISOString()}, ${why}`
	};
}
