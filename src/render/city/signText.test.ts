// Every sign kind keeps its lettering's own proportions (#995), checked in a
// seeded city: no quad stretches its cell, no canvas squeezes its words.
import { describe, expect, it } from 'vitest';
import { ROOF_LABELS, SIGN_LABELS, WHITE_DRAGON } from '../../core/city/layout';
import { drawArt } from './billboardView';
import { drawCrackedDisplay, drawSigns } from './cassetteView';
import { citySignQuads, drawSignAtlas } from './index';
import { boardCell, drawBoard } from './shopBoards';
import {
	fitAspect,
	fitSize,
	letter,
	SIGN_FACE_LIST,
	signFace,
	signWords,
	stretchOf
} from './signText';
import { checkArt, checkBoards, quadsOf, recorder, TOLERANCE } from './signText.checks';

/** Cities to look at; thirty are `signText.sweep.test.ts`'s. */
const SAMPLE = [1, 2, 3, 4, 5, 6];

/** Every kind of lettered board the city has. */
const KINDS = [
	'shop sign',
	'roof sign',
	'White Dragon',
	'record store sign',
	'shop billboard',
	'Miss Macross board',
	'Miss Macross poster'
];

describe("every shop billboard's art fills the face it is sampled on (#3001)", () => {
	// The pictured RECORDS & DISCS sign lost its bottom bulbs and a strip of its
	// right: boards of one shop at different shapes shared one art band.
	it('draws each board, of any shop and shape, edge to edge in the cell its mesh shows', () => {
		// The sample holds both shops at the full shape and at cut-down ones.
		expect(checkBoards(SAMPLE).size).toBeGreaterThan(4);
	});
});

describe('every billboard design shows its whole art unstretched, on any seed (#3001)', () => {
	it('fits the board, its posters, the shop boards and the roof signs of a few cities', () =>
		checkArt(SAMPLE));
});

describe('sign lettering keeps its proportions (#995)', () => {
	// Seed 2 cuts the record store's board down (17.5 by 6.6, not 24 by 9).
	const SEEDS = [1, 2];
	const bySeed = new Map(SEEDS.map((seed) => [seed, quadsOf(seed)]));

	it(`letters every kind of sign (seeds ${SEEDS.join(', ')})`, () => {
		const kinds = new Set([...bySeed.values()].flat().map((q) => q.kind));
		for (const k of KINDS) expect(kinds, k).toContain(k);
	});

	for (const [seed, quads] of bySeed) {
		it(`stretches no sign's letters, any kind (seed ${seed})`, () => {
			const bad = quads.filter(
				(q) => Math.abs(stretchOf(q.w, q.h, q.cellW, q.cellH) - 1) > TOLERANCE
			);
			expect(
				bad.map(
					(q) => `${q.kind} ${q.label}: ${stretchOf(q.w, q.h, q.cellW, q.cellH).toFixed(2)}x wide`
				)
			).toEqual([]);
		});
	}

	it('fits a long low board without stretching: the GAMES sign of the playtest', () => {
		// 20 m by 1.8: the old 4:1 lettering ran the board's length at 1.6 m high.
		const [q] = citySignQuads([
			{ x: 0, y: 5, z: 0, yaw: 0, width: 20, height: 1.8, label: 'GAMES', style: 1 }
		]);
		expect(stretchOf(q!.w, q!.h, q!.cellW, q!.cellH)).toBeCloseTo(1, 6);
		expect(q!.w).toBeLessThanOrEqual(20);
		expect(q!.h).toBeLessThanOrEqual(1.8);
	});

	it("draws a cut-down shop board's art at the board's own shape", () => {
		for (const aspect of [24 / 9, 17.5 / 6.6, 16 / 9, 3.5]) {
			const [, , w, h] = boardCell(aspect);
			expect(w / h).toBeCloseTo(aspect, 1);
			expect(w).toBeLessThanOrEqual(512);
			expect(h).toBeLessThanOrEqual(256);
		}
	});

	it('fits an aspect inside a box, whichever side binds', () => {
		expect(fitAspect(4, 20, 2)).toEqual({ w: 8, h: 2 });
		expect(fitAspect(4, 4, 2)).toEqual({ w: 4, h: 1 });
	});
});

describe("every sign's canvas letters through one path (#995)", () => {
	const draws: Record<string, (ctx: CanvasRenderingContext2D) => void> = {
		'city signs atlas': drawSignAtlas,
		'records billboard': (ctx) => drawBoard(ctx, 'records'),
		'radio billboard': (ctx) => drawBoard(ctx, 'radio'),
		'records billboard, cut down': (ctx) => drawBoard(ctx, 'records', 17.5 / 6.6),
		'radio billboard, cut down': (ctx) => drawBoard(ctx, 'radio', 16 / 9),
		'Miss Macross': drawArt,
		'record store signs': drawSigns,
		'cracked display': (ctx) => drawCrackedDisplay(ctx)
	};
	for (const [name, draw] of Object.entries(draws))
		it(`never squeezes or stretches its words: ${name}`, () => {
			const { ctx, calls } = recorder();
			draw(ctx);
			const text = calls.filter((c) => c.name === 'fillText' || c.name === 'strokeText');
			expect(text.length).toBeGreaterThan(0);
			// fillText's fourth argument, maxWidth, condenses the glyphs to fit.
			for (const c of text) expect(c.args.length, `${c.name}(${String(c.args[0])})`).toBe(3);
			// Nor a non-uniform scale on the canvas.
			for (const c of calls.filter((c) => c.name === 'scale'))
				expect(c.args[0]).toBeCloseTo(c.args[1] as number, 6);
			expect(calls.some((c) => c.name === 'setTransform' || c.name === 'transform')).toBe(false);
		});

	it('sizes text uniformly to its box, never past it either way', () => {
		const { ctx } = recorder();
		const box = { cx: 0, cy: 0, w: 120, h: 40 };
		const size = fitSize(ctx, 'PHARMACY', 'slab', box);
		// 8 letters at 0.6 em: 4.8 em wide.
		expect(size * 4.8).toBeLessThanOrEqual(120);
		expect(size).toBeLessThanOrEqual(40);
		expect(letter(ctx, 'TV', 'slab', box, { fill: '#fff' })).toBeLessThanOrEqual(40);
	});
});

describe('sign faces (#995)', () => {
	const labels = [...SIGN_LABELS, WHITE_DRAGON, ...ROOF_LABELS];

	it('gives the street three to five faces, not one', () => {
		const used = new Set(labels.map(signFace));
		expect(used.size).toBeGreaterThanOrEqual(3);
		expect(used.size).toBeLessThanOrEqual(5);
		for (const f of used) expect(SIGN_FACE_LIST).toContain(f);
	});

	it('letters a script in title case and every other face in capitals', () => {
		expect(signWords('CAFE', 'script')).toBe('Cafe');
		expect(signWords('RECORDS & DISCS', 'script')).toBe('Records & Discs');
		expect(signWords('BANK', 'slab')).toBe('BANK');
	});

	it('only letters what the subset fonts hold', () => {
		// public/fonts/signs keeps A-Z, a-z, 0-9, space and & ' . - only.
		for (const l of labels) expect(signWords(l, signFace(l))).toMatch(/^[A-Za-z0-9 &'.-]+$/);
	});
});
