import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { stepGuardian } from '../../core/guardian/guardian';
import { gunAim } from '../../core/guardian/view';
import { createMpClient, TOKEN_STORAGE_KEY } from '../../core/net/mp/client';
import { createManualClock } from '../../core/net/mp/clock';
import { createRoomHost } from '../../core/net/mp/host';
import type { RoomDown, RoomUp } from '../../core/net/mp/messages';
import { WORLD_START } from '../../core/net/mp/hostedWorld';
import { createRoom } from '../../core/net/mp/room';
import { PLAIN_SCREEN } from '../../core/net/mp/roomSight';
import { createRoomWorld } from '../../core/net/mp/roomWorld';
import { createSimTransport } from '../../core/net/mp/sim';
import { OPEN_AIR } from '../../core/net/predict.checks';
import type { GuardianCode } from '../../core/net/rules';
import { startRun } from '../../core/net/start';
import { SLOW_MS, type BiomeCardView } from '../biomeCard';
import { createJoinCover } from './joinCover';
import { enterBehind, LOST_WORLD } from './enterWorld';
import { openSharedWorld } from './sharedWorld';
import { mountTitleJoin, type JoinedWorld } from './titleJoin';
import { AWAY_TOO_LONG } from './turnedAway';

/** As much of an element as the title's join row and window touch. */
class El {
	[key: string]: unknown;
	children: El[] = [];
	listeners = new Map<string, ((e: unknown) => void)[]>();
	style: Record<string, string> = {};
	classList = { contains: () => false };
	textContent = '';
	hidden = false;
	disabled = false;
	open = false;
	value = '';
	append(...kids: El[]) {
		this.children.push(...kids);
	}
	replaceChildren(...kids: El[]) {
		this.children = kids;
	}
	setAttribute() {}
	focus() {}
	remove() {}
	showModal() {
		this.open = true;
	}
	close() {
		this.open = false;
	}
	addEventListener(type: string, l: (e: unknown) => void) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
	}
	click() {
		for (const l of this.listeners.get('click') ?? []) l({});
	}
	/** The first element under this one that says `text`. */
	find(text: string): El | null {
		if (this.textContent === text) return this;
		for (const c of this.children) {
			const hit = c.find(text);
			if (hit) return hit;
		}
		return null;
	}
}

class FakeSocket {
	static OPEN = 1;
	static made: FakeSocket[] = [];
	static refuses = false;
	readyState = 0;
	private listeners = new Map<string, ((e: unknown) => void)[]>();
	constructor() {
		if (FakeSocket.refuses) throw new Error('SecurityError');
		FakeSocket.made.push(this);
	}
	addEventListener(type: string, l: (e: unknown) => void) {
		this.listeners.set(type, [...(this.listeners.get(type) ?? []), l]);
	}
	sent: { kind: string; token?: string }[] = [];
	send(text: string) {
		this.sent.push(JSON.parse(text));
	}
	close() {}
	emit(type: string, data?: unknown) {
		for (const l of this.listeners.get(type) ?? []) l({ data: JSON.stringify(data) });
	}
}

const WORLD = { id: 'w1', biome: 'City', wave: 1, playing: 1, seats: 8, taken: [], fresh: false };

describe('the Join click shows the loading at once (#2876)', () => {
	let intro: El;
	let body: El;
	let said: boolean[];
	let joins: JoinedWorld[];

	beforeEach(async () => {
		vi.useFakeTimers();
		FakeSocket.made = [];
		FakeSocket.refuses = false;
		body = new El();
		intro = new El();
		said = [];
		joins = [];
		vi.stubGlobal('document', { createElement: () => new El(), body });
		vi.stubGlobal('WebSocket', FakeSocket);
		vi.stubGlobal('requestIdleCallback', undefined);
		vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => ({ worlds: [WORLD] }) }));
		await openTitle();
	});
	/** The title mounted, with the join window open on the world. */
	const openTitle = async () => {
		await mountTitle();
		expect(body.children[0]!.open).toBe(true);
		FakeSocket.made = [];
	};
	const mountTitle = async () => {
		body.children = [];
		mountTitleJoin({
			serverUrl: 'ws://localhost:1',
			introRoot: intro as never,
			storage: null,
			initialWorld: 'w1',
			onJoining: (on) => said.push(on),
			onJoin: (j) => joins.push(j),
			onPlaySinglePlayer: () => {}
		});
		await vi.advanceTimersByTimeAsync(10);
	};
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});
	const press = (text: string) => body.find(text)!.click();
	const socket = () => FakeSocket.made.at(-1)!;

	it('says so in the click itself, before the server has answered', () => {
		expect(said).toEqual([]);
		press('Join');
		expect(said).toEqual([true]);
	});

	it('keeps it up through the welcome: the page takes it from there', () => {
		vi.stubGlobal('sessionStorage', undefined);
		press('Join');
		socket().emit('open');
		socket().emit('message', {
			kind: 'welcome',
			v: 1,
			you: 1,
			tick: 0,
			roster: [],
			seed: 5
		});
		expect(joins).toHaveLength(1);
		expect(said).toEqual([true]);
	});

	it('a page seated again rejoins with its new token, not the first one (#3217)', async () => {
		const kept = new Map<string, string>();
		vi.stubGlobal('sessionStorage', {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		});
		const welcome = { kind: 'welcome', v: 1, tick: 0, roster: [], seed: 5 };
		press('Join');
		socket().emit('open');
		socket().emit('message', { ...welcome, you: 1, token: 'first-seat' });
		expect(kept.get(TOKEN_STORAGE_KEY)).toBe('first-seat');
		// Freed for idling, then seated afresh on the same socket.
		socket().emit('message', { ...welcome, you: 2, token: 'second-seat' });
		expect(joins).toHaveLength(1);
		expect(kept.get(TOKEN_STORAGE_KEY)).toBe('second-seat');
		// The connection drops and the page reloads.
		await openTitle();
		press('Join');
		socket().emit('open');
		expect(socket().sent.find((m) => m.kind === 'hello')?.token).toBe('second-seat');
	});

	describe('the connection drops in a full world (#4429)', () => {
		const LABEL = 'City · wave 1 · 8/8 · your seat is held';
		const LOCKED = 'City · wave 1 · 8/8 · full 🔒';
		let kept: Map<string, string>;
		/** Seated as 8 in w1, then the page starts over at a title whose list is `worlds`. */
		const drop = async (world: object) => {
			kept = new Map();
			vi.stubGlobal('sessionStorage', {
				getItem: (k: string) => kept.get(k) ?? null,
				setItem: (k: string, v: string) => void kept.set(k, v)
			});
			press('Join');
			socket().emit('open');
			const welcome = { kind: 'welcome', v: 1, you: 8, tick: 0, roster: [], seed: 5 };
			socket().emit('message', { ...welcome, token: 'seat-eight' });
			vi.stubGlobal('fetch', async () => ({
				ok: true,
				json: async () => ({ worlds: [{ ...WORLD, playing: 8, ...world }] })
			}));
			intro.children = [];
			await mountTitle();
			FakeSocket.made = [];
		};

		it('the title opens it again, and Join sends the token', async () => {
			await drop({ held: [8] });
			expect(intro.find(LABEL)?.disabled).toBe(false);
			// `?world=` opens the window by itself, as it does for a world with room.
			expect(body.children[0]!.open).toBe(true);
			press('Join');
			socket().emit('open');
			expect(socket().sent.find((m) => m.kind === 'hello')?.token).toBe('seat-eight');
		});

		it('refused all the same, it is locked like any full world', async () => {
			await drop({ held: [8] });
			expect(intro.find(LABEL)).not.toBeNull();
			press('Join');
			socket().emit('open');
			socket().emit('message', { kind: 'refused', why: 'full' });
			await vi.advanceTimersByTimeAsync(200);
			expect(intro.find(LOCKED)?.disabled).toBe(true);
		});

		it('only the seat this tab had opens it: another player’s does not', async () => {
			await drop({ held: [8] });
			expect(intro.find(LABEL)?.disabled).toBe(false);
			await drop({ held: [7] });
			expect(intro.find(LOCKED)?.disabled).toBe(true);
			expect(body.children[0]!.open).toBe(false);
		});
	});

	it.each(['full', 'version'])('a join refused as %s takes it down', async (why) => {
		press('Join');
		socket().emit('open');
		socket().emit('message', { kind: 'refused', why });
		await vi.advanceTimersByTimeAsync(200);
		expect(said.at(-1)).toBe(false);
		expect(joins).toHaveLength(0);
	});

	it('a socket lost before the welcome takes it down, and Retry puts it up again', () => {
		press('Join');
		socket().emit('close');
		expect(said.at(-1)).toBe(false);
		press('Retry');
		expect(said.at(-1)).toBe(true);
	});

	it('Back takes it down', () => {
		press('Join');
		press('Back');
		expect(said.at(-1)).toBe(false);
	});

	it('a socket the browser will not open takes it down', () => {
		FakeSocket.refuses = true;
		press('Join');
		expect(said.at(-1) ?? false).toBe(false);
		expect(body.find("Can't reach the server.")).not.toBeNull();
	});
});

const CITY = { name: 'City Section 2', line: 'Inside Star Defense Fortress 1 (SDF-1)' };
const DECK = { name: 'Prometheus Deck', line: 'Low Earth orbit' };

describe('the join cover (#2876)', () => {
	const screen = () => {
		const now = { cover: 0, waited: 0, name: DECK };
		const view: BiomeCardView = {
			show: (cover, waited) => Object.assign(now, { cover, waited }),
			name: (name) => Object.assign(now, { name })
		};
		return { now, cover: createJoinCover(view, CITY, DECK) };
	};

	it('is wholly black, names the city and says Loading from its first frame', () => {
		const { now, cover } = screen();
		expect(cover.up).toBe(false);
		cover.raise();
		expect(cover.up).toBe(true);
		expect(now).toEqual({ cover: 1, waited: SLOW_MS, name: CITY });
	});

	it('lowered, it is gone, and the card names the page’s own place again', () => {
		const { now, cover } = screen();
		cover.raise();
		cover.lower();
		expect(cover.up).toBe(false);
		expect(now).toEqual({ cover: 0, waited: 0, name: DECK });
	});

	it('lowered while down, it leaves the card to the run', () => {
		const { now, cover } = screen();
		now.cover = 0.5;
		cover.lower();
		expect(now.cover).toBe(0.5);
	});
});

describe('into the world behind the cover (#2876)', () => {
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	function join(open = true) {
		const did: string[] = [];
		const closers: (() => void)[] = [];
		const gates = new Map<string, { go: () => void; fail: (e: Error) => void }>();
		const gate = (name: string) => () => {
			did.push(name);
			return new Promise<void>((go, fail) => gates.set(name, { go, fail }));
		};
		const link = { open, onClose: (l: () => void) => void closers.push(l) };
		const keepAlive = vi.fn();
		const ended = vi.fn();
		const failed = vi.fn();
		enterBehind(
			{ client: { keepAlive }, link },
			{ raise: () => did.push('up'), lower: () => did.push('down'), up: true },
			{
				load: gate('load'),
				build: () => (did.push('build'), 'city'),
				ready: gate('ready'),
				enter: (_: void, city: string) => (did.push(city), gate('enter')()),
				drawn: gate('drawn'),
				reload: () => did.push('reload')
			}
		).then(ended, failed);
		const flush = () => vi.advanceTimersByTimeAsync(0);
		const pass = async (name: string) => (gates.get(name)!.go(), await flush());
		const lose = async () => (closers.forEach((c) => c()), await flush());
		return { did, gates, pass, lose, flush, keepAlive, ended, failed };
	}

	it('comes down only after the city is ready, entered and drawn', async () => {
		const j = join();
		for (const step of ['load', 'ready', 'enter', 'drawn']) {
			await j.flush();
			expect(j.did).not.toContain('down');
			await j.pass(step);
		}
		expect(j.did).toEqual(['load', 'build', 'ready', 'city', 'enter', 'drawn', 'down']);
		expect(j.ended).toHaveBeenCalled();
	});

	it('keeps the seat while it waits, and stops once in', async () => {
		const j = join();
		await vi.advanceTimersByTimeAsync(5000);
		expect(j.keepAlive.mock.calls.length).toBeGreaterThanOrEqual(4);
		for (const step of ['load', 'ready', 'enter', 'drawn']) await j.pass(step);
		const calls = j.keepAlive.mock.calls.length;
		await vi.advanceTimersByTimeAsync(5000);
		expect(j.keepAlive.mock.calls.length).toBe(calls);
	});

	it('a load that fails is the caller’s to answer, at once', async () => {
		const j = join();
		j.gates.get('load')!.fail(new Error('404'));
		await j.flush();
		expect(j.failed).toHaveBeenCalledWith(new Error('404'));
		await vi.advanceTimersByTimeAsync(5000);
		expect(j.keepAlive).not.toHaveBeenCalled();
	});

	it('the server gone before the city is built fails the join, though the load hangs', async () => {
		const j = join();
		await j.lose();
		expect(j.failed).toHaveBeenCalledWith(new Error(LOST_WORLD));
		await j.pass('load');
		expect(j.did).toEqual(['load']);
	});

	it('the server already gone when the join begins fails it too', async () => {
		const j = join(false);
		await j.flush();
		expect(j.failed).toHaveBeenCalledWith(new Error(LOST_WORLD));
	});

	it.each(['ready', 'enter'])(
		'the server gone after the city stands (at %s) starts the page over',
		async (at) => {
			const j = join();
			await j.pass('load');
			if (at === 'enter') await j.pass('ready');
			await j.lose();
			// Black to the end of the page: never the deck with a city standing in it.
			expect(j.did.slice(-1)).toEqual(['reload']);
			expect(j.did).not.toContain('down');
			expect(j.failed).not.toHaveBeenCalled();
		}
	);

	it.each(['ready', 'enter'])(
		'a join that fails after the city stands (at %s), the server still there, starts the page over (#3196)',
		async (at) => {
			vi.spyOn(console, 'error').mockImplementation(() => {});
			const j = join();
			await j.pass('load');
			if (at === 'enter') await j.pass('ready');
			j.gates.get(at)!.fail(new Error('the shared world did not answer'));
			await j.flush();
			expect(j.did.slice(-1)).toEqual(['reload']);
			expect(j.did).not.toContain('down');
			expect(j.failed).not.toHaveBeenCalled();
		}
	);
});

describe('a seat freed for idling while the city loads (#3196)', () => {
	const code: GuardianCode = { core: { stepGuardian }, view: { gunAim } };
	beforeEach(() => void vi.useFakeTimers());
	afterEach(() => void vi.useRealTimers());

	it('starts the page over once the world does not answer, its socket still open', async () => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const clock = createManualClock();
		const pipe = createSimTransport<RoomUp, RoomDown>(clock, {});
		const world = createRoomWorld({
			rules: OPEN_AIR,
			start: () => startRun(OPEN_AIR, WORLD_START)
		});
		const host = createRoomHost(createRoom({ seed: 1, world }));
		host.connect(pipe.server);
		const kicked = vi.fn();
		const client = createMpClient(pipe.client, { name: 'Rick', onKicked: kicked });
		const ticks = setInterval(() => {
			clock.advance(50);
			for (let i = 0; i < 3; i++) host.tick();
		}, 50);
		const did: string[] = [];
		const failed = vi.fn();
		enterBehind(
			{ client, link: pipe.client },
			{ raise: () => {}, lower: () => did.push('down'), up: true },
			{
				// The tab left for longer than the room keeps an idle seat.
				load: () => new Promise<void>((go) => setTimeout(go, 185_000)),
				build: () => (did.push('build'), { rules: () => OPEN_AIR }),
				ready: async () => {},
				enter: async (_, city) => {
					await openSharedWorld(client, 1, city, code, { screen: () => PLAIN_SCREEN });
					did.push('entered');
				},
				drawn: async () => {},
				reload: (why) => did.push('reload', why)
			}
		).catch(failed);
		await vi.advanceTimersByTimeAsync(184_000);
		expect(kicked).toHaveBeenCalledWith('idle');
		await vi.advanceTimersByTimeAsync(20_000);
		clearInterval(ticks);
		expect(pipe.client.open).toBe(true);
		expect(failed).not.toHaveBeenCalled();
		// And the title says why (#3344).
		expect(did).toEqual(['build', 'reload', AWAY_TOO_LONG]);
	});
});

describe('main.ts wires the cover (#2876)', () => {
	const main = readFileSync(resolve(__dirname, '../../main.ts'), 'utf8');

	it('raises it on the click and takes it down when the join fails', () => {
		expect(main).toMatch(
			/onJoining: \(on\) => \(on \? joinCover\.raise\(\) : joinCover\.lower\(\)\)/
		);
		const failed = main.slice(main.indexOf('Could not enter multiplayer city'));
		expect(failed.slice(0, 900)).toMatch(/joinCover\.lower\(\)/);
	});

	it('leaves the card alone in the frame while the cover is up', () => {
		expect(main).toMatch(/if \(cardOn && !joinCover\.up\) \{\s*const card = run\.card/);
	});

	it('brings the title back whole after a failed join: a fade in would show the deck through it', () => {
		const css = readFileSync(resolve(__dirname, '../intro.css'), 'utf8');
		const rule = (of: string) => css.slice(css.indexOf(`\n${of} {`)).split('}')[0]!;
		expect(rule('#intro')).not.toMatch(/transition:/);
		expect(rule('#intro.gone')).toMatch(/transition: opacity/);
	});
});
