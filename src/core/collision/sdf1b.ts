import { add, cross, dot, length, scale, sub, type Vec3 } from '../math';
import { shipLength, shipPoint } from '../sdf1';
import { boxFaces, type Cut } from './cuts';
import { decodeHull, NOTCH, type Span6 } from './hullCode';
import { box, type Box } from './proxy';
import { span } from './sdf1';
import { SDF1B_HULL } from './sdf1bHull';

/**
 * One box per part of the new SDF-1 (#282, the CGTrader model posed by #281),
 * in the same frame as `sdf1Proxies`: canon metres with the ship's root at
 * (-350, 0, 0), scaled by SDF1_SCALE through `span`.
 *
 * Measured by the bake, not by hand: one box per part of the posed model at
 * least 25 m on its longest side, rounded outward to 0.1 m, with any box
 * inside another dropped (tools/assets/sealedPose.ts partSpans). The list is
 * public/assets/sealed/sealed.json's `pose.proxies`, copied here so the run
 * has it at boot; tools/assets/sealed.test.ts fails when the two differ.
 *
 * Coarse: a part's box takes in all the air round a slanted or hollow part, so
 * the run no longer collides with these but with the hull below (#2878).
 */
export const SDF1B_SPANS: readonly (readonly [number, number, number, number, number, number])[] = [
	[-308.1, -289.2, -77, -17.3, -69.1, -43.3],
	[-407.4, -398.6, -34.1, -11.8, -243.7, -206.6],
	[-407.4, -398.6, -34.1, -11.8, 92, 129.1],
	[-415.1, -286, -118.2, -92.4, 135.5, 175.1],
	[-415.2, -399.4, -309.6, -269.6, -162.9, -133.2],
	[-415.2, -399.4, -309.7, -269.7, 18.9, 48.6],
	[-418.8, -289.7, -106.2, -80.5, -295.6, -255.9],
	[-423.2, -360.7, -736, -699.2, -262, -197.4],
	[-423.2, -360.7, -736.1, -699.3, 82.4, 147],
	[-423.2, -360.7, -742.1, -705.2, -193.2, -128.6],
	[-423.2, -360.7, -742.1, -705.3, 13.6, 78.3],
	[-427, -47, -180.3, -117.9, 104.6, 235.3],
	[-430.7, -50.6, -168.4, -106, -355.8, -225.1],
	[-439.3, -427, 1.4, 62.8, -319.9, -250.6],
	[-439.6, -427.3, 2, 73.4, 134.6, 193.5],
	[-447.7, -343.4, -182.9, -114.1, 71.9, 120.6],
	[-447.8, -343.5, -182.2, -113.5, 220, 268.5],
	[-451.4, -347.1, -170.9, -102.1, -241.1, -192.3],
	[-451.5, -347.2, -170.3, -101.6, -388.9, -340.4],
	[-458.9, -407, 49.3, 86.1, -81.4, -28.1],
	[-470.7, -422.6, -255.5, -99.8, -140.6, -88.3],
	[-470.7, -422.6, -256.4, -100.7, -24.8, 27.6],
	[-473.5, -421.9, -161.3, -119, 140.7, 188.5],
	[-476.2, -424.6, -157.1, -114.8, -307.6, -259.8],
	[-478.6, -303.6, -313.1, 37.6, -93.5, -19.6],
	[-481.2, -453.9, -118.7, -76.4, 108.8, 151],
	[-481.2, -453.9, -139.7, -99.1, 131.4, 172],
	[-481.7, -454.4, -118.9, -76.7, -265.2, -223],
	[-481.7, -454.5, -140, -99.4, -286.3, -245.7],
	[-483.9, -449.7, -29, 42.3, -131, -119],
	[-483.9, -449.7, -29, 42.3, 5.6, 17.6],
	[-492.3, -443.4, -66.5, -18.3, -177.9, -171.1],
	[-496.1, -437.2, -132.6, -81.4, 112.7, 163.8],
	[-496.6, -437.7, -132.9, -81.7, -278.1, -227],
	[-497.1, -383.9, -127.3, 8.8, -19.1, 62.5],
	[-497.1, -383.9, -127.3, 8.8, -176, -94.4],
	[-497.8, -438, -159.2, -107.2, 137.8, 189.7],
	[-499, -438.6, -157.3, -105.8, -308.9, -253.6],
	[-500.4, -437.9, -736, -699.2, -262, -197.4],
	[-500.4, -437.9, -736.1, -699.3, 82.4, 147],
	[-500.4, -437.9, -742.1, -705.2, -193.2, -128.6],
	[-500.4, -437.9, -742.1, -705.3, 13.6, 78.3],
	[-501.3, -440.9, -684.6, -607, -119.1, -91.5],
	[-501.3, -440.9, -684.7, -607, -22.8, 4.8],
	[-507.8, -474.2, 124.9, 161.2, 57.5, 69.2],
	[-507.8, -474.2, 125, 161.3, -188.7, -177],
	[-508.6, -496.3, 2, 73.4, 134.6, 193.5],
	[-509.4, -497.1, 1.4, 62.8, -319.9, -250.6],
	[-522.8, -318, -28.6, 49.4, -78.3, -32.1],
	[-528.4, -407.2, -109.6, 16.2, -264.1, -177.4],
	[-528.4, -407.2, -109.6, 16.2, 62, 148.6],
	[-532.8, -397.3, -302.5, -189.6, -188.7, -117],
	[-532.8, -397.3, -302.5, -189.6, 1.9, 73.6],
	[-537.1, -456.7, -111.4, 526.7, -18.8, 64.2],
	[-537.1, -456.7, -111.4, 526.7, -183.3, -100.4],
	[-537.3, -528.5, -34.1, -11.8, -243.7, -206.6],
	[-537.3, -528.5, -34.1, -11.8, 91.8, 128.9],
	[-578.6, -516.1, -736, -699.2, -262, -197.4],
	[-578.6, -516.1, -736.1, -699.3, 82.4, 147],
	[-578.6, -516.1, -742.1, -705.2, -193.2, -128.6],
	[-578.6, -516.1, -742.1, -705.3, 13.6, 78.3],
	[-590.4, -340.6, -733.4, -287.6, -7.3, 165.3],
	[-590.4, -340.6, -733.4, -287.6, -279.3, -106.6],
	[-591.6, -491, -663.7, -301.5, -218.3, -131.6],
	[-595.1, -487.4, -663.8, -302.5, 14.4, 101],
	[-602.7, -326.7, -748.1, -672.7, -290.9, -216.3],
	[-602.7, -328.4, -740.9, -672.7, 102.9, 176.8],
	[-602.7, -328.4, -751.1, -684.3, -17.8, 60.1],
	[-602.7, -328.4, -751.1, -684.4, -173.6, -95.7],
	[-614.4, -588.7, -646.7, -594.5, -198.2, -162.8],
	[-614.4, -588.7, -647.1, -594.9, 44.2, 79.7]
];

/** `box` less `hole`: up to six boxes around it, or the box itself when they do not meet. */
export function cutSpan(box: Span6, hole: Span6): Span6[] {
	const meets = [0, 1, 2].every(
		(a) => box[2 * a]! < hole[2 * a + 1]! && hole[2 * a]! < box[2 * a + 1]!
	);
	if (!meets) return [box];
	const out: Span6[] = [];
	const rest = [...box] as [number, number, number, number, number, number];
	for (const a of [0, 1, 2]) {
		const lo = rest[2 * a]!;
		const hi = rest[2 * a + 1]!;
		if (hole[2 * a]! > lo) {
			const piece = [...rest] as typeof rest;
			piece[2 * a + 1] = hole[2 * a]!;
			out.push(piece);
			rest[2 * a] = hole[2 * a]!;
		}
		if (hole[2 * a + 1]! < hi) {
			const piece = [...rest] as typeof rest;
			piece[2 * a] = hole[2 * a + 1]!;
			out.push(piece);
			rest[2 * a + 1] = hole[2 * a + 1]!;
		}
	}
	return out;
}

/**
 * The breach's window (#589), shut: the hull stands 2 m behind the portal plane
 * (z -227) there. A craft lying against it would be past the plane already, and
 * the breach opening on it would never see it cross. So while it is sealed a
 * pane 1.5 m out (7.5 m in the game) keeps every craft's middle in front.
 */
const PANE: Span6 = [-315.6, -284.4, -136.6, -115.4, -243, -227.5];

/** The part boxes with the notch cut: a coarse hull, generous everywhere. The wreckage (spaceWreck) is laid clear of it. */
export const sdf1bPartProxies: readonly Box[] = SDF1B_SPANS.flatMap((s) => cutSpan(s, NOTCH)).map(
	(s) => span(...s)
);

const unit = (v: Vec3) => scale(v, 1 / length(v));

/** Half a plate's thickness, metres in the game: too thin to feel, thick enough to have an inside. */
const PLATE = 0.5;
/** How far each plate reaches past its outline (m), so neighbours overlap and nothing falls through a seam. */
const LAP = 0.02;

/**
 * One plate of the hull as a thin solid: the box round it, cut to its two
 * faces and its outline.
 */
function plate(ring: readonly Vec3[]): Box {
	const lo = { ...ring[0]! };
	const hi = { ...ring[0]! };
	let n = { x: 0, y: 0, z: 0 };
	ring.forEach((p, i) => {
		for (const a of ['x', 'y', 'z'] as const) {
			lo[a] = Math.min(lo[a], p[a]);
			hi[a] = Math.max(hi[a], p[a]);
		}
		if (i > 1) n = add(n, cross(sub(ring[i - 1]!, ring[0]!), sub(p, ring[0]!)));
	});
	n = unit(n);
	const center = scale(add(lo, hi), 0.5);
	const half = {
		x: (hi.x - lo.x) / 2 + Math.abs(n.x) * PLATE + LAP,
		y: (hi.y - lo.y) / 2 + Math.abs(n.y) * PLATE + LAP,
		z: (hi.z - lo.z) / 2 + Math.abs(n.z) * PLATE + LAP
	};
	const cuts: Cut[] = [];
	// A face square to the axes is the box's own.
	const cut = (normal: Vec3, on: Vec3, out: number) => {
		if (Math.max(Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)) < 1 - 1e-9)
			cuts.push({ normal, offset: dot(normal, sub(on, center)) + out });
	};
	cut(n, ring[0]!, PLATE);
	cut(scale(n, -1), ring[0]!, PLATE);
	ring.forEach((p, i) => {
		const edge = sub(ring[(i + 1) % ring.length]!, p);
		if (dot(edge, edge) > 1e-6) cut(unit(cross(edge, n)), p, LAP);
	});
	return cuts.length ? { ...box(center, half), cuts } : box(center, half);
}

/**
 * The hull as it is drawn (#2878), every plate of it a thin solid, simplified
 * to within a few metres (tools/assets/hullFit.ts); one box a part (above)
 * filled the gaps between with solid air. Nothing is solid behind a plate, so
 * it is the sweep that keeps a craft from being pushed past one (#2930,
 * collision/proxy). tools/assets/hullFit.test.ts measures it against the model.
 */
function platesOf(): Box[] {
	const { points, plates } = decodeHull(SDF1B_HULL);
	const corners = points.map(([x, y, z]) => shipPoint({ x, y, z }));
	return plates.map((ring) => plate(ring.map((i) => corners[i]!)));
}

/** What is left of a plate outside the notch: itself, when they do not meet. */
function outsideNotch(b: Box): Box[] {
	const { center: c, half: h } = b;
	const whole: Span6 = [c.x - h.x, c.x + h.x, c.y - h.y, c.y + h.y, c.z - h.z, c.z + h.z];
	const pieces = cutSpan(whole, NOTCH.map(shipLength) as unknown as Span6);
	if (pieces[0] === whole) return [b];
	return pieces.flatMap(([x0, x1, y0, y1, z0, z1]) => {
		const piece = box(
			{ x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 },
			{ x: (x1 - x0) / 2, y: (y1 - y0) / 2, z: (z1 - z0) / 2 }
		);
		const left = {
			...piece,
			cuts: (b.cuts ?? []).map(({ normal, offset }) => ({
				normal,
				offset: offset - dot(normal, sub(piece.center, c))
			}))
		};
		return boxFaces(left).length ? [left] : [];
	});
}

let hull: { readonly sealed: readonly Box[]; readonly open: readonly Box[] } | null = null;

/**
 * The hull the run collides with: sealed (the breach closed, its pane in
 * front), and open, the notch cut from every plate it meets. Built on first
 * use, so a page that opens in the city never pays for it.
 */
export function hullProxies(): { readonly sealed: readonly Box[]; readonly open: readonly Box[] } {
	if (!hull) {
		const plates = platesOf();
		hull = { sealed: [...plates, span(...PANE)], open: plates.flatMap(outsideNotch) };
	}
	return hull;
}
