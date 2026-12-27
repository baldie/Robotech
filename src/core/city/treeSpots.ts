/**
 * The layout's trees that core/city/dressing plants nowhere, though the spot
 * stays in the layout: every seeded draw after it, and the room kept round it,
 * are as they were, so the rest of the city does not move. Two reasons, both on
 * the street: a median tree off its planter (#1715), and a tree whose trunk
 * would stand in a signal gantry's post (#3316), on the median or a sidewalk.
 */
import { TRUNK } from './breakables';
import { GANTRY_POST, type CityLayout, type Prop } from './layout';
import { offPlanter } from './median';

/** Whether a tree of `size` at (x, z) has its trunk in a gantry's post, by the square boxes that stop a mover. */
function inGantryPost(layout: CityLayout, { x, z, size }: Prop): boolean {
	const reach = GANTRY_POST + TRUNK * size;
	return layout.gantries.some(
		(g) =>
			Math.abs(x - (g.x0 + g.x1) / 2) < reach && g.posts.some((post) => Math.abs(z - post) < reach)
	);
}

/** Whether a prop is a tree the city leaves unplanted. */
export function unplantedTree(layout: CityLayout): (p: Prop) => boolean {
	const bareMedian = offPlanter(layout);
	return (p) => p.kind === 'tree' && p.y === 0 && (bareMedian(p.x, p.z) || inGantryPost(layout, p));
}
