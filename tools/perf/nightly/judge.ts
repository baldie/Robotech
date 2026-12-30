// What a night's numbers mean (#3865). Pure: numbers and past nights in, a
// verdict out; nothing here runs a browser or reads a clock.
import { SET_VERSION } from './scenes.ts';

/** One fresh load of a scene. A still view gives `frame`; a fight gives `frames`, `marks`, `lines` and `play`. */
export interface Load {
	readonly renderer: string;
	/** Share of the PC's processor in use while it ran, 0 to 1: other work shows here. */
	readonly busy: number;
	/** ms between frames, the median. */
	readonly frame?: number;
	/** ms of main-thread work, every timed frame in order. */
	readonly frames?: readonly number[];
	/** Where each named part of a fight begins and ends in `frames`. */
	readonly marks?: readonly { readonly name: string; readonly from: number; readonly to: number }[];
	/** How the fight went, a line a step (render/perfPlay), and its fingerprint. */
	readonly lines?: readonly string[];
	readonly play?: string;
	/** Written down, never judged. */
	readonly also: Readonly<Record<string, number>>;
}

/** A number of the night, ms: its value and the lowest and highest load. */
export interface Reading {
	readonly ms: number;
	readonly lo: number;
	readonly hi: number;
}

export interface Measured {
	readonly readings: Readonly<Record<string, Reading>>;
	readonly also: Readonly<Record<string, number>>;
	/** A fight's fingerprint; `differs` when its own loads did not play alike. */
	readonly play?: string;
}

export const DIFFERS = 'differs';

export type Verdict =
	| 'ok'
	/** Nothing to compare with yet. */
	| 'first'
	/** The fight played out differently from the last night's: a new baseline. */
	| 'not comparable'
	/** Slower once, not when run again. */
	| 'noise'
	| 'slower'
	/** Slower, and so is the old build. */
	| 'pc'
	/** It could not be timed, twice in a row. */
	| 'failed';

export interface Over {
	readonly reading: string;
	readonly ms: number;
	/** The highest of the nights it is held against. */
	readonly was: number;
}

export interface SceneNight extends Measured {
	readonly verdict: Verdict;
	/** What was slower, the worst first. */
	readonly over?: readonly Over[];
	/** Why it could not be timed. */
	readonly why?: string;
}

export interface Machine {
	readonly card: string;
	readonly driver: string;
	readonly browser: string;
	readonly windows: string;
}

export interface Merge {
	readonly sha: string;
	/** The commit main was at before it. */
	readonly parent: string;
	readonly title: string;
}

export type SearchState =
	| 'open'
	/** One change left. */
	| 'found'
	/** The last good build is as slow tonight, so no change did it. */
	| 'no change'
	/** Fast again on a later night. */
	| 'gone'
	/** It cannot be told apart any further. */
	| 'gave up';

/** The hunt for the change that made scenes slower, carried from night to night. */
export interface Search {
	readonly since: string;
	/** Timed first; every other slower scene is tried on the change it finds. */
	readonly scene: string;
	readonly reading: string;
	readonly scenes: readonly string[];
	/** The last good night's commit and the first slow one's. */
	readonly good: string;
	readonly bad: string;
	/** Whether the good build was timed beside the bad one. */
	readonly checked: boolean;
	/** The merges it can still be, oldest first. */
	readonly left: readonly Merge[];
	/** Merges that could not be timed: no build, or the fight went differently. */
	readonly skipped: readonly string[];
	readonly state: SearchState;
	/** When closed: the scenes the change made slower. */
	readonly slowed?: readonly string[];
}

export interface Night {
	readonly v: 1;
	/** On the PC's own clock. */
	readonly date: string;
	readonly state: 'ran' | 'missed';
	/** Why it was missed. */
	readonly reason?: string;
	readonly at?: string;
	readonly minutes?: number;
	readonly commit?: string;
	readonly set?: number;
	/** The old build's commit. */
	readonly old?: string;
	readonly machine?: Machine;
	readonly scenes?: Readonly<Record<string, SceneNight>>;
	readonly oldScenes?: Readonly<Record<string, SceneNight>>;
	/** The old build was slower too: the PC changed. */
	readonly pc?: boolean;
	/** The one carried on and closed first, then any begun tonight. */
	readonly searches?: readonly Search[];
}

/** How far past its recent nights a number has to be (Mach, #3865): whichever is larger. */
export const SLOWER = { share: 0.1, ms: 0.5 } as const;
/**
 * ...and one made of a few frames of a fight, its p95 or a longest frame. Those
 * move more by chance: on 11 loads of one build, SLOWER called up to 15 in 100
 * same-build nights slower, and this none.
 */
export const SLOWER_FEW = { share: 0.25, ms: 3 } as const;
const ofFew = (name: string) => /^(work p95|longest)/.test(name);
export const RECENT_NIGHTS = 7;
/** So many nights in a row with a slower PC, and that is how fast the PC is now. */
export const PC_SETTLED = 3;

const sorted = (xs: readonly number[]) => [...xs].sort((a, b) => a - b);
export const median = (xs: readonly number[]) => sorted(xs)[Math.floor(xs.length / 2)] ?? 0;
const mean = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const p95 = (xs: readonly number[]) =>
	sorted(xs)[Math.min(xs.length - 1, Math.floor(xs.length * 0.95))] ?? 0;
const round = (ms: number) => Math.round(ms * 100) / 100;
const reading = (ms: number, loads: readonly number[]): Reading => ({
	ms: round(ms),
	lo: round(Math.min(...loads)),
	hi: round(Math.max(...loads))
});

/**
 * A scene's loads as one. A fight's frames line up load to load, so its longest
 * is looked for in each frame's middle load: a long frame counts only if it repeats.
 */
export function summarise(loads: readonly Load[]): Measured {
	const also: Record<string, number> = { busy: round(median(loads.map((l) => l.busy))) };
	for (const key of Object.keys(loads[0]!.also))
		also[key] = round(median(loads.map((l) => l.also[key] ?? 0)));
	const first = loads[0]!;
	if (!first.frames) {
		const each = loads.map((l) => l.frame!);
		return { readings: { frame: reading(median(each), each) }, also };
	}
	const play = loads.every((l) => l.play === first.play) ? first.play! : DIFFERS;
	const length = Math.min(...loads.map((l) => l.frames!.length));
	const middle = Array.from({ length }, (_, i) => median(loads.map((l) => l.frames![i]!)));
	const each = loads.map((l) => mean(l.frames!));
	const eachP95 = loads.map((l) => p95(l.frames!));
	const readings: Record<string, Reading> = {
		work: reading(median(each), each),
		'work p95': reading(median(eachP95), eachP95)
	};
	for (const { name, from, to } of first.marks!) {
		const part = middle.slice(from, to);
		const at = from + part.indexOf(Math.max(...part));
		readings[`longest, ${name}`] = reading(
			middle[at]!,
			loads.map((l) => l.frames![at]!)
		);
	}
	return { readings, also, play };
}

/** The numbers of `now` that are slower than `before`'s highest: past the size that matters and past the spread. */
export function slowerThan(now: Measured, before: readonly Measured[]): Over[] {
	const over: Over[] = [];
	for (const [name, r] of Object.entries(now.readings)) {
		const past = before.flatMap((b) => b.readings[name]?.ms ?? []);
		if (!past.length) continue;
		const was = Math.max(...past);
		const by = r.ms - was;
		const few = ofFew(name);
		const margin = few ? SLOWER_FEW : SLOWER;
		const least = Math.max(margin.ms, was * margin.share);
		// `hi - lo` holds a lone slow load: a value the middle load made is past it all the same.
		if (by < least || by <= (r.hi - r.lo) / 2) continue;
		// The same long frame can come in two sizes on one build: every load must be well past it.
		if (few && r.lo - was < least / 2) continue;
		over.push({ reading: name, ms: r.ms, was });
	}
	return over.sort((a, b) => b.ms / b.was - a.ms / a.was);
}

const sameMachine = (a: Machine | undefined, b: Machine | undefined) =>
	a?.card === b?.card && a?.driver === b?.driver && a?.browser === b?.browser;

/** Whether a later (or the same) night closed the search `scene` was slower in. */
function settled(nights: readonly Night[], from: number, scene: string): boolean {
	return nights
		.slice(from)
		.some((n) =>
			n.searches?.some((s) => s.state !== 'open' && (s.slowed ?? s.scenes).includes(scene))
		);
}

/**
 * The nights a scene is held against, oldest first, at most the last seven.
 * Left out: another set or old build; nights the PC itself was slow, unless it
 * stayed so (then they are the new baseline); and slow nights whose cause is
 * still being looked for. A fight starts over when it plays out differently.
 */
export function recentNights(
	nights: readonly Night[],
	scene: string,
	old: string,
	where: 'scenes' | 'oldScenes' = 'scenes'
): Night[] {
	let kept: Night[] = [];
	let slowPc: Night[] = [];
	nights.forEach((n, i) => {
		const s = n[where]?.[scene];
		if (n.state !== 'ran' || n.set !== SET_VERSION || n.old !== old || !s || s.verdict === 'failed')
			return;
		if (n.pc) {
			slowPc.push(n);
			const changed = kept.length > 0 && !sameMachine(kept.at(-1)!.machine, n.machine);
			if (!changed && slowPc.length < PC_SETTLED) return;
			kept = slowPc;
			slowPc = [];
			return;
		}
		slowPc = [];
		if (where === 'scenes' && s.verdict === 'slower' && !settled(nights, i, scene)) return;
		const last = kept.at(-1)?.[where]?.[scene];
		if (last && last.play !== s.play) kept = [];
		kept.push(n);
	});
	return kept.slice(-RECENT_NIGHTS);
}

/** A first look at a scene; `slower` here still has to repeat. */
export function judge(
	now: Measured,
	recent: readonly Night[],
	scene: string,
	where: 'scenes' | 'oldScenes' = 'scenes'
): SceneNight {
	if (now.play === DIFFERS) return { ...now, verdict: 'not comparable' };
	const before = recent.map((n) => n[where]![scene]!);
	if (!before.length) return { ...now, verdict: 'first' };
	if (before.at(-1)!.play !== now.play) return { ...now, verdict: 'not comparable' };
	// The old build is there to tell the PC's pace, and only the steady numbers can.
	const over = slowerThan(now, before).filter((o) => where === 'scenes' || !ofFew(o.reading));
	return over.length ? { ...now, verdict: 'slower', over } : { ...now, verdict: 'ok' };
}

/** The search a night carries on, if the last one that ran left one open. */
export function openSearch(nights: readonly Night[]): Search | null {
	const last = nights.filter((n) => n.state === 'ran').at(-1);
	return last?.searches?.find((s) => s.state === 'open') ?? null;
}

/** The next merge to time: the middle of those left that can be, or null when they cannot be split. */
export function nextToTry(search: Search): Merge | null {
	// The newest left needs no try: with it, the game is as slow as `bad`.
	const can = search.left.slice(0, -1).filter((m) => !search.skipped.includes(m.sha));
	return can[Math.floor((can.length - 1) / 2)] ?? null;
}

/** The search after `merge` was timed. */
export function narrowed(search: Search, merge: Merge, was: 'slow' | 'fast' | 'skip'): Search {
	const at = search.left.findIndex((m) => m.sha === merge.sha);
	if (was === 'skip') return { ...search, skipped: [...search.skipped, merge.sha] };
	const left = was === 'slow' ? search.left.slice(0, at + 1) : search.left.slice(at + 1);
	return { ...search, left };
}

/** Days from `from` to `to`, both left out. */
export function daysBetween(from: string, to: string): string[] {
	const days: string[] = [];
	const day = new Date(`${from}T12:00:00Z`);
	for (;;) {
		day.setUTCDate(day.getUTCDate() + 1);
		const d = day.toISOString().slice(0, 10);
		if (d >= to) return days;
		days.push(d);
	}
}

export const missed = (date: string, reason: string): Night => ({
	v: 1,
	date,
	state: 'missed',
	reason
});

export const NOTHING_RAN = 'no word from the PC: it was off, asleep or offline';

/** A missed line for every day since the last night written down, up to `today` (left out). */
export function gaps(nights: readonly Night[], today: string): Night[] {
	const last = nights.at(-1)?.date;
	return last ? daysBetween(last, today).map((d) => missed(d, NOTHING_RAN)) : [];
}

const pct = (o: Over) => `${Math.round((o.ms / o.was - 1) * 100)}%`;
const short = (sha: string) => (/^[0-9a-f]{40}$/.test(sha) ? sha.slice(0, 9) : sha);

function searchWords(s: Search): string {
	const what = (s.slowed ?? s.scenes).join(', ');
	if (s.state === 'found')
		return `${what} got slower with ${short(s.left[0]!.sha)} "${s.left[0]!.title}"`;
	if (s.state === 'no change')
		return `${what}: the last good build is as slow tonight, so no change did it`;
	if (s.state === 'gone') return `${what}: fast again, cause not found`;
	const left = s.left.map((m) => `${short(m.sha)} "${m.title}"`);
	const list = left.slice(0, 5).join('; ') + (left.length > 5 ? `; ${left.length - 5} more` : '');
	return s.state === 'gave up'
		? `${what} got slower; it is one of ${left.length}: ${list}`
		: `${what} got slower; still looking among ${left.length}: ${list}`;
}

/** A night in a few lines, for Mach's report. */
export function nightWords(n: Night): string {
	if (n.state === 'missed') return `${n.date} missed: ${n.reason}`;
	const lines = [`${n.date} ran ${short(n.commit!)} in ${n.minutes} min`];
	const scenes = Object.entries(n.scenes ?? {});
	const by = (v: Verdict) => scenes.filter(([, s]) => s.verdict === v);
	if (n.pc) lines.push('  the old build was slower too: the PC changed, not the game');
	for (const [name, s] of [...by('slower'), ...by('pc'), ...by('noise')])
		lines.push(
			`  ${name} ${s.verdict}: ` +
				(s.over ?? []).map((o) => `${o.reading} ${o.was} -> ${o.ms} ms (+${pct(o)})`).join(', ')
		);
	for (const [name, s] of by('failed')) lines.push(`  ${name} could not be timed: ${s.why}`);
	for (const v of ['not comparable', 'first'] as const)
		if (by(v).length)
			lines.push(
				`  ${v}${v === 'first' ? ' night' : ', the fight went differently'}: ${by(v)
					.map(([name]) => name)
					.join(', ')}`
			);
	for (const s of n.searches ?? []) lines.push(`  ${searchWords(s)}`);
	if (lines.length === 1) lines.push('  nothing slower');
	return lines.join('\n');
}
