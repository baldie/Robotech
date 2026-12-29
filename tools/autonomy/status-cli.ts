// Sets a ticket's one status comment (#1414), so nobody hand-writes a marker.
//
//   npm run status -- <n> show
//   npm run status -- <n> claim --run <id> [--who <name>] [--hours 6 | --until <ISO>] [--take-over]
//   npm run status -- <n> release [--run <id>] [--waiting <card>] [--note "<one line>"]
//   npm run status -- <n> hold "<reason>" [--card <decision card>] [--on <N>[,<N>…]]
//   npm run status -- <n> unhold
//   npm run status -- <n> follow-up --run <id> [--who <name>] [--hours 3 | --until <ISO>]
//   npm run status -- <n> follow-up-done [--run <id>]
//   npm run status -- <n> overtaken <N>
//   npm run status -- <card> revising "<what David asked for>"
//   npm run status -- <card> settled "<why no follow-up is owed>"
//   ... --dry-run   prints the comment and label changes, writes nothing
//
// <n> is an issue or a PR: a follow-up lease sits on the PR. A claim renews by
// claiming again with the same run id. A claim or follow-up over another run's
// live lease is refused (#3673), and re-read after the write so that of two
// racing launchers only one goes on; `--take-over` (Tower's, deliberate) skips both. After a shutdown (#2794) a new claim or
// follow-up is refused; a renewal is not. `claim` adds `in-progress`, `hold` adds
// `held`, `release`/`unhold` take them off. A hold whose reason names David
// needs `--card`: every wait on David is a decision card (#1414). A hold on
// another issue or PR names it with `--on <N>` (#2016), so dispatch reads a
// number and lists the hold under Tower owes once that ticket closes. Prefer
// "after #N" in a trusted comment when another ticket is all that is in the
// way: it clears by itself (#1825).
//
// Card revision (#1447): `revising` marks a decision card Tower owes a
// revision (David picked "Something else: talk to Tower", or raised it in
// chat); `overtaken <N>` on it names the revision, clears `revising` and
// closes the old card if it is still open. `settled` clears an answered card
// whose verdict needs no follow-up ticket. Both list under Tower owes in
// `npm run dispatch` until then.
//
// REST only (the app token, or in a claude.ai cloud session whatever its
// proxy swaps in): the cloud proxy refuses GraphQL. In a cloud session
// (CLAUDE_CODE_REMOTE) the comment ends with the #1064 footer. The owner
// defaults to ROBOTECH_BUILDER, else `tower-cloud` in a cloud session and
// `tower-local` elsewhere.
import { pathToFileURL } from 'node:url';
import { CLOUD_FOOTER } from './agent-comment.ts';
import { APP, mintInstallationToken } from './app-token.ts';
import { LABELS } from './labels.ts';
import { readStop, shutdownLine } from './shutdown.ts';
import {
	liveLease,
	labelChanges,
	readComments,
	refuse,
	renderStatus,
	applyCommand,
	findStatus,
	statusLine,
	ticketView,
	writeStatus,
	type Command,
	type RestApi
} from './status.ts';

export interface Parsed {
	number: number;
	/** null: show the status. */
	cmd: Command | null;
	dryRun: boolean;
}

const USAGE =
	'usage: npm run status -- <n> show | claim --run <id> | release | hold "<reason>" [--card <n>] [--on <N>] | unhold | follow-up --run <id> | follow-up-done | overtaken <N> | revising "<note>" | settled "<note>"  [--who <name>] [--hours <h> | --until <ISO>] [--take-over] [--waiting <card>] [--note "<line>"] [--dry-run]';

/** The default lease length in hours: a builder claim, a follow-up. */
export const LEASE_HOURS = { claim: 6, 'follow-up': 3 } as const;

/** The owner a lease names when `--who` is not given. */
export function defaultWho(env: Record<string, string | undefined>): string {
	return env['ROBOTECH_BUILDER'] || (env['CLAUDE_CODE_REMOTE'] ? 'tower-cloud' : 'tower-local');
}

/** Reads the command line. Throws with the usage on anything it cannot read. Pure. */
export function parseArgs(
	argv: string[],
	env: Record<string, string | undefined>,
	now: Date
): Parsed {
	const flags = new Map<string, string>();
	const words: string[] = [];
	let dryRun = false;
	let takeOver = false;
	for (let k = 0; k < argv.length; k++) {
		const a = argv[k]!;
		if (a === '--dry-run') dryRun = true;
		else if (a === '--take-over') takeOver = true;
		else if (a.startsWith('--')) {
			const v = argv[k + 1];
			if (v === undefined || v.startsWith('--')) throw new Error(`${a} needs a value\n${USAGE}`);
			flags.set(a.slice(2), v);
			k++;
		} else words.push(a);
	}
	const number = Number(String(words[0] ?? '').replace(/^#/, ''));
	if (!Number.isInteger(number) || number <= 0) throw new Error(USAGE);
	const verb = words[1] ?? 'show';
	const num = (name: string): number | undefined => {
		const v = flags.get(name);
		if (v === undefined) return undefined;
		const n = Number(v.replace(/^#/, ''));
		if (!Number.isInteger(n) || n <= 0) throw new Error(`--${name} takes an issue number`);
		return n;
	};
	const until = (kind: 'claim' | 'follow-up'): string => {
		const at = flags.get('until');
		if (at !== undefined) {
			const t = Date.parse(at);
			if (Number.isNaN(t)) throw new Error(`--until is not a time: ${at}`);
			return new Date(t).toISOString();
		}
		const hours = Number(flags.get('hours') ?? LEASE_HOURS[kind]);
		if (!(hours > 0)) throw new Error('--hours takes a positive number');
		return new Date(now.getTime() + hours * 3_600_000).toISOString();
	};
	const who = flags.get('who') ?? defaultWho(env);
	const run = flags.get('run');
	const done = (cmd: Command | null): Parsed => {
		if (cmd) {
			const why = refuse(cmd);
			if (why) throw new Error(why);
		}
		return { number, cmd, dryRun };
	};
	switch (verb) {
		case 'show':
			return done(null);
		case 'claim':
		case 'follow-up':
			if (!run) throw new Error(`${verb} needs --run <id>`);
			return done({ kind: verb, who, run, until: until(verb), ...(takeOver ? { takeOver } : {}) });
		case 'release': {
			const card = num('waiting');
			const note = flags.get('note');
			return done({
				kind: 'release',
				...(flags.has('who') ? { who } : {}),
				...(run ? { run } : {}),
				...(card ? { card } : {}),
				...(note ? { note } : {})
			});
		}
		case 'hold': {
			const reason = words.slice(2).join(' ').trim() || flags.get('reason') || '';
			const card = num('card');
			const on = onFlag(flags.get('on'), number);
			return done({ kind: 'hold', reason, ...(card ? { card } : {}), ...(on ? { on } : {}) });
		}
		case 'unhold':
			return done({ kind: 'unhold' });
		case 'follow-up-done':
			return done({ kind: 'follow-up-done', ...(run ? { run } : {}) });
		case 'overtaken': {
			const by = Number(String(words[2] ?? '').replace(/^#/, ''));
			if (!Number.isInteger(by) || by <= 0)
				throw new Error('overtaken takes the issue number that replaces it');
			return done({ kind: 'overtaken', by });
		}
		case 'revising':
		case 'settled': {
			const note = words.slice(2).join(' ').trim() || flags.get('note') || '';
			return done({ kind: verb, note });
		}
		default:
			throw new Error(`unknown command ${verb}\n${USAGE}`);
	}
}

/** `--on 1771` or `--on 1771,#1773`: the issues or PRs a hold waits on (#2016). */
function onFlag(v: string | undefined, self: number): number[] | undefined {
	if (v === undefined) return undefined;
	const on = v.split(',').map((w) => Number(w.trim().replace(/^#/, '')));
	if (on.some((n) => !Number.isInteger(n) || n <= 0)) {
		throw new Error('--on takes issue numbers: --on 1771 or --on 1771,1773');
	}
	if (on.includes(self)) throw new Error(`--on names #${self} itself`);
	return [...new Set(on)];
}

/**
 * Why a card cannot stand for a wait, or null. A hold must name an open
 * decision card; a release may wait on any open issue or PR.
 */
export function cardProblem(
	cmd: Command,
	card: { state: string; labels: string[]; pull: boolean } | null
): string | null {
	const n = cmd.kind === 'hold' || cmd.kind === 'release' ? cmd.card : undefined;
	if (n === undefined) return null;
	if (!card) return `#${n} does not exist`;
	if (card.state !== 'open') return `#${n} is closed: name an open card`;
	if (cmd.kind === 'hold' && (card.pull || !card.labels.includes('decision'))) {
		return `#${n} is not a decision card: a hold names the card that decides it`;
	}
	return null;
}

function leaseTaken(n: number, kind: string, l: { who: string; run: string; until: string }) {
	return `#${n} already has a live ${kind} by ${l.who} (run ${l.run}) until ${l.until}: stop, or Tower passes --take-over`;
}

/** Runs one parsed command against GitHub. Returns what it printed. */
export async function runStatus(
	api: RestApi,
	p: Parsed,
	opts: { now: Date; footer?: string }
): Promise<string[]> {
	const out: string[] = [];
	const comments = await readComments(api, p.number);
	if (!p.cmd) {
		const v = ticketView(comments);
		const found = findStatus(comments);
		out.push(
			found
				? `#${p.number}: ${statusLine(found.record)}`
				: `#${p.number}: no status comment; old tags say ${v.state}`
		);
		if (found) out.push(JSON.stringify(found.record, null, 2));
		return out;
	}
	const cmd = p.cmd;
	if (cmd.kind === 'claim' || cmd.kind === 'follow-up') {
		// No new work after a shutdown (#2794); a run already going may renew.
		const v = ticketView(comments);
		const own = liveLease(cmd.kind === 'claim' ? v.claim : v.followUp, opts.now);
		if (own?.run !== cmd.run) {
			const stop = await readStop(api).catch(() => null);
			if (stop?.kind === 'shutdown') throw new Error(shutdownLine(stop));
		}
		if (own && own.run !== cmd.run && !cmd.takeOver) {
			throw new Error(leaseTaken(p.number, cmd.kind, own));
		}
	}
	const n = cmd.kind === 'hold' || cmd.kind === 'release' ? cmd.card : undefined;
	if (n !== undefined) {
		let card: { state: string; labels: string[]; pull: boolean } | null;
		try {
			const raw = await api<{
				state: string;
				labels: { name: string }[];
				pull_request?: unknown;
			}>(`/issues/${n}`);
			card = { state: raw.state, labels: raw.labels.map((l) => l.name), pull: !!raw.pull_request };
		} catch {
			card = null;
		}
		const why = cardProblem(cmd, card);
		if (why) throw new Error(why);
	}
	// A hold `--on` a ticket waits for it to close, so it must be open now.
	for (const on of cmd.kind === 'hold' ? (cmd.on ?? []) : []) {
		let state: string | null;
		try {
			state = (await api<{ state: string }>(`/issues/${on}`)).state;
		} catch {
			state = null;
		}
		if (state === null) throw new Error(`#${on} does not exist`);
		if (state !== 'open') {
			throw new Error(`#${on} is closed: nothing to wait on; hold on what it waits for now`);
		}
	}
	const labels = labelChanges(cmd);
	if (p.dryRun) {
		const record = applyCommand(findStatus(comments)?.record ?? null, cmd, opts.now);
		out.push(renderStatus(record, opts.footer ? { footer: opts.footer } : {}));
		out.push(`labels: +[${labels.add.join(', ')}] -[${labels.remove.join(', ')}] (dry run)`);
		return out;
	}
	const written = await writeStatus(api, p.number, cmd, {
		now: opts.now,
		comments,
		...(opts.footer ? { footer: opts.footer } : {})
	});
	if ((cmd.kind === 'claim' || cmd.kind === 'follow-up') && !cmd.takeOver) {
		// Two claims seconds apart can both pass the check above: the later write
		// wins, so read it back and fail if it is not ours.
		const v = ticketView(await readComments(api, p.number));
		const now = liveLease(cmd.kind === 'claim' ? v.claim : v.followUp, opts.now);
		if (now && now.run !== cmd.run) throw new Error(leaseTaken(p.number, cmd.kind, now));
	}
	for (const name of labels.add) {
		const def = LABELS.find((l) => l.name === name);
		if (def) {
			try {
				await api('/labels', { method: 'POST', body: def });
			} catch {
				// 422: it exists already.
			}
		}
		await api(`/issues/${p.number}/labels`, { method: 'POST', body: { labels: [name] } });
	}
	for (const name of labels.remove) {
		try {
			await api(`/issues/${p.number}/labels/${encodeURIComponent(name)}`, { method: 'DELETE' });
		} catch {
			// 404: it was not on.
		}
	}
	out.push(
		`#${p.number}: ${statusLine(written.record)} (${written.edited ? 'edited' : 'posted'} the status comment)`
	);
	if (cmd.kind === 'overtaken' && (await closeOvertakenCard(api, p.number))) {
		out.push(`#${p.number}: closed, overtaken by #${cmd.by}`);
	}
	return out;
}

/**
 * Closes an open decision card once its revision exists (#1447). Never a PR
 * or any other ticket: `overtaken` marks idea cards and tickets too. True
 * when it closed one.
 */
async function closeOvertakenCard(api: RestApi, n: number): Promise<boolean> {
	const raw = await api<{ state: string; labels: { name: string }[]; pull_request?: unknown }>(
		`/issues/${n}`
	);
	if (raw.state !== 'open' || raw.pull_request || !raw.labels.some((l) => l.name === 'decision')) {
		return false;
	}
	await api(`/issues/${n}`, {
		method: 'PATCH',
		body: { state: 'closed', state_reason: 'not_planned' }
	});
	return true;
}

/** A REST client for the repo with a bearer token. */
export function restApi(repo: string, token: string): RestApi {
	return async <T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> => {
		const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
			method: init.method ?? 'GET',
			headers: {
				Accept: 'application/vnd.github+json',
				Authorization: `Bearer ${token}`,
				'X-GitHub-Api-Version': '2022-11-28',
				'User-Agent': 'robotech-status',
				...(init.body ? { 'Content-Type': 'application/json' } : {})
			},
			...(init.body ? { body: JSON.stringify(init.body) } : {})
		});
		if (!res.ok) {
			throw new Error(
				`${init.method ?? 'GET'} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`
			);
		}
		return (res.status === 204 ? undefined : await res.json()) as T;
	};
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
	try {
		const now = new Date();
		const parsed = parseArgs(process.argv.slice(2), process.env, now);
		const { token } = await mintInstallationToken();
		const footer = process.env['CLAUDE_CODE_REMOTE'] ? CLOUD_FOOTER : undefined;
		const lines = await runStatus(restApi(APP.repo, token), parsed, {
			now,
			...(footer ? { footer } : {})
		});
		console.log(lines.join('\n'));
	} catch (e) {
		console.error(`status: ${(e as Error).message}`);
		process.exitCode = 1;
	}
}
