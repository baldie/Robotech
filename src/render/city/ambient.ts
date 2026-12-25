// City shading (#2303, for card #2298): ambient occlusion in the creases where
// the streets meet the walls. Standard since David's verdict on card #2298
// (baked): how much sky each patch of street sees, worked out once at load
// from the buildings' massing and kept in the contact field's spare blue
// channel (contact.ts), so the city's shader reads it with no new pass.
// Engine-free: ambient.test.ts checks it in node.
import type { CityLayout, Rect } from '../../core/city/layout';
import { builtOf, localeOf } from '../../core/world/locale';
import { contactGrid, gridOver, type Grid } from './contact';

/** Metres a cell of the sky bake spans: coarser than the contact field, read through it bilinearly. */
export const AO_TEXEL = 4;
/** The sky bake's cells over `ground`. */
export const aoGrid = (ground: Rect): Grid => gridOver(ground, AO_TEXEL);

/** How far out a cell looks for what hides its sky, in metres: a street and a half. */
const STEPS = [4, 8, 12, 16, 22, 30, 40, 52] as const;
const DIRECTIONS = 8;

/** The tallest massing over each cell, 0 for open ground. Row 0 at z0. */
export function heightsOf(
	layout: CityLayout,
	{ x0, z0, texel, width, height }: Grid
): Float32Array {
	const h = new Float32Array(width * height);
	for (const b of layout.buildings)
		for (const p of b.parts) {
			if (p.y1 <= 1) continue;
			const i0 = Math.max(0, Math.ceil((p.x0 - x0) / texel - 0.5));
			const i1 = Math.min(width - 1, Math.floor((p.x1 - x0) / texel - 0.5));
			const k0 = Math.max(0, Math.ceil((p.z0 - z0) / texel - 0.5));
			const k1 = Math.min(height - 1, Math.floor((p.z1 - z0) / texel - 0.5));
			const cx = (p.x0 + p.x1) / 2,
				cz = (p.z0 + p.z1) / 2;
			const rx = (p.x1 - p.x0) / 2,
				rz = (p.z1 - p.z0) / 2;
			for (let k = k0; k <= k1; k++)
				for (let i = i0; i <= i1; i++) {
					if (p.shape === 'cylinder') {
						const x = x0 + (i + 0.5) * texel,
							z = z0 + (k + 0.5) * texel;
						if (((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 > 1) continue;
					}
					const at = k * width + i;
					if (p.y1 > h[at]!) h[at] = p.y1;
				}
		}
	return h;
}

/**
 * How much sky each cell's street sees, 0 (none) to 1 (open), from the
 * horizon the massing makes in eight directions. Cells under a building take
 * their open neighbours' mean, so a wall reading the field just off its face
 * gets the street's value and not the roof's.
 */
export function opennessOf(heights: Float32Array, { texel, width, height }: Grid): Float32Array {
	const open = new Float32Array(width * height).fill(1);
	// Each direction's steps as whole-cell offsets and distances, worked out once.
	const rays = Array.from({ length: DIRECTIONS }, (_, d) => {
		const a = (d / DIRECTIONS) * Math.PI * 2;
		return STEPS.map((s) => ({
			di: Math.round((Math.cos(a) * s) / texel),
			dk: Math.round((Math.sin(a) * s) / texel),
			s2: s * s
		}));
	});
	for (let k = 0; k < height; k++)
		for (let i = 0; i < width; i++) {
			if (heights[k * width + i]! > 0) continue;
			let hidden = 0;
			for (const ray of rays) {
				let most = 0;
				for (const { di, dk, s2 } of ray) {
					const ii = i + di,
						kk = k + dk;
					if (ii < 0 || kk < 0 || ii >= width || kk >= height) break;
					const h = heights[kk * width + ii]!;
					if (h <= 0) continue;
					// The sine of the angle up to that roof's edge.
					const sin = h / Math.sqrt(h * h + s2);
					if (sin > most) most = sin;
				}
				hidden += most;
			}
			open[k * width + i] = 1 - hidden / DIRECTIONS;
		}
	// Under the buildings: the open cells round each one, so the bilinear read at a wall's foot stays the street's.
	const filled = open.slice();
	for (let k = 0; k < height; k++)
		for (let i = 0; i < width; i++) {
			if (heights[k * width + i]! <= 0) continue;
			let sum = 0,
				n = 0;
			for (let dk = -1; dk <= 1; dk++)
				for (let di = -1; di <= 1; di++) {
					const ii = i + di,
						kk = k + dk;
					if (ii < 0 || kk < 0 || ii >= width || kk >= height) continue;
					const at = kk * width + ii;
					if (heights[at]! > 0) continue;
					sum += open[at]!;
					n++;
				}
			filled[k * width + i] = n ? sum / n : 1;
		}
	return filled;
}

/**
 * Writes the openness, worked out over `from`, into the contact field's blue
 * channel (contact.ts), resampled to its texels, `to`: both over one ground.
 */
export function paintOpenness(data: Uint8Array, open: Float32Array, from: Grid, to: Grid): void {
	const scale = to.texel / from.texel;
	for (let k = 0; k < to.height; k++) {
		const fz = Math.min(from.height - 1, Math.max(0, (k + 0.5) * scale - 0.5));
		const k0 = Math.floor(fz),
			k1 = Math.min(from.height - 1, k0 + 1),
			tz = fz - k0;
		for (let i = 0; i < to.width; i++) {
			const fx = Math.min(from.width - 1, Math.max(0, (i + 0.5) * scale - 0.5));
			const i0 = Math.floor(fx),
				i1 = Math.min(from.width - 1, i0 + 1),
				tx = fx - i0;
			const a = open[k0 * from.width + i0]! * (1 - tx) + open[k0 * from.width + i1]! * tx;
			const b = open[k1 * from.width + i0]! * (1 - tx) + open[k1 * from.width + i1]! * tx;
			data[(k * to.width + i) * 4 + 2] = Math.round((a * (1 - tz) + b * tz) * 255);
		}
	}
}

/** The baked look in one call: the blue channel of the contact field over the layout's ground. */
export function bakeOpenness(data: Uint8Array, layout: CityLayout): void {
	const ground = builtOf(localeOf(layout));
	const cells = aoGrid(ground);
	paintOpenness(data, opennessOf(heightsOf(layout, cells), cells), cells, contactGrid(ground));
}

/** How much the baked look takes off a fully hidden street (the `contactAo` uniform). Never black (#87). */
export const BAKED_AO_STRENGTH = 0.55;
