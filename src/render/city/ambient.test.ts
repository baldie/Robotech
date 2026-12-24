import { describe, expect, it } from 'vitest';
import { CITY, cityLayout } from '../../core/city/layout';
import { aoGrid, bakeOpenness, heightsOf, opennessOf, paintOpenness } from './ambient';
import { contactField, contactGrid } from './contact';

describe('City shading (#2303)', () => {
	const cells = aoGrid(CITY);
	const grid = contactGrid(CITY);
	/** Two 40 m slabs either side of a 16 m street, along z, at the city's middle. */
	const canyon = {
		buildings: [-1, 1].map((side) => ({
			parts: [
				{
					x0: side < 0 ? -48 : 8,
					x1: side < 0 ? -8 : 48,
					z0: -100,
					z1: 100,
					y0: 0,
					y1: 40,
					shape: 'box'
				}
			]
		}))
	} as unknown as Parameters<typeof heightsOf>[0];
	const cell = (x: number, z: number) =>
		Math.floor((z - cells.z0) / cells.texel) * cells.width +
		Math.floor((x - cells.x0) / cells.texel);

	it('darkens a street between tall walls and leaves open ground open', () => {
		const open = opennessOf(heightsOf(canyon, cells), cells);
		expect(open[cell(400, 300)]).toBe(1);
		// Under half the sky: walls rise steeply either side and on the diagonals, the street runs open both ways.
		expect(open[cell(0, 0)]).toBeLessThan(0.5);
		expect(open[cell(0, 0)]).toBeGreaterThan(0.15);
		// Out beyond the slabs, the far side of each sees more sky than the street does.
		expect(open[cell(70, 0)]!).toBeGreaterThan(open[cell(0, 0)]!);
	});

	it("gives a building's own cells the street's value round it, not open sky", () => {
		const open = opennessOf(heightsOf(canyon, cells), cells);
		const edge = open[cell(10, 0)]!;
		expect(edge).toBeLessThan(0.9);
	});

	it("writes only the contact field's blue channel", () => {
		const data = contactField([], [], grid);
		const before = data.slice();
		paintOpenness(data, new Float32Array(cells.width * cells.height).fill(0.5), cells, grid);
		for (let i = 0; i < data.length; i += 4) {
			expect(data[i]).toBe(before[i]);
			if (i > 4000) break;
		}
		expect(data[2]).toBe(128);
		expect(data.length).toBe(grid.width * grid.height * 4);
	});

	it('bakes a real city at load and darkens some of its streets', () => {
		const data = contactField([], [], grid);
		bakeOpenness(data, cityLayout(7));
		let dark = 0;
		for (let i = 2; i < data.length; i += 4) if (data[i]! < 160) dark++;
		expect(dark).toBeGreaterThan(1000);
	});

	it('paints the canyon into the field', () => {
		const data = contactField([], [], grid);
		bakeOpenness(data, canyon);
		const k = Math.floor((0 - grid.z0) / grid.texel);
		const i = Math.floor((0 - grid.x0) / grid.texel);
		expect(data[(k * grid.width + i) * 4 + 2]!).toBeLessThan(200);
	});
});
