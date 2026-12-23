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

/**
 * Smooth value noise, -1..1, on a lattice `cell` apart, over ±`reach` m. The
 * lattice's values are worked out once: the bake asks four of them, twice, for
 * each of its samples (#2698).
 */
function noiseOver(reach: number, cell: number, seed: number): (x: number, y: number) => number {
	const from = Math.floor(-reach / cell),
		n = Math.floor(reach / cell) + 2 - from;
	const lattice = new Float64Array(n * n);
	for (let j = 0; j < n; j++)
		for (let i = 0; i < n; i++) lattice[j * n + i] = hash(from + i, from + j, seed) * 2 - 1;
	return (x, y) => {
		const gx = x / cell,
			gy = y / cell;
		const i = Math.floor(gx),
			j = Math.floor(gy);
		const fx = gx - i,
			fy = gy - j;
		const tx = fx * fx * (3 - 2 * fx),
			ty = fy * fy * (3 - 2 * fy);
		const at = (j - from) * n + i - from;
		const a = lattice[at]!,
			b = lattice[at + 1]!,
			c = lattice[at + n]!,
			d = lattice[at + n + 1]!;
		const top = a + (b - a) * tx,
			bottom = c + (d - c) * tx;
		return top + (bottom - top) * ty;
	};
}

export interface DeckTexels {
	readonly data: Uint8Array;
	readonly size: number;
	/** The deck's side, m: the texture covers it once. */
	readonly side: number;
}

/** One of the machines' scuffs, the same for every texel: its circle, where its arc faces, and its darkening. */
interface Scuff {
	readonly cx: number;
	readonly cz: number;
	readonly rad: number;
	readonly facing: number;
	readonly dark: number;
}

/** How far a scuff reaches either side of its circle, m. */
const SCUFF_WIDTH = 0.08;

/** The scuffs on a field `field` m from its middle to each edge: short dark arcs, scattered about the middle. */
function scuffsOf(field: number, L: typeof DECK_LOOK): Scuff[] {
	return Array.from({ length: L.scuffs }, (_, k) => {
		const a = hash(k, 1, 11) * Math.PI * 2,
			d = Math.sqrt(hash(k, 2, 11)) * field * 0.7;
		return {
			cx: Math.cos(a) * d,
			cz: Math.sin(a) * d,
			rad: 0.5 + hash(k, 3, 11) * 1.2,
			facing: hash(k, 4, 11) * Math.PI * 2,
			dark: 0.5 + hash(k, 5, 11) / 2
		};
	});
}

/** The tone (0..1) at (x, z) m from the middle of a deck `half` m to each edge. */
function deckPainter(half: number): (x: number, z: number) => number {
	const L = DECK_LOOK;
	// Panels: whole ones across the field inside the stripes.
	const field = half - L.rim;
	const count = Math.max(1, Math.round((2 * field) / L.panel));
	const side = (2 * field) / count;
	const scuffs = scuffsOf(field, L);
	const coarse = noiseOver(field, 1.1, 3),
		fine = noiseOver(field, 0.35, 5);
	// Bolt heads in a row along each seam, just inside it.
	const boltNear = (across: number, alongU: number) => {
		const off = across - L.bolt.inset;
		if (off >= L.bolt.r || off <= -L.bolt.r) return false;
		const k = alongU / L.bolt.pitch;
		return Math.hypot(off, Math.abs(k - Math.round(k)) * L.bolt.pitch) < L.bolt.r;
	};
	return (x, z) => {
		if (Math.max(Math.abs(x), Math.abs(z)) > field) return 1;
		const px = (x + field) / side,
			pz = (z + field) / side;
		const ix = Math.min(count - 1, Math.max(0, Math.floor(px))),
			iz = Math.min(count - 1, Math.max(0, Math.floor(pz)));
		// Distance to the panel's nearest seam, m (the field's outer edge is a seam too).
		const sx = Math.min(px - Math.floor(px), Math.ceil(px) - px) * side,
			sz = Math.min(pz - Math.floor(pz), Math.ceil(pz) - pz) * side;
		if (Math.min(sx, sz) < L.seam.width / 2) return L.seam.tone;
		let tone =
			boltNear(sx, z) || boltNear(sz, x) ? L.bolt.tone : lozenge(x, z, L) ? L.lozenge : L.plate;
		// Each panel a shade apart.
		tone *= 1 + (hash(ix, iz, 7) * 2 - 1) * L.panelTone;
		// Grime: mottled, heavier toward the middle.
		const near = Math.max(0, 1 - Math.sqrt(x * x + z * z) / field);
		tone *= 1 - L.middle * near * Math.sqrt(near);
		tone *= 1 + L.mottle * coarse(x, z) + 0.5 * L.mottle * fine(x, z);
		// The machines' feet. Most texels are clear of every scuff's box, so the box is asked first.
		for (const c of scuffs) {
			const dx = x - c.cx,
				dz = z - c.cz,
				reach = c.rad + SCUFF_WIDTH;
			if (dx > reach || dx < -reach || dz > reach || dz < -reach) continue;
			const ring = Math.abs(Math.sqrt(dx * dx + dz * dz) - c.rad);
			if (ring >= SCUFF_WIDTH) continue;
			if (Math.cos(Math.atan2(dz, dx) - c.facing) > 0.55)
				tone *= 1 - L.scuff * (1 - ring / SCUFF_WIDTH) * c.dark;
		}
		return Math.min(1, Math.max(0, tone));
	};
}

const painters = new Map<number, (x: number, z: number) => number>();

/** The tone (0..1) at (x, z) m from the deck's middle, `half` m to each edge. */
export function deckTone(x: number, z: number, half: number): number {
	let paint = painters.get(half);
	if (!paint) painters.set(half, (paint = deckPainter(half)));
	return paint(x, z);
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

/** A deck's texels as they are painted, a few rows at a time (#2698): the whole of it at once is a freeze. */
export interface DeckBake {
	/** Paints up to `rows` more rows; true once every row is painted. */
	step(rows: number): boolean;
	/** The texels: finished only once `step` has said so. */
	readonly texels: DeckTexels;
}

const cache = new Map<string, DeckBake>();

/** The painting of the deck `half` m from its middle to each edge: one, shared by every deck that size. */
export function deckBake(half: number, lowPower = false): DeckBake {
	const size = lowPower ? DECK_TEXELS / 2 : DECK_TEXELS;
	const key = `${half.toFixed(3)}:${size}`;
	const hit = cache.get(key);
	if (hit) return hit;
	const side = 2 * half;
	const data = new Uint8Array(size * size * 4);
	const paint = deckPainter(half);
	// Two samples a texel each way, so the lozenges' edges are smooth.
	const step = side / size;
	const tone = (i: number, j: number) => paint(-half + i * step, -half + j * step);
	let row = 0;
	const bake: DeckBake = {
		texels: { data, size, side },
		step(rows) {
			for (const end = Math.min(size, row + rows); row < end; row++)
				for (let i = 0; i < size; i++) {
					const sum =
						tone(i + 0.25, row + 0.25) +
						tone(i + 0.75, row + 0.25) +
						tone(i + 0.25, row + 0.75) +
						tone(i + 0.75, row + 0.75);
					const o = (row * size + i) * 4;
					data[o] = data[o + 1] = data[o + 2] = Math.round((sum / 4) * 255);
					data[o + 3] = 255;
				}
			return row >= size;
		}
	};
	cache.set(key, bake);
	return bake;
}

/** The deck's texels, all painted now, `half` m from its middle to each edge: grey RGBA, the same for every deck that size. */
export function deckTexels(half: number, lowPower = false): DeckTexels {
	const bake = deckBake(half, lowPower);
	bake.step(Infinity);
	return bake.texels;
}
