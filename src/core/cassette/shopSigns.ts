// One building, one kind of shop (#784): the stereo's building carries only
// RADIO shopfront signs and Minmei's record store only RECORDS ones, so a
// player hunting either is never told two things by one building. Only the
// label changes; every sign keeps its place, size and style, so the layout
// stays as it was. Other buildings keep their mixed shops.
import type { CityLayout, Sign } from '../city/layout';
import { cassetteSites, rememberSites } from './sites';
import { WHITE_DRAGON } from '../city/layout';

/** What every shopfront sign on each cassette shop's building reads (#1482: every one of them). */
export const SHOP_SIGN = { stereo: 'RADIO', store: 'RECORDS' } as const;

/** `layout` with every cassette shop's building signed for its one trade. */
export function withShopSigns(layout: CityLayout): CityLayout {
	const sites = cassetteSites(layout);
	if (!sites) return layout;
	const trade = new Map<number, string>([
		...sites.stereos.map((s): [number, string] => [s.building, SHOP_SIGN.stereo]),
		...sites.stores.map((s): [number, string] => [s.building, SHOP_SIGN.store])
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
	// The same shops: relabelling must not move the pick the signs made.
	rememberSites(out, sites);
	return out;
}
