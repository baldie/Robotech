/**
 * Is the world covered? (#3304) One answer, for everything that must wait for
 * the picture: the HUD, the buttons, the prompts, the menu, the sounds and the
 * player's hands.
 *
 * The title, the biome card, the join's cover, the arrival's loading screen and
 * its black each cover the world, and each keeps its own state. Nothing else
 * asks them: main.ts hands them all here once a frame, and the answer goes out
 *
 * - on `<body data-covered>`, naming what covers it. One rule (ui/intro.css)
 *   hides everything on the page but the covers under it, so a new button or
 *   prompt waits too without being told. index.html sets it on the first paint,
 *   so it holds before any of this has run;
 * - to the sounds, which are silent until it lifts;
 * - as `on`, for the hands and the menu.
 *
 * It lifts on the frame the picture first shows through, not once the fade has
 * ended, so the picture, the HUD and the sound arrive together.
 */
import { cardCover, type BiomeCard } from '../core/biomeCard/card';

/** What stands between the player and the world, as a frame finds it. */
export interface Covers {
	/** The title is up. */
	readonly title: boolean;
	/** A multiplayer join is behind its cover (ui/mp/joinCover). */
	readonly joining: boolean;
	/** The city is loading behind the doors' black (core/arrival/flow). */
	readonly loading: boolean;
	/** The run's card. */
	readonly card: BiomeCard | null;
	/** The arrival's own black, 1 to 0 (core/arrival `arrivalCover`). */
	readonly black: number;
}

/** What covers it; `boot` until the first frame, `leaving` as the page goes. */
export type CoveredBy = 'boot' | 'leaving' | 'title' | 'joining' | 'loading' | 'card' | 'black';

export interface WorldCover {
	readonly on: boolean;
	/** Once a frame, after everything that can raise or lower a cover. */
	frame(covers: Covers): void;
	/** The page is on its way out (Continue to next level): covered for good. */
	leave(): void;
}

/** What covers the world now, or null when any of the picture shows. */
export function coveredBy(_covers: Covers): CoveredBy | null {
	void cardCover;
	return null;
}

export function createWorldCover(
	_body: { readonly dataset: DOMStringMap },
	_sounds: readonly { cover(covered: boolean): void }[]
): WorldCover {
	return { on: false, frame() {}, leave() {} };
}
