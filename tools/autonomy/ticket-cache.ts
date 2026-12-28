// What dispatch remembers between runs (#3488): each ticket's comments, and a
// closed idea's events, so a queue check reads again only what changed.
//
// Tested on GitHub on 2026-12-28: editing a comment in place, as every status
// comment is, does move its ticket's `updated_at`, but the ticket list showed
// the new time up to 2.7 s late. The repo's comment feed (`/issues/comments`)
// showed the edit on the first read. A claim missed that way would start two
// builders on one ticket, so a copy is used only when both agree:
//
// - the list gives the `updated_at` and comment count the copy was read under;
// - the feed, read each run from FEED_OVERLAP_MS before the last run's newest
//   ticket, names no comment the copy lacks or holds at another time.
//
// Only comments and events are kept. Labels, holds' tickets, PR state, reviews
// and checks are read from GitHub every run. The file is git-ignored; a missing,
// broken or foreign one means every ticket is read, as on a first run.
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

/** How far the feed reaches back past the last run, for a list that lagged. */
export const FEED_OVERLAP_MS = 5 * 60_000;
/**
 * A ticket that changed this recently is not kept: times are whole seconds, so
 * a second change in the same one would look like no change.
 */
export const SETTLE_MS = 60_000;
/** `pages` stops at 1,000 rows, so a feed this long may be missing some. */
export const FEED_FULL = 1000;

const VERSION = 1;

/** A comment as GitHub gives it, less the fields dispatch never reads. */
export interface RawComment {
	id?: number;
	user: { login: string; id?: number } | null;
	body?: string;
	created_at?: string;
	updated_at?: string;
	performed_via_github_app?: { slug?: string } | null;
}

export interface RawEvent {
	event: string;
	commit_id?: string | null;
}

/** The fields of a ticket list's row that say whether the ticket changed. */
export interface TicketRow {
	number: number;
	updated_at?: string;
	/** How many comments it has. */
	comments?: number;
}

interface Entry {
	updatedAt: string;
	count: number;
	comments?: RawComment[];
	events?: RawEvent[];
}

export interface TicketCache {
	version: number;
	repo: string;
	/** The newest `updated_at` the last run saw, by GitHub's clock. */
	seen: string;
	tickets: Record<string, Entry>;
}

type Pages = <T>(path: string) => Promise<T[]>;

const isObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);

const isTime = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v));

function isComment(v: unknown): boolean {
	return (
		isObject(v) &&
		typeof v['id'] === 'number' &&
		typeof v['body'] === 'string' &&
		isTime(v['created_at']) &&
		isTime(v['updated_at']) &&
		(v['user'] === null || (isObject(v['user']) && typeof v['user']['login'] === 'string'))
	);
}

function isEntry(v: unknown): boolean {
	if (!isObject(v) || !isTime(v['updatedAt']) || typeof v['count'] !== 'number') return false;
	const { comments, events } = v;
	return (
		(comments === undefined || (Array.isArray(comments) && comments.every(isComment))) &&
		(events === undefined ||
			(Array.isArray(events) && events.every((e) => isObject(e) && typeof e['event'] === 'string')))
	);
}

/** The cache in `text`, or null when any of it is not what this version writes. Pure. */
export function parseCache(text: string, repo: string): TicketCache | null {
	let v: unknown;
	try {
		v = JSON.parse(text);
	} catch {
		return null;
	}
	if (!isObject(v) || v['version'] !== VERSION || v['repo'] !== repo || !isTime(v['seen'])) {
		return null;
	}
	if (!isObject(v['tickets']) || !Object.values(v['tickets']).every(isEntry)) return null;
	return v as unknown as TicketCache;
}

/** Reads the cache file; null when it is missing or broken. */
export function loadCache(file: string, repo: string): TicketCache | null {
	try {
		return parseCache(readFileSync(file, 'utf8'), repo);
	} catch {
		return null;
	}
}

/** Writes it whole or not at all, so two runs at once cannot mix theirs. */
export function saveCache(file: string, cache: TicketCache): void {
	const part = `${file}.${process.pid}.tmp`;
	writeFileSync(part, JSON.stringify(cache));
	renameSync(part, file);
}

const keep = (c: RawComment): RawComment => ({
	...(c.id === undefined ? {} : { id: c.id }),
	user: c.user && {
		login: c.user.login,
		...(c.user.id === undefined ? {} : { id: c.user.id })
	},
	body: c.body ?? '',
	...(c.created_at ? { created_at: c.created_at } : {}),
	...(c.updated_at ? { updated_at: c.updated_at } : {}),
	...(c.performed_via_github_app?.slug
		? { performed_via_github_app: { slug: c.performed_via_github_app.slug } }
		: {})
});

/** One run's reads of ticket comments and events, answered from `old` where it still holds. */
export class TicketReads {
	private readonly fresh = new Map<number, Entry>();
	/** Tickets the feed says have a comment their copy does not. */
	private readonly changed = new Set<number>();
	private seen: string | null = null;

	/** `clock` is GitHub's time, in ms, as of its latest answer. */
	constructor(
		private readonly repo: string,
		private readonly pages: Pages,
		private readonly clock: () => number,
		private old: TicketCache | null = null
	) {}

	/** Call once, with the open tickets just listed, before any other read. */
	async start(rows: TicketRow[]): Promise<void> {
		this.seen = rows
			.map((r) => r.updated_at)
			.reduce<string | null>((a, b) => (isTime(b) && (a === null || b > a) ? b : a), null);
		if (!this.old) return;
		const since = new Date(Date.parse(this.old.seen) - FEED_OVERLAP_MS).toISOString();
		// Newest first: an edit during the paging then repeats a row, never hides one.
		const feed = await this.pages<RawComment & { issue_url?: string }>(
			`/issues/comments?since=${since}&sort=updated&direction=desc`
		);
		if (feed.length >= FEED_FULL) {
			this.old = null;
			return;
		}
		for (const c of feed) {
			const n = Number(/\/(\d+)$/.exec(c.issue_url ?? '')?.[1]);
			const held = this.old.tickets[n]?.comments?.find((h) => h.id === c.id);
			if (held?.updated_at !== c.updated_at) this.changed.add(n);
		}
	}

	/** A ticket's comments, oldest first. No call when the list says it has none. */
	async comments(row: TicketRow): Promise<RawComment[]> {
		if (row.comments === 0 && !this.changed.has(row.number)) return [];
		return this.read(row, 'comments', async () =>
			(await this.pages<RawComment>(`/issues/${row.number}/comments`)).map(keep)
		);
	}

	/** What happened to a ticket: closed, reopened and so on. */
	async events(row: TicketRow): Promise<RawEvent[]> {
		return this.read(row, 'events', async () =>
			(await this.pages<RawEvent>(`/issues/${row.number}/events`)).map((e) => ({
				event: e.event,
				...(e.commit_id ? { commit_id: e.commit_id } : {})
			}))
		);
	}

	/** What to keep for the next run: only tickets this run asked about. */
	kept(): TicketCache | null {
		if (this.seen === null) return null;
		return {
			version: VERSION,
			repo: this.repo,
			seen: this.seen,
			tickets: Object.fromEntries(this.fresh)
		};
	}

	private async read<K extends 'comments' | 'events'>(
		row: TicketRow,
		what: K,
		ask: () => Promise<NonNullable<Entry[K]>>
	): Promise<NonNullable<Entry[K]>> {
		const same = (e: Entry | undefined) =>
			e && e.updatedAt === row.updated_at && e.count === row.comments ? e : undefined;
		const now = same(this.fresh.get(row.number));
		const before = this.changed.has(row.number) ? undefined : same(this.old?.tickets[row.number]);
		const settled =
			isTime(row.updated_at) && this.clock() - Date.parse(row.updated_at) >= SETTLE_MS;
		const answer = (now?.[what] ?? before?.[what] ?? (await ask())) as NonNullable<Entry[K]>;
		if (settled && row.updated_at !== undefined && row.comments !== undefined) {
			this.fresh.set(row.number, {
				...now,
				updatedAt: row.updated_at,
				count: row.comments,
				[what]: answer
			});
		}
		return answer;
	}
}
