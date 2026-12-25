import type { Facade } from './layout';

/**
 * Where a facade is glass (#217), in the face's own metres: `u` along the wall
 * from the corner its quad starts at, `y` the world height. One table, two
 * readers: the city's cel shader paints its windows from it (render/city/
 * shader.ts builds its window lines with the GLSL helpers below), and an
 * interior cuts its windows from it, so the two cannot drift apart.
 */
export interface Band {
	readonly period: number;
	/** The pulse from a to b within each period... */
	readonly a: number;
	readonly b: number;
	/** ...is the solid part (a mullion, a spandrel), and the rest glass. */
	readonly gap?: boolean;
}

interface Glazing {
	readonly across: Band;
	readonly up: Band;
	/** The shader has always written this one's factors height first. */
	readonly upFirst?: boolean;
}

const GLAZING: Record<Exclude<Facade, 'plain'>, Glazing> = {
	// Ribbon: a band along every storey, a thin mullion every 6 m.
	ribbon: {
		across: { period: 6, a: 0, b: 0.25, gap: true },
		up: { period: 4, a: 1.2, b: 3 },
		upFirst: true
	},
	// Punched windows, few and large.
	grid: { across: { period: 4.5, a: 1, b: 3 }, up: { period: 4, a: 1.2, b: 2.9 } },
	// Vertical fins: tall glass strips between solid piers.
	fins: { across: { period: 3, a: 0.8, b: 2.4 }, up: { period: 4, a: 0, b: 0.7, gap: true } },
	curtain: {
		across: { period: 2, a: 0, b: 0.2, gap: true },
		up: { period: 4, a: 0, b: 0.3, gap: true }
	},
	// One wide window to each 8 m panel: every other storey.
	panel: { across: { period: 8, a: 1.6, b: 6.4 }, up: { period: 8, a: 4.8, b: 7 } },
	// Ribbon windows over a coloured band.
	banded: {
		across: { period: 6, a: 0, b: 0.25, gap: true },
		up: { period: 4, a: 1.5, b: 3 },
		upFirst: true
	},
	// A house's (#2892): one window to a room, or one wide one. The piers between,
	// centred on each period's line, take a street door whole (`housePiers`).
	house: { across: { period: 4.5, a: 1.35, b: 3.15 }, up: { period: 4, a: 1.1, b: 2.6 } },
	housewide: { across: { period: 6, a: 1.4, b: 4.6 }, up: { period: 4, a: 1.1, b: 2.6 } }
};

/** The facades with windows, in the shader's pattern order (ribbon 1 to banded 6, then the houses'). */
export const GLAZED = [
	'ribbon',
	'grid',
	'fins',
	'curtain',
	'panel',
	'banded',
	'house',
	'housewide'
] as const;

/** Is this a house's facade (#2892): glazed from its street storey up? */
export const isHouse = (facade: Facade): facade is 'house' | 'housewide' =>
	facade === 'house' || facade === 'housewide';

/** The middles of a house's piers along a face `length` m long (#2892): where a door or an inside wall meets no window. */
export function housePiers(facade: 'house' | 'housewide', length: number): number[] {
	const { period } = GLAZING[facade].across;
	const out: number[] = [];
	for (let u = period; u < length; u += period) out.push(u);
	return out;
}

/** The shopfronts along a shop part's street storey: wide panes, a fascia above. */
const SHOP: Glazing = {
	across: { period: 6, a: 0.4, b: 5.6 },
	up: { period: 100, a: 0.3, b: 3.3 }
};
/**
 * A double-height lobby's two storeys (#633, core/city/tallLobby): one tall
 * pane a bay, from a low sill to the first storey's window heads, across the
 * facade's own bays (a plain facade takes the punched windows'). Not on a
 * shop part, whose shopfronts and windows stand as they are.
 */
export const LOBBY_TOP = 8;
const LOBBY_UP: Band = { period: 100, a: 0.6, b: 7 };
const lobbyAcross = (facade: Facade): Band =>
	facade === 'plain' ? GLAZING.grid.across : GLAZING[facade].across;
const LOBBY_GLAZING = (facade: Facade): Glazing => ({ across: lobbyAcross(facade), up: LOBBY_UP });

/**
 * Closed ends (#933). A face's pattern runs from the corner its quad starts
 * at, so that corner always gets the pattern's solid lead (a curtain wall's
 * mullion, a grid's pier), and the far corner got whatever the face's width
 * left: most often glass running right into the edge. With the rooms behind
 * drawn (#629) that last pane is clear, and the next face's corner mullion
 * and floor bands, paint on its outside only, cannot be seen from behind: the
 * corner stood open. So a face's glass stops its lead short of its far end
 * too, and a last pane narrower than this is left to the solid.
 */
const MIN_END_PANE = 0.5;

/** A band's solid lead from u 0, where its first glass starts in a period, and how wide each run of glass is. */
function endShape(band: Band): [lead: number, start: number, width: number] {
	return band.gap
		? [band.a > 0 ? 0 : band.b, band.b, band.period - (band.b - band.a)]
		: [band.a, band.a, band.b - band.a];
}

/**
 * Where a face's glass ends (#933): `end` (the face's u at its far corner)
 * less the band's lead, or the start of a last pane that would be narrower
 * than MIN_END_PANE there. `null` (a round wall, its u running on round it, or
 * a part with `?glassfix=off`'s open ends, #933, `Part.openEnds`): no end.
 */
export function glassEnd(band: Band, end: number | null): number {
	if (end === null) return Infinity;
	const [lead, start, width] = endShape(band);
	const cut = end - lead;
	const s = Math.floor((cut - start) / band.period) * band.period + start;
	return cut - s < width && cut - s < MIN_END_PANE ? s : cut;
}

/**
 * The same in GLSL (#933): the share of a pixel at uv.x short of the face's
 * glass end, `grow` metres on (a frame's ring), never past the face. A face
 * of width 0 (a round wall's sides, geometry.ts cylinder) has no end.
 */
export const GLASS_END_GLSL = /* glsl */ `
float glassCut(float w, float lead, float start, float width, float period) {
#ifdef GLASS_OPEN_ENDS
	return 1e9;
#else
	if (w <= 0.0) return 1e9;
	float cut = w - lead;
	float s = floor((cut - start) / period) * period + start;
	if (cut - s < width && cut - s < ${MIN_END_PANE.toFixed(2)}) cut = s;
	return cut;
#endif
}
float glassEnd(float u, float fw, float w, float lead, float start, float width, float period, float grow) {
#ifdef GLASS_OPEN_ENDS
	return 1.0;
#else
	if (w <= 0.0) return 1.0;
	float cut = min(glassCut(w, lead, start, width, period) + grow, w);
	return clamp((cut - u) / max(fw, 1e-4) + 0.5, 0.0, 1.0);
#endif
}`;

/** The shader glazes nothing under this, or the shops' fascia line... */
const FIRST_GLASS = 4.2;
/** Where a facade's glass may start: a house's (#2892) on the street storey, every other's (a shop's front too) over it. */
const firstGlass = (facade: Facade, shops: boolean) =>
	isHouse(facade) && !shops ? 0 : FIRST_GLASS;
/** ...nor in the last stretch under the face's top. */
const TOP_MARGIN = 0.6;
export const SHOP_TOP = 4.4;

/** A GLSL float literal: always with a point. */
const glsl = (n: number) => {
	const s = String(n);
	return /[.e]/.test(s) ? s : `${s}.0`;
};
/**
 * Whole panes only under a slanted top (#2246). A wedge's gable end falls
 * along the wall, and the panes the facade's grid puts under its high end
 * run on under its low end, cut by the roof into slivers. Core keeps a pane
 * only when its top is under the wall's top at both its ends (core/city/glass
 * Panes, relief, acUnits, #437); so does the shader, pane by pane, from these.
 *
 * `u`, `y`: a point on the face (its own u, the shader's height). `faceTop`:
 * the face's top at u 0 (the facet's `faceTop`); `slope`: how far the top
 * rises a metre along u. `uEnd` as for facadeGlass. True when the pane
 * nearest (u, y), as windowRects cuts it, stands under the slant.
 */
export function underSlant(
	facade: Exclude<Facade, 'plain'>,
	u: number,
	y: number,
	faceTop: number,
	slope: number,
	uEnd: number | null = null
): boolean {
	if (Math.abs(slope) < SLANT_MIN) return true;
	const g = GLAZING[facade];
	const [, us, uw] = endShape(g.across);
	const [, ys, yw] = endShape(g.up);
	const ku = Math.floor((u - us - uw / 2) / g.across.period + 0.5);
	const u0 = Math.max(us + ku * g.across.period, 0);
	const u1 = Math.min(us + ku * g.across.period + uw, glassEnd(g.across, uEnd));
	const ky = Math.floor((y - ys - yw / 2) / g.up.period + 0.5);
	const y1 = Math.min(ys + ky * g.up.period + yw, faceTop - TOP_MARGIN);
	return y1 <= faceTop + Math.min(slope * u0, slope * u1) + 1e-3;
}
/** Less slope than this is a flat top: every face but a wedge's gable. */
const SLANT_MIN = 1e-3;
/** The same in GLSL, after glassCut (GLASS_END_GLSL): 1.0 or 0.0. `bu`: the across band's lead, start, width, period; `by`: the up band's start, width, period. */
export const UNDER_SLANT_GLSL = /* glsl */ `
float underSlant(float u, float y, float w, float faceTop, float slope, vec4 bu, vec3 by) {
	if (abs(slope) < ${SLANT_MIN.toExponential()}) return 1.0;
	float ku = floor((u - bu.y - bu.z * 0.5) / bu.w + 0.5);
	float u0 = max(bu.y + ku * bu.w, 0.0);
	float u1 = min(bu.y + ku * bu.w + bu.z, glassCut(w, bu.x, bu.y, bu.z, bu.w));
	float ky = floor((y - by.x - by.y * 0.5) / by.z + 0.5);
	float y1 = min(by.x + ky * by.z + by.y, faceTop - ${glsl(TOP_MARGIN)});
	return y1 <= faceTop + min(slope * u0, slope * u1) + 1e-3 ? 1.0 : 0.0;
}`;
/** A facade's two bands as underSlant's GLSL takes them: assigns `paneU` and `paneY`. */
export function paneBands(facade: (typeof GLAZED)[number]): string {
	const g = GLAZING[facade];
	const [lead, us, uw] = endShape(g.across);
	const [, ys, yw] = endShape(g.up);
	const v = (...n: number[]) => n.map(glsl).join(', ');
	return `paneU = vec4(${v(lead, us, uw, g.across.period)}); paneY = vec3(${v(ys, yw, g.up.period)});`;
}

const pulseOf = (x: string, w: string, band: Band) => {
	const p = `pulse(${x}, ${glsl(band.a)}, ${glsl(band.b)}, ${glsl(band.period)}, ${w})`;
	return band.gap ? `(1.0 - ${p})` : p;
};
/** The face's glass stopped short of its far end (#933), `grow` metres on: GLSL. */
const endOf = (band: Band, grow = 0) => {
	const [lead, start, width] = endShape(band);
	return `glassEnd(uv.x, fw.x, vFace.x, ${glsl(lead)}, ${glsl(start)}, ${glsl(width)}, ${glsl(band.period)}, ${glsl(grow)})`;
};
function expression(g: Glazing): string {
	const across = `${pulseOf('uv.x', 'fw.x', g.across)} * ${endOf(g.across)}`;
	const up = pulseOf('y', 'fy', g.up);
	return g.upFirst ? `${up} * ${across}` : `${across} * ${up}`;
}

/** The shader's glass for a facade, before the gate: GLSL, from the table. */
export function glassExpression(facade: (typeof GLAZED)[number]): string {
	return expression(GLAZING[facade]);
}

/**
 * A band with its glass grown by `by` metres at each edge (#419): a gap band's
 * solid part shrinks, vanishing once it is narrower than twice `by` (a ribbon's
 * thin mullions), a pane band widens. Never past a whole period.
 */
export function grownBand(band: Band, by: number): Band | 'all' {
	if (band.gap) {
		const a = band.a + by,
			b = band.b - by;
		return b - a > 1e-6 ? { ...band, a, b } : 'all';
	}
	const a = band.a - by,
		b = band.b + by;
	return b - a >= band.period ? 'all' : { ...band, a, b };
}

/**
 * The window frames (#419): each pane's glass grown by `by` metres all round,
 * GLSL. The shader takes the glass away from it, leaving a ring round every
 * pane, the stills' thick window surround.
 */
export function frameExpression(facade: (typeof GLAZED)[number], by: number): string {
	const g = GLAZING[facade];
	const side = (x: string, w: string, band: Band) => {
		const grown = grownBand(band, by);
		return grown === 'all' ? '1.0' : pulseOf(x, w, grown);
	};
	const across = `${side('uv.x', 'fw.x', g.across)} * ${endOf(g.across, by)}`;
	const up = side('y', 'fy', g.up);
	return g.upFirst ? `${up} * ${across}` : `${across} * ${up}`;
}
/**
 * No glass on the street storey (but a house's, #2892, patterns 31 and 32) nor in the face's last stretch, nor a pane a
 * slanted top cuts (#2246): GLSL. The shader sets `faceTop` (the face's top at
 * u 0), `slope` and the facade's `paneU`/`paneY` (paneBands) before it.
 */
export function glassGate(): string {
	return `step(pattern > 30.5 && !shops ? 0.0 : ${glsl(FIRST_GLASS)}, y) * (1.0 - step(faceTop - ${glsl(TOP_MARGIN)}, y)) * underSlant(uv.x, y, vFace.x, faceTop, slope, paneU, paneY)`;
}
/** Where a double-height lobby's tall panes take over from the facade's own windows (#633): GLSL. */
export function lobbyGate(): string {
	return `y < ${glsl(LOBBY_TOP)}`;
}
/** A double-height lobby's tall panes for a facade (#633): GLSL. */
export function lobbyExpression(facade: Facade): string {
	return expression(LOBBY_GLAZING(facade));
}
/** Those panes grown by `by` metres all round: their frames, GLSL. */
export function lobbyFrameExpression(facade: Facade, by: number): string {
	const g = LOBBY_GLAZING(facade);
	const side = (x: string, w: string, band: Band) => {
		const grown = grownBand(band, by);
		return grown === 'all' ? '1.0' : pulseOf(x, w, grown);
	};
	return `${side('uv.x', 'fw.x', g.across)} * ${endOf(g.across, by)} * ${side('y', 'fy', g.up)}`;
}
/** Where the shopfronts may be: GLSL. */
export function shopGate(): string {
	return `y < ${glsl(SHOP_TOP)}`;
}
/** The shopfront panes: GLSL. */
export function shopExpression(): string {
	return expression(SHOP);
}
/** The shopfront panes grown by `by` metres all round (#419): their frames, GLSL. */
export function shopFrameExpression(by: number): string {
	const across = grownBand(SHOP.across, by);
	const up = grownBand(SHOP.up, by);
	const side = (x: string, w: string, b: Band | 'all') => (b === 'all' ? '1.0' : pulseOf(x, w, b));
	return `${side('uv.x', 'fw.x', across)} * ${endOf(SHOP.across, by)} * ${side('y', 'fy', up)}`;
}

const mod = (x: number, p: number) => x - p * Math.floor(x / p);
const inBand = (x: number, band: Band) => {
	const m = mod(x, band.period);
	const pulse = m >= band.a && m < band.b;
	return band.gap ? !pulse : pulse;
};

/**
 * Is the facade glass at (u, y)? `faceTop`: the world height of the face's top
 * edge. `lobby`: the face is a double-height lobby's (#633). `uEnd`: the
 * face's u at its far corner (#933, Facet uEnd), null on a round wall.
 */
export function facadeGlass(
	facade: Facade,
	shops: boolean,
	u: number,
	y: number,
	faceTop: number,
	lobby = false,
	uEnd: number | null = null
): boolean {
	const across = (band: Band) => inBand(u, band) && u < glassEnd(band, uEnd);
	if (shops && y < SHOP_TOP && across(SHOP.across) && inBand(y, SHOP.up)) return true;
	if (lobby && !shops && y < LOBBY_TOP)
		return y < faceTop - TOP_MARGIN && across(lobbyAcross(facade)) && inBand(y, LOBBY_UP);
	if (facade === 'plain') return false;
	if (y < firstGlass(facade, shops) || y >= faceTop - TOP_MARGIN) return false;
	const g = GLAZING[facade];
	// A part made by hand with no facade of the city's (a test's cover block): no glass.
	if (!g) return false;
	return across(g.across) && inBand(y, g.up);
}

export interface GlassRect {
	readonly u0: number;
	readonly u1: number;
	readonly y0: number;
	readonly y1: number;
}

/** The pieces of each band's glass that fall within [from, to]. */
function spans(gappy: Band, from: number, to: number): [number, number][] {
	// A gap band's glass runs from the gap's end to the next one's start.
	const band = gappy.gap ? { period: gappy.period, a: gappy.b, b: gappy.period + gappy.a } : gappy;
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
 * `y0` to `y1` (a storey, floor to ceiling). Left to right, then up. `lobby`:
 * the face is a double-height lobby's (#633), its two storeys one tall pane a bay.
 * `uEnd`: the face's u at its far corner (#933, Facet uEnd), null on a round wall.
 */
export function windowRects(
	facade: Facade,
	shops: boolean,
	u0: number,
	u1: number,
	y0: number,
	y1: number,
	faceTop: number,
	lobby = false,
	uEnd: number | null = null
): GlassRect[] {
	const out: GlassRect[] = [];
	const grid = (g: Glazing, lo: number, hi: number) => {
		if (hi <= lo) return;
		const end = Math.min(u1, glassEnd(g.across, uEnd));
		for (const [ya, yb] of spans(g.up, lo, hi))
			for (const [ua, ub] of spans(g.across, u0, end)) out.push({ u0: ua, u1: ub, y0: ya, y1: yb });
	};
	if (shops) grid(SHOP, y0, Math.min(y1, SHOP_TOP));
	const tall = lobby && !shops;
	if (tall) grid(LOBBY_GLAZING(facade), y0, Math.min(y1, LOBBY_TOP, faceTop - TOP_MARGIN));
	if (facade !== 'plain')
		grid(
			GLAZING[facade],
			Math.max(y0, tall ? LOBBY_TOP : firstGlass(facade, shops)),
			Math.min(y1, faceTop - TOP_MARGIN)
		);
	return out;
}

/**
 * Which pane of a facade (u, y) is in or nearest: its place across and up the
 * facade's grid, as underSlant counts them, and the grid's period along u.
 */
export function paneCell(
	facade: Exclude<Facade, 'plain'>,
	u: number,
	y: number
): { across: number; up: number; period: number } {
	const g = GLAZING[facade];
	const at = (v: number, band: Band) => {
		const [, start, width] = endShape(band);
		return Math.floor((v - start - width / 2) / band.period + 0.5);
	};
	return { across: at(u, g.across), up: at(y, g.up), period: g.across.period };
}

/** The shopfront bays' period along the wall: shop units and their doors line up with it. */
export const SHOP_BAY = SHOP.across.period;
