/**
 * A short, stable fingerprint of a list of values (boxes, rects, solids): an
 * FNV-1a hash over its JSON with every number rounded to 1e-6. The world
 * tests (#971 S1) pin each old copy of "the world" by its fingerprint as it
 * stood before the copies became views, so a view that drifts by a box, an
 * order or a millimetre fails.
 */
export function fingerprint(value: unknown): string {
	const json = JSON.stringify(value, (_, v: unknown) =>
		typeof v === 'number' ? (Number.isFinite(v) ? Math.round(v * 1e6) / 1e6 : String(v)) : v
	);
	return fnv(json);
}

/** FNV-1a over `text`, and its length. */
export function fnv(text: string): string {
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193) >>> 0;
	}
	return `${h.toString(16).padStart(8, '0')}:${text.length}`;
}
