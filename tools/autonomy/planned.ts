// Planned, not queued (#1293): work that was planned and never reached the
// queue. Two leaks were found on 2026-12-13: idea cards David answered A
// (Build) that the sweep never reopened (#266, #496), and spec slices nobody
// filed (the city audit's slices 6 to 9). `npm run dispatch` lists both under
// "Planned, not queued"; Tower files or reopens each one on its next sweep.
//
// Pure: the GitHub and file reads live in dispatch.ts.
import { isDavidsOwnWords } from './agent-comment.ts';
import { findStatus, proseMatches } from './status.ts';

/** Comment authors whose markers count, as in dispatch.ts. */
const TRUSTED: readonly string[] = ['baldie', 'robotech-runner[bot]'];

/** A comment on a closed idea, with what agent-comment.ts needs to tell David from an agent. */
export interface IdeaComment {
	author: string;
	body: string;
	/** Numeric user id, for `isDavidsOwnWords`. */
	userId?: number | string;
	/** `performed_via_github_app.slug`, when an app wrote it on a user's behalf. */
	viaApp?: string | null;
}

/** A closed `idea` issue and what its event log says happened to it. */
export interface ClosedIdea {
	number: number;
	title: string;
	labels: string[];
	comments: IdeaComment[];
	/** It has a `reopened` event: the sweep took the verdict up. */
	reopened: boolean;
	/** It has a `closed` event carrying a commit: a PR closed it. */
	closedByPr: boolean;
}

export type IdeaDisposition =
	| { kind: 'not built'; letter: 'a' | 'c' }
	| { kind: 'reopened' }
	| { kind: 'closed by PR' }
	| { kind: 'overtaken'; by: number; markedBy: 'David' | 'agent' }
	| { kind: 'not a build verdict' };

const OVERTAKEN = /<!--\s*overtaken:\s*#(\d+)\s*-->/g;

/**
 * What replaced an idea: its status comment's `overtaken` field (#1414,
 * `npm run status -- <n> overtaken <N>`), else the last trusted old
 * `<!-- overtaken: #N -->` tag outside code, or null. Only
 * David's and the app's comments count. A cloud builder's comment shows as
 * `baldie` (#1064); it still counts, as an agent's marker, never as David's
 * own word (`isDavidsOwnWords`).
 */
export function overtakenBy(
	comments: IdeaComment[]
): { by: number; markedBy: 'David' | 'agent' } | null {
	// The status comment (#1414) is always an agent's record.
	const status = findStatus(comments.filter((c) => TRUSTED.includes(c.author)));
	if (typeof status?.record.overtaken === 'number') {
		return { by: status.record.overtaken, markedBy: 'agent' };
	}
	let last: { by: number; markedBy: 'David' | 'agent' } | null = null;
	for (const c of comments) {
		if (!TRUSTED.includes(c.author)) continue;
		const own =
			c.author === 'baldie' &&
			c.userId !== undefined &&
			isDavidsOwnWords({ userId: c.userId, body: c.body, viaApp: c.viaApp ?? null });
		for (const m of proseMatches(c.body, OVERTAKEN)) {
			last = { by: Number(m[1]), markedBy: own ? 'David' : 'agent' };
		}
	}
	return last;
}

/** What became of a closed idea card. Only `not built` is an orphan. */
export function ideaDisposition(idea: ClosedIdea): IdeaDisposition {
	const letter = idea.labels.includes('decided:a')
		? 'a'
		: idea.labels.includes('decided:c')
			? 'c'
			: null;
	if (letter === null) return { kind: 'not a build verdict' };
	if (idea.reopened) return { kind: 'reopened' };
	if (idea.closedByPr) return { kind: 'closed by PR' };
	const over = overtakenBy(idea.comments);
	if (over) return { kind: 'overtaken', ...over };
	return { kind: 'not built', letter };
}

/** A slice heading in a spec. */
export interface SpecSlice {
	/** The spec's file name, e.g. `2026-12-12-city-upgrade-audit.md`. */
	file: string;
	/** `Slice 7` or `N3`. */
	label: string;
	/** The heading text after `### `. */
	heading: string;
	line: number;
	/** The issue numbers the heading names, e.g. `### Slice 7. Interiors (#1290)`. */
	issues: number[];
}

const SLICE_HEADING = /^###\s+((?:Slice\s+\d+)|(?:N\d+))\b(.*)$/i;

/**
 * Every `### Slice <n>` and `### N<k>` heading in a spec. A slice counts as
 * ticketed when its heading names an issue: the sections cite other issues
 * freely, so only the heading is read (the convention, #1293).
 */
export function specSlices(file: string, text: string): SpecSlice[] {
	const out: SpecSlice[] = [];
	let fence = false;
	text.split(/\r?\n/).forEach((raw, k) => {
		if (/^\s*```/.test(raw)) fence = !fence;
		if (fence) return;
		const m = SLICE_HEADING.exec(raw);
		if (!m) return;
		const label = m[1]!.replace(/\s+/g, ' ');
		out.push({
			file,
			label: label[0]!.toUpperCase() + label.slice(1),
			heading: raw.replace(/^###\s+/, '').trim(),
			line: k + 1,
			issues: [...raw.matchAll(/#(\d+)/g)].map((n) => Number(n[1]))
		});
	});
	return out;
}

function escape(s: string): string {
	return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The `CutList.md` row that defers or cuts a slice, or null. A row counts when
 * it names the spec (its file name, `.md` optional) and the slice label as a
 * word: `2026-12-12-city-upgrade-audit slice 9`.
 */
export function cutRow(slice: SpecSlice, cutList: string): string | null {
	const stem = slice.file.replace(/\.md$/, '');
	const label = new RegExp(`\\b${escape(slice.label).replace(/ /g, '\\s+')}\\b`, 'i');
	for (const row of cutList.split(/\r?\n/)) {
		if (!row.startsWith('|')) continue;
		if (row.includes(stem) && label.test(row)) return row;
	}
	return null;
}

export type SliceDisposition =
	{ kind: 'ticketed'; issues: number[] } | { kind: 'cut' } | { kind: 'not filed' };

export function sliceDisposition(slice: SpecSlice, cutList: string): SliceDisposition {
	if (slice.issues.length) return { kind: 'ticketed', issues: slice.issues };
	if (cutRow(slice, cutList)) return { kind: 'cut' };
	return { kind: 'not filed' };
}

/** One orphan: planned work with no ticket. */
export interface Orphan {
	kind: 'idea' | 'slice';
	/** The idea's issue number; null for a slice. */
	number: number | null;
	/** `#496 idea title`, or `docs/superpowers/specs/<file>:<line> Slice 9. …`. */
	where: string;
	detail: string;
}

/** Everything planned and not queued: unbuilt Build verdicts, then unfiled slices. */
export function plannedNotQueued(input: {
	ideas: ClosedIdea[];
	specs: { file: string; text: string }[];
	cutList: string;
}): Orphan[] {
	const out: Orphan[] = [];
	for (const idea of [...input.ideas].sort((a, b) => a.number - b.number)) {
		const d = ideaDisposition(idea);
		if (d.kind !== 'not built') continue;
		out.push({
			kind: 'idea',
			number: idea.number,
			where: `#${idea.number} ${idea.title}`,
			detail: `decided:${d.letter}, closed, never reopened: reopen and build it, or mark it with npm run status -- <n> overtaken <N>`
		});
	}
	for (const spec of [...input.specs].sort((a, b) => a.file.localeCompare(b.file))) {
		for (const s of specSlices(spec.file, spec.text)) {
			if (sliceDisposition(s, input.cutList).kind !== 'not filed') continue;
			out.push({
				kind: 'slice',
				number: null,
				where: `docs/superpowers/specs/${s.file}:${s.line} ${s.heading}`,
				detail:
					'no issue in its heading and no CutList.md row: file it and write the number in the heading'
			});
		}
	}
	return out;
}
