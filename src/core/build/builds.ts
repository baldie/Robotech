/**
 * What build is running, and what the last few builds brought (#936).
 *
 * Every first-parent commit on `main` is a build: Vercel deploys each one. The
 * build number is the count of first-parent commits up to it, so it is stable
 * and only grows. `tools/build-info-plugin.ts` reads the history at build time
 * and bakes the result into the bundle; nothing here calls GitHub at runtime.
 * Engine-free, so the parser and the label are tested in node.
 */

import { newNames } from './newNames.ts';

/** One pull request a build brought. */
export interface BuildPr {
	number: number;
	title: string;
	/** Issues its title or message names (`#787`, `Closes #12, #13`), in order. */
	issues: number[];
}

/** One build: a first-parent commit on main. */
export interface BuildEntry {
	/** First-parent commit count up to it; null when the history is cut short. */
	number: number | null;
	/** Short commit hash. */
	commit: string;
	/** Commit time, ISO-8601. */
	time: string;
	/** The PRs it merged; empty for a direct push. */
	prs: BuildPr[];
	/** The commit's subject, for a build that names no PR. */
	subject: string;
}

/** The running build and the last builds, newest first. */
export interface BuildInfo {
	/** False for a dev server or a build with no git history: the menu says `dev`. */
	known: boolean;
	number: number | null;
	commit: string;
	time: string;
	builds: BuildEntry[];
}

/** A dev server, or a build whose history could not be read: never an error. */
export const DEV_BUILD: BuildInfo = {
	known: false,
	number: null,
	commit: '',
	time: '',
	builds: []
};

/** One commit as `git log` gives it. */
export interface RawCommit {
	commit: string;
	time: string;
	subject: string;
	body: string;
	/**
	 * Every file it changed against its first parent (#2012). Undefined when
	 * the history could not show them (a shallow clone): such a build is kept.
	 */
	files?: string[];
}

/** Test-only files under `src/`: they never reach the player. */
const TEST_ONLY = /\.(test|checks|pins)\.ts$/;

/**
 * Whether one changed path is part of what ships to the player (#2012): game
 * source under `src/` (not its tests), `public/`, built assets (not the
 * `assets/source/` or `assets/private/` sources), `index.html` and
 * `vite.config.ts`. Tools, workflows, agents, docs, ledgers, root notes and
 * visual baselines are not.
 */
export function shipsToPlayer(path: string): boolean {
	const file = path.replace(/\\/g, '/').replace(/^\.\//, '');
	if (file.endsWith('.md')) return false;
	if (file === 'index.html' || file === 'vite.config.ts') return true;
	if (file.startsWith('public/')) return true;
	if (file.startsWith('src/')) return !TEST_ONLY.test(file);
	if (file.startsWith('assets/')) {
		return !file.startsWith('assets/source/') && !file.startsWith('assets/private/');
	}
	return false;
}

/**
 * Whether a build changed the game: any one of its files ships. A build whose
 * files are unknown counts, so a shallow clone lists today's builds, never none.
 */
export function changesGame(files: readonly string[] | undefined): boolean {
	return files === undefined || files.some(shipsToPlayer);
}

/**
 * The field and record separators `readCommits` asks git to print, so a
 * subject or body can hold any text but these two control characters.
 */
export const FIELD = '\x1f';
export const RECORD = '\x1e';
/** The `git log --format` that `parseLog` reads. */
export const LOG_FORMAT = `%h${FIELD}%cI${FIELD}%s${FIELD}%b${RECORD}`;

/** Splits `git log --format=LOG_FORMAT` output into commits. */
export function parseLog(output: string): RawCommit[] {
	return output
		.split(RECORD)
		.map((record) => record.replace(/^\s+/, ''))
		.filter((record) => record.length > 0)
		.map((record) => {
			const [commit = '', time = '', subject = '', body = ''] = record.split(FIELD);
			return { commit, time, subject, body: body.trim() };
		});
}

const MERGE = /^Merge pull request #(\d+) from \S+/;
/** A squash merge's subject: `Title (#930)`. */
const SQUASH = /^(.*\S)\s+\(#(\d+)\)$/;
const ISSUE = /#(\d+)/g;
/** A body line that closes issues, as GitHub reads one. */
const CLOSING = /\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\b/i;

/** Every `#N` in the text, in order, once each, leaving out `skip` (the PR itself). */
function issuesIn(text: string, skip: number): number[] {
	const out: number[] = [];
	for (const match of text.matchAll(ISSUE)) {
		const n = Number(match[1]);
		if (n !== skip && !out.includes(n)) out.push(n);
	}
	return out;
}

/**
 * The PRs one commit brought. A merge commit (`Merge pull request #N from …`)
 * carries the PR's title on its first body line; a squash merge carries it as
 * the subject, with `(#N)` at the end. Issues come from the title and from
 * `Closes #a, #b` lines in the body.
 */
export function prsOf(commit: RawCommit): BuildPr[] {
	const lines = commit.body.split('\n');
	let number: number;
	let title: string;
	const merge = MERGE.exec(commit.subject);
	const squash = SQUASH.exec(commit.subject);
	if (merge) {
		number = Number(merge[1]);
		title = (lines.shift() ?? '').trim() || commit.subject;
	} else if (squash) {
		number = Number(squash[2]);
		title = squash[1]!;
	} else return [];
	const closing = lines.filter((line) => CLOSING.test(line));
	return [{ number, title, issues: issuesIn([title, ...closing].join('\n'), number) }];
}

/**
 * The build info from main's first-parent history, newest first. `total` is
 * the first-parent commit count at the newest commit, or null when the clone
 * is shallow and the count would be wrong. No commits: the dev build.
 *
 * The list keeps only builds that changed the game (#2012), `keep` deep, so
 * pass history past `keep` to fill it. Every commit still counts toward the
 * numbers, which match Vercel's deploys. If no build changed the game, it
 * lists the newest ones as they are, never an empty panel.
 */
export function buildInfo(
	commits: readonly RawCommit[],
	total: number | null,
	keep = 5
): BuildInfo {
	const head = commits[0];
	if (!head) return DEV_BUILD;
	const all: BuildEntry[] = commits.map((commit, i) => ({
		number: total === null ? null : total - i,
		commit: commit.commit,
		time: commit.time,
		// The panel is the one place a PR's title reaches a player: David's names (#3479).
		prs: prsOf(commit).map((pr) => ({ ...pr, title: newNames(pr.title) })),
		subject: newNames(commit.subject)
	}));
	const game = all.filter((_, i) => changesGame(commits[i]!.files));
	const builds = (game.length > 0 ? game : all).slice(0, keep);
	return { known: true, number: total, commit: head.commit, time: head.time, builds };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n: number) => String(n).padStart(2, '0');

/** `Dec 12 02:41`, in the viewer's own time zone. Empty for a bad time. */
export function buildTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return '';
	return `${MONTHS[date.getMonth()]} ${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * The menu's build button: `Build 412 · Dec 12 02:41`, or `Build dev`. No
 * commit hash (#1029): it lives in the button's tooltip and the build panel.
 */
export function buildLabel(build: Pick<BuildInfo, 'known' | 'number' | 'time'>): string {
	if (!build.known) return 'Build dev';
	const parts = [build.number === null ? 'Build' : `Build ${build.number}`];
	const time = buildTime(build.time);
	if (time) parts.push(time);
	return parts.join(' · ');
}

/**
 * A PR's row: `#930 Hold the gun reticle inside the gun pod's arc`. Issues it
 * closed that the title does not already name follow: `· closes #12, #13`.
 */
export function prLabel(pr: BuildPr): string {
	const named = issuesIn(pr.title, pr.number);
	const more = pr.issues.filter((n) => !named.includes(n));
	const tail = more.length > 0 ? ` · closes ${more.map((n) => `#${n}`).join(', ')}` : '';
	return `#${pr.number} ${pr.title}${tail}`;
}
