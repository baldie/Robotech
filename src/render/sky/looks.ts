/**
 * The space backdrop comes in a few looks so David can compare them in one
 * click: `?stars=a`, `?stars=b`, `?stars=c` (issue #55, decision card linked
 * there). Anything else, or nothing, gets the default.
 */
export type SkyLookId = 'a' | 'b' | 'c';

export interface SkyLook {
	readonly id: SkyLookId;
	readonly name: string;
	/** Stars on the celestial sphere. */
	readonly count: number;
	/** Share of stars pulled into the galactic band, 0 for none. */
	readonly bandShare: number;
	/** Painted backdrop behind the stars, or none (the scene clear colour shows). */
	readonly backdrop: 'none' | 'nebula' | 'navy';
	/** Brightness threshold, 0-1, above which a star gets a four-point glint; 1 disables. */
	readonly glintAbove: number;
	/** How far star colours lean from white toward their temperature tint, 0-1. */
	readonly tint: number;
}

export const LOOKS: Readonly<Record<SkyLookId, SkyLook>> = {
	a: {
		id: 'a',
		name: 'Dense point stars',
		count: 14000,
		bandShare: 0,
		backdrop: 'none',
		glintAbove: 1,
		tint: 0.55
	},
	b: {
		id: 'b',
		name: 'Stars with nebula band',
		count: 14000,
		bandShare: 0.45,
		backdrop: 'nebula',
		glintAbove: 1,
		tint: 0.55
	},
	c: {
		id: 'c',
		name: 'Anime glints on navy',
		count: 7000,
		bandShare: 0,
		backdrop: 'navy',
		glintAbove: 0.62,
		tint: 0.35
	}
};

/** The guess that ships until David answers the card. */
export const DEFAULT_LOOK: SkyLookId = 'b';

/** Reads `stars=` from a URL query string; unknown or missing values fall back to the default. */
export function pickLook(search: string): SkyLook {
	const value = new URLSearchParams(search).get('stars')?.trim().toLowerCase();
	return value && Object.hasOwn(LOOKS, value) ? LOOKS[value as SkyLookId] : LOOKS[DEFAULT_LOOK];
}
