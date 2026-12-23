/**
 * Every value a player can see comes from the shared world (#1765): two
 * clients in one room, from the same seed and the same scripted inputs, build
 * what each page shows (core/net/mp/view) and compare it field by field. Any
 * shared field that differs is a value worked out on one tab instead of read
 * from the room, the mistake behind #1737 (the other pilot drawn red) and
 * #1753 (a city each).
 */
import { describe, expect, it } from 'vitest';
import { VIEW_FIELDS, diffViews, type WorldView } from './view';
import { room, viewOf } from './view.checks';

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
