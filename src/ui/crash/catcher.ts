import {
	describeCrash,
	loadCrashes,
	recordCrash,
	reportUrl,
	type CrashContext,
	type CrashStorage
} from './crashLog';

/**
 * Catching player crashes (#1429). `installCrashCatcher` listens for the
 * page's uncaught errors and unhandled rejections from the first module that
 * runs (src/boot.ts) and stores each on the device (./crashLog). It never
 * cancels an event, so the console and the release boot check still see it.
 *
 * `startGame` loads the game and, if it fails to boot (the bundle 404s or
 * `main` throws before it is done), puts a plain page in place of the frozen
 * canvas: what went wrong, the report link and Reload. A normal boot never
 * shows it.
 */

/** The parts of `window` this reads, so tests need no browser. */
export interface CrashWindow {
	location: { origin: string };
	navigator: { userAgent: string };
	innerWidth: number;
	innerHeight: number;
	devicePixelRatio?: number;
	localStorage?: CrashStorage;
	/** The page's `data-desync` (src/ui/hud/drift), where it predicts. */
	document?: { body?: { dataset?: { desync?: string } } | null };
	addEventListener(type: string, listener: (event: Event) => void): void;
}

/** The build's commit, baked in by tools/build-info-plugin.ts; `dev` without one. */
function buildCommit(): string {
	const build = typeof __ROBOTECH_BUILD__ === 'undefined' ? undefined : __ROBOTECH_BUILD__;
	return build?.known && build.commit ? build.commit : 'dev';
}

export function pageContext(win: CrashWindow, now = new Date()): CrashContext {
	const dpr = Math.round((win.devicePixelRatio ?? 1) * 100) / 100;
	const desync = win.document?.body?.dataset?.desync;
	return {
		...(desync ? { desync } : {}),
		commit: buildCommit(),
		userAgent: win.navigator.userAgent,
		screen: `${win.innerWidth}x${win.innerHeight}@${dpr}`,
		time: now.toISOString()
	};
}

/** localStorage can throw on access (privacy modes): then nothing is kept. */
export function crashStorage(win: Pick<CrashWindow, 'localStorage'>): CrashStorage | null {
	try {
		return win.localStorage ?? null;
	} catch {
		return null;
	}
}

/** Browser noise that is not the game breaking. */
const NOISE = [/^ResizeObserver loop/, /^Script error\.?$/];

interface ErrorLike {
	message?: string;
	filename?: string;
	error?: unknown;
}

/** Whether an `error` event is the game's own: an extension's or a third party's is not. */
export function isOwnError(event: ErrorLike, origin: string): boolean {
	const message = event.message ?? '';
	if (NOISE.some((noise) => noise.test(message))) return false;
	const file = event.filename ?? '';
	return file === '' || file.startsWith(`${origin}/`);
}

export function installCrashCatcher(win: CrashWindow) {
	const store = (thrown: unknown, fallback: string) => {
		try {
			recordCrash(crashStorage(win), describeCrash(thrown, pageContext(win), fallback));
		} catch {
			// The catcher must never become the crash.
		}
	};
	win.addEventListener('error', (raw) => {
		const event = raw as Event & ErrorLike;
		// A failed <script> or image fires `error` too, with no message: not a crash.
		if (event.error === undefined && !event.message) return;
		if (!isOwnError(event, win.location.origin)) return;
		store(event.error, event.message ?? '');
	});
	win.addEventListener('unhandledrejection', (event) =>
		store((event as Event & { reason?: unknown }).reason, 'Unhandled rejection')
	);
}

const ESCAPES: Record<string, string> = {
	'&': '&amp;',
	'<': '&lt;',
	'>': '&gt;',
	'"': '&quot;',
	"'": '&#39;'
};
const escape = (text: string) => text.replace(/[&<>"']/g, (c) => ESCAPES[c]!);

/** The boot fallback's markup: plain HTML, no game code, no canvas. */
export function fallbackHtml(reason: string, url: string | null): string {
	const report = url
		? `<a id="boot-fail-report" href="${escape(url)}" target="_blank" rel="noopener">Report it</a>`
		: '';
	return (
		`<section id="boot-fail" role="alert" aria-labelledby="boot-fail-title">` +
		`<h2 id="boot-fail-title">Something broke</h2>` +
		`<p>${escape(reason)}</p>` +
		`<div class="boot-fail-actions">${report}` +
		`<button id="boot-fail-reload" type="button">Reload</button></div>` +
		`</section>`
	);
}

/** The reason main.ts or index.html already gave, if either did; else a plain one. */
export function bootReason(doc: Pick<Document, 'querySelector'>): string {
	for (const selector of ['#intro .intro-prompt', '#loading']) {
		const text = doc.querySelector(selector)?.textContent?.trim() ?? '';
		if (text && !text.startsWith('Loading')) return text;
	}
	return 'The game stopped while loading. Reload to retry.';
}

/** The document parts the fallback touches. */
export type FallbackDocument = Pick<Document, 'querySelector'> & {
	body: Pick<HTMLElement, 'insertAdjacentHTML' | 'setAttribute'>;
};

export function showBootFallback(doc: FallbackDocument, url: string | null) {
	if (doc.querySelector('#boot-fail')) return;
	const reason = bootReason(doc);
	doc.body.setAttribute('data-boot', 'failed');
	doc.body.insertAdjacentHTML('beforeend', fallbackHtml(reason, url));
	doc.querySelector('#boot-fail-reload')?.addEventListener('click', () => location.reload());
}

/**
 * Load the game; if it never finishes booting, store why and show the fallback.
 * Resolves true on a normal boot.
 */
export async function startGame(
	load: () => Promise<unknown>,
	win: CrashWindow,
	doc: FallbackDocument,
	log: (...data: unknown[]) => void = console.error
): Promise<boolean> {
	try {
		await load();
		return true;
	} catch (error) {
		log(error);
		let url: string | null = null;
		try {
			const storage = crashStorage(win);
			const entry = describeCrash(error, pageContext(win), 'The game failed to boot');
			const list = recordCrash(storage, entry);
			url = reportUrl(list[list.length - 1] ?? entry, list.length - 1);
		} catch {
			// Still show the page, without the link.
		}
		showBootFallback(doc, url);
		return false;
	}
}

/** The newest stored entry's report link and how many are kept, for the menu. */
export function storedReport(storage: CrashStorage | null) {
	const list = loadCrashes(storage);
	const newest = list[list.length - 1];
	return { count: list.length, url: newest ? reportUrl(newest, list.length - 1) : null };
}
