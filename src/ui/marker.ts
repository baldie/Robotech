/**
 * The title's selection marker (#4495). Stub: the tests come first.
 */
export type Way = 'up' | 'down' | 'left' | 'right';
export interface Spot {
	readonly row: number;
	readonly col: number;
}

/** From `at` one step `way` over rows of so many things each; null where there is nothing at all. */
export function stepSpot(rows: readonly number[], at: Spot | null, way: Way): Spot | null {
	if (!rows.some((n) => n > 0)) return null;
	if (!at) return { row: rows.findIndex((n) => n > 0), col: 0 };
	const here = rows[at.row] ?? 0;
	if (way === 'left' || way === 'right') {
		if (!here) return stepSpot(rows, null, way);
		return { row: at.row, col: (at.col + (way === 'right' ? 1 : -1) + here) % here };
	}
	let row = at.row;
	do row = (row + (way === 'down' ? 1 : -1) + rows.length) % rows.length;
	while (!rows[row]);
	return { row, col: Math.min(at.col, rows[row]! - 1) };
}

export interface MarkerLayer {
	readonly scope: HTMLElement;
	rows(): readonly (readonly HTMLElement[])[];
	back?(): void;
}

export interface Marker {
	readonly shown: boolean;
	open(layer: MarkerLayer, first?: HTMLElement): () => void;
	poll(pads: readonly (Gamepad | null)[]): void;
	keep(change: () => void): void;
}

export function createMarker(_page: Document, _shown: boolean): Marker {
	return { shown: false, open: () => () => {}, poll() {}, keep: (change) => change() };
}
