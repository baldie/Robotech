// One building, one kind of shop (#784): the stereo's building carries only
// RADIO shopfront signs and Minmei's record store only RECORDS ones, so a
// player hunting either is never told two things by one building. Only the
// label changes; every sign keeps its place, size and style, so the layout
// stays as it was. Other buildings keep their mixed shops.
import type { CityLayout, Sign } from '../city/layout';
import { cassetteSites, rememberSites } from './sites';
import { WHITE_DRAGON } from '../city/layout';

/** What every shopfront sign on each of the two shops' buildings reads. */
export const SHOP_SIGN = { stereo: 'RADIO', store: 'RECORDS' } as const;

/** `layout` with the two cassette shops' buildings signed for their one trade. */
export function withShopSigns(layout: CityLayout): CityLayout {
	const sites = cassetteSites(layout);
	if (!sites) return layout;
	const trade = new Map<number, string>([
		[sites.stereo.building, SHOP_SIGN.stereo],
		[sites.store.building, SHOP_SIGN.store]
	]);
	let changed = false;
	const signs = layout.signs.map((s): Sign => {
		const label =
			!s.roof && s.building !== undefined && s.label !== WHITE_DRAGON
				? trade.get(s.building)
				: undefined;
		if (label === undefined || s.label === label) return s;
		changed = true;
		return { ...s, label };
	});
	if (!changed) return layout;
	const out = { ...layout, signs };
	// The same two shops: relabelling must not move the pick the signs made.
	rememberSites(out, sites);
	return out;
}
