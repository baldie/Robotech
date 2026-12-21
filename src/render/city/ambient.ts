// City shading (#2303, for card #2298): ambient occlusion in the creases where
// the streets meet the walls, as two looks to choose between. Options >
// Experimental > City shading.
// - baked (A): how much sky each patch of street sees, worked out once at load
//   from the buildings' massing and kept in the contact field's spare blue
//   channel (contact.ts), so the city's shader reads it with no new pass.
// - ssao (B): Babylon's SSAO2 at half resolution, on a PC only (ssaoView.ts).
// Engine-free: ambient.test.ts checks it in node.
import { CITY, type CityLayout } from '../../core/city/layout';
import { CONTACT_HEIGHT, CONTACT_TEXEL, CONTACT_WIDTH } from './contact';

export type CityAo = 'off' | 'baked' | 'ssao';

// `?cityao=baked|ssao` (render/city/ambient; render/city/shadowRig, render/city/ssaoView): `view`.
// SSAO is a PC look only (Mach's budget on #2298): a touch device falls back to off.
export function pickCityAo(search: string, lowPower: boolean): CityAo {
	const raw = new URLSearchParams(search).get('cityao')?.trim().toLowerCase();
	if (raw === 'baked') return 'baked';
	if (raw === 'ssao') return lowPower ? 'off' : 'ssao';
	return 'off';
}

/** Metres a cell of the sky bake spans: coarser than the contact field, read through it bilinearly. */
export const AO_TEXEL = 4;
export const AO_WIDTH = Math.ceil((CITY.x1 - CITY.x0) / AO_TEXEL);
export const AO_HEIGHT = Math.ceil((CITY.z1 - CITY.z0) / AO_TEXEL);

/** How far out a cell looks for what hides its sky, in metres: a street and a half. */
const STEPS = [4, 8, 12, 16, 22, 30, 40, 52] as const;
const DIRECTIONS = 8;

/** The tallest massing over each cell, 0 for open ground. Row 0 at z0. */
export function heightsOf(layout: CityLayout): Float32Array {
	const h = new Float32Array(AO_WIDTH * AO_HEIGHT);
	for (const b of layout.buildings)
		for (const p of b.parts) {
			if (p.y1 <= 1) continue;
			const i0 = Math.max(0, Math.ceil((p.x0 - CITY.x0) / AO_TEXEL - 0.5));
			const i1 = Math.min(AO_WIDTH - 1, Math.floor((p.x1 - CITY.x0) / AO_TEXEL - 0.5));
			const k0 = Math.max(0, Math.ceil((p.z0 - CITY.z0) / AO_TEXEL - 0.5));
			const k1 = Math.min(AO_HEIGHT - 1, Math.floor((p.z1 - CITY.z0) / AO_TEXEL - 0.5));
			const cx = (p.x0 + p.x1) / 2,
				cz = (p.z0 + p.z1) / 2;
			const rx = (p.x1 - p.x0) / 2,
				rz = (p.z1 - p.z0) / 2;
			for (let k = k0; k <= k1; k++)
				for (let i = i0; i <= i1; i++) {
					if (p.shape === 'cylinder') {
						const x = CITY.x0 + (i + 0.5) * AO_TEXEL,
							z = CITY.z0 + (k + 0.5) * AO_TEXEL;
						if (((x - cx) / rx) ** 2 + ((z - cz) / rz) ** 2 > 1) continue;
					}
					const at = k * AO_WIDTH + i;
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
export function opennessOf(heights: Float32Array): Float32Array {
	const open = new Float32Array(AO_WIDTH * AO_HEIGHT).fill(1);
	// Each direction's steps as whole-cell offsets and distances, worked out once.
	const rays = Array.from({ length: DIRECTIONS }, (_, d) => {
		const a = (d / DIRECTIONS) * Math.PI * 2;
		return STEPS.map((s) => ({
			di: Math.round((Math.cos(a) * s) / AO_TEXEL),
			dk: Math.round((Math.sin(a) * s) / AO_TEXEL),
			s2: s * s
		}));
	});
	for (let k = 0; k < AO_HEIGHT; k++)
		for (let i = 0; i < AO_WIDTH; i++) {
			if (heights[k * AO_WIDTH + i]! > 0) continue;
			let hidden = 0;
			for (const ray of rays) {
				let most = 0;
				for (const { di, dk, s2 } of ray) {
					const ii = i + di,
						kk = k + dk;
					if (ii < 0 || kk < 0 || ii >= AO_WIDTH || kk >= AO_HEIGHT) break;
					const h = heights[kk * AO_WIDTH + ii]!;
					if (h <= 0) continue;
					// The sine of the angle up to that roof's edge.
					const sin = h / Math.sqrt(h * h + s2);
					if (sin > most) most = sin;
				}
				hidden += most;
			}
			open[k * AO_WIDTH + i] = 1 - hidden / DIRECTIONS;
		}
	// Under the buildings: the open cells round each one, so the bilinear read at a wall's foot stays the street's.
	const filled = open.slice();
	for (let k = 0; k < AO_HEIGHT; k++)
		for (let i = 0; i < AO_WIDTH; i++) {
			if (heights[k * AO_WIDTH + i]! <= 0) continue;
			let sum = 0,
				n = 0;
			for (let dk = -1; dk <= 1; dk++)
				for (let di = -1; di <= 1; di++) {
					const ii = i + di,
						kk = k + dk;
					if (ii < 0 || kk < 0 || ii >= AO_WIDTH || kk >= AO_HEIGHT) continue;
					const at = kk * AO_WIDTH + ii;
					if (heights[at]! > 0) continue;
					sum += open[at]!;
					n++;
				}
			filled[k * AO_WIDTH + i] = n ? sum / n : 1;
		}
	return filled;
}

/** Writes the openness into the contact field's blue channel (contact.ts), resampled to its texels. */
export function paintOpenness(data: Uint8Array, open: Float32Array): void {
	const scale = CONTACT_TEXEL / AO_TEXEL;
	for (let k = 0; k < CONTACT_HEIGHT; k++) {
		const fz = Math.min(AO_HEIGHT - 1, Math.max(0, (k + 0.5) * scale - 0.5));
		const k0 = Math.floor(fz),
			k1 = Math.min(AO_HEIGHT - 1, k0 + 1),
			tz = fz - k0;
		for (let i = 0; i < CONTACT_WIDTH; i++) {
			const fx = Math.min(AO_WIDTH - 1, Math.max(0, (i + 0.5) * scale - 0.5));
			const i0 = Math.floor(fx),
				i1 = Math.min(AO_WIDTH - 1, i0 + 1),
				tx = fx - i0;
			const a = open[k0 * AO_WIDTH + i0]! * (1 - tx) + open[k0 * AO_WIDTH + i1]! * tx;
			const b = open[k1 * AO_WIDTH + i0]! * (1 - tx) + open[k1 * AO_WIDTH + i1]! * tx;
			data[(k * CONTACT_WIDTH + i) * 4 + 2] = Math.round((a * (1 - tz) + b * tz) * 255);
		}
	}
}

/** The baked look in one call: the contact field's blue channel from the layout. */
export function bakeOpenness(data: Uint8Array, layout: CityLayout): void {
	paintOpenness(data, opennessOf(heightsOf(layout)));
}

/** How much the baked look takes off a fully hidden street (the `contactAo` uniform). Never black (#87). */
export const BAKED_AO_STRENGTH = 0.55;
