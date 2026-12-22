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
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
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
 * Above this render height the blur runs at half the look's scale (#206): a
 * 2160p frame at the look's scale would pay about eight times the 1080p blur
 * (four times the texels, twice the taps per texel). Halved, it pays about the
 * 1080p cost, and the glow keeps its size: the kernel halves with the scale.
 */
export const HIGH_RES_HEIGHT = 1440;

/** Resolution of the blur targets relative to the frame, for a render `height` px tall. */
export function bloomScale(look: BloomLook, height: number): number {
	return height > HIGH_RES_HEIGHT ? look.scale / 2 : look.scale;
}

/**
 * The blur kernel Babylon actually compiles for a requested one, in blur
 * texels: its ThinBlurPostProcess._nearestBestKernel, copied so the choice can
 * be made (and tested) before Babylon sees it. The best kernels are 4n+1 (5, 9,
 * 13...): they need the fewest taps, (n+1)/2 with linear sampling.
 */
export function bestBlurKernel(texels: number): number {
	const v = Math.round(Math.max(texels, 1));
	for (const k of [v, v - 1, v + 1, v - 2, v + 2]) {
		if (k % 2 !== 0 && Math.floor(k / 2) % 2 === 0 && k > 0) return Math.max(k, 3);
	}
	return Math.max(v, 3);
}

/** Texture reads per pixel in one blur pass (X or Y) of a best `texels` kernel. */
export function blurTaps(texels: number): number {
	return (bestBlurKernel(texels) + 1) / 2;
}

/**
 * The blur kernel to hand Babylon's BloomEffect for a render `height` px tall
 * and blur `scale` (bloomScale), in pixels of the full-size frame. A fixed
 * kernel would glow twice as wide on a 720p window as on a 1440p one, so it
 * follows the height.
 *
 * It is quantised so `kernel × scale` is already one of Babylon's best kernels
 * (#206). Each distinct compiled kernel is a shader program, and Babylon
 * rebuilds the blur's parameters whenever the requested kernel changes at all,
 * so a resize that lands on the same compiled kernel must not change this
 * value. At the look's own scale the result compiles to exactly the kernel the
 * unquantised height × fraction did before, so the glow does not shift.
 *
 * The glow is the same fraction of the frame on WebGL2. On WebGL1 Babylon
 * floors the blur targets to a power of two (alwaysForcePOT), the kernel is
 * counted in those larger texels, and the glow can come out up to about twice
 * as wide.
 */
export function bloomKernel(
	look: BloomLook,
	height: number,
	scale: number = bloomScale(look, height)
): number {
	const ideal = Math.max(MIN_KERNEL, Math.round(look.kernel * height));
	return bestBlurKernel(Math.round(ideal * scale)) / scale;
}
