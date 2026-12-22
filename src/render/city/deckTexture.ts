// The U.N. Spacy hangar lift's deck (#2419, after #1258's plain grey): David,
// "Add visible texture to the plain grey moving floor. Keep the yellow edge
// markings clear." One texture laid on plan over the deck, made in code the
// first time the deck shows, like the hall's floor (render/city/
// hangarFloorTexture), so it costs no download.
//
// Steel tread plate: the deck in panels a few metres a side, each a shade
// apart, a dark seam between them and a row of bolt heads along each seam;
// the raised lozenges of a diamond plate catching the light; a faint grime,
// heavier in the middle where the machines stand, and the scuffs of their
// feet. A materials guess, not yet seen by David.
//
// The yellow stripes round the rim (render/city/liftShaftView deckModel) and
// the plain margin outside them are white here: the shader multiplies the
// vertex colour by the texture, so they draw exactly as before.
//
// Its frame is the world's on plan: u along +x, v along +z, from the deck's
// corner at (-half, -half) about its middle. Row 0 is v = 0, column 0 is u = 0.

/** Texels across the deck each way: a power of two, so it mipmaps. Halved on low power. */
export const DECK_TEXELS = 1024;

/** The look (taste: materials, a guess). Tones are multipliers on the deck's grey, 0..1; sizes in metres. */
export const DECK_LOOK = {
	/** The plate's tone between the lozenges, and the lozenges' (raised, catching the light). */
	plate: 0.8,
	lozenge: 1,
	/** The lozenges' pitch each way, and their length and width. */
	pitch: 0.42,
	length: 0.26,
	width: 0.07,
	/** Panels: their side (the deck is cut into whole panels as near this as fits), and each one's tone apart, at most. */
	panel: 3.4,
	panelTone: 0.05,
	/** The seam between panels: its width and tone; the bolt heads along it: their pitch, radius and tone. */
	seam: { width: 0.05, tone: 0.42 },
	bolt: { pitch: 0.6, r: 0.035, inset: 0.12, tone: 1 },
	/** Grime: its mottle (tone apart) and the extra in the middle, falling off to the rim. */
	mottle: 0.06,
	middle: 0.12,
	/** The machines' scuffs: dark arcs, their count and darkening at most. */
	scuffs: 14,
	scuff: 0.18,
	/** Clear of the stripes (the margin from the deck's edge they and the rim take), white. */
	rim: 0.72
} as const;

/** A small seeded hash to 0..1. */
function hash(x: number, y: number, seed: number): number {
	let n =
		(Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed, 1442695041)) | 0;
	n = Math.imul(n ^ (n >>> 13), 1274126177);
	n ^= n >>> 16;
	return (n >>> 0) / 4294967296;
}

/** Smooth value noise, -1..1, at (x, y) on a lattice `cell` apart. */
function noise(x: number, y: number, cell: number, seed: number): number {
	const gx = x / cell,
		gy = y / cell;
	const i = Math.floor(gx),
		j = Math.floor(gy);
	const fade = (t: number) => t * t * (3 - 2 * t);
	const tx = fade(gx - i),
		ty = fade(gy - j);
	const v = (a: number, b: number) => hash(a, b, seed) * 2 - 1;
	const top = v(i, j) + (v(i + 1, j) - v(i, j)) * tx;
	const bottom = v(i, j + 1) + (v(i + 1, j + 1) - v(i, j + 1)) * tx;
	return top + (bottom - top) * ty;
}

export interface DeckTexels {
	readonly data: Uint8Array;
	readonly size: number;
	/** The deck's side, m: the texture covers it once. */
	readonly side: number;
}

/** The tone (0..1) at (x, z) m from the deck's middle, `half` m to each edge. */
export function deckTone(x: number, z: number, half: number, L = DECK_LOOK): number {
	const ax = Math.abs(x),
		az = Math.abs(z);
	if (Math.max(ax, az) > half - L.rim) return 1;
	// Panels: whole ones across the field inside the stripes.
	const field = half - L.rim;
	const count = Math.max(1, Math.round((2 * field) / L.panel));
	const side = (2 * field) / count;
	const px = (x + field) / side,
		pz = (z + field) / side;
	const ix = Math.min(count - 1, Math.max(0, Math.floor(px))),
		iz = Math.min(count - 1, Math.max(0, Math.floor(pz)));
	// Distance to the panel's nearest seam, m (the field's outer edge is a seam too).
	const sx = Math.min(px - Math.floor(px), Math.ceil(px) - px) * side,
		sz = Math.min(pz - Math.floor(pz), Math.ceil(pz) - pz) * side;
	if (Math.min(sx, sz) < L.seam.width / 2) return L.seam.tone;
	// Bolt heads in a row along each seam, just inside it.
	const along = (u: number) => {
		const k = u / L.bolt.pitch;
		return Math.abs(k - Math.round(k)) * L.bolt.pitch;
	};
	const boltNear = (across: number, alongU: number) =>
		Math.hypot(across - L.bolt.inset, along(alongU)) < L.bolt.r;
	let tone =
		boltNear(sx, z) || boltNear(sz, x) ? L.bolt.tone : lozenge(x, z, L) ? L.lozenge : L.plate;
	// Each panel a shade apart.
	tone *= 1 + (hash(ix, iz, 7) * 2 - 1) * L.panelTone;
	// Grime: mottled, heavier toward the middle.
	const r = Math.hypot(x, z) / field;
	tone *= 1 - L.middle * Math.max(0, 1 - r) ** 1.5;
	tone *= 1 + L.mottle * noise(x, z, 1.1, 3) + 0.5 * L.mottle * noise(x, z, 0.35, 5);
	// The machines' feet: short dark arcs, scattered about the middle.
	for (let k = 0; k < L.scuffs; k++) {
		const a = hash(k, 1, 11) * Math.PI * 2,
			d = Math.sqrt(hash(k, 2, 11)) * field * 0.7;
		const cx = Math.cos(a) * d,
			cz = Math.sin(a) * d;
		const rad = 0.5 + hash(k, 3, 11) * 1.2;
		const ring = Math.abs(Math.hypot(x - cx, z - cz) - rad);
		const facing = Math.atan2(z - cz, x - cx) - hash(k, 4, 11) * Math.PI * 2;
		const arc = Math.cos(facing) > 0.55 ? 1 : 0;
		if (ring < 0.08 && arc) tone *= 1 - L.scuff * (1 - ring / 0.08) * (0.5 + hash(k, 5, 11) / 2);
	}
	return Math.min(1, Math.max(0, tone));
}

/** Whether (x, z) is on a raised lozenge: two sets, at right angles, in a checker, as diamond plate is rolled. */
function lozenge(x: number, z: number, L = DECK_LOOK): boolean {
	const p = L.pitch;
	const i = Math.floor(x / p),
		j = Math.floor(z / p);
	const lx = x - (i + 0.5) * p,
		lz = z - (j + 0.5) * p;
	// Alternate cells lie each way, tilted 45 degrees off the cell's axes.
	const c = Math.SQRT1_2;
	const flip = (i + j) % 2 === 0;
	const u = flip ? (lx + lz) * c : (lx - lz) * c;
	const v = flip ? (lz - lx) * c : (lx + lz) * c;
	// A lozenge: pointed ends, so the width narrows toward them.
	const e = Math.abs(u) / (L.length / 2);
	return e < 1 && Math.abs(v) < (L.width / 2) * (1 - e * e);
}

const cache = new Map<string, DeckTexels>();

/** The deck's texels, `half` m from its middle to each edge: grey RGBA, the same for every deck that size. */
export function deckTexels(half: number, lowPower = false): DeckTexels {
	const size = lowPower ? DECK_TEXELS / 2 : DECK_TEXELS;
	const key = `${half.toFixed(3)}:${size}`;
	const hit = cache.get(key);
	if (hit) return hit;
	const side = 2 * half;
	const data = new Uint8Array(size * size * 4);
	// Two samples a texel each way, so the lozenges' edges are smooth.
	const step = side / size;
	for (let j = 0; j < size; j++)
		for (let i = 0; i < size; i++) {
			let sum = 0;
			for (const oy of [0.25, 0.75])
				for (const ox of [0.25, 0.75])
					sum += deckTone(-half + (i + ox) * step, -half + (j + oy) * step, half);
			const t = Math.round((sum / 4) * 255);
			const o = (j * size + i) * 4;
			data[o] = data[o + 1] = data[o + 2] = t;
			data[o + 3] = 255;
		}
	const out = { data, size, side };
	cache.set(key, out);
	return out;
}
