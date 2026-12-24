/**
 * The SDF-1's collision hull as text (#2878), in base64: its corners, then its
 * plates, each a flat convex outline over those corners. Both are written as
 * differences from the one before, one byte where that is enough, which packs
 * well. tools/assets/hullFit.ts writes it, sdf1b.ts reads it back. Canon
 * metres, in sdf1b's frame.
 */
type Triple = readonly [number, number, number];
export interface HullMesh {
	readonly points: readonly Triple[];
	/** Corner numbers, in order round each plate. */
	readonly plates: readonly (readonly number[])[];
}

/** A corner lies within half of this of where it was drawn (5 cm in the game). */
const STEP = 0.02;

export function encodeHull({ points, plates }: HullMesh): string {
	const bytes: number[] = [];
	/** Seven bits a byte, the sign folded into the lowest. */
	const put = (n: number) => {
		let u = n < 0 ? -2 * n - 1 : 2 * n;
		while (u > 127) {
			bytes.push((u % 128) + 128);
			u = Math.floor(u / 128);
		}
		bytes.push(u);
	};
	put(points.length);
	const last = [0, 0, 0];
	for (const p of points)
		p.forEach((v, a) => {
			const n = Math.round(v / STEP);
			put(n - last[a]!);
			last[a] = n;
		});
	put(plates.length);
	let before = 0;
	for (const plate of plates) {
		put(plate.length);
		for (const i of plate) {
			put(i - before);
			before = i;
		}
	}
	let text = '';
	for (const byte of bytes) text += String.fromCharCode(byte);
	return btoa(text);
}

export function decodeHull(text: string): HullMesh {
	const bytes = atob(text);
	let i = 0;
	const next = () => {
		let u = 0;
		for (let scale = 1; ; scale *= 128) {
			const byte = bytes.charCodeAt(i++);
			u += (byte & 127) * scale;
			if (byte < 128) return u % 2 ? -(u + 1) / 2 : u / 2;
		}
	};
	const last: [number, number, number] = [0, 0, 0];
	const points = Array.from({ length: next() }, (): Triple => {
		for (const a of [0, 1, 2] as const) last[a] += next();
		return [last[0] * STEP, last[1] * STEP, last[2] * STEP];
	});
	let before = 0;
	const plates = Array.from({ length: next() }, () =>
		Array.from({ length: next() }, () => (before += next()))
	);
	return { points, plates };
}

export type Span6 = readonly [number, number, number, number, number, number];

/**
 * The breach's notch (#589), canon-size: the portal's 30 x 20 m window on the
 * right carrier's inner flank (mission/breach.ts NEW_SDF1_LAYOUT, x -315..-285,
 * y -136..-116, plane z -227) grown by the 7 m collision sphere, from the bay
 * back to 16 m behind the portal plane, as the old ship's notch was. With
 * it cut, a craft anywhere in the window reaches the plane and a few metres
 * past it.
 */
export const NOTCH: Span6 = [-322, -278, -143, -109, -243, Infinity];
