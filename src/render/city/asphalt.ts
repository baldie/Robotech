// The road's asphalt (#331): a small tiling texture made in code at load, so
// it costs no download. Every road face (pattern P.road: the street plate, the
// elevated highway's deck, the ramps and the road bridges) samples it from
// its world x/z, so they all read as the one road.
//
// Two layers in one 256-pixel square, read at two scales that never line up:
// red, the fine grain (aggregate, chips and specks) every FINE metres; green,
// the wear (a soft mottle, patches outlined in a thin seam like the cels'
// ink, a joint across the lane, a couple of hairline cracks) every COARSE
// metres. Both centre on 0.5, the flat grey the road had; the shader turns
// them into a few percent either side of it, so the lane paint stays the
// loudest thing on the road. Mipmapped and anisotropic: at a fighter's height
// it settles to the flat grey, no shimmer, no moire.
import { seeded } from '../../core/breach/random';

/** Texels a side: a power of two, so it mipmaps on WebGL1 too. */
export const ASPHALT_SIZE = 256;
/** Metres a side the fine grain repeats over. */
export const ASPHALT_FINE = 6;
/** Metres a side the wear repeats over: not a multiple of FINE, so the two never line up. */
export const ASPHALT_COARSE = 29;

/** Tileable value noise: `cells` cells a side, smoothly interpolated, wrapping at the edges. */
function noise(rnd: () => number, size: number, cells: number): Float32Array {
	const grid = Float32Array.from({ length: cells * cells }, () => rnd());
	const out = new Float32Array(size * size);
	const at = (i: number, k: number) => grid[((k + cells) % cells) * cells + ((i + cells) % cells)]!;
	const ease = (t: number) => t * t * (3 - 2 * t);
	for (let y = 0; y < size; y++)
		for (let x = 0; x < size; x++) {
			const gx = (x / size) * cells,
				gy = (y / size) * cells;
			const i = Math.floor(gx),
				k = Math.floor(gy);
			const fx = ease(gx - i),
				fy = ease(gy - k);
			const top = at(i, k) + (at(i + 1, k) - at(i, k)) * fx;
			const bottom = at(i, k + 1) + (at(i + 1, k + 1) - at(i, k + 1)) * fx;
			out[y * size + x] = top + (bottom - top) * fy;
		}
	return out;
}

/**
 * The texture's texels, RGBA, row by row. Red the fine grain, green the wear,
 * blue unused, alpha opaque. Seeded: the same road every visit.
 */
export function asphaltTexels(size = ASPHALT_SIZE): Uint8Array {
	const rnd = seeded(331);
	const n = size * size;
	const wrap = (v: number) => ((v % size) + size) % size;

	// Fine: aggregate mottle at three scales, then chips (light) and specks (dark).
	const fine = new Float32Array(n);
	for (const [cells, weight] of [
		[8, 0.5],
		[32, 0.3],
		[128, 0.2]
	] as const) {
		const layer = noise(rnd, size, cells);
		for (let i = 0; i < n; i++) fine[i]! += (layer[i]! - 0.5) * weight;
	}
	for (let k = 0; k < n * 0.012; k++) {
		const i = Math.floor(rnd() * n);
		fine[i] = rnd() < 0.6 ? 0.35 : -0.35;
	}

	// Coarse: a soft mottle where the tyres have worn it...
	const wear = new Float32Array(n);
	const mottle = noise(rnd, size, 4);
	const blotch = noise(rnd, size, 12);
	for (let i = 0; i < n; i++) wear[i] = (mottle[i]! - 0.5) * 0.12 + (blotch[i]! - 0.5) * 0.06;
	const line = (x: number, y: number, depth: number) => {
		const i = wrap(Math.round(y)) * size + wrap(Math.round(x));
		wear[i] = Math.min(wear[i]!, -depth);
	};
	// ...patches, a shade darker or lighter, their edges a thin dark seam...
	const patches = 4;
	for (let p = 0; p < patches; p++) {
		const w = Math.round(size * (0.07 + rnd() * 0.13));
		const h = Math.round(size * (0.05 + rnd() * 0.1));
		const x0 = Math.floor(rnd() * size),
			y0 = Math.floor(rnd() * size);
		const tone = rnd() < 0.7 ? -0.07 : 0.05;
		for (let y = 0; y < h; y++)
			for (let x = 0; x < w; x++) {
				const i = wrap(y0 + y) * size + wrap(x0 + x);
				wear[i] = tone + (wear[i]! - tone) * 0.3;
			}
		for (let x = 0; x <= w; x++) {
			line(x0 + x, y0, 0.3);
			line(x0 + x, y0 + h, 0.3);
		}
		for (let y = 0; y <= h; y++) {
			line(x0, y0 + y, 0.3);
			line(x0 + w, y0 + y, 0.3);
		}
	}
	// ...a joint straight across, and a couple of hairline cracks wandering off.
	const joint = Math.floor(rnd() * size);
	for (let x = 0; x < size; x++) line(x, joint, 0.24);
	for (let c = 0; c < 2; c++) {
		let x = rnd() * size,
			y = rnd() * size,
			a = rnd() * Math.PI * 2;
		const steps = Math.round(size * (0.15 + rnd() * 0.2));
		for (let s = 0; s < steps; s++) {
			line(x, y, 0.2);
			a += (rnd() - 0.5) * 0.8;
			x += Math.cos(a);
			y += Math.sin(a);
		}
	}

	const out = new Uint8Array(n * 4);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round((0.5 + v) * 255)));
	for (let i = 0; i < n; i++) {
		out[i * 4] = byte(fine[i]!);
		out[i * 4 + 1] = byte(wear[i]!);
		out[i * 4 + 2] = 128;
		out[i * 4 + 3] = 255;
	}
	return out;
}
