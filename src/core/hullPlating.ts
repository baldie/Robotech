import { seeded } from './breach/random';
import { cuts, DECK_DETAIL, paintDeckDetail } from './deckDetail';

/**
 * The SDF-1's outer hull up close (#907). David, 2026-12-11, flying the
 * Veritech along the hull in space: "we need something other than a 'brick'
 * texture for the SDF1, something more futuristic". The brick was the deck
 * detail of #636 (core/deckDetail.ts): rows of 8 m plates, staggered, over
 * the whole carriers' map, sides and belly too. These are its replacements:
 * the same detail map (Babylon's DetailMapConfiguration, one texture made at
 * boot, no per-frame work), painted as warship armour instead.
 *
 * A tile spans 128 m of hull. Long strakes run down the ship (along u, the
 * runway's way) in bands 6 to 20 m wide; each band is cut into plates 14 to
 * 48 m long from its own random start, so no cross seam lines up from band to
 * band; each plate is split again, kd-tree fashion, into panels down to 3 m.
 * Panels sit at slightly different heights, so their seams catch the light as
 * bevels (the normal comes from that height field). Then, at several scales:
 * recessed hatches with an inset outline, vent grilles of slots, rows of
 * fasteners, small raised greebles; and a little wear: grime streaks and
 * blotches, a fine grain. Every channel averages neutral, so the plating
 * fades into the paint with distance and the repeat does not show from afar.
 *
 * Engine-free: the pixels are made here, render/deckDetail.ts hands them on.
 */

/** One way of painting the hull's detail. */
export interface PlatingLook {
	/** Metres of hull (world, at SDF1_SCALE) one tile spans. */
	readonly tileMetres: number;
	/** The tile's pixels a side, a power of two. */
	readonly size: number;
	/** Strakes across the hull, metres. */
	readonly bandMetres: readonly [number, number];
	/** A plate's length down the hull, metres. */
	readonly plateMetres: readonly [number, number];
	/** Chance a plate runs on over the strake above it (its seam with it left out): fewer rows. */
	readonly merge: number;
	/** The smallest panel a plate is split into, metres; 0 splits nothing. */
	readonly panelMetres: number;
	/** Chance a split cuts a panel's long way across (else lengthwise, into thinner strips). */
	readonly crossSplit: number;
	/** How far a panel's tone strays from neutral. */
	readonly panelTone: number;
	/** How much darker a seam is (a strake's or a plate's seam is wider). */
	readonly seamTone: number;
	/** Chance a panel (big enough) carries each feature. */
	readonly hatch: number;
	readonly vent: number;
	readonly bolts: number;
	readonly greeble: number;
	/** Grime: blotches and streaks down the hull, in tone. */
	readonly wear: number;
	/** The fine grain either side of neutral. */
	readonly grain: number;
	/** Height to normal: how steep a bevel reads. */
	readonly relief: number;
	/** Babylon's blend levels (DetailMapConfiguration). */
	readonly diffuseBlend: number;
	readonly roughnessBlend: number;
	readonly bumpLevel: number;
	readonly seed: number;
}

/** The best guess (#907): armour plates with hatches, vents and greebles. Not yet seen by David. */
export const ARMOUR_PLATES: PlatingLook = {
	tileMetres: 128,
	size: 1024,
	bandMetres: [5, 26],
	plateMetres: [24, 80],
	merge: 0.35,
	panelMetres: 3.5,
	crossSplit: 0.85,
	panelTone: 0.014,
	seamTone: 0.13,
	hatch: 0.22,
	vent: 0.14,
	bolts: 0.2,
	greeble: 0.25,
	wear: 0.05,
	grain: 0.022,
	relief: 0.9,
	diffuseBlend: 1,
	roughnessBlend: 0.8,
	bumpLevel: 0.8,
	seed: 907
};

/** The calm alternative: the same strakes and plates as panel lines only, the anime's clean hull. */
export const PANEL_LINES: PlatingLook = {
	...ARMOUR_PLATES,
	bandMetres: [8, 30],
	plateMetres: [64, 128],
	merge: 0.5,
	panelMetres: 5,
	crossSplit: 0.3,
	panelTone: 0.008,
	seamTone: 0.12,
	hatch: 0.12,
	vent: 0,
	bolts: 0,
	greeble: 0,
	wear: 0.025,
	grain: 0.015,
	relief: 0.7,
	seed: 9071
};

/** The hull's detail, `?hulltex=` (#907): plates is the standard, tiles the #636 deck detail. */
export type HullTex = 'plates' | 'lines' | 'tiles';

export function pickHullTex(search: string): HullTex {
	const said = new URLSearchParams(search).get('hulltex')?.trim().toLowerCase();
	return said === 'lines' || said === 'tiles' ? said : 'plates';
}

/** What render/deckDetail.ts lays on the carriers' map. */
export interface HullDetail {
	readonly pixels: Uint8Array;
	readonly size: number;
	readonly tileMetres: number;
	readonly diffuseBlend: number;
	readonly roughnessBlend: number;
	readonly bumpLevel: number;
}

/**
 * The detail for `tex`. On a low-power device the tile has half the pixels
 * (4 px a metre), so the texture costs what the #636 deck detail did.
 */
export function hullDetail(tex: HullTex, lowPower = false): HullDetail {
	if (tex === 'tiles') return { ...DECK_DETAIL, pixels: paintDeckDetail() };
	const base = tex === 'lines' ? PANEL_LINES : ARMOUR_PLATES;
	const look = lowPower ? { ...base, size: base.size / 2 } : base;
	return { ...look, pixels: paintHullPlating(look) };
}

/** Periodic value noise on a `cellsX` x `cellsY` lattice over a size x size tile, in -1..1. */
function noise(size: number, cellsX: number, cellsY: number, rnd: () => number): Float32Array {
	const lattice = Float32Array.from({ length: cellsX * cellsY }, () => rnd() * 2 - 1);
	const out = new Float32Array(size * size);
	const sx = size / cellsX,
		sy = size / cellsY;
	for (let y = 0; y < size; y++) {
		const gy = y / sy,
			y0 = Math.floor(gy),
			fy = gy - y0,
			ty = fy * fy * (3 - 2 * fy);
		const r0 = (y0 % cellsY) * cellsX,
			r1 = ((y0 + 1) % cellsY) * cellsX;
		for (let x = 0; x < size; x++) {
			const gx = x / sx,
				x0 = Math.floor(gx),
				fx = gx - x0,
				tx = fx * fx * (3 - 2 * fx);
			const c0 = x0 % cellsX,
				c1 = (x0 + 1) % cellsX;
			const top = lattice[r0 + c0]! + (lattice[r0 + c1]! - lattice[r0 + c0]!) * tx;
			const bottom = lattice[r1 + c0]! + (lattice[r1 + c1]! - lattice[r1 + c0]!) * tx;
			out[y * size + x] = top + (bottom - top) * ty;
		}
	}
	return out;
}

/** A rectangle in pixels; x may run past the tile's edge (it wraps). */
interface Rect {
	x: number;
	y: number;
	w: number;
	h: number;
}

/** Splits `r` kd-tree fashion into panels no smaller than `min` px a side. */
function split(r: Rect, min: number, cross: number, rnd: () => number, out: Rect[]): void {
	const long = Math.max(r.w, r.h);
	const chance = Math.min(0.95, (long - 2 * min) / (6 * min));
	if (min <= 0 || long < 2 * min || rnd() > chance) {
		out.push(r);
		return;
	}
	const alongX = r.w >= r.h ? rnd() < cross : rnd() < 1 - cross;
	const span = alongX ? r.w : r.h;
	if (span < 2 * min) {
		out.push(r);
		return;
	}
	const at = Math.round(min + rnd() * (span - 2 * min));
	if (alongX) {
		split({ ...r, w: at }, min, cross, rnd, out);
		split({ ...r, x: r.x + at, w: r.w - at }, min, cross, rnd, out);
	} else {
		split({ ...r, h: at }, min, cross, rnd, out);
		split({ ...r, y: r.y + at, h: r.h - at }, min, cross, rnd, out);
	}
}

/**
 * The plating's RGBA pixels, Babylon's detail layout: red the albedo detail,
 * green and alpha the normal's y and x, blue the roughness detail, 128 neutral
 * in each. It wraps seamlessly both ways.
 */
export function paintHullPlating(look: PlatingLook = ARMOUR_PLATES): Uint8Array {
	const { size } = look;
	const n = size * size;
	const ppm = size / look.tileMetres;
	const px = (metres: number) => Math.max(1, Math.round(metres * ppm));
	const rnd = seeded(look.seed);
	const tone = new Float32Array(n);
	const rough = new Float32Array(n);
	const height = new Float32Array(n);
	const at = (x: number, y: number) =>
		(((y % size) + size) % size) * size + (((x % size) + size) % size);
	/** Runs `paint` over every pixel of `r`, wrapping. */
	const each = (r: Rect, paint: (i: number, x: number, y: number) => void) => {
		for (let y = r.y; y < r.y + r.h; y++) {
			for (let x = r.x; x < r.x + r.w; x++) paint(at(x, y), x - r.x, y - r.y);
		}
	};
	/** Whether (x, y) of `r` lies inside it with its corners cut at 45° by `c` px; how far in. */
	const inset = (r: Rect, c: number, x: number, y: number) => {
		const ex = Math.min(x, r.w - 1 - x),
			ey = Math.min(y, r.h - 1 - y);
		return Math.min(ex, ey, ex + ey - c);
	};
	/** A groove along the inside of `r`'s edges, `width` px, its corners cut by `c` px. */
	const outline = (r: Rect, width: number, dark: number, depth: number, c = 0) =>
		each(r, (i, x, y) => {
			const d = inset(r, c, x, y);
			if (d >= 0 && d < width) {
				tone[i] = Math.min(tone[i]!, -dark);
				rough[i] = 0.2;
				height[i] = Math.min(height[i]!, -depth);
			}
		});

	// Strakes down the hull: bands across v, closing the tile exactly.
	const bandCuts = cuts(size, px(look.bandMetres[0]), px(look.bandMetres[1]), rnd);
	const panels: Rect[] = [];
	const plates: (Rect & { merged: boolean })[] = [];
	/** Each panel's plate. */
	const owner: number[] = [];
	for (let b = 0; b < bandCuts.length; b++) {
		const top = bandCuts[b]!;
		const bottom = b + 1 < bandCuts.length ? bandCuts[b + 1]! : bandCuts[0]! + size;
		// Plates along the band, each band from its own start (wrapping), then panels.
		const seams = cuts(size, px(look.plateMetres[0]), px(look.plateMetres[1]), rnd);
		for (let s = 0; s < seams.length; s++) {
			const left = seams[s]!;
			const right = s + 1 < seams.length ? seams[s + 1]! : seams[0]! + size;
			const plate = { x: left, y: top, w: right - left, h: bottom - top };
			plates.push({ ...plate, merged: rnd() < look.merge });
			split(plate, look.panelMetres > 0 ? px(look.panelMetres) : 0, look.crossSplit, rnd, panels);
			while (owner.length < panels.length) owner.push(plates.length - 1);
		}
	}
	// Each panel: its own tone, roughness and a slight height, so seams read as bevels.
	for (const p of panels) {
		const t = (rnd() * 2 - 1) * look.panelTone;
		const r = (rnd() * 2 - 1) * 0.07;
		const h = (rnd() * 2 - 1) * 0.15;
		each(p, (i) => {
			tone[i] = t;
			rough[i] = r;
			height[i] = h;
		});
	}
	// Features, at several scales, on panels big enough to hold them.
	for (const p of panels) {
		const w = p.w / ppm,
			h = p.h / ppm;
		const small = Math.min(w, h);
		if (small >= 3 && rnd() < look.hatch) {
			// A recessed hatch: an inset outline, the door a touch lower and darker.
			const m = px(0.5 + rnd() * Math.min(1.5, small * 0.15));
			const hw = Math.max(px(1.5), Math.round((p.w - 2 * m) * (0.4 + rnd() * 0.6)));
			const hh = Math.max(px(1.5), Math.round((p.h - 2 * m) * (0.4 + rnd() * 0.6)));
			const hatch = {
				x: p.x + m + Math.floor(rnd() * Math.max(1, p.w - 2 * m - hw)),
				y: p.y + m + Math.floor(rnd() * Math.max(1, p.h - 2 * m - hh)),
				w: Math.min(hw, p.w - 2 * m),
				h: Math.min(hh, p.h - 2 * m)
			};
			if (hatch.w > 4 && hatch.h > 4) {
				// Most hatches have their corners cut, as the reference panels do.
				const c = rnd() < 0.6 ? Math.round(Math.min(hatch.w, hatch.h) * (0.12 + rnd() * 0.2)) : 0;
				each(hatch, (i, x, y) => {
					if (inset(hatch, c, x, y) < 0) return;
					tone[i]! -= 0.02;
					height[i]! -= 0.3;
				});
				outline(hatch, 1, look.seamTone * 0.8, 0.9, c);
				// A latch: a small dark notch at one end.
				const latch = { x: hatch.x + 2, y: hatch.y + Math.floor(hatch.h / 2) - 1, w: 2, h: 3 };
				each(latch, (i) => {
					tone[i] = -look.seamTone;
					height[i] = -1;
				});
			}
		}
		if (small >= 2.5 && rnd() < look.vent) {
			// A vent grille: parallel slots across the panel's short way, in a framed box.
			const box = {
				x: p.x + px(0.6),
				y: p.y + px(0.6),
				w: Math.min(p.w - px(1.2), px(2 + rnd() * 6)),
				h: Math.min(p.h - px(1.2), px(1.5 + rnd() * 3))
			};
			if (box.w > 6 && box.h > 6) {
				outline(box, 1, look.seamTone * 0.6, 0.6);
				const pitch = Math.max(3, px(0.5));
				const along = box.w >= box.h;
				each({ x: box.x + 2, y: box.y + 2, w: box.w - 4, h: box.h - 4 }, (i, x, y) => {
					if ((along ? x : y) % pitch < Math.max(1, pitch >> 1)) {
						tone[i] = -look.seamTone * 1.1;
						rough[i] = 0.25;
						height[i] = -1.2;
					}
				});
			}
		}
		if (small >= 2 && rnd() < look.bolts) {
			// Fasteners along the long edges, about a metre apart.
			const step = px(0.8 + rnd() * 0.6);
			const inset = Math.max(2, px(0.35));
			const alongX = p.w >= p.h;
			const length = alongX ? p.w : p.h;
			for (let k = step >> 1; k < length - 1; k += step) {
				for (const side of [inset, (alongX ? p.h : p.w) - inset - 1]) {
					const i = alongX ? at(p.x + k, p.y + side) : at(p.x + side, p.y + k);
					tone[i]! -= look.seamTone * 0.5;
					height[i]! += 0.6;
				}
			}
		}
		if (small >= 2 && rnd() < look.greeble) {
			// A few small raised blocks, 0.4 to 2 m.
			const count = 1 + Math.floor(rnd() * 4);
			for (let k = 0; k < count; k++) {
				const gw = px(0.4 + rnd() * Math.min(2, w * 0.4));
				const gh = px(0.4 + rnd() * Math.min(1.5, h * 0.4));
				const g = {
					x: p.x + 2 + Math.floor(rnd() * Math.max(1, p.w - gw - 4)),
					y: p.y + 2 + Math.floor(rnd() * Math.max(1, p.h - gh - 4)),
					w: gw,
					h: gh
				};
				const lift = 0.4 + rnd() * 0.5;
				const shade = (rnd() * 2 - 1) * 0.03;
				each(g, (i) => {
					height[i]! += lift;
					tone[i]! += shade;
					rough[i]! -= 0.05;
				});
			}
		}
	}
	// Seams, each rect drawing its left and top edge (its neighbours draw the rest):
	// a panel's a pixel wide, a plate's and a strake's two and darker. A merged
	// plate has no top seam, so it runs on over the strake above: no even rows.
	const groove = (r: Rect, dark: number, depth: number) =>
		each(r, (i) => {
			tone[i] = Math.min(tone[i]!, -dark);
			rough[i] = 0.25;
			height[i] = Math.min(height[i]!, -depth);
		});
	panels.forEach((p, k) => {
		const plate = plates[owner[k]!]!;
		const dark = look.seamTone * 0.75;
		groove({ x: p.x, y: p.y, w: 1, h: p.h }, dark, 1);
		if (!(plate.merged && p.y === plate.y)) groove({ x: p.x, y: p.y, w: p.w, h: 1 }, dark, 1);
	});
	for (const p of plates) {
		groove({ x: p.x, y: p.y, w: 2, h: p.h }, look.seamTone, 1.5);
		if (!p.merged) groove({ x: p.x, y: p.y, w: p.w, h: 2 }, look.seamTone, 1.5);
	}
	// Wear: broad blotches, and grime streaked down the hull (across the strakes).
	const blotch = noise(size, 6, 6, rnd);
	const mottle = noise(size, 24, 24, rnd);
	const streakX = noise(size, size / 4, 4, rnd);
	const streakY = noise(size, 4, 16, rnd);
	const coarse = noise(size, size / 8, size / 8, rnd);
	const fine = noise(size, size / 2, size / 2, rnd);
	for (let i = 0; i < n; i++) {
		const streak = Math.max(0, streakX[i]!) * (0.5 + 0.5 * streakY[i]!);
		const wear = look.wear * (0.45 * blotch[i]! + 0.3 * mottle[i]! - 0.6 * streak);
		const grain = look.grain * (0.45 * coarse[i]! + 0.35 * fine[i]! + 0.2 * (rnd() * 2 - 1));
		tone[i]! += wear + grain;
		rough[i]! += -wear * 1.5 + grain * 2;
	}
	// The normal from the height field, wrapping: a bevel on every step.
	const nx = new Float32Array(n);
	const ny = new Float32Array(n);
	for (let y = 0; y < size; y++) {
		for (let x = 0; x < size; x++) {
			const i = y * size + x;
			nx[i] = -(height[at(x + 1, y)]! - height[at(x - 1, y)]!) * 0.5 * look.relief;
			ny[i] = -(height[at(x, y + 1)]! - height[at(x, y - 1)]!) * 0.5 * look.relief;
		}
	}
	const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length;
	const toneMean = mean(tone),
		roughMean = mean(rough),
		nxMean = mean(nx),
		nyMean = mean(ny);
	const out = new Uint8Array(n * 4);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round(127.5 + v * 255)));
	const clampN = (v: number) => Math.max(-0.48, Math.min(0.48, v));
	for (let i = 0; i < n; i++) {
		out[i * 4] = byte(tone[i]! - toneMean);
		out[i * 4 + 1] = byte(clampN(ny[i]! - nyMean) * 0.5);
		out[i * 4 + 2] = byte(rough[i]! - roughMean);
		out[i * 4 + 3] = byte(clampN(nx[i]! - nxMean) * 0.5);
	}
	return out;
}
