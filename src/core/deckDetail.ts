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
 * The #636 plating itself was replaced by core/hullPlating's armour plates
 * (#907, decided #915 A); this keeps the scale, the switch and the seams.
 */
export const DECK_DETAIL = {
	/** Metres of deck (world, at SDF1_SCALE) one tile of the detail spans. */
	tileMetres: 64,
	/** The #636 tile's pixels a side: 8 px a metre at 64 m. The low-power plating matches it (core/hullPlating). */
	size: 512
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
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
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
