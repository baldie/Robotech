// Bloom looks (#196), kept free of Babylon so they can be tested in node;
// index.ts turns one into the post-process.
//
// Tone mapping (ACES, lighting/looks.ts) runs inside the materials, so the
// frame bloom reads is already graded and gamma-encoded, as it will be shown.
// The threshold is a luma of that displayed frame, 0..1: the exhaust cores,
// explosion cores, beams, sun glints and the sun itself reach ~1.0 (255);
// the Earth's sunlit clouds ~0.86 (220) and the lit hull less, and they must
// not bloom (measured on the deck shot, #196).

export type BloomId = 'a' | 'b';

export interface BloomLook {
	readonly id: BloomId;
	readonly name: string;
	/** Displayed luma (0..1, 255 = 1) a pixel must pass to bloom. */
	readonly threshold: number;
	/**
	 * How much of the blurred highlights is added back. Above 1 on purpose: the
	 * blur spreads a small core thin, so at 1 its halo barely shows.
	 */
	readonly weight: number;
	/** Blur kernel as a fraction of the render height (bloomKernel). */
	readonly kernel: number;
	/** Resolution of the blur targets relative to the frame. */
	readonly scale: number;
}

export const BLOOMS: Readonly<Record<BloomId, BloomLook>> = {
	a: {
		id: 'a',
		name: 'Subtle',
		threshold: 0.96,
		weight: 1.2,
		kernel: 0.05,
		scale: 0.5
	},
	b: {
		id: 'b',
		name: 'Strong',
		threshold: 0.92,
		weight: 2.2,
		kernel: 0.08,
		scale: 0.5
	}
};

/** The shipped guess, pending David's verdict on the #196 card. */
export const DEFAULT_BLOOM: BloomId = 'b';

/**
 * Reads `bloom=a|b|off` from a URL query string. An explicit value wins; with
 * none (or an unknown one) a low-power device (devices/phone.ts isLowPower)
 * gets no bloom and everything else gets the default. null means no bloom.
 */
export function pickBloom(search: string, lowPower: boolean): BloomLook | null {
	const value = new URLSearchParams(search).get('bloom')?.trim().toLowerCase();
	if (value === 'off') return null;
	if (value && Object.hasOwn(BLOOMS, value)) return BLOOMS[value as BloomId];
	return lowPower ? null : BLOOMS[DEFAULT_BLOOM];
}

/** The Earth's brightest sunlit clouds, displayed luma: bloom must stay above it. */
export const CLOUD_LUMA = 0.87;

/**
 * The threshold to hand Babylon's bloom. Its highlight pass raises the value it
 * is given to 1/2.2 before comparing it with the frame's luma, so a displayed
 * luma is lowered by the same power first.
 */
export function bloomThreshold(look: BloomLook): number {
	return look.threshold ** 2.2;
}

/** Below this a blur is not worth its pass. */
const MIN_KERNEL = 4;

/**
 * The blur kernel in pixels of the full-size frame for a render `height` px
 * tall. Babylon's kernel is in pixels, so a fixed one would glow twice as wide
 * on a 720p window as on a 1440p one.
 */
export function bloomKernel(look: BloomLook, height: number): number {
	return Math.max(MIN_KERNEL, Math.round(look.kernel * height));
}
