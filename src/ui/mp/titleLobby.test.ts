/**
 * From the title into a lobby (#4494), written first: a new server and a world
 * that has not started are gone into at once, with no window first; a refusal is
 * said on the row; and a game that is lost brings its players back.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMarker } from '../marker';
import { FakeDoc, firstPaint, type El } from './fakePage.checks';
import { enterBehind } from './enterWorld';
import { leaveWorld, mountTitleJoin, type JoinedWorld } from './titleJoin';
import { leaveWayBack, takeWayBack } from './turnedAway';

class FakeSocket {
	static OPEN = 1;
	static made: FakeSocket[] = [];
	readyState = 0;
	sent: Record<string, unknown>[] = [];
	private listeners = new Map<string, ((e: unknown) => void)[]>();
	constructor() {
		FakeSocket.made.push(this);
	}
	addEventListener(type: string, l: (e: unknown) => void) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
	}
	send(text: string) {
		this.sent.push(JSON.parse(text));
	}
	close() {}
	emit(type: string, data?: unknown) {
		for (const l of this.listeners.get(type) ?? []) l({ data: JSON.stringify(data) });
	}
}

const WAITING = { id: 'w1', biome: 'City', wave: 1, playing: 1, seats: 8, taken: [], lobby: true };
const PLAYING = { ...WAITING, id: 'w2', wave: 3, lobby: undefined };
const OFFERS = [{ biome: 'City', create: 'city' }, { biome: 'Earth' }];
const welcome = (lobby?: object) => ({
	kind: 'welcome',
	v: 1,
	you: 1,
	tick: 0,
	roster: [],
	seed: 5,
	...(lobby && { lobby })
});

describe('the title’s way into a lobby (#4494)', () => {
	let doc: FakeDoc;
	let intro: El;
	let said: boolean[];
	let joins: JoinedWorld[];
	const kept = new Map([['robotech.name', 'Rick']]);

	beforeEach(() => {
		vi.useFakeTimers();
		FakeSocket.made = [];
		doc = new FakeDoc();
		intro = firstPaint(doc);
		said = [];
		joins = [];
		vi.stubGlobal('document', doc);
		vi.stubGlobal('sessionStorage', undefined);
		vi.stubGlobal('WebSocket', FakeSocket);
		vi.stubGlobal('requestIdleCallback', undefined);
		vi.stubGlobal('fetch', async () => ({
			ok: true,
			json: async () => ({ worlds: [WAITING, PLAYING], offers: OFFERS })
		}));
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	/** `'link'` leaves the world to the address bar, as a page just opened does. */
	const mount = async (initialWorld: string | null = null) => {
		mountTitleJoin({
			serverUrl: 'ws://localhost:1',
			introRoot: intro as never,
			marker: createMarker(doc as never, true),
			storage: { getItem: (k) => kept.get(k) ?? null, setItem: () => {} },
			...(initialWorld === 'link' ? {} : { initialWorld }),
			shared: true,
			waves: true,
			onJoining: (on) => said.push(on),
			onJoin: (j) => joins.push(j),
			onPlaySinglePlayer: () => {}
		});
		await vi.advanceTimersByTimeAsync(10);
	};
	/** The socket a join opened: the last that said hello, past the ping's. */
	const hello = () => {
		const ws = FakeSocket.made.at(-1)!;
		ws.emit('open');
		return ws.sent.find((m) => m['kind'] === 'hello');
	};
	const dialog = () => doc.body.querySelector('#mp-join')!;
	const press = (label: string) => {
		const button = intro.button(label);
		expect(button, label).not.toBeNull();
		button!.click();
	};

	/** Start a new server, and the city for it. */
	const startNew = () => {
		press('Start a new server');
		doc.body.querySelector('#mp-choose')!.button('City')!.click();
	};

	it('Start a new server, then City, asks for one by the name of last time (#4495)', async () => {
		await mount();
		press('Start a new server');
		expect(doc.body.querySelector('#mp-choose')?.open).toBe(true);
		expect(said).toEqual([]);
		doc.body.querySelector('#mp-choose')!.button('City')!.click();
		expect(said).toEqual([true]);
		expect(dialog().open).toBe(false);
		expect(hello()).toMatchObject({ name: 'Rick', create: 'city' });
		FakeSocket.made.at(-1)!.emit('message', welcome({ host: 1, loaded: [], start: [] }));
		expect(joins).toHaveLength(1);
		expect(joins[0]!.client.lobby).toMatchObject({ host: 1 });
	});

	it('a world in its lobby is gone into at once; one that has started still asks the name first', async () => {
		await mount();
		press('City · In lobby · 1/8 · 0 ms');
		expect(dialog().open).toBe(false);
		expect(hello()).toMatchObject({ world: 'w1' });
		press('City · wave 3 · 1/8 · 0 ms');
		expect(dialog().open).toBe(true);
	});

	it('a link to a world that has not started opens its lobby', async () => {
		await mount('w1');
		expect(dialog().open).toBe(false);
		expect(said).toEqual([true]);
		expect(hello()).toMatchObject({ world: 'w1' });
	});

	describe('the link’s own word, in the address bar (#4563)', () => {
		let bar: URL;
		beforeEach(() => {
			bar = new URL('https://game.test/?world=w1');
			vi.stubGlobal('location', {
				get href() {
					return bar.href;
				},
				get search() {
					return bar.search;
				}
			});
			vi.stubGlobal('history', {
				state: null,
				replaceState: (_: unknown, __: string, url: string | URL) => {
					bar = new URL(url, bar);
				}
			});
		});
		const lobby = { host: 1, loaded: [], start: [] };

		it('opened fresh it joins; left, the next title stays on its list', async () => {
			await mount('link');
			expect(hello()).toMatchObject({ world: 'w1' });
			FakeSocket.made.at(-1)!.emit('message', { ...welcome(lobby), world: 'w1' });
			expect(joins).toHaveLength(1);
			// Still there while in the world: a dropped connection comes back to it.
			expect(bar.search).toBe('?world=w1');

			leaveWorld(joins[0]!.client, () => {});
			said = [];
			doc = new FakeDoc();
			intro = firstPaint(doc);
			vi.stubGlobal('document', doc);
			await mount('link');
			expect(said).toEqual([]);
			expect(dialog().open).toBe(false);
		});

		it('another world joined instead: a dropped connection does not lead to the link’s', async () => {
			bar = new URL('https://game.test/?world=w2&scores=off');
			await mount('link');
			// The link's world has started, so it asks the name first. Back, and a new server.
			expect(dialog().open).toBe(true);
			dialog().button('Back')!.click();
			startNew();
			expect(hello()).toMatchObject({ create: 'city' });
			FakeSocket.made.at(-1)!.emit('message', { ...welcome(lobby), world: 'w3' });
			expect(joins).toHaveLength(1);
			expect(bar.search).toBe('?scores=off');
		});
	});

	it('with every server busy it says so on the row, and the title is there again', async () => {
		await mount();
		startNew();
		hello();
		FakeSocket.made.at(-1)!.emit('message', { kind: 'refused', why: 'cap' });
		await vi.advanceTimersByTimeAsync(200);
		expect(said).toEqual([true, false]);
		expect(intro.said).toContain('All servers are busy. Join one, or try again soon.');
	});

	it('pressed twice, it asks once', async () => {
		await mount();
		const before = FakeSocket.made.length;
		startNew();
		press('Start a new server');
		expect(FakeSocket.made.length - before).toBe(1);
	});
});

describe('the level loads while they wait (#4494)', () => {
	it('the lobby stands between the level being ready and going into the world', async () => {
		const did: string[] = [];
		let start = () => {};
		const inWorld = enterBehind(
			{ client: { keepAlive() {} }, link: { open: true, onClose() {} } },
			{ raise() {}, lower: () => did.push('cover down'), up: true },
			{
				load: async () => did.push('load'),
				build: () => did.push('build'),
				ready: async () => did.push('ready'),
				begun: () => new Promise<void>((go) => (start = go)),
				enter: async () => void did.push('enter'),
				drawn: async () => {},
				reload: () => did.push('reload')
			}
		);
		for (let i = 0; i < 20; i++) await Promise.resolve();
		expect(did).toEqual(['load', 'build', 'ready']);
		start();
		await inWorld;
		expect(did).toEqual(['load', 'build', 'ready', 'enter', 'cover down']);
	});
});

describe('back to the lobby after a game (#4494)', () => {
	const store = () => {
		const kept = new Map<string, string>();
		return {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v),
			removeItem: (k: string) => void kept.delete(k)
		};
	};

	it('the next title is told where to go back to once, with the score', () => {
		const s = store();
		const back = { world: 'coop-1', said: 'Wave 3 · 12,034' };
		leaveWayBack(s, back);
		expect(takeWayBack(s)).toEqual(back);
		expect(takeWayBack(s)).toBeNull();
		expect(takeWayBack(null)).toBeNull();
		s.setItem('robotech.wayBack', '{"world":7}');
		expect(takeWayBack(s)).toBeNull();
	});

	it('main.ts keeps the seat and the score over the reload, and goes straight back', () => {
		const main = readFileSync(resolve(__dirname, '../../main.ts'), 'utf8');
		expect(main).toMatch(
			/leaveWayBack\(sessionStore\(\), \{[\s\S]{0,300}keepSeat\(\);\s*location\.reload\(\)/
		);
		expect(main).toMatch(/const back = takeWayBack\(sessionStore\(\)\)/);
		expect(main).toMatch(/initialWorld: back\.world/);
	});

	it('it has no switch: no Experimental entry turns the lobby on', () => {
		const main = readFileSync(resolve(__dirname, '../../main.ts'), 'utf8');
		expect(main).toMatch(/import\('\.\/ui\/mp\/lobby'\)/);
		expect(main).not.toMatch(/pickMpLobby/);
	});
});
