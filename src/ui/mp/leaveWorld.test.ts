import { ScriptTarget, transpileModule } from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TOKEN_STORAGE_KEY, type MpClient } from '../../core/net/mp/client';
import { pickWorldParam } from '../../core/net/mp/worlds';
import mainSource from '../../main.ts?raw';
import { leaveWorld } from './titleJoin';

afterEach(() => vi.unstubAllGlobals());

describe('Leave world (#2213)', () => {
	it('gives up the seat but keeps the token: back in the same wave, whoever was missing in action still is (#3032)', () => {
		const kept = new Map([[TOKEN_STORAGE_KEY, 'a-secret']]);
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		});
		const did: string[] = [];
		leaveWorld({ close: () => did.push('bye') } as unknown as MpClient, () => did.push('title'));
		expect(did).toEqual(['bye', 'title']);
		expect(kept.get(TOKEN_STORAGE_KEY)).toBe('a-secret');
	});
});

describe('leaving a world joined by its invite link (#4563)', () => {
	let bar: URL;
	/** The query each reload went out with. */
	let reloads: string[];
	const reload = () => void reloads.push(bar.search);
	beforeEach(() => {
		bar = new URL('https://game.test/?world=w1&scores=off#part');
		reloads = [];
		vi.stubGlobal('location', {
			get href() {
				return bar.href;
			},
			get search() {
				return bar.search;
			},
			reload
		});
		vi.stubGlobal('history', {
			state: null,
			replaceState: (_: unknown, __: string, url: string | URL) => {
				bar = new URL(url, bar);
			}
		});
	});

	it('the title it goes to has no world to open, and every other word of the link', () => {
		leaveWorld({ close() {} } as unknown as MpClient, reload);
		expect(reloads.map(pickWorldParam)).toEqual([null]);
		expect(bar.href).toBe('https://game.test/?scores=off#part');
	});

	it('the word is gone before the seat is, whatever the end of the connection does', () => {
		const atBye: (string | null)[] = [];
		const client = { close: () => atBye.push(pickWorldParam(bar.search)) };
		leaveWorld(client as unknown as MpClient, reload);
		expect(atBye).toEqual([null]);
	});

	it('the pause menu’s button, as main.ts wires it, reloads without the word', () => {
		const from = mainSource.indexOf(
			"const leaveBtn = document.querySelector<HTMLButtonElement>('#leave-world');"
		);
		const to = mainSource.indexOf('drawn: () =>', from);
		expect(from).toBeGreaterThan(-1);
		expect(to).toBeGreaterThan(from);
		// Up to the end of `enter`, whose closing brace goes with it.
		const wiring = mainSource.slice(from, mainSource.lastIndexOf('},', to));
		const { outputText } = transpileModule(wiring, {
			compilerOptions: { target: ScriptTarget.ES2022 }
		});
		let click = () => {};
		const button = { hidden: true, addEventListener: (_: string, l: () => void) => (click = l) };
		const closed = vi.fn();
		new Function('document', 'leaveWorld', 'mpTabs', 'sessionStorage', 'toTitle', outputText)(
			{ querySelector: () => button },
			leaveWorld,
			{ client: { close: closed } },
			{ removeItem() {} },
			reload
		);
		expect(button.hidden).toBe(false);
		click();
		expect(closed).toHaveBeenCalledTimes(1);
		expect(reloads.map(pickWorldParam)).toEqual([null]);
	});

	it('the lobby’s Leave goes by the same way out', () => {
		expect(mainSource).toMatch(/leave: \(\) => leaveWorld\(joined\.client, toTitle\)/);
		expect(mainSource.match(/searchParams\.delete\('world'\)/g)).toBeNull();
	});
});
