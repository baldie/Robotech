import { describe, expect, it } from 'vitest';
import { layout, modelUrl, SIDES } from './sheetLayout.ts';

const MODEL = {
	box: [-1, 0, -2, 1, 3, 2],
	poses: [
		['Walks', 'walk', 0.5],
		['Hit & <hurt>', 'hit', 0.1]
	],
	triangles: 12345,
	draws: 2
} as const;

describe('the check sheet (#3246)', () => {
	it('sees a model from eight places at one scale, then each pose twice', () => {
		const { cells, title, words, width, height, cell } = layout('x', MODEL);
		expect(cells).toHaveLength(8 + 4);
		expect(new Set(cells.slice(0, 8).map((c) => c.view.across)).size).toBe(1);
		expect(new Set(cells.slice(0, 8).map((c) => String(c.view.from))).size).toBe(8);
		expect(cells[8]!.view.pose).toEqual(['walk', 0.5]);
		expect(title).toBe('x: 3.00 m high, 2.00 wide, 4.00 deep; 12,345 triangles, 2 draws');
		for (const [label] of SIDES) expect(words).toContain(label);
		expect(words).toContain('Hit &amp; &lt;hurt>');
		for (const { left, top } of cells) {
			expect(left + cell).toBeLessThanOrEqual(width);
			expect(top + cell).toBeLessThanOrEqual(height);
		}
	});

	it('looks where a pose has gone, if it goes far (#3247)', () => {
		const { cells } = layout('x', { ...MODEL, poses: [['Wrecked', 'wreck', 0.5, 7.5]] });
		expect(cells.slice(8).map((c) => c.view.middle[2])).toEqual([7.5, 7.5]);
	});

	it('measures what is under a metre in centimetres (#3245)', () => {
		const { title, words } = layout('gun', { ...MODEL, box: [0, 0, 0, 0.037, 0.222, 0.28] });
		expect(title).toContain('0.222 m high, 0.037 wide, 0.280 deep');
		expect(words).toContain('>10 cm<');
		expect(words).not.toContain('>1 m<');
		expect(layout('x', MODEL).words).toContain('>1 m<');
	});

	it('finds a preview’s word, a model id and a file, and nothing outside the repo', () => {
		const manifest = [{ id: 'cyclone', variant: 'slice', outputs: ['license.txt', 'c.glb'] }];
		const find = (named: string, file: string | null = null) =>
			modelUrl(named, ['shocktrooper'], manifest, file);
		expect(find('shocktrooper')).toBe('shocktrooper');
		expect(find('cyclone')).toBe('/assets/cyclone/slice/c.glb');
		expect(find('a.glb', 'assets/source/a.glb')).toBe('/assets/source/a.glb');
		expect(find('a.glb', 'public/assets/a.glb')).toBe('/assets/a.glb');
		expect(find('a.glb', '../a.glb')).toBeNull();
		expect(find('nothing')).toBeNull();
	});
});
