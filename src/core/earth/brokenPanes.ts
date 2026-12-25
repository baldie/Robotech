/**
 * The windows already gone when a run starts in the Earth town (#2892): a
 * seeded few in every house, the same for the seed. They stand in the run's
 * record from its first tick (`Run.broken`, as any pane broken since), and the
 * page draws them broken with no burst. None anywhere else.
 */
import { seeded } from '../breach/random';
import type { Pane, Panes } from '../city/glass';
import type { CityLayout } from '../city/layout';
import { localeOf } from '../world/locale';

/** The share of a house's windows gone, from and to. A pacing guess, not yet seen by David. */
export const GONE_PANES = [0.1, 0.45] as const;

const NONE: readonly Pane[] = [];

export function brokenPanes(layout: CityLayout, panes: Panes): readonly Pane[] {
	if (!localeOf(layout).abandoned) return NONE;
	return layout.buildings.flatMap((_, id) => {
		const rnd = seeded((Math.imul(layout.seed, 2892) + 31 * id + 7) >>> 0);
		const share = GONE_PANES[0] + (GONE_PANES[1] - GONE_PANES[0]) * rnd();
		return panes.ofBuilding(id).filter(() => rnd() < share);
	});
}
