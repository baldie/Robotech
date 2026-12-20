import { describe, expect, it, vi } from 'vitest';
import { EXPERIMENTS, experimentSearch } from '../../experiments';
import { pickColour, SEAT_COLOURS } from './colour';
import { createRoom } from './room';
import {
	colourNotice,
	fetchWorlds,
	formatWorldButton,
	loadSavedName,
	mpHttpUrl,
	pickMpJoin,
	saveName,
	worldsRowView,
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

		const out1 = room.receive(1, { kind: 'hello', v: 7, name: 'A', colour: blue });
		expect(out1[0]?.message.kind).toBe('welcome');
		expect(room.roster[0]?.colour).toBe(blue);

		// Second player asks for blue too: never refused, gets red (lowest free)
		const out2 = room.receive(2, { kind: 'hello', v: 7, name: 'B', colour: blue });
		expect(out2[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'B')?.colour).toBe(red);

		// Third player asks for green: gets green
		const out3 = room.receive(3, { kind: 'hello', v: 7, name: 'C', colour: green });
		expect(out3[0]?.message.kind).toBe('welcome');
		expect(room.roster.find((r) => r.name === 'C')?.colour).toBe(green);
	});
});
