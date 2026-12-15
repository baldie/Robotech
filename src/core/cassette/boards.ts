// The two shops' rooftop billboards (#690). David, 2026-12-11: "Add rooftop
// billboards for the stores with the discs and boomboxes", so the record store
// and the radio shop can be spotted from the air and landed by. That replaces
// #450's "the record store is found, never spotted".
//
// Each stands on legs over the middle of its shop's highest roof, facing the
// street the shop's door opens on, lettered on both faces
// (render/city/shopBoards draws them). They must stand out from the city's
// own roof billboards (layout.ts roofSign: at most 20 m by 5.6, on 2.5 m
// legs at a roof's edge), so they are bigger and stand higher, clear of any
// board already on the roof's edge.
//
// Engine-free, and drawn from the layout and the shops alone: the same city
// puts them in the same place. Nothing here touches the layout.
import { AIRSPACE, CITY, type CityLayout } from '../city/layout';
import type { CassetteSites, Shop } from './sites';

/** What a shop's billboard reads (render/city/shopBoards letters it). */
export type BoardShop = 'records' | 'radio';

/** A billboard: its foot's centre, facing out along `yaw` (0 = +z), like a Sign. */
export interface ShopBoard {
	readonly shop: BoardShop;
	/** The building it stands on: it falls with it (#454). */
	readonly building: number;
	readonly x: number;
	/** Its bottom edge. */
	readonly y: number;
	readonly z: number;
	readonly yaw: number;
	readonly width: number;
	readonly height: number;
	/** The roof its legs stand on. */
	readonly roof: number;
}

/*
 * Taste call (taste:colour-lighting and silhouettes, #690; a guess, not yet
 * seen by David): bigger and higher than any other roof board, and lit. 24 m
 * by 9 (the city's are 20 by 5.6 at most), its bottom 9 m over the roof (the
 * city's stand on 2.5 m legs, their tops at most 8.1 m up), so it rides over
 * the roofline with the sky behind it.
 */
export const SHOP_BOARD = {
	width: 24,
	/** Never narrower than this, however small the roof. */
	minWidth: 16,
	height: 9,
	/** Its bottom edge over the roof. */
	legs: 9,
	/** The least leg under it, if the girders' airspace lowers it. */
	minLegs: 3
} as const;

/** The highest anything on a roof may reach (layout.ts MAX_TOP). */
export const BOARD_MAX_TOP = CITY.ceiling - CITY.girderDepth - AIRSPACE;

/** A shop's board: over its building's highest roof, facing its door's street. */
export function shopBoard(layout: CityLayout, shop: Shop, kind: BoardShop): ShopBoard | null {
	const b = layout.buildings[shop.building];
	if (!b || !b.parts.length) return null;
	const top = b.parts.reduce((a, p) => (p.y1 > a.y1 ? p : a));
	const alongX = Math.abs(shop.out.z) >= Math.abs(shop.out.x);
	const span = alongX ? top.x1 - top.x0 : top.z1 - top.z0;
	const width = Math.min(SHOP_BOARD.width, Math.max(SHOP_BOARD.minWidth, span));
	let height: number = SHOP_BOARD.height;
	let y = top.y1 + SHOP_BOARD.legs;
	if (y + height > BOARD_MAX_TOP) {
		y = Math.max(top.y1 + SHOP_BOARD.minLegs, BOARD_MAX_TOP - height);
		height = Math.min(height, BOARD_MAX_TOP - y);
	}
	if (height <= 1) return null;
	// Square to the street: the facing the door's, snapped to the axis.
	const yaw = alongX
		? shop.out.z >= 0
			? 0
			: Math.PI
		: shop.out.x >= 0
			? Math.PI / 2
			: -Math.PI / 2;
	return {
		shop: kind,
		building: shop.building,
		x: (top.x0 + top.x1) / 2,
		y,
		z: (top.z0 + top.z1) / 2,
		yaw,
		width,
		height,
		roof: top.y1
	};
}

/** Every shop's board (#1482: each keeps its own): the record stores', then the radio shops'. */
export function shopBoards(layout: CityLayout, sites: CassetteSites): ShopBoard[] {
	return [
		...sites.stores.map((s) => shopBoard(layout, s, 'records')),
		...sites.stereos.map((s) => shopBoard(layout, s, 'radio'))
	].filter((b): b is ShopBoard => b !== null);
}

/** The boards (#690): standard; `?shopboards=off` is the debug kill switch. */
export function pickShopBoards(search: string): boolean {
	const raw = new URLSearchParams(search).get('shopboards')?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
