/**
 * Player crashes, kept on the device (#1429). Core-free on purpose: it loads
 * first (src/boot.ts) and must not need anything that could itself fail.
 *
 * The last `CRASH_CAP` distinct errors live in localStorage under `CRASH_KEY`,
 * deduplicated by message plus the stack's top frame. Each holds the message,
 * the stack (at most `STACK_MAX` characters), the build commit, the user agent
 * and the screen's size and DPR: no personal data. Nothing leaves the device
 * unless the player taps the report link, which opens a prefilled GitHub issue
 * that they still have to submit themselves.
 */

/** localStorage key. */
export const CRASH_KEY = 'robotech.crashes';
/** How many distinct errors are kept, newest last. */
export const CRASH_CAP = 5;
/** A stored stack's ceiling, in characters (the issue's 2 KB). */
export const STACK_MAX = 2048;
/** GitHub answers 414 a little past 8 KB of URL; stay well inside it. */
export const URL_MAX = 7500;
/** Where a report goes. */
export const NEW_ISSUE = 'https://github.com/baldie/Robotech/issues/new';

export interface CrashEntry {
	message: string;
	stack: string;
	/** The build's commit, or `dev`. */
	commit: string;
	userAgent: string;
	/** `390x844@3`: CSS pixels and device pixel ratio. */
	screen: string;
	/** ISO time of the latest occurrence. */
	time: string;
	/** How far prediction and server had been apart (#2432), on a page that predicts. */
	desync?: string;
	/** How many times it happened. */
	count: number;
}

/** What the page knows about itself, passed in so tests need no browser. */
export interface CrashContext {
	commit: string;
	userAgent: string;
	screen: string;
	time: string;
	desync?: string;
}

/** The storage this needs: localStorage, or a fake. */
export type CrashStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The first line of a stack that names a place in code, not the message. */
export function topFrame(stack: string): string {
	for (const line of stack.split('\n')) {
		const trimmed = line.trim();
		// V8: `at f (url:1:2)`; Firefox and Safari: `f@url:1:2`.
		if (/^at\s/.test(trimmed) || /@\S+:\d+/.test(trimmed)) return trimmed;
	}
	return '';
}

/** Two errors are the same when their message and top frame are. */
export function crashKey(entry: Pick<CrashEntry, 'message' | 'stack'>): string {
	return `${entry.message}\n${topFrame(entry.stack)}`;
}

/** Turn whatever was thrown (an Error, a string, a rejected anything) into an entry. */
export function describeCrash(thrown: unknown, context: CrashContext, fallback = ''): CrashEntry {
	let message = fallback;
	let stack = '';
	if (thrown instanceof Error) {
		message = `${thrown.name}: ${thrown.message}`;
		stack = thrown.stack ?? '';
	} else if (thrown !== undefined && thrown !== null) {
		try {
			message = typeof thrown === 'string' ? thrown : JSON.stringify(thrown) || String(thrown);
		} catch {
			message = String(thrown);
		}
	}
	return {
		message: (message || 'Unknown error').slice(0, 500),
		stack: stack.slice(0, STACK_MAX),
		...context,
		count: 1
	};
}

/** Add one, dedupe it onto an earlier twin (moved to the end), keep the newest `cap`. */
export function addCrash(list: readonly CrashEntry[], entry: CrashEntry, cap = CRASH_CAP) {
	const key = crashKey(entry);
	const twin = list.find((old) => crashKey(old) === key);
	const rest = list.filter((old) => old !== twin);
	const next = twin ? { ...entry, count: twin.count + entry.count } : entry;
	return [...rest, next].slice(-cap);
}

function isEntry(value: unknown): value is CrashEntry {
	const entry = value as CrashEntry;
	return (
		!!entry &&
		typeof entry.message === 'string' &&
		typeof entry.stack === 'string' &&
		typeof entry.count === 'number'
	);
}

/** The stored list; empty when there is none, it is unreadable or storage is off. */
export function loadCrashes(storage: CrashStorage | null): CrashEntry[] {
	try {
		const parsed: unknown = JSON.parse(storage?.getItem(CRASH_KEY) ?? '[]');
		return Array.isArray(parsed) ? parsed.filter(isEntry).slice(-CRASH_CAP) : [];
	} catch {
		return [];
	}
}

/** Store one more. Never throws: a full or blocked storage just keeps nothing. */
export function recordCrash(storage: CrashStorage | null, entry: CrashEntry): CrashEntry[] {
	const next = addCrash(loadCrashes(storage), entry);
	try {
		storage?.setItem(CRASH_KEY, JSON.stringify(next));
	} catch {
		// Quota or privacy mode: the in-page fallback still has the entry.
	}
	return next;
}

export function clearCrashes(storage: CrashStorage | null) {
	try {
		storage?.removeItem(CRASH_KEY);
	} catch {
		// Nothing to do.
	}
}

function issueBody(entry: CrashEntry, stack: string, others: number) {
	return [
		'The game reported an error on my device.',
		'',
		'What I was doing: ',
		'',
		`**Error:** ${entry.message}`,
		`**Build:** ${entry.commit}`,
		`**Seen:** ${entry.count}× · last ${entry.time}`,
		`**Device:** ${entry.userAgent}`,
		`**Screen:** ${entry.screen}`,
		entry.desync ? `**Desync:** ${entry.desync}` : '',
		others > 0 ? `**Other errors stored:** ${others}` : '',
		'',
		'```',
		stack || '(no stack)',
		'```'
	]
		.filter((line, i, all) => line !== '' || all[i - 1] !== '')
		.join('\n');
}

/**
 * The prefilled new-issue link for one entry, under `max` characters: the
 * stack is cut first (whole lines from the bottom, then characters), then the
 * message and user agent, so the link always opens.
 */
export function reportUrl(entry: CrashEntry, others = 0, max = URL_MAX): string {
	const build = (e: CrashEntry, stack: string) => {
		const query = new URLSearchParams({
			labels: 'bug',
			title: `Crash: ${e.message}`.slice(0, 120),
			body: issueBody(e, stack, others)
		});
		return `${NEW_ISSUE}?${query.toString()}`;
	};
	let lines = entry.stack.split('\n');
	let url = build(entry, entry.stack);
	while (url.length > max && lines.length > 1) {
		lines = lines.slice(0, -1);
		url = build(entry, `${lines.join('\n')}\n…`);
	}
	let stack = lines.join('\n');
	while (url.length > max && stack.length > 0) {
		stack = stack.slice(0, Math.floor(stack.length * 0.8));
		url = build(entry, stack ? `${stack}…` : '');
	}
	let short = entry;
	while (url.length > max && (short.message.length > 1 || short.userAgent.length > 1)) {
		short = {
			...short,
			message: short.message.slice(0, Math.ceil(short.message.length / 2)),
			userAgent: short.userAgent.slice(0, Math.ceil(short.userAgent.length / 2))
		};
		url = build(short, '');
	}
	return url;
}
