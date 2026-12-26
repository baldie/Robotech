import { runInNewContext } from 'node:vm';
import { describe, expect, it } from 'vitest';
import type { Browser } from 'playwright';
import { capture } from './capture.ts';

// On foot the game locks the mouse (flightInput.ts requestLock). A headless
// browser holding a real lock sends the page mouse moves without end (#3264).
describe('a captured page asks for pointer lock (#3264)', () => {
	/** The init scripts `capture` gives a page, run over a stand-in DOM that counts real locks. */
	const lockedPage = async () => {
		const scripts: string[] = [];
		const page = {
			on: () => {},
			addInitScript: async (script: string) => void scripts.push(script),
			route: async () => {},
			routeWebSocket: async () => {},
			goto: () => Promise.reject(new Error('far enough')),
			clock: { install: async () => {}, pauseAt: async () => {} }
		};
		const browser = {
			newContext: async () => ({ newPage: async () => page, close: async () => {} })
		} as unknown as Browser;
		const shot = { name: 'x', about: 'x', query: '', frame: 2 };
		await expect(capture(browser, 'http://x/', shot, 1000)).rejects.toThrow('far enough');

		const seen = { real: 0, changes: 0 };
		class Element {
			requestPointerLock() {
				seen.real++;
			}
		}
		class Document extends EventTarget {
			get pointerLockElement() {
				return null;
			}
			exitPointerLock() {
				seen.real++;
			}
		}
		const document = new Document();
		document.addEventListener('pointerlockchange', () => seen.changes++);
		const store = { setItem: () => {} };
		for (const script of scripts)
			runInNewContext(script, { Element, Document, document, Event, localStorage: store });
		return { seen, canvas: new Element(), document };
	};

	it('never locks the real mouse', async () => {
		const { seen, canvas, document } = await lockedPage();
		await canvas.requestPointerLock();
		document.exitPointerLock();
		expect(seen.real).toBe(0);
	});

	it('still reads as locked to the game, and as let go after', async () => {
		const { seen, canvas, document } = await lockedPage();
		await canvas.requestPointerLock();
		expect(document.pointerLockElement).toBe(canvas);
		document.exitPointerLock();
		expect(document.pointerLockElement).toBeNull();
		expect(seen.changes).toBe(2);
	});
});
