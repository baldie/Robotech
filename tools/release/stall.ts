// Where was the page when no frames were drawn (#4499)? The boot check used to
// say only "did not report 30 rendered frames". This watches the page from the
// moment it opens and, if the wait gives up, says what it saw. It only reports:
// what passes and fails is unchanged.
//
// Secrets: the bypass secret travels in a request header, and a URL's query may
// hold one too. Only paths ever leave this file: no query, no hash, no header.
import type { Page } from 'playwright';
import { PROBE_TIMEOUT_MS, withTimeout } from './intro-wait.ts';

interface ReadyFlags {
	__robotechReady?: boolean;
	__robotechFrames?: number;
}

export interface StallReport {
	ready: boolean | null;
	frames: number | null;
	/** Milliseconds from opening the page to its `load`, or null if it had not loaded. */
	loadMs: number | null;
	/** Paths (never queries) of requests still open. */
	unfinished: string[];
	/** Paths of requests that failed. */
	failed: string[];
	/** Whether the page answered a probe. */
	answered: boolean;
}

/** A URL reduced to its path: no origin credentials, query or hash. */
export function pathOnly(url: string): string {
	try {
		return new URL(url).pathname;
	} catch {
		// Not parseable: drop anything after ? or # rather than print it.
		return url.split(/[?#]/)[0]?.slice(0, 200) ?? '';
	}
}

const MAX_LISTED = 8;

function listed(paths: string[]): string {
	const unique = [...new Set(paths)];
	const shown = unique.slice(0, MAX_LISTED).join(', ');
	return unique.length > MAX_LISTED ? `${shown} and ${unique.length - MAX_LISTED} more` : shown;
}

/** The short form for the release-blocked issue. */
export function shortStall(r: StallReport): string {
	const parts = [
		`ready flag ${r.ready === null ? 'unread' : r.ready ? 'set' : 'not set'}`,
		`${r.frames ?? 'unknown'} frames drawn`,
		r.loadMs === null ? 'page never reached load' : `load after ${(r.loadMs / 1000).toFixed(1)}s`,
		r.unfinished.length > 0 ? `unfinished: ${listed(r.unfinished)}` : 'no unfinished requests',
		...(r.failed.length > 0 ? [`failed: ${listed(r.failed)}`] : []),
		r.answered ? 'page answered a probe' : 'page did not answer a probe'
	];
	return parts.join('; ');
}

export class PageTrace {
	private readonly opened = Date.now();
	private loadedAt: number | null = null;
	private readonly open = new Map<object, string>();
	private readonly failed: string[] = [];

	constructor(
		private readonly page: Page,
		private readonly probeMs = PROBE_TIMEOUT_MS
	) {
		page.on('request', (r) => this.open.set(r, pathOnly(r.url())));
		page.on('requestfinished', (r) => this.open.delete(r));
		page.on('requestfailed', (r) => {
			this.open.delete(r);
			this.failed.push(pathOnly(r.url()));
		});
		page.on('load', () => {
			this.loadedAt ??= Date.now();
		});
	}

	async report(): Promise<StallReport> {
		let ready: boolean | null = null;
		let frames: number | null = null;
		let answered = true;
		try {
			const flags = await withTimeout(
				this.page.evaluate(() => {
					const g = globalThis as ReadyFlags;
					return { ready: g.__robotechReady === true, frames: g.__robotechFrames ?? 0 };
				}),
				this.probeMs,
				'The page'
			);
			ready = flags.ready;
			frames = flags.frames;
		} catch {
			answered = false;
		}
		return {
			ready,
			frames,
			loadMs: this.loadedAt === null ? null : this.loadedAt - this.opened,
			unfinished: [...this.open.values()],
			failed: [...this.failed],
			answered
		};
	}
}
