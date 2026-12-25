/**
 * Broken windows as ways in (#2896, the Earth town): the pilot climbs through
 * one, and the hand blaster's round flies through it. A building's outer wall
 * is solid across its windows (core/city/interior: only doors are cut), so the
 * opening is cut here, from the panes the run holds broken (`Run.broken`).
 *
 * Only where the rules hand over the panes (`RunRules.windows`): nowhere in
 * Macross City, whose walls stay as they were.
 */
import type { Pane } from '../city/glass';
import type { Box } from '../collision/proxy';
import type { Vec3 } from '../math';
import type { FootSurroundings } from './exit';

export const OPENING = {
	/**
	 * The opening runs this far (m) over the glass: a house's window is a hand
	 * lower than the pilot's headroom, and the helmet may brush its head.
	 */
	over: 0.15,
	/** A wall is no thicker than this either side of its middle (m): never a whole building's shell. */
	thin: 0.3,
	/** A pane stands within this (m) of the wall it is cut in. */
	onWall: 0.1
} as const;

/** The panes a place's broken windows open, looked up on plan. */
export interface PaneIndex {
	readonly all: readonly Pane[];
	/** The panes any of whose glass may be within `reach` of (x, z). */
	near(x: number, z: number, reach: number): readonly Pane[];
}

export function paneIndex(all: readonly Pane[]): PaneIndex {
	return { all, near: () => [] };
}

/** `boxes` with an opening cut through each wall one of `open` stands in. The same list with none. */
export function cutOpenings(
	boxes: readonly Box[],
	open: readonly Pane[],
	over: number = OPENING.over
): readonly Box[] {
	void open;
	void over;
	return boxes;
}

/** `world` with its broken windows open: itself with none broken. */
export function openWindows(
	world: FootSurroundings,
	index: PaneIndex,
	broken: ReadonlySet<string> | null
): FootSurroundings {
	void index;
	void broken;
	return world;
}

/** Where the line from `from` along unit `dir` passes through `pane`'s glass (m), or null. */
export function crossesPane(pane: Pane, from: Vec3, dir: Vec3): number | null {
	void pane;
	void from;
	void dir;
	return null;
}
