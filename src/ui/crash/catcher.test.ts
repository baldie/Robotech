import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
	bootReason,
	fallbackHtml,
	installCrashCatcher,
	isOwnError,
	startGame,
	storedReport,
	type CrashWindow,
	type FallbackDocument
} from './catcher';
import { CRASH_KEY, loadCrashes } from './crashLog';

function fakeStorage() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => void data.set(key, value),
		removeItem: (key: string) => void data.delete(key)
	};
}

function fakeWindow() {
	const listeners = new Map<string, (event: Event) => void>();
	const storage = fakeStorage();
	const win: CrashWindow = {
		location: { origin: 'https://robotech.example' },
		navigator: { userAgent: 'TestAgent/1.0' },
		innerWidth: 390,
		innerHeight: 844,
		devicePixelRatio: 3,
		localStorage: storage,
		addEventListener: (type, listener) => void listeners.set(type, listener)
	};
	const fire = (type: string, event: unknown) => listeners.get(type)?.(event as Event);
	return { win, storage, fire };
}

/** A document whose loading line says `prompt`, recording what is added to the body. */
function fakeDocument(prompt = 'Loading jet fighter and Star Defense Fortress 1 (SDF-1)…') {
	const added: string[] = [];
	const attributes = new Map<string, string>();
	const doc: FallbackDocument = {
		querySelector: ((selector: string) => {
			if (selector === '#loading') return { textContent: prompt };
			if (selector === '#boot-fail') return added.length > 0 ? {} : null;
			return null;
		}) as FallbackDocument['querySelector'],
		body: {
			insertAdjacentHTML: (_where: string, html: string) => void added.push(html),
			setAttribute: (name: string, value: string) => void attributes.set(name, value)
		}
	};
	return { doc, added, attributes };
}

describe('the boot fallback', () => {
	it('shows when main throws, with the report link and Reload, and stores the error', async () => {
		const { win, storage } = fakeWindow();
		const { doc, added, attributes } = fakeDocument();
		const logged: unknown[] = [];
		const booted = await startGame(
			() => Promise.reject(new TypeError('main blew up')),
			win,
			doc,
			(error) => logged.push(error)
		);
		expect(booted).toBe(false);
		expect(logged).toHaveLength(1);
		expect(added).toHaveLength(1);
		expect(added[0]).toContain('id="boot-fail"');
		expect(added[0]).toContain('id="boot-fail-reload"');
		expect(added[0]).toContain('href="https://github.com/baldie/Robotech/issues/new?');
		expect(added[0]).toContain('The game stopped while loading. Reload to retry.');
		expect(attributes.get('data-boot')).toBe('failed');
		const stored = loadCrashes(storage);
		expect(stored.map((e) => e.message)).toEqual(['TypeError: main blew up']);
		expect(stored[0]!.screen).toBe('390x844@3');
	});

	it('keeps the reason main.ts already gave (no WebGL, models failed)', async () => {
		const { win } = fakeWindow();
		const { doc, added } = fakeDocument(
			'This browser cannot draw 3D (WebGL). Try another browser.'
		);
		await startGame(
			() => Promise.reject(new Error('x')),
			win,
			doc,
			() => {}
		);
		expect(added[0]).toContain('This browser cannot draw 3D (WebGL). Try another browser.');
	});

	it('never shows on a normal boot', async () => {
		const { win, storage } = fakeWindow();
		const { doc, added, attributes } = fakeDocument();
		expect(await startGame(() => Promise.resolve({}), win, doc)).toBe(true);
		expect(added).toEqual([]);
		expect(attributes.size).toBe(0);
		expect(storage.data.has(CRASH_KEY)).toBe(false);
	});

	it('still shows, without a link, when storage is blocked', async () => {
		const { win } = fakeWindow();
		Object.defineProperty(win, 'localStorage', {
			get() {
				throw new Error('SecurityError');
			}
		});
		const { doc, added } = fakeDocument();
		await startGame(
			() => Promise.reject(new Error('x')),
			win,
			doc,
			() => {}
		);
		expect(added[0]).toContain('id="boot-fail-reload"');
	});

	it('escapes what it prints', () => {
		const html = fallbackHtml('<img src=x onerror=alert(1)>', 'https://x/?a="b"&c');
		expect(html).not.toContain('<img');
		expect(html).toContain('&lt;img');
		expect(html).toContain('href="https://x/?a=&quot;b&quot;&amp;c"');
	});

	it('reads a plain reason when nothing has been said', () => {
		expect(bootReason(fakeDocument().doc)).toBe('The game stopped while loading. Reload to retry.');
	});
});

describe('installCrashCatcher', () => {
	it('stores uncaught errors and unhandled rejections, never cancelling them', () => {
		const { win, storage, fire } = fakeWindow();
		installCrashCatcher(win);
		let cancelled = false;
		fire('error', {
			message: 'Uncaught Error: one',
			filename: 'https://robotech.example/bundle/main.js',
			error: new Error('one'),
			preventDefault: () => (cancelled = true)
		});
		fire('unhandledrejection', { reason: new Error('two') });
		expect(loadCrashes(storage).map((e) => e.message)).toEqual(['Error: one', 'Error: two']);
		expect(cancelled).toBe(false);
		expect(storedReport(storage).count).toBe(2);
	});

	it('ignores extensions, third parties, a failed <script> and browser noise', () => {
		const { win, storage, fire } = fakeWindow();
		installCrashCatcher(win);
		fire('error', {
			message: 'x',
			filename: 'chrome-extension://abc/content.js',
			error: new Error('x')
		});
		fire('error', { message: 'Script error.', filename: '', error: null });
		fire('error', { message: 'ResizeObserver loop completed with undelivered notifications.' });
		fire('error', {});
		expect(storage.data.has(CRASH_KEY)).toBe(false);
		expect(
			isOwnError({ filename: 'https://robotech.example/a.js' }, 'https://robotech.example')
		).toBe(true);
		expect(
			isOwnError({ filename: 'https://robotech.example.evil/a.js' }, 'https://robotech.example')
		).toBe(false);
	});
});

describe('the entry', () => {
	it('index.html loads boot.ts, which installs the catcher before importing main', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
		expect(html).toContain('<script type="module" src="/src/boot.ts"></script>');
		expect(html).not.toContain('src="/src/main.ts"');
		const boot = readFileSync(new URL('../../boot.ts', import.meta.url), 'utf8');
		expect(boot.indexOf('installCrashCatcher(window)')).toBeGreaterThan(-1);
		expect(boot.indexOf("import('./main')")).toBeGreaterThan(
			boot.indexOf('installCrashCatcher(window)')
		);
	});

	it('the menu has the quiet line, hidden until an error is stored', () => {
		const html = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8');
		expect(html).toMatch(/<div id="crash-line" hidden>/);
	});
});
