/**
 * The handover (#180): the step the catapult releases the craft over the bow,
 * control passes to the player. Until then the HUD is held back (intro.css);
 * at the handover it powers up on twos, instrument by instrument, and a brief
 * callout says whose aircraft it is now.
 *
 * Taste call, filed as a decision card; `?cue=` picks:
 *   control (A, default)  the HUD powers up, and "You have control" is called
 *   hud     (B)           the HUD powers up, no words
 *   off     (C)           as before #180: instruments ride the launch, the
 *                         rest appears at the handover, no cue
 *
 * The callout's timing runs on the game's frame delta, which is zero while
 * the menu pauses the run, so it pauses with it.
 * The entrance itself is CSS, keyed on body[data-intro='flight'], and like
 * every animation in the theme it is removed under prefers-reduced-motion:
 * the HUD then simply appears, and the callout still shows, still, as long.
 */
export type HandoverCue = 'control' | 'hud' | 'off';

export const DEFAULT_CUE: HandoverCue = 'control';

const CUES: Record<string, HandoverCue> = {
	control: 'control',
	a: 'control',
	hud: 'hud',
	b: 'hud',
	off: 'off',
	c: 'off'
};

/** `?cue=control|hud|off`, or the card's letter `a|b|c`. Anything else is the default. */
export function pickCue(search: string): HandoverCue {
	const raw = new URLSearchParams(search).get('cue')?.trim().toLowerCase() ?? '';
	return CUES[raw] ?? DEFAULT_CUE;
}

/** The pilot's handover phrase. CSS sets it in the HUD's spaced uppercase. */
export const CALLOUT = 'You have control';
/** How long the callout holds before it steps out. Taste call. */
export const CALLOUT_HOLD_MS = 1800;
/** Its step out: two held steps, on twos. The stylesheet reads it from CALLOUT_OUT_VAR. */
export const CALLOUT_OUT_MS = 240;
/** The custom property createHandover sets, so CSS and the timer share one value. */
export const CALLOUT_OUT_VAR = '--handover-out';

export interface Callout {
	/** Empty when there is nothing to say. */
	text: string;
	/** True for the step out at the end of the hold. */
	leaving: boolean;
}

const NONE: Callout = { text: '', leaving: false };

/** What the callout shows `sinceMs` after the handover; null before it. */
export function handoverCallout(cue: HandoverCue, sinceMs: number | null): Callout {
	if (cue !== 'control' || sinceMs === null) return NONE;
	if (sinceMs >= CALLOUT_HOLD_MS + CALLOUT_OUT_MS) return NONE;
	return { text: CALLOUT, leaving: sinceMs >= CALLOUT_HOLD_MS };
}

/** As much of the callout element as the handover writes to. */
interface CalloutElement {
	textContent: string | null;
	classList: { toggle(name: string, on: boolean): boolean };
	style: { setProperty(name: string, value: string): void };
}

/**
 * Marks the cue on <body data-cue> for the stylesheet, and writes the callout
 * each frame, only when it changes. main.ts calls handedOver() when
 * controlHandedOver (core/run.ts) says the craft left the rails, the same
 * step tilt recentres on (#182).
 */
export function createHandover(
	element: CalloutElement,
	dataset: Record<string, string | undefined>,
	cue: HandoverCue
) {
	dataset['cue'] = cue;
	element.style.setProperty(CALLOUT_OUT_VAR, `${CALLOUT_OUT_MS}ms`);
	let leaving = false;
	/** Ms since the handover; null before it, or after a restart. */
	let since: number | null = null;
	return {
		/** Control just passed to the player: start the callout from 0 ms. */
		handedOver() {
			since = 0;
		},
		/** A restart: back on the deck, nothing called. */
		reset() {
			since = null;
		},
		/** Once a frame, with the game's frame delta (zero while paused). */
		frame(dtMs: number) {
			// Each frame shows the time of the frames before it: the handover's own is 0 ms in.
			const next = handoverCallout(cue, since);
			if (since !== null) since += dtMs;
			if (element.textContent !== next.text) element.textContent = next.text;
			if (next.leaving !== leaving) {
				leaving = next.leaving;
				element.classList.toggle('leaving', leaving);
			}
		}
	};
}

/** The callout in index.html, driven by the URL's `?cue=`. */
export function mountHandover(doc: Document, search: string) {
	return createHandover(
		doc.querySelector<HTMLElement>('#handover')!,
		doc.body.dataset,
		pickCue(search)
	);
}
