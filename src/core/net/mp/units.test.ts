import { describe, expect, it } from 'vitest';
import { SEAT_COLOURS, pickColour } from './colour';
import { NAME_MAX, cleanName } from './names';
import { decodeSnap, encodeSnap } from './snap';
import type { Snap } from './messages';

const hex = (name: string) => SEAT_COLOURS.find((c) => c.name === name)!.hex;

describe('seat colours in join order (#1556, spec section 7.1)', () => {
	it('gives seat 1 red and seat 2 blue', () => {
		const first = pickColour([]);
		const second = pickColour([first]);
		expect([first, second]).toEqual([hex('red'), hex('blue')]);
	});

	it('runs red, blue, green, yellow, purple, and a freed colour is the next taken', () => {
		const taken: string[] = [];
		for (let i = 0; i < 5; i++) taken.push(pickColour(taken));
		expect(taken).toEqual(['red', 'blue', 'green', 'yellow', 'purple'].map(hex));
		expect(pickColour([hex('blue'), hex('green')])).toBe(hex('red'));
		expect(pickColour(taken.filter((c) => c !== hex('green')))).toBe(hex('green'));
	});
});

describe('name cleaning, basic (#1556, spec section 7.3)', () => {
	const cases: [string, unknown, string][] = [
		['a plain name', 'Rick', 'Rick'],
		['spaces trimmed and collapsed', '  Rick \t  Hunter ', 'Rick Hunter'],
		['cut to 16 characters', 'Maximilian Sterling', 'Maximilian Sterl'],
		['control characters out', 'Ri\u0000ck\u0007', 'Rick'],
		['zero-width characters out', 'R​i‍ck﻿', 'Rick'],
		['direction overrides out', '‮Rick‬', 'Rick'],
		['full-width letters normalised', 'Ｒｉｃｋ', 'Rick'],
		['nothing becomes Pilot', '   ', 'Pilot'],
		['only invisible characters becomes Pilot', '​​', 'Pilot'],
		['not a string becomes Pilot', 42, 'Pilot'],
		['emoji kept whole when cut', '😀'.repeat(20), '😀'.repeat(16)]
	];
	it.each(cases)('%s', (_, raw, clean) => {
		expect(cleanName(raw)).toBe(clean);
	});

	it(`never returns more than ${NAME_MAX} characters`, () => {
		expect([...cleanName('x'.repeat(500))]).toHaveLength(NAME_MAX);
	});
});

describe('the snapshot packs and unpacks (#1556)', () => {
	const snap: Snap = {
		tick: 1234,
		players: [
			{
				id: 1,
				pose: {
					tick: 900,
					body: 'craft',
					x: 12.5,
					y: -3.25,
					z: 4e3,
					qx: 0,
					qy: 0.7071,
					qz: 0,
					qw: 0.7071
				}
			},
			{
				id: 2,
				pose: { tick: 77, body: 'craft', x: -1, y: 0, z: 1e-3, qx: 0.5, qy: 0.5, qz: 0.5, qw: 0.5 }
			}
		]
	};

	it('round-trips a snapshot exactly', () => {
		const data = encodeSnap(snap);
		expect(data.every((n) => typeof n === 'number')).toBe(true);
		expect(decodeSnap(structuredClone(data))).toEqual(snap);
	});

	it('carries which body each seat is in, the craft or the pilot on foot (#1607)', () => {
		const walking: Snap = {
			tick: 50,
			players: [
				{ id: 1, pose: { ...snap.players[0]!.pose, body: 'pilot' } },
				{ id: 2, pose: snap.players[1]!.pose }
			]
		};
		const back = decodeSnap(structuredClone(encodeSnap(walking)));
		expect(back?.players.map((p) => p.pose.body)).toEqual(['pilot', 'craft']);
		expect(back).toEqual(walking);
	});

	it('round-trips an empty room', () => {
		expect(decodeSnap(encodeSnap({ tick: 5, players: [] }))).toEqual({ tick: 5, players: [] });
	});

	it('refuses a list that is not a snapshot', () => {
		const data = encodeSnap(snap);
		expect(decodeSnap(data)).not.toBeNull();
		expect(decodeSnap(data.slice(0, -1))).toBeNull();
		expect(decodeSnap([...data, 1])).toBeNull();
		expect(decodeSnap([])).toBeNull();
		expect(decodeSnap([1, 1, NaN, 0, 0, 0, 0, 0, 0, 0, 0, 1])).toBeNull();
		expect(decodeSnap([1, 1, 1, 0, 7, 0, 0, 0, 0, 0, 0, 1])).toBeNull();
	});
});
