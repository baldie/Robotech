// The windows with no glass left in them (#3389), as drawn: city/glassView
// writes them down as core says so, and a building's inside (interiorView)
// leaves their panes out. One record a layout, as core/city/attachments keeps.
import { buildingOf, type Pane } from '../../core/city/glass';
import type { CityLayout } from '../../core/city/layout';

const NONE: readonly Pane[] = [];

export class ClearedGlass {
	private readonly panes = new Map<number, readonly Pane[]>();
	private changes = 0;

	/** Goes up with every change: a view that has drawn this version is up to date. */
	get version(): number {
		return this.changes;
	}

	add(pane: Pane): void {
		const id = buildingOf(pane);
		this.panes.set(id, [...this.of(id), pane]);
		this.changes++;
	}

	/** Building `id`'s cleared panes. */
	of(id: number): readonly Pane[] {
		return this.panes.get(id) ?? NONE;
	}

	/** A new run: every pane has its glass. */
	reset(): void {
		if (!this.panes.size) return;
		this.panes.clear();
		this.changes++;
	}
}

const shared = new WeakMap<CityLayout, ClearedGlass>();

export function clearedGlassOf(layout: CityLayout): ClearedGlass {
	let c = shared.get(layout);
	if (!c) shared.set(layout, (c = new ClearedGlass()));
	return c;
}

/** A building's own pane is drawn this near (m) the plane its broken one is (core/city/interior PANE_DEPTH). */
const IN_PLANE = 0.1;

/**
 * Where in `indices` the triangles that stand in `cleared`'s glass start, by
 * their middles. `positions` is the glass mesh's own.
 */
export function trianglesIn(
	positions: ArrayLike<number>,
	indices: ArrayLike<number>,
	cleared: readonly Pane[]
): number[] {
	const out: number[] = [];
	for (let i = 0; i < indices.length; i += 3) {
		const mid = (k: number) =>
			(positions[indices[i]! * 3 + k]! +
				positions[indices[i + 1]! * 3 + k]! +
				positions[indices[i + 2]! * 3 + k]!) /
			3;
		const [x, y, z] = [mid(0), mid(1), mid(2)];
		const inOne = cleared.some((p) => {
			const [dx, dz] = [x - p.x, z - p.z];
			return (
				Math.abs(dx * p.out[0] + dz * p.out[1]) < IN_PLANE &&
				Math.abs(dx * p.along[0] + dz * p.along[1]) < p.width / 2 &&
				Math.abs(y - p.y) < p.height / 2
			);
		});
		if (inOne) out.push(i);
	}
	return out;
}
