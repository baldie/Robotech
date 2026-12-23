// Stop hook (#2634, #2667). Claude Code runs it at the end of every turn
// (SessionEnd is too late: the session's proxy is closed by then). In a cloud
// session (CLAUDE_CODE_REMOTE set) it sums the token `usage` of the session
// transcript and keeps ONE JSON line per session in `usage-cloud.jsonl` on the
// `keel-data` branch: each turn replaces the session's line. On David's PC it
// does nothing: Tower's own SessionEnd hook already logs those sessions to
// `usage.json`, so no PC session is counted twice.
//
// It saves with a git commit and a plain push, because the cloud proxy refuses
// the contents API (#2667). The push never forces: `keel-data` also holds
// Keel's ledger and Tower's `usage.json`. A lost race fetches and tries again.
//
// The counters use the names of `usage.json` (`input`, `output`, `cache_write`,
// `cache_read`, `messages`). Subagents write their own transcripts, which are
// not counted here.
//
// Never written: transcript text, tool input or output, paths, secrets.
// Only ids, the model name and numbers. A failure here never blocks or fails a
// session: the exit code is always 0, and a failed save shows one fixed-text
// reason in the session (`systemMessage`), never git's own output.
//
// Run with plain `node` (type stripping): no enums, no parameter properties.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const LOG_PATH = 'usage-cloud.jsonl';
export const LOG_BRANCH = 'keel-data';

export interface UsageLine {
	v: 1;
	at: string;
	session: string;
	role: string;
	run: string | null;
	model: string;
	input: number;
	output: number;
	cache_write: number;
	cache_read: number;
	messages: number;
}

export interface Totals {
	input: number;
	output: number;
	cache_write: number;
	cache_read: number;
	messages: number;
	model: string;
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

/**
 * Sums the `usage` of every assistant message in a transcript (JSONL). A
 * message streamed in several entries shares one `message.id`: the last entry
 * wins, so it counts once. Unreadable lines are skipped. The model is the one
 * that wrote most messages.
 */
export function sumTranscript(jsonl: string): Totals {
	const byId = new Map<string, { usage: Record<string, unknown>; model: string }>();
	let anon = 0;
	for (const line of jsonl.split('\n')) {
		if (!line.trim()) continue;
		let row: { type?: string; message?: { id?: unknown; model?: unknown; usage?: unknown } } | null;
		try {
			row = JSON.parse(line);
		} catch {
			continue;
		}
		const msg = row?.message;
		if (row?.type !== 'assistant' || !msg || typeof msg.usage !== 'object' || !msg.usage) continue;
		const usage = msg.usage as Record<string, unknown>;
		const id = typeof msg.id === 'string' && msg.id ? msg.id : `anon-${anon++}`;
		byId.set(id, { usage, model: typeof msg.model === 'string' ? msg.model : '' });
	}
	const t: Totals = { input: 0, output: 0, cache_write: 0, cache_read: 0, messages: 0, model: '' };
	const models = new Map<string, number>();
	for (const { usage, model } of byId.values()) {
		t.input += num(usage.input_tokens);
		t.output += num(usage.output_tokens);
		t.cache_write += num(usage.cache_creation_input_tokens);
		t.cache_read += num(usage.cache_read_input_tokens);
		t.messages += 1;
		if (model && model !== '<synthetic>') models.set(model, (models.get(model) ?? 0) + 1);
	}
	let best = 0;
	for (const [m, n] of models)
		if (n > best) {
			best = n;
			t.model = m;
		}
	return t;
}

// What each brief or crew prompt says about itself. The earliest match in the
// session's first prompt wins, so a later mention of another role is ignored.
const ROLES: [role: string, says: RegExp][] = [
	['keel-cloud', /agents\/keel\.md|\byou are \W*keel\b|\bkeel-cloud\b/i],
	['mach-cloud', /agents\/mach\.md|\byou are \W*mach\b|\bmach-cloud\b/i],
	['lark-cloud', /agents\/lark\.md|\byou are \W*lark\b|\blark-cloud\b/i],
	['builder', /builder-brief\.md|\byou are a builder for\b/i],
	['reviewer', /review-brief\.md|\byou are an independent reviewer\b/i],
	['follow-up', /follow-up-brief\.md|\byou are a follow-up builder\b/i],
	['bug-consumer', /bug-consumer\.md|\byou are a bug consumer\b/i],
	['bug-producer', /bug-producer\.md|\byou are the bug producer\b/i]
];
const CREW_EXPORT = /^\s*export ROBOTECH_BUILDER=["']?((?:keel|mach|lark)-cloud)\b/;

/**
 * Who the session is, always one of the fixed names in ROLES, or null. Hooks do
 * not see the `export ROBOTECH_BUILDER` a session runs in its own shell, so this
 * reads the first prompt, then the crew name a shell command opens by exporting.
 */
export function roleFrom(jsonl: string): string | null {
	let prompt: string | null = null;
	let exported: string | null = null;
	for (const line of jsonl.split('\n')) {
		if (!line.trim()) continue;
		let row: { type?: string; isMeta?: boolean; message?: { content?: unknown } } | null;
		try {
			row = JSON.parse(line);
		} catch {
			continue;
		}
		const content = row?.message?.content;
		const blocks: { type?: string; text?: unknown; input?: { command?: unknown } | null }[] =
			typeof content === 'string'
				? [{ type: 'text', text: content }]
				: Array.isArray(content)
					? content
					: [];
		if (row?.type === 'user' && !row.isMeta && prompt === null) {
			const text = blocks
				.filter((b) => b?.type === 'text' && typeof b.text === 'string')
				.map((b) => b.text)
				.join('\n');
			if (text) prompt = text;
		} else if (row?.type === 'assistant' && exported === null) {
			for (const b of blocks) {
				const command = b?.type === 'tool_use' ? b.input?.command : null;
				if (typeof command === 'string') exported ??= CREW_EXPORT.exec(command)?.[1] ?? null;
			}
		}
	}
	let best: string | null = null;
	let at = Infinity;
	for (const [role, says] of ROLES) {
		const i = (prompt ?? '').search(says);
		if (i >= 0 && i < at) {
			at = i;
			best = role;
		}
	}
	return best ?? exported;
}

/** The log line for one session, or null outside a cloud session or with nothing to log. */
export function buildLine(
	env: Record<string, string | undefined>,
	sessionId: string,
	totals: Totals,
	now: Date,
	role: string | null = null
): UsageLine | null {
	if (!env.CLAUDE_CODE_REMOTE) return null;
	if (totals.messages === 0) return null;
	const safe = (s: string | undefined, fallback: string) =>
		s && /^[\w.:-]{1,80}$/.test(s) ? s : fallback;
	return {
		v: 1,
		at: now.toISOString(),
		session: safe(sessionId, 'unknown'),
		role: role ?? safe(env.ROBOTECH_BUILDER, 'cloud'),
		run: env.ROBOTECH_RUN && /^[\w.:-]{1,80}$/.test(env.ROBOTECH_RUN) ? env.ROBOTECH_RUN : null,
		model: safe(totals.model, 'unknown'),
		input: totals.input,
		output: totals.output,
		cache_write: totals.cache_write,
		cache_read: totals.cache_read,
		messages: totals.messages
	};
}

/** The log's new text: the old text with this session's line added, or replaced if it is already there. */
export function appendLine(old: string, line: UsageLine): string {
	const mark = `"session":${JSON.stringify(line.session)}`;
	const rows = old.split('\n').filter((l) => l && !l.includes(mark));
	rows.push(JSON.stringify(line));
	return `${rows.join('\n')}\n`;
}

/** Why a save failed, in fixed words: git's own output may hold a URL or a path. */
export function reasonFor(stderr: string): string {
	if (/\b403\b|not permitted|permission|denied/i.test(stderr))
		return `the push to ${LOG_BRANCH} was refused`;
	if (/authentication|could not read username|\b401\b/i.test(stderr))
		return 'git could not sign in';
	if (/could not resolve|unable to access|connect|timed out/i.test(stderr))
		return 'GitHub could not be reached';
	return 'git failed';
}

const LOST_RACE = /non-fast-forward|fetch first|cannot lock ref|stale info/i;
const TRIES = 5;
/** All tries together, well inside the hook's 90 s limit in `.claude/settings.json`. */
const BUDGET_MS = 60_000;

class SaveError extends Error {}

/**
 * Commits the session's line on top of `keel-data` and pushes it, without a
 * checkout: a temporary bare repo gets the tip commit and its trees only, and
 * `mktree` swaps the one file. Returns null when saved, else the reason.
 */
export function pushLine(
	line: UsageLine,
	remote: string,
	beforePush: (attempt: number) => void = () => {}
): string | null {
	const until = Date.now() + BUDGET_MS;
	const dir = mkdtempSync(join(tmpdir(), 'robotech-usage-'));
	const run = (args: string[], input?: string) => {
		const left = until - Date.now();
		if (left <= 0) throw new SaveError('it ran out of time');
		const r = spawnSync('git', args, {
			cwd: dir,
			encoding: 'utf8',
			input,
			timeout: left,
			maxBuffer: 64 * 1024 * 1024,
			env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_LFS_SKIP_SMUDGE: '1' }
		});
		if (r.error && 'code' in r.error && r.error.code === 'ETIMEDOUT')
			throw new SaveError('it ran out of time');
		return { ok: r.status === 0, out: r.stdout ?? '', err: r.stderr ?? '' };
	};
	const git = (args: string[], input?: string): string => {
		const r = run(args, input);
		if (!r.ok) throw new SaveError(reasonFor(r.err));
		return r.out;
	};
	try {
		git(['init', '-q', '--bare']);
		git(['remote', 'add', 'origin', remote]);
		for (let attempt = 1; attempt <= TRIES; attempt++) {
			git(['fetch', '-q', '--depth=1', '--filter=blob:none', 'origin', `refs/heads/${LOG_BRANCH}`]);
			const tip = git(['rev-parse', 'FETCH_HEAD']).trim();
			const entries = git(['ls-tree', '-z', tip]).split('\0').filter(Boolean);
			const isLog = (e: string) => e.slice(e.indexOf('\t') + 1) === LOG_PATH;
			const had = entries.find(isLog);
			const old = had ? git(['cat-file', 'blob', had.split(/\s/)[2] ?? '']) : '';
			const blob = git(['hash-object', '-w', '--stdin'], appendLine(old, line)).trim();
			const next = [...entries.filter((e) => !isLog(e)), `100644 blob ${blob}\t${LOG_PATH}`];
			const tree = git(['mktree', '-z', '--missing'], next.map((e) => `${e}\0`).join('')).trim();
			const commit = git([
				...['-c', 'user.name=Robotech usage hook', '-c', 'user.email=noreply@anthropic.com'],
				...['commit-tree', tree, '-p', tip, '-m', `usage: ${line.role} ${line.session}`]
			]).trim();
			beforePush(attempt);
			// No `+` and no --force: a push that lost a race is refused, then retried.
			const push = run(['push', '-q', 'origin', `${commit}:refs/heads/${LOG_BRANCH}`]);
			if (push.ok) return null;
			if (!LOST_RACE.test(push.err)) return reasonFor(push.err);
			// Sessions that collided once should not stay in step.
			Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, Math.random() * 300 * attempt);
		}
		return `other sessions pushed first, ${TRIES} times`;
	} catch (e) {
		return e instanceof SaveError ? e.message : 'the hook failed';
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/** Pushes to the `origin` of the session's own checkout. */
function pushToOrigin(line: UsageLine): string | null {
	const cwd = process.env.CLAUDE_PROJECT_DIR || process.cwd();
	const r = spawnSync('git', ['config', '--get', 'remote.origin.url'], { cwd, encoding: 'utf8' });
	const remote = (r.stdout ?? '').trim();
	return remote ? pushLine(line, remote) : 'the checkout has no origin';
}

/** Which message count each session last saved, so an unchanged turn skips. */
export interface Saved {
	has(session: string, messages: number): boolean;
	mark(session: string, messages: number): void;
}

/** Saves the session's line. Returns the line, and the reason when it was not saved. */
export function runHook(
	stdin: string,
	env: Record<string, string | undefined>,
	now: Date,
	read: (p: string) => string = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : ''),
	push: (l: UsageLine) => string | null = pushToOrigin,
	saved?: Saved
): { line: UsageLine; failed: string | null } | null {
	if (!env.CLAUDE_CODE_REMOTE) return null;
	const input = JSON.parse(stdin || '{}');
	const path = typeof input.transcript_path === 'string' ? input.transcript_path : '';
	if (!path) return null;
	const text = read(path);
	const session = String(input.session_id ?? '');
	const line = buildLine(env, session, sumTranscript(text), now, roleFrom(text));
	if (!line) return null;
	if (saved?.has(line.session, line.messages)) return null;
	const failed = push(line);
	if (failed === null) saved?.mark(line.session, line.messages);
	return { line, failed };
}

const stateFile = (session: string) => join(tmpdir(), `robotech-usage-${session}`);
const savedInTmp: Saved = {
	has(session, messages) {
		try {
			return readFileSync(stateFile(session), 'utf8') === String(messages);
		} catch {
			return false; // No state file: save.
		}
	},
	mark(session, messages) {
		try {
			writeFileSync(stateFile(session), String(messages));
		} catch {
			// Unwritable: the next turn saves again.
		}
	}
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	let failed: string | null = null;
	try {
		const stdin = readFileSync(0, 'utf8');
		const r = runHook(stdin, process.env, new Date(), undefined, undefined, savedInTmp);
		failed = r?.failed ?? null;
	} catch {
		// Logging must never fail a session.
		if (process.env.CLAUDE_CODE_REMOTE) failed = 'the hook failed';
	}
	if (failed) console.log(JSON.stringify({ systemMessage: `Usage log not saved: ${failed}.` }));
	process.exitCode = 0;
}
