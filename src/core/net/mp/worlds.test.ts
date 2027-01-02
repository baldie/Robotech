import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../../experiments';
import { pickColour, SEAT_COLOURS } from './colour';
import { createRoom } from './room';
import { MP_VERSION } from './messages';
import {
	colourNotice,
	EMPTY_CLOSE_MS,
	fetchWorlds,
	formatWorldButton,
	loadSavedName,
	medianPing,
	mpHttpUrl,
	nextRow,
	refusalNotice,
	rowStateFrom,
	WORLDS_TIMEOUT_MS,
	pickWorldParam,
	saveName,
	sortWorlds,
	worldsRowView,
	worldsToClose,
	type IdleWorld,
	type WorldInfo,
	type WorldsRow
} from './worlds';

describe('world row ships on for everyone (#2258, card #2254 A)', () => {
	it('has no Experimental switch: a fresh visitor needs no option to see it', () => {
		expect(EXPERIMENTS.find((e) => e.param === 'mpjoin')).toBeUndefined();
		expect(new URLSearchParams(experimentSearch('', {})).get('mpjoin')).toBeNull();
	});

	it('the page mounts the row on every title, with no mpjoin picker left', () => {
		const main = readFileSync(resolve(__dirname, '../../../main.ts'), 'utf8');
		expect(main).not.toMatch(/pickMpJoin/);
		expect(main).toMatch(/if \(overlay\) \{[\s\S]{0,400}import\('\.\/ui\/mp\/titleJoin'\)/);
		// The boot chunk stays as #2213 left it: the row's code is only ever imported dynamically.
		expect(main).not.toMatch(/^import[^;]*ui\/mp\/titleJoin/m);
	});
});

describe('an unreachable or slow relay never gets in the way of the title (#2258)', () => {
	it('says it is looking until the first answer, and offline when none comes (#4495)', () => {
		expect(worldsRowView({ kind: 'waking' })).toMatchObject({
			looking: true,
			label: 'Multiplayer',
			canStart: false
		});
		expect(worldsRowView({ kind: 'offline' })).toMatchObject({
			looking: false,
			label: 'Multiplayer offline',
			canStart: false,
			buttons: []
		});
	});

	it('one answer missed changes nothing; two in a row are offline, till the next one (#4495)', () => {
		const miss = { ok: false, reason: 'timeout' } as const;
		const good = { ok: true, data: { worlds: [], playing: 0 }, pingMs: 30 } as const;
		const kinds: string[] = [];
		let row: WorldsRow = { state: { kind: 'waking' }, missed: 0 };
		for (const res of [miss, miss, miss, good, miss, good, miss, miss]) {
			row = nextRow(row, res, null);
			kinds.push(row.state.kind);
		}
		expect(kinds).toEqual([
			...['waking', 'offline', 'offline', 'ready'],
			...['ready', 'ready', 'ready', 'offline']
		]);
	});

	it('a refused connection is an offline row, never a throw (#4495)', async () => {
		const refused = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
		const res = await fetchWorlds('wss://relay.invalid', { fetchImpl: refused });
		expect(rowStateFrom(res, null)).toEqual({ kind: 'offline' });
		expect(worldsRowView(rowStateFrom(res, null)).label).toBe('Multiplayer offline');
	});

	it('a relay that never answers is given up on at the 2 s limit, as offline (#4495)', async () => {
		vi.useFakeTimers();
		try {
			const hang = vi.fn(
				(_url: string, init?: RequestInit) =>
					new Promise<Response>((_resolve, reject) => {
						init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
					})
			);
			const pending = fetchWorlds('wss://relay.invalid', {
				fetchImpl: hang as unknown as typeof fetch
			});
			await vi.advanceTimersByTimeAsync(WORLDS_TIMEOUT_MS);
			const res = await pending;
			expect(res).toEqual({ ok: false, reason: 'timeout' });
			expect(worldsRowView(rowStateFrom(res, null)).label).toBe('Multiplayer offline');
		} finally {
			vi.useRealTimers();
		}
	});

	it('a page held up by its own drawing still gets an answer that came in time (#4495)', async () => {
		// Each turn of the page's loop comes two seconds late, and the answer needs three of them.
		const turns: (() => void)[] = [];
		vi.stubGlobal('setTimeout', (go: () => void) => turns.push(go));
		vi.stubGlobal('clearTimeout', () => {});
		try {
			let answer: (res: unknown) => void = () => {};
			const fetchImpl = ((_url: string, init?: RequestInit) =>
				new Promise((resolve, reject) => {
					answer = resolve;
					init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
				})) as unknown as typeof fetch;
			const pending = fetchWorlds('wss://relay.invalid', { fetchImpl });
			for (let i = 0; i < 3; i++) turns.shift()?.();
			answer({ ok: true, json: async () => ({ worlds: [] }) });
			expect((await pending).ok).toBe(true);
		} finally {
			vi.unstubAllGlobals();
		}
	});

	it('an answer is ready, with worlds or with none (#4495)', () => {
		const world: WorldInfo = {
			id: 'w',
			biome: 'City',
			wave: 2,
			playing: 1,
			seats: 8,
			taken: []
		};
		const ready = rowStateFrom({ ok: true, data: { worlds: [world], playing: 1 }, pingMs: 30 }, 12);
		expect(ready).toEqual({ kind: 'ready', worlds: [world], pingMs: 12 });
		expect(worldsRowView(ready).looking).toBe(false);
		expect(rowStateFrom({ ok: true, data: { worlds: [], playing: 0 }, pingMs: 30 }, null)).toEqual({
			kind: 'ready',
			worlds: [],
			pingMs: 30
		});
	});
});

describe('title world row and quiet states (#2213)', () => {
	const world: WorldInfo = {
		id: 'world-1',
		biome: 'City',
		wave: 1,
		playing: 2,
		seats: 8,
		taken: [SEAT_COLOURS[0]!.hex, SEAT_COLOURS[1]!.hex]
	};

	it('formats a world button as biome, wave, n/8, and ping in that order', () => {
		expect(formatWorldButton(world, 42)).toBe('City · wave 1 · 2/8 · 42 ms');
		expect(formatWorldButton(world, null)).toBe('City · wave 1 · 2/8');
	});

	it('converts ws/wss URLs to http/https for GET /worlds', () => {
		expect(mpHttpUrl('ws://localhost:4188')).toBe('http://localhost:4188');
		expect(mpHttpUrl('wss://robotech-relay.run.app')).toBe('https://robotech-relay.run.app');
	});

	it('fetchWorlds returns offline when the server is unreachable', async () => {
		const failFetch = vi.fn().mockRejectedValue(new Error('ECONNREFUSED'));
		const res = await fetchWorlds('ws://localhost:4188', { fetchImpl: failFetch, timeoutMs: 2000 });
		expect(res.ok).toBe(false);
		if (!res.ok) expect(res.reason).toBe('offline');
	});

	it('fetchWorlds asks for the shared worlds only when told to (#2434)', async () => {
		const asked: string[] = [];
		const fetchImpl = ((url: string) => {
			asked.push(url);
			return Promise.reject(new Error('offline'));
		}) as unknown as typeof fetch;
		await fetchWorlds('wss://relay.invalid', { fetchImpl });
		await fetchWorlds('wss://relay.invalid', { fetchImpl, shared: true });
		expect(asked).toEqual([
			'https://relay.invalid/worlds',
			'https://relay.invalid/worlds?shared=1'
		]);
	});

	it('fetchWorlds asks for the worlds with waves only of the shared ones, and only when told to (#3030)', async () => {
		const asked: string[] = [];
		const fetchImpl = ((url: string) => {
			asked.push(new URL(url).search);
			return Promise.reject(new Error('offline'));
		}) as unknown as typeof fetch;
		for (const how of [
			{ shared: true, waves: true },
			{ shared: true, waves: false },
			{ waves: true }
		])
			await fetchWorlds('wss://relay.invalid', { fetchImpl, ...how });
		expect(asked).toEqual(['?shared=1&waves=1&lobby=1', '?shared=1', '']);
	});

	it('fetchWorlds parses worlds and measures ping when the server answers', async () => {
		const okFetch = vi.fn().mockResolvedValue({
			ok: true,
			json: async () => ({
				playing: 1,
				worlds: [
					{ id: 'world-1', biome: 'City', wave: 1, playing: 1, seats: 8, taken: ['#c83232'] }
				]
			})
		});
		const res = await fetchWorlds('ws://localhost:4188', { fetchImpl: okFetch, timeoutMs: 2000 });
		expect(res.ok).toBe(true);
		if (res.ok) {
			expect(res.data.playing).toBe(1);
			expect(res.data.worlds[0]?.biome).toBe('City');
			expect(res.data.worlds[0]?.wave).toBe(1);
			expect(res.pingMs).toBeGreaterThanOrEqual(0);
		}
	});
});

describe('name storage and colour fallback (#2213)', () => {
	it('pre-fills from robotech.name, saves on Join, and survives storage that throws', () => {
		const map = new Map<string, string>();
		const store = {
			getItem: (k: string) => map.get(k) ?? null,
			setItem: (k: string, v: string) => void map.set(k, v)
		};
		expect(loadSavedName(store)).toBe('');
		saveName(store, 'Rick');
		expect(map.get('robotech.name')).toBe('Rick');
		expect(loadSavedName(store)).toBe('Rick');

		const broken = {
			getItem: () => {
				throw new Error('SecurityError');
			},
			setItem: () => {
				throw new Error('QuotaExceededError');
			}
		};
		expect(loadSavedName(broken)).toBe('');
		expect(() => saveName(broken, 'Lisa')).not.toThrow();
	});

	it('grants a free colour pick, and answers a taken pick with the lowest free one (never a refusal)', () => {
		const red = SEAT_COLOURS[0]!.hex;
		const blue = SEAT_COLOURS[1]!.hex;
		const green = SEAT_COLOURS[2]!.hex;
		expect(pickColour([red], green)).toBe(green);
		expect(pickColour([red, blue], blue)).toBe(green);
		expect(colourNotice(blue, green)).toBe("Blue was taken: you're Green");
		expect(colourNotice(green, green)).toBeNull();
		expect(colourNotice(null, red)).toBeNull();
	});

	it('room hello honours a free colour pick and falls back to lowest free when taken', () => {
		const room = createRoom({ seed: 42 });
		const red = SEAT_COLOURS[0]!.hex;
		const blue = SEAT_COLOURS[1]!.hex;
		const green = SEAT_COLOURS[2]!.hex;

		const out1 = room.receive(1, { kind: 'hello', v: MP_VERSION, name: 'A', colour: blue });
		expect(out1[0]?.message.kind).toBe('welcome');
		expect(room.roster[0]?.colour).toBe(blue);

		// Second player asks for blue too: never refused, gets red (lowest free)
		const out2 = room.receive(2, { kind: 'hello', v: MP_VERSION, name: 'B', colour: blue });
		expect(out2[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'B')?.colour).toBe(red);

		// Third player asks for green: gets green
		const out3 = room.receive(3, { kind: 'hello', v: MP_VERSION, name: 'C', colour: green });
		expect(out3[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'C')?.colour).toBe(green);
	});
});

describe('closing, ordering, lock, ping, and ?world= (#2214)', () => {
	it('a world nobody is in closes after a minute, and none is kept open for nobody (#4494)', () => {
		expect(EMPTY_CLOSE_MS).toBe(60_000);
		const worlds: IdleWorld[] = [
			{ id: 'played-in', seated: 2, emptySince: null },
			{ id: 'kept-for-one-dropped', seated: 1, emptySince: null },
			{ id: 'left', seated: 0, emptySince: 10_000 },
			{ id: 'just-left', seated: 0, emptySince: 50_000 }
		];
		expect(worldsToClose(worlds, 69_999)).toEqual([]);
		expect(worldsToClose(worlds, 70_000)).toEqual(['left']);
		expect(worldsToClose(worlds, 110_000)).toEqual(['left', 'just-left']);
		expect(worldsToClose([worlds[2]!], 70_000)).toEqual(['left']);
	});
});

describe('directory fresh-world rule, ordering, lock, ping, and ?world= (#2214)', () => {
	it('sorts worlds by lowest wave first, then most players, then oldest', () => {
		expect(typeof sortWorlds).toBe('function');
		const unsorted = [
			{ id: 'w-wave3', biome: 'City', wave: 3, playing: 5, seats: 8, createdAt: 100, taken: [] },
			{ id: 'w-new', biome: 'City', wave: 1, playing: 2, seats: 8, createdAt: 300, taken: [] },
			{ id: 'w-old', biome: 'City', wave: 1, playing: 2, seats: 8, createdAt: 100, taken: [] },
			{ id: 'w-busy', biome: 'City', wave: 1, playing: 6, seats: 8, createdAt: 200, taken: [] },
			{ id: 'w-full', biome: 'City', wave: 2, playing: 8, seats: 8, createdAt: 50, taken: [] }
		];
		expect(sortWorlds(unsorted).map((x) => x.id)).toEqual([
			'w-busy',
			'w-old',
			'w-new',
			'w-full',
			'w-wave3'
		]);
		const row = worldsRowView({ kind: 'ready', worlds: unsorted, pingMs: 35 });
		expect(row.buttons.map((b) => b.world.id)).toEqual([
			'w-busy',
			'w-old',
			'w-new',
			'w-full',
			'w-wave3'
		]);
	});

	it('shows 8/8 with a lock for full worlds and marks full: true', () => {
		const fullWorld: WorldInfo = {
			id: 'world-2',
			biome: 'City',
			wave: 4,
			playing: 8,
			seats: 8,
			taken: []
		};
		expect(formatWorldButton(fullWorld, 42)).toBe('City · wave 4 · 8/8 · full 🔒');
		const row = worldsRowView({ kind: 'ready', worlds: [fullWorld], pingMs: 42 });
		expect(row.buttons[0]?.full).toBe(true);
	});

	it('a full world says it is full in words, not by its lock alone (#3023)', () => {
		const full: WorldInfo = {
			id: 'shared-1',
			biome: 'City',
			wave: 1,
			playing: 8,
			seats: 8,
			taken: []
		};
		const row = worldsRowView({ kind: 'ready', worlds: [full], pingMs: 42 });
		expect(row.buttons.map((b) => [b.label, b.full])).toEqual([
			['City · wave 1 · 8/8 · full 🔒', true]
		]);
	});

	it('a join the server turns down says why, and never that the server is away (#3023)', () => {
		const full = refusalNotice('full');
		expect(full.message).toBe('That world just filled.');
		expect(refusalNotice('gone').message).toBe('That world has closed. Go back to pick another.');
		const busy = refusalNotice('busy');
		expect(busy).toEqual({
			message: "The server can't open that world right now. Try again in a minute.",
			retry: true,
			singlePlayer: true
		});
		expect(refusalNotice('version')).toEqual({ message: 'A new version is out.', reload: true });
	});

	it('computes median ping from round-trip samples', () => {
		expect(typeof medianPing).toBe('function');
		expect(medianPing([])).toBeNull();
		expect(medianPing([40, 120, 44])).toBe(44);
		expect(medianPing([15, 25, 35])).toBe(25);
		expect(medianPing([50, 10, 30])).toBe(30);
	});

	it('parses ?world=<id> from the query string', () => {
		expect(typeof pickWorldParam).toBe('function');
		expect(pickWorldParam('')).toBeNull();
		expect(pickWorldParam('?mpjoin=on')).toBeNull();
		expect(pickWorldParam('?mpjoin=on&world=world-2')).toBe('world-2');
		expect(pickWorldParam('?world=')).toBeNull();
	});
});

describe('a full world that is keeping your seat (#4429)', () => {
	const full = (held?: unknown) => ({
		id: 'shared-1',
		biome: 'City',
		wave: 1,
		playing: 8,
		seats: 8,
		taken: [],
		...(held !== undefined ? { held } : {})
	});
	const button = (held: unknown, own: { world: string; seat: number } | null) => {
		const worlds = [full(held) as unknown as WorldInfo];
		const b = worldsRowView({ kind: 'ready', worlds, pingMs: 42 }, own).buttons[0]!;
		return [b.label, b.full];
	};

	it('is open to the page whose seat it is, and to nobody else', () => {
		const locked = ['City · wave 1 · 8/8 · full 🔒', true];
		expect(button([3], { world: 'shared-1', seat: 3 })).toEqual([
			'City · wave 1 · 8/8 · your seat is held',
			false
		]);
		// A stranger; somebody whose own seat is not the one kept; the same number in another world.
		expect(button([3], null)).toEqual(locked);
		expect(button([3], { world: 'shared-1', seat: 4 })).toEqual(locked);
		expect(button([3], { world: 'shared-2', seat: 3 })).toEqual(locked);
		// The time is up, or a relay that does not say.
		expect(button([], { world: 'shared-1', seat: 3 })).toEqual(locked);
		expect(button(undefined, { world: 'shared-1', seat: 3 })).toEqual(locked);
	});

	it('the list carries the seats kept, and drops what is not a seat', async () => {
		const heldOf = async (held?: unknown) => {
			const fetchImpl = (async () => ({
				ok: true,
				json: async () => ({ playing: 8, worlds: [full(held)] })
			})) as unknown as typeof fetch;
			const res = await fetchWorlds('wss://relay.invalid', { fetchImpl });
			return res.ok ? res.data.worlds[0]!.held : 'failed';
		};
		expect(await heldOf([3, 'x', null, 5])).toEqual([3, 5]);
		expect(await heldOf('3')).toBeUndefined();
		expect(await heldOf()).toBeUndefined();
	});
});

describe('worlds in their lobby, and new ones to be had (#4494)', () => {
	const waiting: WorldInfo = {
		id: 'coop-1',
		biome: 'City',
		wave: 1,
		playing: 2,
		seats: 8,
		taken: [],
		lobby: true
	};
	const offers = [{ biome: 'City', create: 'city' as const }, { biome: 'Earth' }];

	it('a world that has not started says so in place of its wave', () => {
		expect(formatWorldButton(waiting, 42)).toBe('City · In lobby · 2/8 · 42 ms');
		expect(formatWorldButton({ ...waiting, playing: 8 }, 42)).toBe(
			'City · In lobby · 8/8 · full 🔒'
		);
		expect(formatWorldButton({ ...waiting, lobby: false }, 42)).toBe('City · wave 1 · 2/8 · 42 ms');
	});

	it('a new server can be started in the city at wave 1; Earth is coming soon (#4495)', () => {
		const row = worldsRowView({ kind: 'ready', worlds: [waiting], pingMs: 42, offers });
		expect(row.buttons).toHaveLength(1);
		expect(row.canStart).toBe(true);
		expect(row.biomes).toEqual([
			{ label: 'City · wave 1', create: 'city' },
			{ label: 'Earth · Coming soon', create: null }
		]);
		const none = rowStateFrom(
			{ ok: true, data: { worlds: [], playing: 0, offers }, pingMs: 30 },
			null
		);
		expect(worldsRowView(none).canStart).toBe(true);
		const earth = worldsRowView({ kind: 'ready', worlds: [], pingMs: 1, offers: [offers[1]!] });
		expect(earth.canStart).toBe(false);
	});

	it('the list carries both, and drops what is neither', async () => {
		const fetchImpl = (async () => ({
			ok: true,
			json: async () => ({
				playing: 2,
				worlds: [waiting, { ...waiting, id: 'coop-2', lobby: 'yes' }],
				offers: [...offers, 'x', { create: 'city' }, { biome: 'Mars', create: 'mars' }]
			})
		})) as unknown as typeof fetch;
		const res = await fetchWorlds('wss://relay.invalid', { fetchImpl, shared: true, waves: true });
		expect(res.ok && res.data.worlds.map((w) => w.lobby)).toEqual([true, undefined]);
		expect(res.ok && res.data.offers).toEqual([...offers, { biome: 'Mars' }]);
	});

	it('at the cap it says so politely, and that there are others to join', () => {
		expect(refusalNotice('cap')).toEqual({
			message: 'All servers are busy. Join one, or try again soon.'
		});
	});
});
