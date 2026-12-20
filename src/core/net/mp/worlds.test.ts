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
	FRESH_WAVE_MAX,
	loadSavedName,
	medianPing,
	mpHttpUrl,
	pickMpJoin,
	pickWorldParam,
	reconcileDirectory,
	saveName,
	sortWorlds,
	worldsRowView,
	type DirectoryWorld,
	type WorldInfo
} from './worlds';

describe('mpjoin switch and single-player isolation (#2213)', () => {
	it('registers mpjoin in Experimental, off by default', () => {
		const exp = EXPERIMENTS.find((e) => e.param === 'mpjoin');
		expect(exp).toBeDefined();
		expect(exp?.label).toBe('Multiplayer: title and world list');
		expect(exp?.options[0]?.value).toBeNull();
		expect(exp?.options[0]?.label).toBe('Off');
		expect(exp?.options.some((o) => o.value === 'on')).toBe(true);
	});

	it('pickMpJoin is off by default and on with ?mpjoin=on', () => {
		expect(pickMpJoin('')).toBe(false);
		expect(pickMpJoin('?mpjoin=off')).toBe(false);
		expect(pickMpJoin('?mpjoin=on')).toBe(true);
	});

	it('a stored mpjoin pick never changes what a single-player launch does', () => {
		const search = experimentSearch('', { mpjoin: 'on' });
		const params = new URLSearchParams(search);
		expect(params.get('mpjoin')).toBe('on');
		expect(params.get('biome')).toBeNull();
		expect(params.get('waves')).toBeNull();
		expect(params.get('intro')).toBeNull();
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

	it('renders the four quiet states concisely', () => {
		expect(worldsRowView({ kind: 'waking' }).heading).toBe('MULTIPLAYER · waking up…');
		expect(worldsRowView({ kind: 'offline' }).heading).toBe('Multiplayer offline');
		expect(worldsRowView({ kind: 'empty' }).heading).toBe('MULTIPLAYER · No worlds yet');
		const ready = worldsRowView({ kind: 'ready', playing: 2, worlds: [world], pingMs: 42 });
		expect(ready.heading).toBe('MULTIPLAYER · 2 playing');
		expect(ready.buttons).toHaveLength(1);
		expect(ready.buttons[0]?.label).toBe('City · wave 1 · 2/8 · 42 ms');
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

describe('directory fresh-world rule, ordering, lock, ping, and ?world= (#2214)', () => {
	const w = (overrides: Partial<DirectoryWorld> & { id: string }): DirectoryWorld => ({
		biome: 'City',
		wave: 1,
		playing: 0,
		held: 0,
		seats: 8,
		createdAt: 1000,
		emptySince: 1000,
		...overrides
	});

	it('fresh-world rule table: no worlds, wave 6, full wave 2, two empty, last leaves only fresh, crosses wave 5', () => {
		expect(FRESH_WAVE_MAX).toBe(5);
		expect(EMPTY_CLOSE_MS).toBe(60_000);

		const cases: {
			name: string;
			worlds: DirectoryWorld[];
			now: number;
			open: boolean;
			close: string[];
		}[] = [
			{ name: 'no worlds', worlds: [], now: 0, open: true, close: [] },
			{
				name: 'one at wave 6 (not fresh)',
				worlds: [w({ id: 'w1', wave: 6, playing: 2, emptySince: null })],
				now: 10_000,
				open: true,
				close: []
			},
			{
				name: 'one full at wave 2',
				worlds: [w({ id: 'w1', wave: 2, playing: 8, seats: 8, emptySince: null })],
				now: 10_000,
				open: true,
				close: []
			},
			{
				name: 'two empty worlds: closes extra empty immediately',
				worlds: [
					w({ id: 'w1', wave: 1, playing: 0, createdAt: 1000, emptySince: 1000 }),
					w({ id: 'w2', wave: 1, playing: 0, createdAt: 2000, emptySince: 2000 })
				],
				now: 5000,
				open: false,
				close: ['w2']
			},
			{
				name: 'last player leaves the only fresh world: stays open even past 60 s',
				worlds: [w({ id: 'w1', wave: 3, playing: 0, createdAt: 1000, emptySince: 1000 })],
				now: 100_000,
				open: false,
				close: []
			},
			{
				name: 'world crossing wave 5 opens a new fresh world',
				worlds: [w({ id: 'w1', wave: 6, playing: 1, emptySince: null })],
				now: 5000,
				open: true,
				close: []
			},
			{
				name: 'empty world that is not the only fresh one stays open before 60 s',
				worlds: [
					w({ id: 'w1', wave: 1, playing: 2, emptySince: null }),
					w({ id: 'w2', wave: 2, playing: 0, emptySince: 10_000 })
				],
				now: 69_999,
				open: false,
				close: []
			},
			{
				name: 'empty world that is not the only fresh one closes at 60 s',
				worlds: [
					w({ id: 'w1', wave: 1, playing: 2, emptySince: null }),
					w({ id: 'w2', wave: 2, playing: 0, emptySince: 10_000 })
				],
				now: 70_000,
				open: false,
				close: ['w2']
			},
			{
				name: 'world with only held seats is not empty and does not close',
				worlds: [
					w({ id: 'w1', wave: 1, playing: 2, emptySince: null }),
					w({ id: 'w2', wave: 2, playing: 0, held: 1, emptySince: null })
				],
				now: 200_000,
				open: false,
				close: []
			}
		];

		for (const c of cases) {
			const res = reconcileDirectory(c.worlds, c.now);
			expect(res.open, c.name).toBe(c.open);
			expect(res.close, c.name).toEqual(c.close);
		}
	});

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
		const row = worldsRowView({ kind: 'ready', playing: 23, worlds: unsorted, pingMs: 35 });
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
		expect(formatWorldButton(fullWorld, 42)).toBe('City · wave 4 · 8/8 🔒');
		const row = worldsRowView({ kind: 'ready', playing: 8, worlds: [fullWorld], pingMs: 42 });
		expect(row.buttons[0]?.full).toBe(true);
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
