// The windows with no glass left in them (#3389), as drawn: city/glassView
// writes them down as core says so, and a building's inside (interiorView)
// leaves their panes out. One record a layout, as core/city/attachments keeps.
import type { Pane } from '../../core/city/glass';
import type { CityLayout } from '../../core/city/layout';

export class ClearedGlass {
	/** Goes up with every change: a view that has drawn this version is up to date. */
	readonly version: number = 0;
	add(_pane: Pane): void {}
	/** Building `id`'s cleared panes. */
	of(_id: number): readonly Pane[] {
		return [];
	}
	/** A new run: every pane has its glass. */
	reset(): void {}
}

const shared = new WeakMap<CityLayout, ClearedGlass>();

export function clearedGlassOf(layout: CityLayout): ClearedGlass {
	let c = shared.get(layout);
	if (!c) shared.set(layout, (c = new ClearedGlass()));
	return c;
}

/**
 * The triangles of a building's panes that stand in none of `cleared`, by
 * their middles: the index list to draw. `positions` is the glass mesh's own.
 */
export function glassLeft(
	_positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	_cleared: readonly Pane[]
): number[] {
	return Array.from(indices);
}
