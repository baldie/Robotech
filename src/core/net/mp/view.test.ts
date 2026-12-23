/**
 * Every value a player can see comes from the shared world (#1765): two
 * clients in one room, from the same seed and the same scripted inputs, build
 * what each page shows (core/net/mp/view) and compare it field by field. Any
 * shared field that differs is a value worked out on one tab instead of read
 * from the room, the mistake behind #1737 (the other pilot drawn red) and
 * #1753 (a city each).
 */
import { describe, expect, it } from 'vitest';
import { createHarness, type HarnessOptions } from './harness';
import type { Pose } from './messages';
import { line, record } from './script.checks';
import { VIEW_FIELDS, diffViews, worldView, type WorldView } from './view';

const SEARCH = '?biome=city&mptabs=on&waves=off';
/** Ticks the players act for (a multiple of three: the last batch goes out whole). */
const ACTS = 90;
/** When player 2 climbs out and leaves the Veritech parked. */
const OUT_AT = 45;

/** Player 1 flies its line; player 2 flies, then walks on with the craft parked where it stopped. */
function poseOf(player: number, tick: number): Pose {
	if (player === 0 || tick < OUT_AT) return line(player, tick);
	const left = line(player, OUT_AT - 1);
	const half = 0.4;
	return {
		tick,
		body: 'pilot',
		form: 'fighter',
		progress: 0,
		stand: 0,
		park: 0,
		x: left.x + 3,
		y: 0,
		z: left.z + (tick - OUT_AT) * 0.05,
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half),
		parked: {
			form: 'guardian',
			progress: 1,
			stand: 0,
			park: 0,
			x: left.x,
			y: 0,
			z: left.z,
			qx: left.qx,
			qy: left.qy,
			qz: left.qz,
			qw: left.qw
		}
	};
}

/** Two pages in one room, acting for `ACTS` ticks, then quiet long enough for every pose to land. */
function room(over: Partial<HarnessOptions> = {}) {
	const h = createHarness({
		players: 2,
		clock: 'host',
		seed: 5,
		pipes: { delay: 30, jitter: 10 },
		names: ['Rick', 'Max'],
		citySeeds: [101, 202],
		script: (player, tick) =>
			tick < ACTS ? { record: record(tick), pose: poseOf(player, tick) } : null,
		...over
	});
	h.run(3000);
	return h;
}

/** Page `i`'s view: its own roll is a different city from the other's. */
function viewOf(h: ReturnType<typeof room>, i: number, atMs = 2900): WorldView {
	return worldView({
		search: SEARCH,
		fresh: () => [101, 202][i]!,
		client: h.clients[i]!,
		own: poseOf(i, ACTS - 1),
		atMs
	});
}

describe('two clients in one room see one world (#1765)', () => {
	it('agrees on every shared field: the city, the roster, colours, bodies, poses, the parked Veritech, dots and tags', () => {
		const h = room();
		const a = viewOf(h, 0);
		const b = viewOf(h, 1);
		// A real comparison: both seats, a city from the room's seed, a pilot on foot with a craft parked.
		expect(a.seats.map((s) => s.id)).toEqual([1, 2]);
		expect([101, 202]).toContain(a.citySeed);
		expect(a.layoutHash).toMatch(/^[0-9a-f]{8}$/);
		// Seat ids go by who the room heard first, which the jitter decides: find each by name.
		const rick = a.seats.find((s) => s.name === 'Rick');
		const max = a.seats.find((s) => s.name === 'Max');
		expect(rick?.body).toBe('craft');
		expect(max?.body).toBe('pilot');
		expect(max?.parked?.form).toBe('guardian');
		expect(new Set(a.seats.map((s) => s.colour)).size).toBe(2);
		expect(a.seats.every((s) => s.radarDot.dot === s.colour && s.tagDot.dot === s.colour)).toBe(
			true
		);
		expect(diffViews(a, b)).toEqual([]);
	});

	it('agrees in the client-clocked room too (single player today), on a pipe that duplicates and reorders', () => {
		const h = room({
			clock: 'client',
			pipes: { delay: 20, jitter: 15, duplicate: 0.2, reorder: true }
		});
		const a = viewOf(h, 0);
		expect(a.seats.length).toBe(2);
		expect(diffViews(a, viewOf(h, 1))).toEqual([]);
	});

	it('leaves local fields alone: each page draws the others at its own render time', () => {
		const h = room();
		// Mid-flight on both pages, 40 ms apart: the drawn poses differ, nothing shared does.
		const a = viewOf(h, 0, 1200);
		const b = viewOf(h, 1, 1240);
		expect(a.seats.map((s) => s.drawnPose)).not.toEqual(b.seats.map((s) => s.drawnPose));
		expect(VIEW_FIELDS['seat.drawnPose']?.side).toBe('local');
		expect(diffViews(a, b)).toEqual([]);
	});
});

describe('the comparison catches a value worked out on one tab (#1765)', () => {
	it('a page that rolls its own city (#1753 before its fix): the seed and the layout differ', () => {
		// No city offered in either hello: the room has no seed, and each page builds the one it rolled.
		const h = room({ citySeeds: [] });
		expect(diffViews(viewOf(h, 0), viewOf(h, 1))).toEqual(['citySeed', 'layoutHash']);
	});

	it('a phone and a desktop in one room: fewer things on its pavement to meet (#2434)', () => {
		const h = room();
		const page = (i: number, lowPower: boolean) =>
			worldView({
				search: SEARCH,
				fresh: () => 1,
				client: h.clients[i]!,
				own: poseOf(i, ACTS - 1),
				lowPower,
				atMs: 2900
			});
		expect(diffViews(page(0, false), page(1, true))).toEqual(['layoutHash']);
	});

	it("a page that colours the other pilot itself (#1737's class): the colour, the dot and the tag differ", () => {
		const h = room();
		const a = viewOf(h, 0);
		const b = viewOf(h, 1);
		const red = '#ff0000';
		const wrong: WorldView = {
			...b,
			seats: b.seats.map((s) =>
				s.id === 2
					? {
							...s,
							colour: red,
							radarDot: { ...s.radarDot, dot: red },
							tagDot: { ...s.tagDot, dot: red }
						}
					: s
			)
		};
		expect(diffViews(a, wrong)).toEqual(['seats.2.colour', 'seats.2.radarDot', 'seats.2.tagDot']);
	});

	it('a parked craft one page drops, a pose one page moves, a seat one page lacks', () => {
		const h = room();
		const a = viewOf(h, 0);
		const b = viewOf(h, 1);
		const pilot = b.seats.find((s) => s.body === 'pilot');
		const other = b.seats.find((s) => s.body === 'craft');
		expect(pilot?.pose).toBeTruthy();
		expect(other).toBeDefined();
		const drifted: WorldView = {
			...b,
			seats: [{ ...pilot!, parked: null, pose: { ...pilot!.pose!, x: pilot!.pose!.x + 0.5 } }]
		};
		expect(diffViews(a, drifted).sort()).toEqual(
			[`seats.${other?.id}`, `seats.${pilot?.id}.pose`, `seats.${pilot?.id}.parked`].sort()
		);
	});
});

describe('every field a player can see is on one side (#1765)', () => {
	it('lists every field of a real view, shared or local', () => {
		const h = room();
		const view = viewOf(h, 0);
		const paths = [
			...Object.keys(view).map((k) => `world.${k}`),
			...view.seats.flatMap((s) => Object.keys(s).map((k) => `seat.${k}`))
		];
		expect(paths.length).toBeGreaterThan(3);
		expect(paths.filter((p) => !VIEW_FIELDS[p])).toEqual([]);
	});

	it("lists the page's own things as local, so nobody makes them shared by mistake", () => {
		expect(VIEW_FIELDS['world.camera']?.side).toBe('local');
		expect(VIEW_FIELDS['world.ui']?.side).toBe('local');
		expect(VIEW_FIELDS['world.citySeed']?.side).toBe('shared');
		expect(VIEW_FIELDS['seat.colour']?.side).toBe('shared');
	});

	it('refuses a field on neither side', () => {
		const h = room();
		const a = viewOf(h, 0);
		const extra = { ...a, weather: 'rain' } as WorldView;
		const seatExtra = { ...a, seats: a.seats.map((s) => ({ ...s, wobble: 1 })) } as WorldView;
		expect(diffViews(a, extra)).toEqual(['unlisted weather']);
		expect(diffViews(a, seatExtra)).toEqual(['unlisted seats.1.wobble', 'unlisted seats.2.wobble']);
	});
});
