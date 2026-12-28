import { describe, expect, it } from 'vitest';
import {
	biomeName,
	cardCover,
	cardHolds,
	defaultCardTuning,
	FADE_STEPS,
	pickBiomeCard,
	startCard,
	loadingCovers,
	stepCard,
	type BiomeCard,
	type CardTuning
} from './card';
import { STEP_MS } from '../loop';

function run(
	card: BiomeCard,
	steps: number,
	ready: boolean,
	tuning: CardTuning = defaultCardTuning
) {
	for (let i = 0; i < steps; i++) card = stepCard(card, ready, tuning);
	return card;
}
const stepsFor = (ms: number) => Math.ceil(ms / STEP_MS);

describe('the biome card (#1756)', () => {
	it('is on for everyone, off only by its kill switch (#2021)', () => {
		expect(pickBiomeCard('')).toBe(true);
		expect(pickBiomeCard('?biomecard=on')).toBe(true);
		expect(pickBiomeCard('?biomecard=off')).toBe(false);
	});

	it('holds black through the minimum even when everything is ready', () => {
		const card = run(startCard(), stepsFor(defaultCardTuning.minMs) - 1, true);
		expect(card.phase).toBe('black');
		expect(cardHolds(card)).toBe(true);
		expect(cardCover(card)).toBe(1);
	});

	it('holds black while the renderer is not ready, past the minimum', () => {
		const card = run(startCard(), stepsFor(defaultCardTuning.capMs) - 2, false);
		expect(card.phase).toBe('black');
	});

	it('fades once ready and past the minimum, then opens', () => {
		let card = run(startCard(), stepsFor(defaultCardTuning.minMs), true);
		expect(card.phase).toBe('fade');
		expect(card.capped).toBe(false);
		expect(cardHolds(card)).toBe(true);
		card = run(card, stepsFor(defaultCardTuning.fadeMs) / 2, true);
		const mid = cardCover(card);
		expect(mid).toBeGreaterThan(0);
		expect(mid).toBeLessThan(1);
		card = run(card, stepsFor(defaultCardTuning.fadeMs), true);
		expect(card.phase).toBe('open');
		expect(cardHolds(card)).toBe(false);
		expect(cardCover(card)).toBe(0);
	});

	it('gives up waiting at the cap: a slow phone never hangs on black', () => {
		const card = run(startCard(), stepsFor(defaultCardTuning.capMs), false);
		expect(card.phase).toBe('fade');
		expect(card.capped).toBe(true);
	});

	it('cuts instead of fading with no fade time (reduced motion)', () => {
		const cut = { ...defaultCardTuning, fadeMs: 0 };
		const card = run(startCard(), stepsFor(cut.minMs), true, cut);
		expect(card.phase).toBe('open');
	});

	it('fades in even steps, never eased', () => {
		const seen = new Set<number>();
		let card = run(startCard(), stepsFor(defaultCardTuning.minMs), true);
		while (card.phase === 'fade') {
			seen.add(cardCover(card));
			card = stepCard(card, true);
		}
		for (const c of seen) expect((c * FADE_STEPS) % 1).toBeCloseTo(0);
		expect(seen.size).toBeLessThanOrEqual(FADE_STEPS);
	});

	it('names the biomes as David did', () => {
		expect(biomeName('space')).toEqual({ name: 'Prometheus Deck', line: 'Low Earth orbit' });
		expect(biomeName('city')).toEqual({
			name: 'City Section 2',
			line: 'Inside Star Defense Fortress 1 (SDF-1)'
		});
	});

	it('says just Earth for the town, until David names it (#2889)', () => {
		expect(biomeName('earth')).toEqual({ name: 'Earth', line: '' });
	});

	it('no card holds nothing', () => {
		expect(cardHolds(null)).toBe(false);
		expect(cardCover(null)).toBe(0);
	});
});

describe('loadingCovers (#3015)', () => {
	it('covers while loading, unless a card is holding; an ended card does not hold', () => {
		const open = { ...startCard('start'), phase: 'open' as const };
		expect(loadingCovers(true, null)).toBe(true);
		expect(loadingCovers(true, open)).toBe(true);
		expect(loadingCovers(true, startCard('arrival'))).toBe(false);
		expect(loadingCovers(false, open)).toBe(false);
		expect(loadingCovers(undefined, null)).toBe(false);
	});
});
