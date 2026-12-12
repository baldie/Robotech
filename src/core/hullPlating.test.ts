import { describe, expect, it } from 'vitest';
import { DECK_DETAIL } from './deckDetail';
import { EXPERIMENTS, experimentSearch } from './experiments';
import {
	ARMOUR_PLATES,
	hullDetail,
	PANEL_LINES,
	paintHullPlating,
	pickHullTex,
	type PlatingLook
} from './hullPlating';

describe('pickHullTex (#907)', () => {
	it('is armour plates by default and for any word it does not know', () => {
		expect(pickHullTex('')).toBe('plates');
		expect(pickHullTex('?hulltex=plates')).toBe('plates');
		expect(pickHullTex('?hulltex=bricks')).toBe('plates');
	});
	it('reads the panel lines and the old tiles', () => {
		expect(pickHullTex('?hulltex=LINES')).toBe('lines');
		expect(pickHullTex('?hulltex=tiles')).toBe('tiles');
	});
});

describe('the hulltex experiment', () => {
	const entry = EXPERIMENTS.find((e) => e.param === 'hulltex')!;
	it('is a choice, armour plates first (what ships), each option a word pickHullTex reads', () => {
		expect(entry.kind).toBe('choice');
		expect(entry.issue).toBe(907);
		expect(entry.options.map((o) => o.value)).toEqual([null, 'lines', 'tiles']);
		for (const option of entry.options.slice(1)) {
			expect(pickHullTex(`?hulltex=${option.value}`)).toBe(option.value);
		}
	});
	it('a stored pick boots as its word', () => {
		expect(experimentSearch('', { hulltex: 'tiles' })).toBe('?hulltex=tiles');
		expect(pickHullTex(experimentSearch('', { hulltex: 'lines' }))).toBe('lines');
	});
});

describe('hullDetail', () => {
	it('the old tiles are the #636 deck detail as it was', () => {
		const tiles = hullDetail('tiles');
		expect(tiles.size).toBe(DECK_DETAIL.size);
		expect(tiles.tileMetres).toBe(DECK_DETAIL.tileMetres);
	});
	it('on a low-power device the plates cost what the old tiles did', () => {
		const lite = hullDetail('plates', true);
		expect(lite.size).toBe(DECK_DETAIL.size);
		expect(lite.pixels.length).toBe(DECK_DETAIL.size ** 2 * 4);
		// Same metres a tile: only the pixels a metre drop.
		expect(lite.tileMetres).toBe(ARMOUR_PLATES.tileMetres);
	});
});

/** A small tile of `look`, so the checks stay quick (the layout is in metres). */
const small = (look: PlatingLook) => ({ ...look, size: 256 });

describe.each([
	['armour plates', small(ARMOUR_PLATES)],
	['panel lines', small(PANEL_LINES)]
])('paintHullPlating: %s', (_, look) => {
	const px = paintHullPlating(look);
	const { size } = look;
	const channel = (c: number) => {
		let sum = 0,
			min = 255,
			max = 0;
		for (let i = c; i < px.length; i += 4) {
			sum += px[i]!;
			min = Math.min(min, px[i]!);
			max = Math.max(max, px[i]!);
		}
		return { mean: sum / (size * size), min, max };
	};

	it('is a square RGBA tile of the asked size', () => {
		expect(px.length).toBe(size * size * 4);
	});
	it('averages neutral in every channel, so its mips fade to the paint (no repeat from afar)', () => {
		for (const c of [0, 1, 2, 3]) expect(Math.abs(channel(c).mean - 127.5)).toBeLessThan(1.5);
	});
	it('stays a detail, not a repaint: albedo within a modest band of neutral', () => {
		const { min, max } = channel(0);
		expect(min).toBeGreaterThan(80);
		expect(max).toBeLessThan(175);
	});
	it('wraps: the step across the tile edge is no bigger than steps inside it', () => {
		// Mean absolute albedo step between neighbouring columns, inside vs across the edge.
		const step = (x0: number, x1: number) => {
			let s = 0;
			for (let y = 0; y < size; y++) {
				s += Math.abs(px[(y * size + x0) * 4]! - px[(y * size + x1) * 4]!);
			}
			return s / size;
		};
		// A seam may fall on the edge, as anywhere: no step there beyond the largest inside.
		let inside = 0;
		for (let x = 0; x < size - 1; x++) inside = Math.max(inside, step(x, x + 1));
		expect(step(size - 1, 0)).toBeLessThanOrEqual(inside);
	});
	it('is the same tile every run', () => {
		const again = paintHullPlating(look);
		let same = true;
		for (let i = 0; same && i < px.length; i++) same = again[i] === px[i];
		expect(same).toBe(true);
	});
});
