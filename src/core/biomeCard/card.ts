/**
 * The biome card (#1756): after the player starts, the screen holds black with
 * the biome's name on it until the renderer is ready, then fades in, and only
 * then does the run's clock start. David asked for it: starting the city
 * quickly showed it build itself in front of the player (trees in space, the
 * street textures, then the buildings).
 *
 *   black -> fade -> open
 *
 * A sim state, not a render trick, and the player's own (#2426): it lives on
 * the run (`Run.card`), raised by an act, and `stepRun` steps it instead of
 * the run on every fixed tick while it holds, so waves, timers and foes have
 * not started when the picture appears. The client steps every tick under it,
 * as it does under a hit-stop (#1604); the page no longer holds the feed of
 * steps. Readiness (shaders compiled, meshes and textures in, frames drawn
 * behind the black) is the renderer's fact, sent once as the `shown` act
 * (render/biomeReady.ts) and kept on the card. The black holds at least
 * `minMs` so the name can be read, and for as long as the load is coming in:
 * the renderer says when it has stalled, and `capMs` of sim time is only the
 * guard behind that.
 *
 * Over a cutscene (#4500) the black alone holds the run: the cutscene plays from
 * the first step that shows it, under the fade, never a frozen picture first.
 *
 * Pure and stepped on fixed simulation steps; no clock of its own.
 */
import { STEP_MS } from '../loop';
import { EPSILON_MS } from '../math';
import type { Biome } from '../city/pick';

export type CardPhase = 'black' | 'fade' | 'open';

/**
 * What raised the card: the run's start, or the arrival into the city (#2006),
 * where the card's black is the arrival's black.
 */
export type CardEntry = 'start' | 'arrival';

export interface BiomeCard {
	readonly phase: CardPhase;
	/** Sim ms spent in this phase. */
	readonly phaseMs: number;
	/** Whether the black gave up waiting (the cap) rather than saw the renderer ready. */
	readonly capped: boolean;
	readonly entry: CardEntry;
	/** The renderer's word that the biome is in (the `shown` act): handed to each step. */
	readonly shown: boolean;
	/** Reduced motion (the player's): the card cuts instead of fading. */
	readonly cut: boolean;
	/** It is over a cutscene, which plays under the fade (#4500); else the fade holds the run too. */
	readonly plays: boolean;
}

export interface CardTuning {
	/** The shortest black, so the name can be read even when everything is in. */
	minMs: number;
	/** The fade from black. 0 cuts (reduced motion). */
	fadeMs: number;
	/** The longest black: past it the card fades in whatever is still loading. */
	capMs: number;
}

/**
 * Scout's guesses on #1756 (about 1.5 s minimum, half a second to a second of fade). Tune by eye.
 * The cap is far past any load that still moves (main.ts BIOME_STALL_MS gives up on one that does
 * not), so it is only the second guard: the card holds until everything has drawn once (#2021,
 * #4500), unless the load stalls.
 */
export const defaultCardTuning: CardTuning = { minMs: 1500, fadeMs: 700, capMs: 180_000 };

/** How many even steps the fade takes: "on twos", stepped, never eased (Decisions/0011). */
export const FADE_STEPS = 8;

/**
 * On for everyone (David, card #2019 → A; #2021). `?biomecard=off` is the kill
 * switch, `view`: the card only covers the screen before the run's clock starts,
 * and the rules never read it. The visual and shot checks turn it off
 * (tools/visual/noCard) so their frames stay the game's, not the black.
 */
export function pickBiomeCard(search: string): boolean {
	return new URLSearchParams(search).get('biomecard')?.trim().toLowerCase() !== 'off';
}

/** A card just raised: all black. */
export function startCard(entry: CardEntry = 'start', cut = false, plays = false): BiomeCard {
	return { phase: 'black', phaseMs: 0, capped: false, entry, shown: false, cut, plays };
}

/** The card's own tuning: the default, its fade cut for reduced motion. */
export function cardTuningOf(card: BiomeCard | null): CardTuning {
	return card?.cut ? { ...defaultCardTuning, fadeMs: 0 } : defaultCardTuning;
}

/** One fixed step of the run's card (core/run): its own readiness and tuning. */
export function stepRunCard(card: BiomeCard): BiomeCard {
	return stepCard(card, card.shown, cardTuningOf(card));
}

/**
 * Every biome entry shows the card (#2006): the frame the run goes into the
 * city through the arrival (core/arrival/flow `entered`) raises it, when it is
 * on. The run is not stepped while it holds, so the arrival through the wall
 * (#594) plays on after the fade, from its start.
 */
export function cardOnEntry(
	on: boolean,
	entered: boolean,
	card: BiomeCard | null,
	cut = false
): BiomeCard | null {
	return on && entered ? startCard('arrival', cut) : card;
}

/**
 * The arrival's black (core/arrival arrivalCover) under a card raised for it:
 * none. The card's black is the arrival's, and its fade the arrival's fade, so
 * no second black follows the card's (#2006).
 */
export function arrivalBlack(card: BiomeCard | null, cover: number): number {
	return card?.entry === 'arrival' ? 0 : cover;
}

/**
 * A retry or replay: a card raised for an arrival is done with, so a retry's
 * arrival in a city already up has its own black back. The start's card stays.
 */
export function cardAfterReset(card: BiomeCard | null): BiomeCard | null {
	return card?.entry === 'arrival' ? null : card;
}

/** One fixed step of the card. `ready` is the renderer's word that the biome is in. */
export function stepCard(
	card: BiomeCard,
	ready: boolean,
	tuning: CardTuning = defaultCardTuning,
	dtMs: number = STEP_MS
): BiomeCard {
	const phaseMs = card.phaseMs + dtMs;
	switch (card.phase) {
		case 'black': {
			const capped = !ready && phaseMs >= tuning.capMs - EPSILON_MS;
			if ((ready && phaseMs >= tuning.minMs - EPSILON_MS) || capped)
				return tuning.fadeMs > 0
					? { ...card, phase: 'fade', phaseMs: 0, capped }
					: { ...card, phase: 'open', phaseMs: 0, capped };
			return { ...card, phaseMs };
		}
		case 'fade':
			return phaseMs >= tuning.fadeMs - EPSILON_MS
				? { ...card, phase: 'open', phaseMs: 0 }
				: { ...card, phaseMs };
		case 'open':
			return card;
	}
}

/** Whether the card holds the run: its clock does not move until the fade has ended, or over a cutscene begun. */
export function cardHolds(card: BiomeCard | null): boolean {
	return !!card && (card.phase === 'black' || (card.phase === 'fade' && !card.plays));
}

/**
 * Whether the page draws its own loading cover (#3015): the arrival is loading and no card
 * is holding the run. A card that has ended (the start's, `open`) still sits on the run.
 */
export function loadingCovers(loading: boolean | undefined, card: BiomeCard | null): boolean {
	return !!loading && !cardHolds(card);
}

/** How black the screen is, 1 to 0, in `FADE_STEPS` even steps. */
export function cardCover(card: BiomeCard | null, tuning: CardTuning = defaultCardTuning): number {
	if (!card || card.phase === 'open') return 0;
	if (card.phase === 'black') return 1;
	const u = Math.min(1, card.phaseMs / Math.max(1, tuning.fadeMs));
	// A cutscene is playing: its first frame already shows, a step less black.
	const gone = Math.floor(u * FADE_STEPS) + (card.plays ? 1 : 0);
	return Math.max(0, 1 - gone / FADE_STEPS);
}

/** What the card says (David's names, #1756): the place, and a smaller line under it. */
export interface CardName {
	readonly name: string;
	readonly line: string;
}

/**
 * The page's first loading line (#3645). City and Space keep the jet fighter and SDF-1 line
 * (index.html's own); Earth has no Veritech and no ship, so it says only where it is going.
 */
export const LOADING_LINE_SHIP = 'Loading jet fighter and Star Defense Fortress 1 (SDF-1)…';
export const LOADING_LINE_EARTH = 'Loading Earth…';
export function loadingLine(biome: Biome): string {
	return biome === 'earth' ? LOADING_LINE_EARTH : LOADING_LINE_SHIP;
}

export function biomeName(biome: Biome): CardName {
	// Just this until David names the place (#2734), with no second line.
	if (biome === 'earth') return { name: 'Earth', line: '' };
	return biome === 'city'
		? { name: 'City Section 2', line: 'Inside Star Defense Fortress 1 (SDF-1)' }
		: { name: 'Prometheus Deck', line: 'Low Earth orbit' };
}
