/**
 * The controls hint on a phone (#687): shown for the first moments of a run
 * and whenever the controls change (a mode, getting out on foot, the lift),
 * then faded out on twos and gone, so the line is never a permanent caption
 * over the scene (Taste.md, #187). The stage is written on every device; only
 * the compact phone HUD (ui/theme.css) acts on it, so desktop keeps its line.
 */
export type HintStage = 'shown' | 'fading' | 'gone';

/** How long the hint stays up after the start or a change. */
export const HINT_HOLD_MS = 5000;
/** The fade: three steps of the cockpit's 120 ms (ui/theme.css --ui-steps). */
export const HINT_FADE_MS = 360;

export function createHintFade() {
	let said = '';
	let since: number | null = null;
	return {
		/**
		 * The stage for `key` (what the hint says) at `now` ms. While the HUD is
		 * hidden (`shown` false: the title, the launch, the end screen) the clock
		 * holds at the start, so the player still gets the whole hint.
		 */
		stage(key: string, shown: boolean, now: number): HintStage {
			if (!shown || key !== said || since === null) {
				said = key;
				since = shown ? now : null;
				return 'shown';
			}
			const age = now - since;
			if (age < HINT_HOLD_MS) return 'shown';
			return age < HINT_HOLD_MS + HINT_FADE_MS ? 'fading' : 'gone';
		}
	};
}
