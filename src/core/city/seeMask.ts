/**
 * Which buildings' windows show their insides (#629, every building inside):
 * a plan of the city in cells, 255 on the lot of each building drawn whole,
 * 0 elsewhere. The city's shader reads it a little in from each facade
 * (`SEE_INWARD` against the wall's normal), and only there does it leave a
 * window clear for the rooms behind, the inside's own translucent pane its
 * glass (#650); every other window is painted as ever.
 *
 * A cell is a building's when its centre lies on that building's lot, so a
 * point `SEE_INWARD` in from a facade on its lot's edge always reads its own
 * building, never the one next door: `SEE_INWARD` less half a cell's diagonal
 * is still well inside. Engine-free.
 */
import type { CityLayout } from './layout';

/** Metres a side of a cell. */
export const SEE_CELL = 2;
/** Metres in from a facade, against its normal, where the shader reads the plan. */
export const SEE_INWARD = 2.5;

export interface SeeMask {
	/** One byte a cell, row by row along x, rows along z. */
	readonly data: Uint8Array;
	readonly width: number;
	readonly height: number;
	/** The plan's corner (x, z), metres. */
	readonly x0: number;
	readonly z0: number;
	/** Marks these buildings' lots, clears the rest. True if anything changed. */
	set(ids: ReadonlySet<number>): boolean;
	/** The cell's value under (x, z): what the shader reads there. */
	at(x: number, z: number): number;
}

export function createSeeMask(layout: CityLayout, cell = SEE_CELL): SeeMask {
	let minX = Infinity,
		maxX = -Infinity,
		minZ = Infinity,
		maxZ = -Infinity;
	for (const b of layout.buildings) {
		minX = Math.min(minX, b.lot.x0);
		maxX = Math.max(maxX, b.lot.x1);
		minZ = Math.min(minZ, b.lot.z0);
		maxZ = Math.max(maxZ, b.lot.z1);
	}
	if (!layout.buildings.length) minX = maxX = minZ = maxZ = 0;
	const x0 = Math.floor(minX / cell) * cell - cell;
	const z0 = Math.floor(minZ / cell) * cell - cell;
	const width = Math.ceil((maxX - x0) / cell) + 2;
	const height = Math.ceil((maxZ - z0) / cell) + 2;
	const data = new Uint8Array(width * height);
	const marked = new Set<number>();

	function fill(id: number, value: number) {
		const l = layout.buildings[id]?.lot;
		if (!l) return;
		// The cells whose centres lie on the lot.
		const i0 = Math.max(Math.ceil((l.x0 - x0) / cell - 0.5), 0);
		const i1 = Math.min(Math.floor((l.x1 - x0) / cell - 0.5), width - 1);
		const j0 = Math.max(Math.ceil((l.z0 - z0) / cell - 0.5), 0);
		const j1 = Math.min(Math.floor((l.z1 - z0) / cell - 0.5), height - 1);
		for (let j = j0; j <= j1; j++) data.fill(value, j * width + i0, j * width + i1 + 1);
	}

	return {
		data,
		width,
		height,
		x0,
		z0,
		set(ids) {
			let changed = false;
			for (const id of [...marked])
				if (!ids.has(id)) {
					fill(id, 0);
					marked.delete(id);
					changed = true;
				}
			for (const id of ids)
				if (!marked.has(id)) {
					fill(id, 255);
					marked.add(id);
					changed = true;
				}
			return changed;
		},
		at(x, z) {
			const i = Math.floor((x - x0) / cell);
			const j = Math.floor((z - z0) / cell);
			if (i < 0 || j < 0 || i >= width || j >= height) return 0;
			return data[j * width + i]!;
		}
	};
}
