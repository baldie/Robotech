// A building's middle copy (#4504): what of its near model still shows from down
// the street. The Earth town's far copies drop every triangle under a size, so a
// window's casing, a shutter or a wall's bricks went, some of them in half. Here
// a piece goes whole, by how thick it is, and only then the slivers of the rest.
import { partsOf, type Tri } from './finerTrees';

export interface Middling {
	/** A piece is drawn if its second longest side is at least this (m): a sash bar or a baluster is under a pixel there. */
	readonly thick: number;
	/** ...and of it, the triangles of at least this (m²): a board's face, not its edges. */
	readonly least: number;
}

/** `tris` as seen from across the street and beyond. */
export function middling<T extends Tri>(tris: readonly T[], { thick, least }: Middling): T[] {
	const by = new Map<string, T[]>();
	for (const t of tris) {
		const key = `${t.mat}|${t.c}`;
		const own = by.get(key);
		if (own) own.push(t);
		else by.set(key, [t]);
	}
	return [...by.values()].flatMap((own) =>
		partsOf(own).flatMap((part) => {
			const sides = [0, 1, 2]
				.map((a) => {
					const at = part.points.map((p) => p[a]!);
					return Math.max(...at) - Math.min(...at);
				})
				.sort((a, b) => b - a);
			if (sides[1]! < thick) return [];
			return (part.tris as readonly T[]).filter((t) => areaOf(t) >= least);
		})
	);
}

function areaOf({ p: [a, b, c] }: Tri): number {
	const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
	const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
	return Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
}
