// The decisions behind `npm run pr:refresh` (#1189), kept pure so they are
// tested with fixtures and no network. The script itself is refresh-pr.ts.
//
// Most merge delays on 2026-12-12 came from the visual baseline PNGs: two city
// PRs accept the same shot, the second conflicts on a binary git cannot merge,
// and a builder round goes on merging main and accepting again. These rules say
// when a script may do that round instead:
//
//   - a conflict resolves without judgement only in a baseline PNG (take
//     main's) or an append-only file (keep both sides' entries);
//   - after the merge, a failing shot is re-accepted only when this PR had
//     already accepted it in a commit of its own.
//
// Anything else stops the script and leaves the PR to a follow-up builder.
//
// Plain Node (erasable TypeScript, no imports) so the merge sweep, which runs
// under bare `node` on a sparse checkout, can import it too.

/** Where CI's committed baselines live. */
export const BASELINE_DIR = 'tools/visual/baselines/linux';

/**
 * Files that only ever gain entries, so a conflict in them is two sides each
 * appending: keep both (CLAUDE.md, "How PRs merge"). `experiments.ts` counts
 * only inside its `EXPERIMENTS` list; a conflict anywhere else in it is code.
 */
export const APPEND_ONLY = ['Taste.md', 'CutList.md', 'src/core/experiments.ts'] as const;

export type ConflictKind = 'baseline' | 'append-only' | 'code';

/** How a conflicting path may be resolved. */
export function conflictKind(path: string): ConflictKind {
	const p = path.replace(/\\/g, '/');
	if (
		p.startsWith(`${BASELINE_DIR}/`) &&
		p.endsWith('.png') &&
		!p.slice(BASELINE_DIR.length + 1).includes('/')
	) {
		return 'baseline';
	}
	if ((APPEND_ONLY as readonly string[]).includes(p)) return 'append-only';
	return 'code';
}

export interface ConflictPlan {
	baselines: string[];
	appendOnly: string[];
	/** Non-empty means stop: a person has to judge these. */
	code: string[];
}

export function planConflicts(paths: readonly string[]): ConflictPlan {
	const plan: ConflictPlan = { baselines: [], appendOnly: [], code: [] };
	for (const p of paths) {
		const kind = conflictKind(p);
		if (kind === 'baseline') plan.baselines.push(p);
		else if (kind === 'append-only') plan.appendOnly.push(p);
		else plan.code.push(p);
	}
	return plan;
}

/** The shot a baseline path is the picture of, else null. */
export function shotOf(path: string): string | null {
	if (conflictKind(path) !== 'baseline') return null;
	return path.replace(/\\/g, '/').slice(BASELINE_DIR.length + 1, -'.png'.length);
}

/**
 * The shots this PR accepted itself: every baseline path touched by a commit
 * on the branch that is not on main (`git log --no-merges --name-only
 * origin/main..HEAD -- <BASELINE_DIR>`), sorted, once each.
 */
export function ownShots(paths: readonly string[]): string[] {
	const out = new Set<string>();
	for (const p of paths) {
		const shot = shotOf(p.trim());
		if (shot) out.add(shot);
	}
	return [...out].sort();
}

// --- Keeping both sides of an append-only conflict --------------------------

interface Hunk {
	/** Line index of `<<<<<<<` and of `>>>>>>>`. */
	start: number;
	end: number;
	ours: string[];
	theirs: string[];
}

function parseHunks(lines: readonly string[]): Hunk[] | null {
	const hunks: Hunk[] = [];
	let i = 0;
	while (i < lines.length) {
		const line = lines[i] ?? '';
		if (line.startsWith('=======') || line.startsWith('>>>>>>>') || line.startsWith('|||||||')) {
			return null; // a marker outside a hunk: not a file we understand
		}
		if (!line.startsWith('<<<<<<<')) {
			i++;
			continue;
		}
		const start = i;
		const ours: string[] = [];
		const theirs: string[] = [];
		let part: 'ours' | 'base' | 'theirs' = 'ours';
		i++;
		for (;;) {
			const l = lines[i];
			if (l === undefined || l.startsWith('<<<<<<<')) return null; // unclosed or nested
			if (l.startsWith('|||||||') && part === 'ours') part = 'base';
			else if (l.startsWith('=======') && part !== 'theirs') part = 'theirs';
			else if (l.startsWith('>>>>>>>') && part === 'theirs') break;
			else if (l.startsWith('|||||||') || l.startsWith('=======') || l.startsWith('>>>>>>>'))
				return null;
			else if (part === 'ours') ours.push(l);
			else if (part === 'theirs') theirs.push(l);
			i++;
		}
		hunks.push({ start, end: i, ours, theirs });
		i++;
	}
	return hunks;
}

/**
 * Whole `EXPERIMENTS` entries: brackets close within the lines, and the first
 * and last non-blank lines sit at the list's own indent (one tab), so the side
 * starts an entry (or its comment) and ends one with a comma. Strings and
 * comments are not parsed: entries are simple, and ci:fast typechecks after.
 */
function wholeEntries(lines: readonly string[]): boolean {
	const body = lines.filter((l) => l.trim() !== '');
	if (body.length === 0) return true;
	const top = /^\t\S/;
	if (!top.test(body[0] ?? '') || !top.test(body.at(-1) ?? '')) return false;
	if (!/,\s*$/.test(body.at(-1) ?? '')) return false;
	let depth = 0;
	for (const ch of body.join('\n')) {
		if (ch === '(' || ch === '[' || ch === '{') depth++;
		else if (ch === ')' || ch === ']' || ch === '}') depth--;
		if (depth < 0) return false;
	}
	return depth === 0;
}

/** The lines of `export const EXPERIMENTS … = [` through its closing `];`. */
function experimentsRange(lines: readonly string[]): { from: number; to: number } | null {
	const from = lines.findIndex((l) => /^export const EXPERIMENTS\b/.test(l));
	if (from < 0) return null;
	for (let i = from + 1; i < lines.length; i++) {
		if (/^\];/.test(lines[i] ?? '')) return { from, to: i };
	}
	return null;
}

export type Union = { ok: true; text: string } | { ok: false; reason: string };

/**
 * Resolves every conflict hunk in an append-only file by keeping both sides:
 * main's entries first (they landed first), then this PR's. `ours` is the PR
 * branch, `theirs` is main, as in `git merge origin/main`.
 *
 * In `src/core/experiments.ts` a hunk must sit inside the `EXPERIMENTS` list
 * and each side must be whole entries (balanced brackets); otherwise it is a
 * code conflict and this refuses.
 */
export function keepBothSides(path: string, text: string): Union {
	const lines = text.split('\n');
	const hunks = parseHunks(lines);
	if (!hunks) return { ok: false, reason: `${path}: conflict markers it cannot parse` };
	if (hunks.length === 0) return { ok: false, reason: `${path}: no conflict markers` };
	const isCode = path.replace(/\\/g, '/').endsWith('.ts');
	if (isCode) {
		const range = experimentsRange(lines);
		if (!range) return { ok: false, reason: `${path}: no EXPERIMENTS list found` };
		for (const h of hunks) {
			if (h.start <= range.from || h.end >= range.to) {
				return { ok: false, reason: `${path}: a conflict outside the EXPERIMENTS list` };
			}
			if (!wholeEntries(h.ours) || !wholeEntries(h.theirs)) {
				return { ok: false, reason: `${path}: a conflict that splits an EXPERIMENTS entry` };
			}
		}
	}
	const out: string[] = [];
	let at = 0;
	for (const h of hunks) {
		out.push(...lines.slice(at, h.start));
		out.push(...h.theirs);
		// A line both sides added (the same entry twice) is kept once.
		const seen = new Set(h.theirs.filter((l) => l.trim() !== ''));
		out.push(...h.ours.filter((l) => l.trim() === '' || !seen.has(l)));
		at = h.end + 1;
	}
	out.push(...lines.slice(at));
	return { ok: true, text: out.join('\n') };
}

// --- After the merge: which failing shots to re-accept ----------------------

export interface CheckState {
	name: string;
	status: string;
	conclusion: string | null;
	id: number;
}

/** The latest run of a check by name (a re-run has a higher id). */
export function latest<T extends CheckState>(runs: readonly T[], name: string): T | null {
	return runs
		.filter((r) => r.name === name)
		.reduce<T | null>((a, r) => (a === null || r.id > a.id ? r : a), null);
}

/** Both required checks have finished (green or not). */
export function checksDone(runs: readonly CheckState[]): boolean {
	return ['ci', 'visual'].every((n) => latest(runs, n)?.status === 'completed');
}

/**
 * What the `visual-diff` artifact says: a shot whose diff failed has
 * `<shot>.png` (expected | actual | diff); every shot rendered has
 * `<shot>.actual.png` (tools/visual/run.ts).
 */
export function readArtifact(
	files: readonly string[],
	shots: readonly string[]
): { failing: string[]; unrendered: string[] } {
	const names = new Set(files.map((f) => f.replace(/\\/g, '/').split('/').pop() ?? ''));
	return {
		failing: shots.filter((s) => names.has(`${s}.png`)).sort(),
		unrendered: shots.filter((s) => !names.has(`${s}.actual.png`)).sort()
	};
}

export type AfterMerge =
	| { kind: 'green' }
	| { kind: 'wait'; reason: string }
	| { kind: 'accept'; shots: string[] }
	| { kind: 'stop'; reason: string };

/**
 * Given the merged head's checks and, when `visual` failed, its artifact:
 * done, re-accept this PR's own shots, or stop for a follow-up.
 */
export function afterMerge(input: {
	runs: readonly CheckState[];
	own: readonly string[];
	artifact?: { failing: string[]; unrendered: string[] };
}): AfterMerge {
	const ci = latest(input.runs, 'ci');
	const visual = latest(input.runs, 'visual');
	if (!ci || !visual) return { kind: 'wait', reason: 'ci and visual have not both started' };
	if (ci.status !== 'completed' || visual.status !== 'completed') {
		return { kind: 'wait', reason: `ci ${ci.status}, visual ${visual.status}` };
	}
	if (ci.conclusion !== 'success') {
		return {
			kind: 'stop',
			reason: `ci ${ci.conclusion ?? 'no conclusion'}: a code failure, not a shot`
		};
	}
	if (visual.conclusion === 'success') return { kind: 'green' };
	if (visual.conclusion !== 'failure') {
		return { kind: 'stop', reason: `visual ${visual.conclusion ?? 'no conclusion'}` };
	}
	const art = input.artifact;
	if (!art)
		return { kind: 'stop', reason: 'visual failed and its visual-diff artifact was not read' };
	if (art.unrendered.length > 0) {
		return { kind: 'stop', reason: `visual took no render of ${art.unrendered.join(', ')}` };
	}
	if (art.failing.length === 0) {
		return {
			kind: 'stop',
			reason: 'visual failed with no shot diff (console errors, or a missing baseline)'
		};
	}
	const foreign = art.failing.filter((s) => !input.own.includes(s));
	if (foreign.length > 0) {
		return {
			kind: 'stop',
			reason: `shots this PR never accepted changed: ${foreign.join(', ')}`
		};
	}
	return { kind: 'accept', shots: art.failing };
}

// --- What it says on the PR ---------------------------------------------------

export function acceptComment(input: {
	shots: readonly string[];
	runId: number;
	runUrl: string;
	mergedSha: string;
	footer?: string;
}): string {
	return [
		`<!-- pr-refresh: ${input.mergedSha} -->`,
		`\`npm run pr:refresh\` merged \`main\` (\`${input.mergedSha.slice(0, 7)}\`) and re-accepted ${input.shots.length === 1 ? 'one shot' : `${input.shots.length} shots`} this PR had already accepted, from [run ${input.runId}](${input.runUrl}):`,
		'',
		...input.shots.map((s) => `- \`${s}\``),
		'',
		"The run's `visual-diff` artifact holds expected | actual | diff for each, so the look can still be checked. No other shot changed.",
		'',
		'---',
		'_pr:refresh (#1189)_',
		...(input.footer ? [input.footer] : [])
	].join('\n');
}

// --- For the merge sweep: is a conflict likely the script's to fix? ---------

/**
 * Whether a conflicting PR's clash is only in files the script resolves, judged
 * from the REST compare API: the paths the PR changed since its merge base and
 * the paths main changed since then. Only a path both touched can conflict, so
 * when every such path is a baseline PNG or an append-only file, `pr:refresh`
 * should clear it. A list GitHub truncated (300 files) says nothing.
 */
export function refreshable(prPaths: readonly string[], mainPaths: readonly string[]): boolean {
	const LIMIT = 300;
	if (prPaths.length >= LIMIT || mainPaths.length >= LIMIT) return false;
	const main = new Set(mainPaths);
	const both = prPaths.filter((p) => main.has(p));
	return both.length > 0 && both.every((p) => conflictKind(p) !== 'code');
}
