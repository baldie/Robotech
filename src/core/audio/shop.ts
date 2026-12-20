// The shop's purchase feedback (#2178): distinct cues for a completed purchase
// and a refusal due to insufficient Protoculture. Pure — no Web Audio here.
import type { RunStep } from '../run';

export type ShopClip = 'purchase_completed' | 'purchase_failed';

export interface ShopCue {
	readonly clip: ShopClip;
	readonly gain: number;
}

/**
 * Gains for the two shop cues (#2178): `purchase_completed` is encoded 3 dB down
 * for codec headroom (`tools/audio/sfx-loops.ts`), so its gain sits slightly higher
 * to match `purchase_failed`.
 */
export const SHOP_SOUND = {
	completedGain: 0.75,
	failedGain: 0.65
} as const;

/**
 * Which shop sound to play for this step's `store` result (#2178):
 * - `purchase_completed` once when an item was bought
 * - `purchase_failed` once when a buy was refused for insufficient Protoculture (`short`)
 * - null otherwise (browsing, Ready, or non-short refusals stay silent)
 */
export function shopCue(store: RunStep['store']): ShopCue | null {
	if (!store) return null;
	if (store.bought) return { clip: 'purchase_completed', gain: SHOP_SOUND.completedGain };
	if (store.refused?.why === 'short')
		return { clip: 'purchase_failed', gain: SHOP_SOUND.failedGain };
	return null;
}
