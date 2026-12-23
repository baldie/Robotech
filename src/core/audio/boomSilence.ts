/**
 * Silence before the boom (#2741): the player's Heavy Rocket bursts, and the
 * first round of the Destroid Monster's barrage lands, in no sound at all for
 * about a third of a second. Then the boom plays, and the world comes back
 * under it. Ben Burtt's "audio black hole": the silence makes it the big one.
 *
 * Sound only: what is seen, hit and hurt happens when it always did. Invented,
 * no canon claimed. Off by default (Experimental); every number is a guess for
 * David's ear.
 */

export const BOOM_SILENCE = {
	/** Seconds the world takes to fall silent: fast, but not a click. */
	fallS: 0.03,
	/** Seconds of nothing after that, before the boom. */
	holdS: 0.35,
	/** Seconds the world takes to come back, under the boom. */
	returnS: 0.4,
	/** Seconds to undo a silence cut short (the boss's lock, MIA, a restart). */
	liftS: 0.02,
	/** No other silence this soon (s) after a boom: it would cut the boom off. */
	restS: 1.5
} as const;

/** From the burst to its boom (s). */
export const BOOM_AFTER_S = BOOM_SILENCE.fallS + BOOM_SILENCE.holdS;

/** `?boomsilence=on` (ui/engineAudio, ui/shieldAudio, main.ts): `view`. Off by default (Experimental). */
export function pickBoomSilence(search: string): boolean {
	const raw = new URLSearchParams(search).get('boomsilence')?.trim().toLowerCase();
	return raw === 'on' || raw === '1' || raw === 'true';
}

/** What a `RunStep` says of the big ones, read only. */
export interface BigOneStep {
	readonly missiles?: { readonly bursts: readonly { readonly dumb?: boolean }[] } | undefined;
	readonly beacon?: { readonly landed?: readonly unknown[] } | undefined;
	readonly run: {
		readonly beacon?: { readonly strike: { readonly landed: number } | null } | null | undefined;
	};
}

/**
 * Whether this step has a big one: the player's Heavy Rocket (a `dumb` burst),
 * or the first of a barrage's rounds (every round down so far came down now).
 */
export function bigOne(step: BigOneStep): boolean {
	if (step.missiles?.bursts.some((b) => b.dumb)) return true;
	const now = step.beacon?.landed?.length ?? 0;
	return now > 0 && step.run.beacon?.strike?.landed === now;
}
