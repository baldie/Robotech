// Stop hook (#2634, item 4 of #2307). Claude Code runs it at the end of every
// turn. SessionEnd is too late: the session's proxy is closed by then and the
// hook is cancelled after 1.5 s, so each turn REPLACES this session's line. In a cloud session (CLAUDE_CODE_REMOTE set) it sums the token `usage`
// of the session transcript and appends ONE JSON line to `usage-cloud.jsonl` on
// the `keel-data` branch, through the app (`gh:app`). On David's PC it does
// nothing: Tower's own SessionEnd hook already logs those sessions to
// `usage.json`, so no PC session is counted twice.
//
// The counters use the names of `usage.json` (`input`, `output`, `cache_write`,
// `cache_read`, `messages`), so Keel can add the two files together.
//
// Never written: transcript text, tool input or output, paths, secrets.
// Only ids, the model name and numbers. A failure here never blocks or fails a
// session: every error is swallowed and the exit code is always 0.
//
// Run with plain `node` (type stripping): no enums, no parameter properties.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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

/** The log line for one session, or null outside a cloud session or with nothing to log. */
export function buildLine(
	env: Record<string, string | undefined>,
	sessionId: string,
	totals: Totals,
	now: Date
): UsageLine | null {
	if (!env.CLAUDE_CODE_REMOTE) return null;
	if (totals.messages === 0) return null;
	const safe = (s: string | undefined, fallback: string) =>
		s && /^[\w.:-]{1,80}$/.test(s) ? s : fallback;
	return {
		v: 1,
		at: now.toISOString(),
		session: safe(sessionId, 'unknown'),
		role: safe(env.ROBOTECH_BUILDER, 'cloud'),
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

type Gh = (args: string[], input?: string) => { status: number; out: string };

const ghApp: Gh = (args, input) => {
	const r = spawnSync('npm', ['run', '-s', 'gh:app', '--', ...args], {
		encoding: 'utf8',
		input,
		timeout: 40_000
	});
	return { status: r.status ?? 1, out: r.stdout ?? '' };
};

/** Reads the log, appends, writes it back; retries when another session wrote first. */
export function pushLine(line: UsageLine, gh: Gh = ghApp): boolean {
	const url = `repos/baldie/Robotech/contents/${LOG_PATH}`;
	for (let attempt = 0; attempt < 4; attempt++) {
		const got = gh(['api', `${url}?ref=${LOG_BRANCH}`]);
		let old = '';
		let sha: string | undefined;
		if (got.status === 0) {
			try {
				const j = JSON.parse(got.out);
				// Over 1 MB the API returns no content: stop rather than replace the log.
				if (j.encoding === 'none') return false;
				old = Buffer.from(String(j.content ?? ''), 'base64').toString('utf8');
				sha = j.sha;
			} catch {
				return false;
			}
		}
		const next = appendLine(old, line);
		const body = JSON.stringify({
			message: `usage: ${line.role} ${line.session}`,
			content: Buffer.from(next).toString('base64'),
			branch: LOG_BRANCH,
			...(sha ? { sha } : {})
		});
		if (gh(['api', '-X', 'PUT', url, '--input', '-'], body).status === 0) return true;
	}
	return false;
}

export function runHook(
	stdin: string,
	env: Record<string, string | undefined>,
	now: Date,
	read: (p: string) => string = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : ''),
	push: (l: UsageLine) => boolean = pushLine,
	seen?: (session: string, messages: number) => boolean
): UsageLine | null {
	if (!env.CLAUDE_CODE_REMOTE) return null;
	const input = JSON.parse(stdin || '{}');
	const path = typeof input.transcript_path === 'string' ? input.transcript_path : '';
	if (!path) return null;
	const line = buildLine(env, String(input.session_id ?? ''), sumTranscript(read(path)), now);
	if (!line) return null;
	if (seen && seen(line.session, line.messages)) return null;
	push(line);
	return line;
}

/** True when this session's message count is what the last Stop already logged. */
function seenInTmp(session: string, messages: number): boolean {
	const f = `${tmpdir()}/robotech-usage-${session}`;
	try {
		if (existsSync(f) && readFileSync(f, 'utf8') === String(messages)) return true;
		writeFileSync(f, String(messages));
	} catch {
		// No state file: log every turn.
	}
	return false;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		runHook(readFileSync(0, 'utf8'), process.env, new Date(), undefined, undefined, seenInTmp);
	} catch {
		// Logging must never fail a session.
	}
	process.exitCode = 0;
}
