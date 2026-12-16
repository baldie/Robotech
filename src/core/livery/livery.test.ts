import { describe, expect, it } from 'vitest';
import { SEAT_COLOURS } from '../net/mp/colour';
import {
	HELMET_STRIPE,
	LIVERY_NAMES,
	liveryOf,
	liveryShift,
	onStripe,
	pickLivery,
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

describe('pickLivery (#1578)', () => {
	it('is red by default and for anything unknown', () => {
		expect(pickLivery('')).toBe('red');
		expect(pickLivery('?livery=chartreuse')).toBe('red');
	});

	it('reads the four others', () => {
		expect(pickLivery('?livery=blue')).toBe('blue');
		expect(pickLivery('?livery=Purple')).toBe('purple');
		expect(pickLivery('?a=1&livery=green')).toBe('green');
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
