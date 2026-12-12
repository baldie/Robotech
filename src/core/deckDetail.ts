import { seeded } from './breach/random';
import { SDF1_SCALE } from './sdf1';

/**
 * The Prometheus's deck up close (#636). The new SDF-1's carriers share one
 * 2048x1024 map ('ARMD map'), painted at about 2.2 px per canon metre: at the
 * ship's 5x scale that is under half a pixel per metre of deck, so under the
 * Veritech, where the game starts, it smeared into a grey gradient, worst
 * along the runway where the view grazes it. A tiled detail map (Babylon's
 * DetailMapConfiguration) lays deck plating over it at the fighter's scale:
 * plate seams, a tone per plate and a fine grain, in albedo, roughness and
 * a little relief. Its every channel averages to neutral, so as it shrinks
 * into its mips it fades to the paint below and shows no repeat from afar.
 *
 * Engine-free: the pixels are made here, scene.ts hands them to Babylon.
 */
export const DECK_DETAIL = {
	/** Metres of deck (world, at SDF1_SCALE) one tile of the detail spans. A guess, not yet seen by David. */
	tileMetres: 64,
	/** The tile's pixels a side: 8 px a metre at 64 m. A power of two, for mips and wrapping. */
	size: 512,
	/** The plating's rows across the deck, metres. */
	rowMetres: 8,
	/** A plate's length down the runway, metres: drawn between these per plate. */
	plateMetres: [10, 22] as const,
	/** How far a plate's tone strays from neutral (detail red, 0.5 = none). */
	plateTone: 0.035,
	/** How much darker a seam is. */
	seamTone: 0.09,
	/** The fine grain's reach either side of neutral. */
	grain: 0.03,
	/** Babylon's blend levels (DetailMapConfiguration). */
	diffuseBlend: 1,
	roughnessBlend: 0.8,
	bumpLevel: 0.6,
	seed: 636
} as const;

/**
 * The carriers' map, measured on the shipped model's deck (tmp script against
 * public/assets/sealed/sdf1b, 2026-12-11): the runway's big face spans 332.1
 * canon metres for 0.3562 of u and 81.7 for 0.1774 of v (the map is twice as
 * wide as tall, so both are about 2.2 px a metre).
 */
export const CARRIER_UV_PER_CANON_METRE = { u: 0.3562 / 332.1, v: 0.1774 / 81.7 } as const;

/** The detail texture's repeats across the carriers' map, so one tile spans `tileMetres` of deck. */
export function deckDetailScale(tileMetres: number = DECK_DETAIL.tileMetres): {
	u: number;
	v: number;
} {
	return {
		u: SDF1_SCALE / (tileMetres * CARRIER_UV_PER_CANON_METRE.u),
		v: SDF1_SCALE / (tileMetres * CARRIER_UV_PER_CANON_METRE.v)
	};
}

/** Whether the deck gets its detail: `?deckdetail=off` is the kill switch (debug, before/after shots). */
export function pickDeckDetail(search: string): boolean {
	return new URLSearchParams(search).get('deckdetail')?.trim().toLowerCase() !== 'off';
}

/** Whether a material of the new SDF-1 is the carriers' map, the one the detail goes on. */
export function takesDeckDetail(materialName: string): boolean {
	return materialName === 'ARMD map';
}

/**
 * Where the seams fall along one row of a tile `length` px long: pieces of about
 * `min`..`max` px (scaled to close the period exactly), from a random start.
 */
export function cuts(length: number, min: number, max: number, rnd: () => number): number[] {
	const count = Math.max(1, Math.round((2 * length) / (min + max)));
	const pieces = Array.from({ length: count }, () => min + rnd() * (max - min));
	const total = pieces.reduce((s, p) => s + p, 0);
	const start = rnd() * length;
	const out: number[] = [];
	let at = start;
	for (const piece of pieces) {
		out.push(Math.floor(at) % length);
		at += (piece * length) / total;
	}
	return [...new Set(out)].sort((p, q) => p - q);
}

/** Periodic value noise on a `cells`-cell lattice over a tile of `size` px, in -1..1. */
function valueNoise(size: number, cells: number, rnd: () => number): Float32Array {
	const lattice = Float32Array.from({ length: cells * cells }, () => rnd() * 2 - 1);
	const out = new Float32Array(size * size);
	const step = size / cells;
	for (let y = 0; y < size; y++) {
		const gy = y / step,
			y0 = Math.floor(gy),
			fy = gy - y0,
			ty = fy * fy * (3 - 2 * fy);
		const r0 = (y0 % cells) * cells,
			r1 = ((y0 + 1) % cells) * cells;
		for (let x = 0; x < size; x++) {
			const gx = x / step,
				x0 = Math.floor(gx),
				fx = gx - x0,
				tx = fx * fx * (3 - 2 * fx);
			const c0 = x0 % cells,
				c1 = (x0 + 1) % cells;
			const a = lattice[r0 + c0]!,
				b = lattice[r0 + c1]!,
				c = lattice[r1 + c0]!,
				d = lattice[r1 + c1]!;
			const top = a + (b - a) * tx;
			const bottom = c + (d - c) * tx;
			out[y * size + x] = top + (bottom - top) * ty;
		}
	}
	return out;
}

/**
 * The detail tile's RGBA pixels, Babylon's layout: red the albedo detail, green
 * and alpha the normal's y and x, blue the roughness detail, 128 neutral in each.
 * Rows of plates run along u (down the runway), staggered, each plate its own
 * tone; it wraps seamlessly both ways.
 */
export function paintDeckDetail(look: typeof DECK_DETAIL = DECK_DETAIL): Uint8Array {
	const { size } = look;
	const pxPerMetre = size / look.tileMetres;
	const rnd = seeded(look.seed);
	const rows = Math.max(1, Math.round(look.tileMetres / look.rowMetres));
	const rowPx = size / rows;
	const tone = new Float32Array(size * size);
	const rough = new Float32Array(size * size);
	const nx = new Float32Array(size * size);
	const ny = new Float32Array(size * size);
	for (let row = 0; row < rows; row++) {
		const top = Math.round(row * rowPx);
		const bottom = Math.round((row + 1) * rowPx);
		const seams = cuts(
			size,
			look.plateMetres[0] * pxPerMetre,
			look.plateMetres[1] * pxPerMetre,
			rnd
		);
		// Each plate's tone and roughness, from one seam to the next (wrapping).
		const plateTone = seams.map(() => (rnd() * 2 - 1) * look.plateTone);
		const plateRough = seams.map(() => (rnd() * 2 - 1) * 0.08);
		// Which plate each column lies on: the last seam at or before it, wrapping.
		const plateOf = new Int32Array(size);
		const isSeam = new Uint8Array(size);
		for (const seam of seams) isSeam[seam] = 1;
		for (let x = 0, plate = seams.length - 1; x < size; x++) {
			if (isSeam[x]) plate = seams.indexOf(x);
			plateOf[x] = plate;
		}
		for (let y = top; y < bottom; y++) {
			for (let x = 0; x < size; x++) {
				const i = y * size + x;
				tone[i] = plateTone[plateOf[x]!]!;
				rough[i] = plateRough[plateOf[x]!]!;
				// Seams: a dark, rough groove a pixel wide, its two lips leaning in.
				const onSeamX = isSeam[x] === 1;
				const onSeamY = y === top;
				if (onSeamX || onSeamY) {
					tone[i] = -look.seamTone;
					rough[i] = 0.25;
				}
				if (isSeam[(x + 1) % size]) nx[i] = 0.5;
				if (onSeamX) nx[i] = -0.5;
				if (y === bottom - 1) ny[i] = 0.5;
				if (onSeamY) ny[i] = -0.5;
			}
		}
	}
	// A fine grain over it all: a coarse and a fine octave, plus a little white noise.
	const coarse = valueNoise(size, size / 8, rnd);
	const fine = valueNoise(size, size / 2, rnd);
	for (let i = 0; i < tone.length; i++) {
		const g = (0.45 * coarse[i]! + 0.35 * fine[i]! + 0.2 * (rnd() * 2 - 1)) * look.grain;
		tone[i]! += g;
		rough[i]! += g * 2;
	}
	// Neutral on average, so the mips fade to the paint below.
	const mean = (a: Float32Array) => a.reduce((s, v) => s + v, 0) / a.length;
	const toneMean = mean(tone),
		roughMean = mean(rough);
	const out = new Uint8Array(size * size * 4);
	const byte = (v: number) => Math.max(0, Math.min(255, Math.round(127.5 + v * 255)));
	for (let i = 0; i < tone.length; i++) {
		out[i * 4] = byte(tone[i]! - toneMean);
		out[i * 4 + 1] = byte(ny[i]! * 0.5);
		out[i * 4 + 2] = byte(rough[i]! - roughMean);
		out[i * 4 + 3] = byte(nx[i]! * 0.5);
	}
	return out;
}
