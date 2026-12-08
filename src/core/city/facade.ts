import type { Facade } from './layout';

/**
 * Where a facade is glass (#217), in the face's own metres: `u` along the wall
 * from the corner its quad starts at, `y` the world height. The city's cel
 * shader paints the windows (render/city/shader.ts, the `pattern` branches);
 * this is the same arithmetic, so an interior can cut its windows exactly
 * where the facade shows them. Keep the two in step.
 */
interface Band {
	readonly period: number;
	/** Glass from a to b within each period. */
	readonly a: number;
	readonly b: number;
}

interface Glazing {
	readonly across: Band;
	readonly up: Band;
}

const GLAZING: Record<Exclude<Facade, 'plain'>, Glazing> = {
	// Ribbon: a band along every storey, a thin mullion every 6 m.
	ribbon: { across: { period: 6, a: 0.25, b: 6 }, up: { period: 4, a: 1.2, b: 3 } },
	grid: { across: { period: 4.5, a: 1, b: 3 }, up: { period: 4, a: 1.2, b: 2.9 } },
	fins: { across: { period: 3, a: 0.8, b: 2.4 }, up: { period: 4, a: 0.7, b: 4 } },
	curtain: { across: { period: 2, a: 0.2, b: 2 }, up: { period: 4, a: 0.3, b: 4 } },
	// One wide window to each 8 m panel: every other storey.
	panel: { across: { period: 8, a: 1.6, b: 6.4 }, up: { period: 8, a: 4.8, b: 7 } },
	banded: { across: { period: 6, a: 0.25, b: 6 }, up: { period: 4, a: 1.5, b: 3 } }
};

/** The shopfronts along a shop part's street storey: wide panes, a fascia above. */
const SHOP: Glazing = {
	across: { period: 6, a: 0.4, b: 5.6 },
	up: { period: 100, a: 0.3, b: 3.3 }
};
/** The shader glazes nothing under this, or the shops' fascia line... */
const FIRST_GLASS = 4.2;
/** ...nor in the last stretch under the face's top. */
const TOP_MARGIN = 0.6;
const SHOP_TOP = 4.4;

const mod = (x: number, p: number) => x - p * Math.floor(x / p);
const inBand = (x: number, band: Band) => {
	const m = mod(x, band.period);
	return m >= band.a && m < band.b;
};

/** Is the facade glass at (u, y)? `faceTop`: the world height of the face's top edge. */
export function facadeGlass(
	facade: Facade,
	shops: boolean,
	u: number,
	y: number,
	faceTop: number
): boolean {
	if (shops && y < SHOP_TOP && inBand(u, SHOP.across) && inBand(y, SHOP.up)) return true;
	if (facade === 'plain') return false;
	if (y < FIRST_GLASS || y >= faceTop - TOP_MARGIN) return false;
	const g = GLAZING[facade];
	return inBand(u, g.across) && inBand(y, g.up);
}

export interface GlassRect {
	readonly u0: number;
	readonly u1: number;
	readonly y0: number;
	readonly y1: number;
}

/** The pieces of each band's glass that fall within [from, to]. */
function spans(band: Band, from: number, to: number): [number, number][] {
	const out: [number, number][] = [];
	for (let k = Math.floor(from / band.period) - 1; k * band.period < to; k++) {
		const a = Math.max(from, k * band.period + band.a);
		const b = Math.min(to, k * band.period + band.b);
		if (b - a > 1e-6) out.push([a, b]);
	}
	return out;
}

/**
 * The facade's panes within one stretch of wall: u from `u0` to `u1`, y from
 * `y0` to `y1` (a storey, floor to ceiling). Left to right, then up.
 */
export function windowRects(
	facade: Facade,
	shops: boolean,
	u0: number,
	u1: number,
	y0: number,
	y1: number,
	faceTop: number
): GlassRect[] {
	const out: GlassRect[] = [];
	const grid = (g: Glazing, lo: number, hi: number) => {
		if (hi <= lo) return;
		for (const [ya, yb] of spans(g.up, lo, hi))
			for (const [ua, ub] of spans(g.across, u0, u1)) out.push({ u0: ua, u1: ub, y0: ya, y1: yb });
	};
	if (shops) grid(SHOP, y0, Math.min(y1, SHOP_TOP));
	if (facade !== 'plain')
		grid(GLAZING[facade], Math.max(y0, FIRST_GLASS), Math.min(y1, faceTop - TOP_MARGIN));
	return out;
}

/** The shopfront bays' period along the wall: shop units and their doors line up with it. */
export const SHOP_BAY = SHOP.across.period;
