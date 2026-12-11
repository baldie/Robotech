/**
 * The sound of breaking glass (#363): which shatter plays, when, and how
 * loud. Engine-free; src/ui/glassAudio.ts plays what this says, on the
 * engine's bus, so the Sound mute and the hidden-tab suspend cover it.
 *
 * A ripple of panes must sound like a cascade, not a wash (#225's ear): breaks
 * closer together than `gapMs` share one shatter, a little louder for each it
 * stands for, and each shatter after the first in a run of them is quieter,
 * down to a floor, so the first crack leads and the rest tumble after it.
 *
 * Taste call (taste:audio, David's category): every number here is a guess,
 * and the sounds themselves are placeholders until David's land.
 */

export const SHATTER = {
	/** Breaks closer together than this (ms) share one shatter. */
	gapMs: 55,
	/** Quiet this long (ms) and the next shatter leads a new cascade. */
	cascadeMs: 450,
	/** Each shatter after a cascade's first is this much quieter than the one before... */
	tail: 0.8,
	/** ...down to this. */
	floor: 0.4,
	/** A cascade's first shatter, the crack that leads it, is this much louder. */
	lead: 1.3,
	/** Each extra break a shatter stands for adds this much, up to `merged` of them. */
	perMerged: 0.06,
	merged: 4,
	/** Metres from the ear at which a shatter is at half its level. */
	halfAt: 45,
	/** Further than this (m) and it is not worth a voice. */
	farthest: 400,
	/** The upper windows ring higher than the big shop panes; and a little either way each time. */
	shopRate: 0.92,
	windowRate: 1.12,
	rateJitter: 0.07,
	/** Shatters sounding at once, at most: the oldest is let go for a new one. */
	voices: { desktop: 3, lowPower: 2 }
} as const;

/** A break, as the ear hears it. */
export interface Heard {
	/** Metres from the ear. */
	readonly distance: number;
	/** A shopfront pane: bigger and lower. */
	readonly shop: boolean;
	/** The building it is a pane of (core/city/glass Pane id), when known. */
	readonly building?: number;
	/** A pane of the building the pilot is hiding in (#719, core/audio/muffle): heard clear. */
	readonly inside?: boolean;
}

/** One shatter to play: which variant, its gain (0..~1.5) and its playback rate. */
export interface Shatter {
	readonly variant: number;
	readonly gain: number;
	readonly rate: number;
	/** The nearest break was `inside` (#719): present, and true, only then. */
	readonly inside?: true;
}

export interface ShatterState {
	/** When the last shatter played (ms), or -Infinity. */
	readonly lastAt: number;
	/** Its place in the cascade (0 the first). */
	readonly index: number;
	readonly lastVariant: number;
	/** Breaks waiting to join the next shatter. */
	readonly held: readonly Heard[];
}

export const SHATTER_IDLE: ShatterState = {
	lastAt: -Infinity,
	index: 0,
	lastVariant: -1,
	held: []
};

/**
 * The breaks heard at `now` (ms): what to play, if anything. Breaks inside the
 * gap are held and join the next shatter. `variants` is how many sounds there
 * are to pick from; `random` 0..1.
 */
export function stepShatter(
	state: ShatterState,
	now: number,
	heard: readonly Heard[],
	variants: number,
	random: () => number
): { state: ShatterState; play: Shatter | null } {
	const audible = heard.filter((h) => h.distance <= SHATTER.farthest);
	const held = audible.length ? [...state.held, ...audible] : state.held;
	if (!held.length || variants <= 0) return { state: { ...state, held: [] }, play: null };
	if (now - state.lastAt < SHATTER.gapMs) return { state: { ...state, held }, play: null };
	const index = now - state.lastAt > SHATTER.cascadeMs ? 0 : state.index + 1;
	const near = held.reduce((a, b) => (b.distance < a.distance ? b : a));
	const cascade = index === 0 ? SHATTER.lead : Math.max(SHATTER.floor, SHATTER.tail ** index);
	const merged = 1 + SHATTER.perMerged * Math.min(held.length - 1, SHATTER.merged);
	const distance = SHATTER.halfAt / (SHATTER.halfAt + near.distance);
	// Never the same sound twice running, when there is a choice.
	let variant = Math.floor(random() * variants) % variants;
	if (variants > 1 && variant === state.lastVariant)
		variant = (variant + 1 + Math.floor(random() * (variants - 1))) % variants;
	const shop = held.some((h) => h.shop);
	const rate =
		(shop ? SHATTER.shopRate : SHATTER.windowRate) * (1 + (random() * 2 - 1) * SHATTER.rateJitter);
	return {
		state: { lastAt: now, index, lastVariant: variant, held: [] },
		play: {
			variant,
			gain: cascade * merged * distance,
			rate,
			...(near.inside ? { inside: true as const } : {})
		}
	};
}
