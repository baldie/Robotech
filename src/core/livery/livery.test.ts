import { describe, expect, it } from 'vitest';
import { SEAT_COLOURS } from '../net/mp/colour';
import {
	HELMET_STRIPE,
	LIVERY_NAMES,
	liveryOf,
	seatColour,
	seatLivery,
	liveryShift,
	onStripe,
	recolour,
	toHsl,
	type Livery,
	type Rgb
} from './livery';

const rgbOf = (hex: string): Rgb => [
	parseInt(hex.slice(1, 3), 16) / 255,
	parseInt(hex.slice(3, 5), 16) / 255,
	parseInt(hex.slice(5, 7), 16) / 255
];
const hueGap = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

/** Colours like the atlas's: the stripe's reds, its worn and lit edges, a skin tone, a navy panel. */
const SAMPLES: Rgb[] = [
	[0.85, 0.13, 0.11],
	[0.6, 0.08, 0.1],
	[0.95, 0.55, 0.52],
	[0.78, 0.55, 0.42],
	[0.16, 0.19, 0.27]
];
const RED = rgbOf(SEAT_COLOURS[0]!.hex);

describe('recolour (#1578)', () => {
	it('names the five seat colours in order', () => {
		expect(LIVERY_NAMES).toEqual(['red', 'blue', 'green', 'yellow', 'purple']);
	});

	it('red is the identity', () => {
		expect(liveryShift('red')).toBe(0);
		for (const c of [...SAMPLES, RED]) {
			const out = recolour(c, 'red');
			for (let i = 0; i < 3; i++) expect(out[i]).toBeCloseTo(c[i]!, 6);
		}
	});

	it('keeps lightness and saturation for every colour', () => {
		const liveries: Livery[] = [...SEAT_COLOURS.map((c) => c.name), { hue: 150 }];
		for (const livery of liveries)
			for (const c of SAMPLES) {
				const [, s, l] = toHsl(c);
				const [, s2, l2] = toHsl(recolour(c, livery));
				expect(l2, `${JSON.stringify(livery)} on ${c}`).toBeCloseTo(l, 5);
				expect(s2, `${JSON.stringify(livery)} on ${c}`).toBeCloseTo(s, 5);
			}
	});

	it('turns the red seat colour to each of the five', () => {
		for (const { name, hex } of SEAT_COLOURS) {
			const [hue] = toHsl(recolour(RED, name));
			expect(hueGap(hue, toHsl(rgbOf(hex))[0]), name).toBeLessThan(0.5);
		}
	});

	it('turns red to a generated colour by its hue', () => {
		const [hue] = toHsl(recolour(RED, { hue: 150 }));
		expect(hueGap(hue, 150)).toBeLessThan(0.5);
		expect(hueGap(toHsl(recolour(RED, { hue: 330 }))[0], 330)).toBeLessThan(0.5);
	});

	it('leaves greys, white and black alone', () => {
		for (const g of [0, 0.2, 0.5, 0.93, 1])
			expect(recolour([g, g, g], 'blue').map((v) => +v.toFixed(6))).toEqual([g, g, g]);
	});
});

describe('the helmet stripe (#1578)', () => {
	const mid = [
		(HELMET_STRIPE.u0 + HELMET_STRIPE.u1) / 2,
		(HELMET_STRIPE.v0 + HELMET_STRIPE.v1) / 2
	] as const;

	it('is the red inside its region of the atlas', () => {
		expect(HELMET_STRIPE.name).toBe('helmet stripe');
		expect(onStripe(mid[0], mid[1], [0.85, 0.13, 0.11])).toBe(true);
	});

	it('leaves red elsewhere on the atlas, and the visor beside it, alone', () => {
		expect(onStripe(0.15, 0.52, [0.85, 0.13, 0.11])).toBe(false);
		expect(onStripe(mid[0], mid[1], [0.16, 0.19, 0.27])).toBe(false);
		expect(onStripe(mid[0], mid[1], [0.93, 0.93, 0.94])).toBe(false);
	});
});

describe('liveryOf: a seat colour as a livery (#1737)', () => {
	it('names each of the five seat colours by its hex, so a remote pilot wears its seat colour', () => {
		for (const c of SEAT_COLOURS) expect(liveryOf(c.hex)).toBe(c.name);
		expect(liveryOf('#2F6FE0')).toBe('blue');
	});

	it('any other colour is its own hue, so a generated seat colour still recolours', () => {
		const other = liveryOf('#20c0c0');
		expect(typeof other).toBe('object');
		expect(liveryShift(other)).toBeCloseTo(
			(((toHsl(rgbOf('#20c0c0'))[0] - toHsl(RED)[0]) % 360) + 360) % 360,
			6
		);
	});

	it("a colour it cannot read is red, today's, never a broken stripe", () => {
		expect(liveryOf('')).toBe('red');
		expect(liveryOf('blue')).toBe('red');
	});
});

describe('seatLivery: the local pilot wears its own seat colour (#2343)', () => {
	const roster = SEAT_COLOURS.map((c, i) => ({ id: i + 1, name: c.name, colour: c.hex }));

	it("is this page's own seat colour, for every one of the five, red included", () => {
		for (const [i, c] of SEAT_COLOURS.entries())
			expect(seatLivery({ you: i + 1, roster })).toBe(c.name);
	});

	it('is red in single player, before a seat, or for a seat not on the roster', () => {
		expect(seatLivery(null)).toBe('red');
		expect(seatLivery({ you: null, roster })).toBe('red');
		expect(seatLivery({ you: 99, roster })).toBe('red');
	});
});

describe('seatColour: the local Veritech wears its own seat colour in multiplayer (#3649)', () => {
	const roster = [
		...SEAT_COLOURS.map((c, i) => ({ id: i + 1, name: c.name, colour: c.hex })),
		{ id: 6, name: 'extra', colour: '#38b8b0' }
	];

	it('returns the exact hex colour for every seat, including generated seats past five', () => {
		for (const [i, c] of SEAT_COLOURS.entries())
			expect(seatColour({ you: i + 1, roster })).toBe(c.hex);
		expect(seatColour({ you: 6, roster })).toBe('#38b8b0');
	});

	it('is null in single player, before a seat, or for a seat not on the roster', () => {
		expect(seatColour(null)).toBeNull();
		expect(seatColour({ you: null, roster })).toBeNull();
		expect(seatColour({ you: 99, roster })).toBeNull();
	});
});
