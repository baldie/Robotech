// Every sign's lettering, one path (#995). The shop signs, the roof signs,
// the White Dragon, the record store's plate and plaque, the shops' rooftop
// boards and the Miss Macross board all letter through here.
//
// The bug it fixes: a 4:1 atlas cell mapped onto a shop sign's 9:1 board, so
// GAMES came out twice as wide as its font. The rule now, for every kind:
// - On the canvas, text is sized uniformly to its box and centred. Never the
//   fourth argument of fillText (maxWidth), which squeezes the glyphs.
// - In the world, the quad a cell lands on has the cell's own aspect,
//   fitted inside the board and centred (`fitAspect`), or the board is sized
//   to its art. Never a cell stretched to a board's shape.
// signText.test.ts holds every kind to both.
//
// The faces (#995, "feel free to change the fonts so that they're not all the
// same"): four OFL fonts, subset to the signs' letters and renamed (CREDITS.md,
// public/fonts/signs/). A shop's kind picks its face. A guess, not yet seen by
// David (Taste.md, materials). They load at boot, never holding up a frame: a
// sign drawn before they land is drawn again when they do (`onSignFonts`).

/** The faces signs letter in. */
export type SignFace = 'slab' | 'condensed' | 'round' | 'script' | 'mono';

/** Each face: its family, and its file under SIGN_FONT_DIR (none for a system face). */
export const SIGN_FACES: Readonly<
	Record<SignFace, { family: string; file?: string; about: string }>
> = {
	slab: {
		family: 'Robotech Sign Slab',
		file: 'sign-slab.woff2',
		about: 'bold shop lettering (Alfa Slab One)'
	},
	condensed: {
		family: 'Robotech Sign Condensed',
		file: 'sign-condensed.woff2',
		about: 'a condensed sans (Bebas Neue)'
	},
	round: {
		family: 'Robotech Sign Round',
		file: 'sign-round.woff2',
		about: 'a rounded display face (Righteous)'
	},
	script: {
		family: 'Robotech Sign Script',
		file: 'sign-script.woff2',
		about: 'a script for a café or boutique (Pacifico)'
	},
	mono: {
		family: 'Courier New',
		about: "a display's segments, not a sign's: the boombox's PLAYING"
	}
};

/** The faces a sign may letter in, each from a file. */
export const SIGN_FACE_LIST = (Object.keys(SIGN_FACES) as SignFace[]).filter(
	(f) => SIGN_FACES[f].file
);

/** Where the fonts are served from. */
export const SIGN_FONT_DIR = '/fonts/signs/';

/** What a sign letters in until its face arrives, or if it never does: the old face. */
const FALLBACK = '"Trebuchet MS", "Arial Rounded MT Bold", sans-serif';

/**
 * Each sign's face, by what it is. Shops by trade: the cosy and the made-by-
 * hand in script, the solid and the civic in slab, the electric and the
 * printed in condensed, the fun and the rooftop names in round.
 */
const FACE_OF: Readonly<Record<string, SignFace>> = {
	CAFE: 'script',
	FLOWERS: 'script',
	BAKERY: 'script',
	TAILOR: 'script',
	SHOES: 'script',
	BANK: 'slab',
	HOTEL: 'slab',
	DINER: 'slab',
	DELI: 'slab',
	MARKET: 'slab',
	PHARMACY: 'slab',
	'WHITE DRAGON': 'slab',
	BOOKS: 'condensed',
	RADIO: 'condensed',
	RECORDS: 'condensed',
	CINEMA: 'condensed',
	NOODLES: 'condensed',
	PHOTO: 'condensed',
	TV: 'condensed',
	TOYS: 'round',
	GAMES: 'round',
	ORBIT: 'round',
	STARLIGHT: 'round',
	SKYWAY: 'round',
	COMET: 'round',
	METEOR: 'round'
};

/** A sign's face: by its label, or for one not listed, by a hash of it. */
export function signFace(label: string): SignFace {
	const known = FACE_OF[label];
	if (known) return known;
	let h = 0;
	for (const c of label) h = (h * 31 + c.charCodeAt(0)) >>> 0;
	return SIGN_FACE_LIST[h % SIGN_FACE_LIST.length]!;
}

/** The words as lettered: a script reads in title case (Cafe), every other face in capitals. */
export function signWords(label: string, face: SignFace): string {
	if (face !== 'script') return label;
	return label
		.toLowerCase()
		.replace(/(^|[\s&-])([a-z])/g, (_, a: string, b: string) => a + b.toUpperCase());
}

/** The CSS font for a face at `px`. Bold, so the fallback is bold too; the faces declare every weight, so none is faked. */
export function signFont(face: SignFace, px: number): string {
	const fallback = face === 'mono' ? 'monospace' : FALLBACK;
	return `bold ${Math.max(1, Math.floor(px))}px "${SIGN_FACES[face].family}", ${fallback}`;
}

let fontsLoading: Promise<void> | null = null;
let fontsLoaded = false;
const waiting: (() => void)[] = [];

/**
 * Loads the faces once (boot calls it), adding each to the document. Resolves
 * when all have settled, loaded or not: a sign's lettering is decorative, and
 * a font that fails leaves the fallback. Nothing to do without a document.
 */
export function loadSignFonts(): Promise<void> {
	if (fontsLoading) return fontsLoading;
	const doc = typeof document !== 'undefined' ? document : null;
	if (!doc || typeof FontFace === 'undefined' || !doc.fonts) {
		fontsLoading = Promise.resolve();
		return fontsLoading;
	}
	fontsLoading = Promise.allSettled(
		SIGN_FACE_LIST.map(async (face) => {
			const { family, file } = SIGN_FACES[face];
			if (!file) return;
			const f = new FontFace(family, `url(${SIGN_FONT_DIR}${file}) format('woff2')`, {
				weight: '100 900'
			});
			doc.fonts.add(await f.load());
		})
	).then(() => {
		fontsLoaded = true;
		for (const redraw of waiting.splice(0)) redraw();
	});
	return fontsLoading;
}

/**
 * Calls `redraw` once the faces are in, if they were not when the sign was
 * first drawn. Start the load if no one has.
 */
export function onSignFonts(redraw: () => void): void {
	if (fontsLoaded) return;
	waiting.push(redraw);
	void loadSignFonts();
}

/** A box on the canvas to letter into: its centre and size, in pixels. */
export interface TextBox {
	readonly cx: number;
	readonly cy: number;
	readonly w: number;
	readonly h: number;
}

export interface Lettering {
	readonly fill: string;
	/** An outline under the fill, its width a share of the type's size. */
	readonly stroke?: { readonly colour: string; readonly share: number; readonly min?: number };
	/** The largest size wanted, px; never more than fits the box. */
	readonly max?: number;
}

/** The size, px, at which `text` in `face` fills `box` without leaving it either way. */
export function fitSize(
	ctx: CanvasRenderingContext2D,
	text: string,
	face: SignFace,
	box: TextBox,
	max = Infinity
): number {
	const probe = 100;
	ctx.font = signFont(face, probe);
	const m = ctx.measureText(text);
	const width = Math.max(1, m.width);
	const ink = inkHeight(m, probe);
	return Math.max(1, Math.floor(Math.min(max, (probe * box.w) / width, (probe * box.h) / ink)));
}

/** The type's height on the canvas at `size`: its letters' own, or the em box if the canvas cannot say. */
function inkHeight(m: TextMetrics, size: number): number {
	const a = m.actualBoundingBoxAscent,
		d = m.actualBoundingBoxDescent;
	return Number.isFinite(a) && Number.isFinite(d) && a + d > 0 ? a + d : size;
}

/**
 * Letters `text` in `face`, centred in `box`, sized uniformly to fit it: the
 * one way any sign puts words on a canvas.
 */
export function letter(
	ctx: CanvasRenderingContext2D,
	text: string,
	face: SignFace,
	box: TextBox,
	look: Lettering
): number {
	const stroke = look.stroke;
	// The outline grows the type: leave room for it.
	const pad = stroke ? stroke.share : 0;
	const inner = { ...box, w: box.w / (1 + pad), h: box.h / (1 + pad) };
	const size = fitSize(ctx, text, face, inner, look.max);
	ctx.font = signFont(face, size);
	ctx.textAlign = 'center';
	const m = ctx.measureText(text);
	const a = m.actualBoundingBoxAscent,
		d = m.actualBoundingBoxDescent;
	let y = box.cy;
	if (Number.isFinite(a) && Number.isFinite(d) && a + d > 0) {
		// Centre the letters' own ink, whatever the face's metrics.
		ctx.textBaseline = 'alphabetic';
		y = box.cy + (a - d) / 2;
	} else ctx.textBaseline = 'middle';
	if (stroke) {
		ctx.lineJoin = 'round';
		ctx.lineWidth = Math.max(stroke.min ?? 0, size * stroke.share);
		ctx.strokeStyle = stroke.colour;
		ctx.strokeText(text, box.cx, y);
	}
	ctx.fillStyle = look.fill;
	ctx.fillText(text, box.cx, y);
	return size;
}

/** The largest `aspect` (width over height) rectangle inside `w` by `h`. */
export function fitAspect(aspect: number, w: number, h: number): { w: number; h: number } {
	return w / h > aspect ? { w: h * aspect, h } : { w, h: w / aspect };
}

/**
 * How far a quad stretches its texture cell's lettering wide: 1 keeps the
 * font's own proportions, 2 is twice as wide as it should be.
 */
export function stretchOf(quadW: number, quadH: number, cellW: number, cellH: number): number {
	return quadW / cellW / (quadH / cellH);
}

/** One lettered face in the world and the canvas cell it shows: what the test holds to the font's proportions. */
export interface LetteredQuad {
	readonly kind: string;
	readonly label: string;
	readonly w: number;
	readonly h: number;
	readonly cellW: number;
	readonly cellH: number;
}
