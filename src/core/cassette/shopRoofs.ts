// A shop with a rooftop billboard has a flat roof (#893). David, 2026-12-11:
// "no slanted roofs for buildings that have billboards." The two shops'
// boards (#690, boards.ts) stand on legs over their building's highest roof,
// so on a slanted one (#664's wedges, built honestly by #714, #793) the legs
// hang off the slope or sink into it.
//
// Decided here, in the layout, once the shops are known: each shop
// building's slanted part becomes a box with a level top at the slope's low
// edge, so its board and its roof cannot disagree. At the low edge, not the
// high one: that is where a wedge's floors already stop (interior.ts tops a
// wedge's storeys there, the slant a vault over them), so its floors, its
// stairs and its street doors plan exactly as before and the cassette's shop
// door stays a door (a box at the high edge plans a storey more and moves
// them). Nothing draws from a random stream: every other building is
// exactly as laid out.
import type { Building, CityLayout, Part } from '../city/layout';
import { cassetteSites, rememberSites } from './sites';

/** A slanted part as a box: the same footprint, its top level at the slope's low edge. */
function flat(p: Part): Part {
	if (!p.slope) return p;
	const { slope, ...rest } = p;
	return { ...rest, shape: 'box', y1: p.y1 - slope.drop };
}

/** `layout` with the cassette shops' buildings, the ones with billboards, flat-roofed. */
export function withFlatShopRoofs(layout: CityLayout): CityLayout {
	const sites = cassetteSites(layout);
	if (!sites) return layout;
	const shops = new Set([sites.store.building, sites.stereo.building]);
	const sloped = (b: Building) => b.parts.some((p) => p.slope);
	if (![...shops].some((id) => sloped(layout.buildings[id]!))) return layout;
	const out: CityLayout = {
		...layout,
		buildings: layout.buildings.map((b, id) =>
			shops.has(id) && sloped(b) ? { ...b, parts: b.parts.map(flat) } : b
		)
	};
	// The same two shops: flattening a roof must not move the pick.
	rememberSites(out, sites);
	return out;
}
