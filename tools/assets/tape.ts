// Minmei's tape (#450, #539): the "Holotape" pack's texture (C.U.V, CC-BY-4.0)
// repainted so it reads as this game's cassette and not the prop it echoes.
// Text and colour only, no likeness (#450's IP rule):
//
// - its orange shell panels turn the record store's pink (cassetteView's
//   signs), hue only, so the pack's wear and shading stay;
// - its handwritten label strip is painted over in cream and re-lettered
//   IDOL in a blue pen (MINMEI until David's new names, #3479), flipped in the sheet so it reads the right way up on
//   the tape's spine (the pack's UVs mirror that face).
import sharp from 'sharp';

/** The look, in one place (taste: materials, a guess not yet seen by David). */
export const TAPE_PAINT = {
	/** The pink the orange turns, as a hue in degrees (the signs' #d23c6c is about 341). */
	hue: 341,
	/** The orange it finds: hue within `hueReach` degrees of this, and at least this saturated. */
	orangeHue: 28,
	hueReach: 18,
	minSaturation: 0.35,
	/** The label strip, in the 1024 px sheet: left, top, width, height. */
	label: [132, 922, 276, 48] as const,
	labelCream: '#efe4c4',
	ink: '#2d4f9c'
} as const;

function rgbToHsv(r: number, g: number, b: number): [number, number, number] {
	const max = Math.max(r, g, b),
		min = Math.min(r, g, b);
	const d = max - min;
	let h = 0;
	if (d > 0) {
		if (max === r) h = ((g - b) / d) % 6;
		else if (max === g) h = (b - r) / d + 2;
		else h = (r - g) / d + 4;
		h *= 60;
		if (h < 0) h += 360;
	}
	return [h, max === 0 ? 0 : d / max, max];
}

function hsvToRgb(h: number, s: number, v: number): [number, number, number] {
	const c = v * s;
	const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
	const m = v - c;
	const [r, g, b] =
		h < 60
			? [c, x, 0]
			: h < 120
				? [x, c, 0]
				: h < 180
					? [0, c, x]
					: h < 240
						? [0, x, c]
						: h < 300
							? [x, 0, c]
							: [c, 0, x];
	return [r + m, g + m, b + m];
}

/** The orange shell panels turned pink, in place: RGB(A) bytes, `channels` a pixel. */
export function pinkTheOrange(data: Uint8Array, channels: number): void {
	const P = TAPE_PAINT;
	for (let i = 0; i < data.length; i += channels) {
		const [h, s, v] = rgbToHsv(data[i]! / 255, data[i + 1]! / 255, data[i + 2]! / 255);
		const off = Math.abs(((h - P.orangeHue + 540) % 360) - 180);
		if (s < P.minSaturation || off > P.hueReach) continue;
		const [r, g, b] = hsvToRgb(P.hue, s * 0.85, Math.min(1, v * 1.04));
		data[i] = Math.round(r * 255);
		data[i + 1] = Math.round(g * 255);
		data[i + 2] = Math.round(b * 255);
	}
}

/** The label strip, cream, lettered IDOL. */
function labelSvg(width: number, height: number): string {
	const k = width / 1024;
	const [x, y, w, h] = TAPE_PAINT.label.map((n) => n * k) as [number, number, number, number];
	const cx = x + w / 2,
		cy = y + h / 2;
	return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${TAPE_PAINT.labelCream}"/>
<text x="${cx}" y="${cy}" transform="translate(0 ${2 * cy}) scale(1 -1)" text-anchor="middle" dominant-baseline="central"
 font-family="Trebuchet MS, Arial Rounded MT Bold, Arial, sans-serif" font-weight="bold"
 font-size="${h * 0.78}" letter-spacing="${h * 0.12}" fill="${TAPE_PAINT.ink}">IDOL</text>
</svg>`;
}

/** The kit's `repaint` (tools/assets/kits.ts): the pack's base colour PNG in, the tape's out. */
export async function repaintTape(png: Uint8Array): Promise<Uint8Array> {
	const { data, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
	pinkTheOrange(data, info.channels);
	const out = await sharp(data, {
		raw: { width: info.width, height: info.height, channels: info.channels }
	})
		.composite([{ input: Buffer.from(labelSvg(info.width, info.height)) }])
		.png()
		.toBuffer();
	return new Uint8Array(out);
}
