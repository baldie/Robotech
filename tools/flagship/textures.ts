// The flagship's maps (#155), painted texel by texel from seeded noise:
// paint, plating, pocks and belly machinery in the base colour; the same
// relief as a normal map; and the lit details (window rows, blue strip
// lights, engine throats) in the emissive map.
//
// The atlas is the hull unrolled: u along the model bow to stern, v round the
// section from starboard over the top (hull.ts theta / 2pi). Past the hull's
// stern face (parts.ts ENGINE_U) the strip belongs to the engine bells.
import { BOW_X, HULL_LENGTH, HULL_X0, MEAN_RADIUS } from './hull';
import { hash3, fbm3, smoothstep, clamp01 } from './noise';
import { ENGINE_U, JAW_LENGTH, JAW_U } from './parts';

export interface Maps {
	width: number;
	height: number;
	/** sRGB, 3 bytes a texel. */
	base: Uint8Array;
	/** Tangent-space normal, 3 bytes a texel. */
	normal: Uint8Array;
	/** sRGB, 3 bytes a texel. */
	emissive: Uint8Array;
}

const CIRCUMFERENCE = 2 * Math.PI * MEAN_RADIUS;

const fract = (x: number) => x - Math.floor(x);

/** Antialiased seam: 1 on the line, 0 a half-width away, given texel size in cells. */
function seam(f: number, halfWidth: number): number {
	const d = Math.min(f, 1 - f);
	return clamp01(1 - (d - halfWidth) / halfWidth);
}

interface Texel {
	height: number;
	albedo: [number, number, number];
	glow: [number, number, number];
}

/** Paint, linear-ish 0-1 before the sRGB write. Grey-green: Canon.md records the colour as a guess. */
const PAINT: [number, number, number] = [0.53, 0.6, 0.5];
const BELLY: [number, number, number] = [0.38, 0.41, 0.39];
const WARM: [number, number, number] = [1.0, 0.72, 0.38];
const COOL: [number, number, number] = [0.35, 0.62, 1.0];
const CYAN: [number, number, number] = [0.45, 1.0, 0.92];

function texel(u: number, v: number, texelX: number): Texel {
	const jaw = u < JAW_U;
	// parts.ts jawU: the upper jaw has the first half of the strip, the lower the second.
	const lowerJaw = jaw && u >= JAW_U / 2;
	const x = jaw
		? BOW_X + ((((u / JAW_U) * 2) % 1) / 0.98) * JAW_LENGTH
		: HULL_X0 + ((u - JAW_U) / (ENGINE_U - JAW_U)) * HULL_LENGTH;
	const theta = v * 2 * Math.PI;
	const s = v * CIRCUMFERENCE;
	const c = Math.cos(theta),
		sn = Math.sin(theta);
	const glow: [number, number, number] = [0, 0, 0];

	if (u >= ENGINE_U) {
		// Engine strip: dark metal skirt above, glowing throat below.
		if (v < 0.5) {
			const ring = seam(fract(x / 24), 0.08);
			const k = 0.18 * (1 - 0.4 * ring);
			return { height: -ring, albedo: [k, k * 1.02, k * 1.04], glow };
		}
		const hot = smoothstep(0.6, 0.98, v);
		return {
			height: 0,
			albedo: [0.05, 0.05, 0.05],
			glow: [1.0, 0.42 + 0.5 * hot, 0.62 + 0.3 * hot]
		};
	}

	const t = (x - HULL_X0) / HULL_LENGTH;
	// Inside the mouth: the hull's nose, between and behind the jaws, in shadow,
	// with the main guns' emitter glowing at its tip.
	// The jaws' faces toward each other line the mouth too.
	const mouth = jaw
		? smoothstep(0.05, 0.25, lowerJaw ? sn : -sn) * (1 - smoothstep(-0.02, 0.04, t))
		: 1 - smoothstep(0.07, 0.1, t);
	const R = MEAN_RADIUS;
	const p3 = [x, c * R, sn * R] as const;
	let height = 0;

	// Two tiers of plating: armour sections and the plates inside them, each
	// row staggered, every plate its own shade.
	const secX = x / 150,
		secS = s / (CIRCUMFERENCE / 12);
	const secRow = Math.floor(secS);
	const secXs = secX + hash3(secRow, 0, 3) * 0.5;
	const secCell = [Math.floor(secXs), secRow];
	const plateS = s / (CIRCUMFERENCE / 48),
		plateRow = Math.floor(plateS);
	const plateX = x / 38 + hash3(plateRow, 1, 5);
	const plateCell = [Math.floor(plateX), plateRow];
	const secSeam = Math.max(seam(secXs - Math.floor(secXs), 0.012), seam(secS - secRow, 0.02));
	const plateSeam = Math.max(seam(fract(plateX), 0.02), seam(fract(plateS), 0.03));
	height -= 1.6 * secSeam + 0.6 * plateSeam;
	const plateTone = (hash3(plateCell[0]!, plateCell[1]!, 11) - 0.5) * 0.08;
	const secTone = (hash3(secCell[0]!, secCell[1]!, 13) - 0.5) * 0.12;
	height += (hash3(plateCell[0]!, plateCell[1]!, 17) - 0.5) * 0.5;

	// Organic mottling: the pocked, weathered skin of a grown-looking hull.
	const mottle = fbm3(p3[0] / 70, p3[1] / 70, p3[2] / 70, 4, 21);
	const blotch = smoothstep(0.5, 0.72, mottle);
	const broad = fbm3(p3[0] / 400, p3[1] / 400, p3[2] / 400, 3, 23);

	// Pocks: craters on a jittered grid, a rim and a dark floor.
	let pit = 0,
		rim = 0;
	const cell = 46;
	const cx = Math.floor(x / cell),
		cs = Math.floor(s / cell);
	const cols = Math.round(CIRCUMFERENCE / cell);
	for (let dx = -1; dx <= 1; dx++) {
		for (let ds = -1; ds <= 1; ds++) {
			const gx = cx + dx,
				gs = (((cs + ds) % cols) + cols) % cols;
			if (hash3(gx, gs, 31) > 0.24) continue;
			const px = (gx + hash3(gx, gs, 32)) * cell;
			const ps = (gs + hash3(gx, gs, 33)) * cell;
			const rad = 3 + hash3(gx, gs, 34) ** 3 * 13;
			let dS = Math.abs(s - ps);
			dS = Math.min(dS, CIRCUMFERENCE - dS);
			const d = Math.hypot(x - px, dS) / rad;
			if (d < 1) pit = Math.max(pit, 1 - d * d);
			else if (d < 1.35) rim = Math.max(rim, 1 - Math.abs(d - 1.17) / 0.18);
		}
	}
	height += -2.2 * pit + 0.6 * rim;

	// Belly machinery: rectangles of raised and sunken plant under the hull.
	const belly = smoothstep(-0.35, -0.6, sn);
	if (belly > 0) {
		const gx = Math.floor(x / 26),
			gs = Math.floor(s / 17);
		const h = hash3(gx, gs, 41);
		const fx = fract(x / 26),
			fs = fract(s / 17);
		const inset = Math.min(fx, 1 - fx, fs, 1 - fs);
		const box = h > 0.55 ? smoothstep(0.02, 0.08, inset) * (h > 0.8 ? 1 : -1) : 0;
		height += 0.9 * box * belly;
	}

	// The albedo.
	const dorsal = 0.5 + 0.5 * sn;
	let k = 0.82 + 0.26 * dorsal;
	k *= 1 + plateTone + secTone + (broad - 0.5) * 0.3;
	k *= 1 - 0.38 * secSeam - 0.16 * plateSeam;
	k *= 1 - 0.16 * blotch;
	k *= 1 - 0.3 * pit + 0.06 * rim;
	const base = [0, 1, 2].map((i) => PAINT[i]! * (1 - belly) + BELLY[i]! * belly) as [
		number,
		number,
		number
	];
	// A hint of rust-olive in the blotches.
	const albedo: [number, number, number] = [
		base[0] * k * (1 + 0.1 * blotch),
		base[1] * k,
		base[2] * k * (1 - 0.12 * blotch)
	];

	// Lit details. A window is a texel or two, so a run reads as a string of
	// lights at backdrop distance.
	const inHull = jaw ? 0 : smoothstep(0.1, 0.13, t) * (1 - smoothstep(0.9, 0.93, t));
	const lights = (row: number, colour: [number, number, number], density: number, seed: number) => {
		const dv = Math.abs(sn - row);
		if (dv > 0.012) return;
		const run = Math.floor(x / 130);
		if (hash3(run, Math.round(row * 100), seed) > density) return;
		const w = x / 9;
		const f = w - Math.floor(w);
		if (f > 0.45) return;
		if (hash3(Math.floor(w), Math.round(row * 100) + (c > 0 ? 7 : 0), seed + 1) < 0.25) return;
		const a = (1 - dv / 0.012) * inHull;
		for (let i = 0; i < 3; i++) glow[i] = Math.max(glow[i]!, colour[i]! * a);
	};
	lights(-0.12, WARM, 0.7, 51);
	lights(-0.3, WARM, 0.5, 53);
	lights(0.42, WARM, 0.35, 55);
	// Long blue strip lights along the lower flanks.
	{
		const dv = Math.abs(sn + 0.74);
		const seg = Math.floor(x / 210);
		if (dv < 0.008 && hash3(seg, c > 0 ? 1 : 2, 61) < 0.6 && fract(x / 210) < 0.78) {
			const a = (1 - dv / 0.008) * inHull;
			for (let i = 0; i < 3; i++) glow[i] = Math.max(glow[i]!, COOL[i]! * a * 0.9);
		}
	}
	// The bridge's windows: the tower's walls map to a thin band over the crown.
	{
		const bx = x - (HULL_X0 + 0.3 * HULL_LENGTH);
		const dv = Math.abs(v - 0.25);
		if (!jaw && bx > -20 && bx < 90 && dv > 0.004 && dv < 0.016 && fract(x / 11) < 0.55) {
			for (let i = 0; i < 3; i++) glow[i] = Math.max(glow[i]!, CYAN[i]! * 0.9);
		}
	}
	if (mouth > 0 && !jaw) {
		const tip = 1 - smoothstep(0.0, 0.035, t);
		const core = 1 - smoothstep(0.0, 0.25, Math.abs(sn - 0.0));
		glow[0] = Math.max(glow[0], 1.0 * tip * core);
		glow[1] = Math.max(glow[1], 0.35 * tip * core);
		glow[2] = Math.max(glow[2], 0.7 * tip * core);
	}
	// Red station beacons, sparse.
	{
		const bx = Math.floor(x / 300),
			bs = Math.floor(s / 260);
		if (hash3(bx, bs, 71) < 0.3) {
			const px = (bx + 0.5) * 300,
				ps = (bs + 0.5) * 260;
			const d = Math.hypot(x - px, s - ps);
			if (d < 3.2) {
				const a = (1 - d / 3.2) * inHull;
				glow[0] = Math.max(glow[0], a);
				glow[1] = Math.max(glow[1], 0.15 * a);
				glow[2] = Math.max(glow[2], 0.12 * a);
			}
		}
	}
	// Windows read dark by day: the lit ones are emissive, so the albedo under them goes black.
	for (let i = 0; i < 3; i++) albedo[i] = albedo[i]! * (1 - 0.7 * mouth);
	const lit = Math.max(glow[0], glow[1], glow[2]);
	if (lit > 0) for (let i = 0; i < 3; i++) albedo[i] = albedo[i]! * (1 - 0.8 * lit);
	void texelX;
	return { height, albedo, glow };
}

const toSrgb = (x: number) => {
	const c = clamp01(x);
	return Math.round(255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
};

/**
 * Paints the atlas. `normalStrength` scales the relief: the height field is in
 * metres, and a texel is about two metres along and one and a half round.
 */
export function paintMaps(width: number, height: number, normalStrength = 1): Maps {
	const n = width * height;
	const heights = new Float32Array(n);
	const base = new Uint8Array(n * 3);
	const emissive = new Uint8Array(n * 3);
	for (let py = 0; py < height; py++) {
		const v = (py + 0.5) / height;
		for (let px = 0; px < width; px++) {
			const u = (px + 0.5) / width;
			const { height: h, albedo, glow } = texel(u, v, px);
			const i = py * width + px;
			heights[i] = h;
			// Albedo is authored as display values; glow too.
			base[i * 3] = Math.round(clamp01(albedo[0]) * 255);
			base[i * 3 + 1] = Math.round(clamp01(albedo[1]) * 255);
			base[i * 3 + 2] = Math.round(clamp01(albedo[2]) * 255);
			emissive[i * 3] = toSrgb(glow[0]);
			emissive[i * 3 + 1] = toSrgb(glow[1]);
			emissive[i * 3 + 2] = toSrgb(glow[2]);
		}
	}
	const normal = new Uint8Array(n * 3);
	const du = HULL_LENGTH / ((ENGINE_U - JAW_U) * width),
		dv = CIRCUMFERENCE / height;
	for (let py = 0; py < height; py++) {
		for (let px = 0; px < width; px++) {
			const at = (x: number, y: number) =>
				heights[((y + height) % height) * width + Math.min(Math.max(x, 0), width - 1)]!;
			const dhdu = ((at(px + 1, py) - at(px - 1, py)) / (2 * du)) * normalStrength;
			const dhdv = ((at(px, py + 1) - at(px, py - 1)) / (2 * dv)) * normalStrength;
			// glTF: +X along u, +Y toward decreasing v (up the image).
			let nx = -dhdu,
				ny = dhdv,
				nz = 1;
			const l = Math.hypot(nx, ny, nz);
			nx /= l;
			ny /= l;
			nz /= l;
			const i = (py * width + px) * 3;
			normal[i] = Math.round((nx * 0.5 + 0.5) * 255);
			normal[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
			normal[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
		}
	}
	return { width, height, base, normal, emissive };
}
