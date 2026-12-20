import { describe, expect, it } from 'vitest';
import { createPuffs, livePuffs } from '../smoke/puffs';
import {
	CATAPULT_STEAM,
	CATAPULT_STEAM_LOW_POWER,
	catapultSteamPoint,
	catapultSteamTuning,
	emitCatapultSteam,
	pickCatapultSteam
} from './catapultSteam';
import { PROMETHEUS_DECK, createIntro, defaultIntroTuning, stepIntro } from './launch';

describe('pickCatapultSteam', () => {
	it('is off by default and on for on/1/true', () => {
		expect(pickCatapultSteam('')).toBe(false);
		expect(pickCatapultSteam('?catapultsteam=off')).toBe(false);
		expect(pickCatapultSteam('?catapultsteam=0')).toBe(false);
		expect(pickCatapultSteam('?catapultsteam=nonsense')).toBe(false);
		expect(pickCatapultSteam('?catapultsteam=on')).toBe(true);
		expect(pickCatapultSteam('?catapultsteam=1')).toBe(true);
		expect(pickCatapultSteam('?catapultsteam= TRUE ')).toBe(true);
	});
});

describe('catapultSteamTuning', () => {
	it('halves capacity on low power and fades over ~1.5s', () => {
		expect(catapultSteamTuning(false)).toBe(CATAPULT_STEAM);
		expect(catapultSteamTuning(true)).toBe(CATAPULT_STEAM_LOW_POWER);
		expect(CATAPULT_STEAM.capacity).toBe(24);
		expect(CATAPULT_STEAM_LOW_POWER.capacity).toBe(12);
		expect(CATAPULT_STEAM.lifeMs).toBe(1500);
	});
});

describe('catapultSteamPoint', () => {
	it('emits at deck level along PROMETHEUS_DECK.z behind the craft while on the deck', () => {
		const craftX = PROMETHEUS_DECK.bowX - 100;
		const pt = catapultSteamPoint(craftX);
		expect(pt).not.toBeNull();
		expect(pt!.x).toBeLessThan(craftX);
		expect(pt!.y).toBeGreaterThan(PROMETHEUS_DECK.top);
		expect(pt!.z).toBe(PROMETHEUS_DECK.z);
	});

	it('stops emitting once the craft clears the bow', () => {
		expect(catapultSteamPoint(PROMETHEUS_DECK.bowX + 1)).toBeNull();
	});
});

describe('emitCatapultSteam', () => {
	it('emits only during launch while on the deck, then fades out', () => {
		const puffs = createPuffs(CATAPULT_STEAM);
		const title = createIntro('title', defaultIntroTuning);
		expect(emitCatapultSteam(puffs, undefined, 0)).toBe(false);
		expect(emitCatapultSteam(puffs, title, 0)).toBe(false);

		const deck = createIntro('deck', defaultIntroTuning);
		expect(emitCatapultSteam(puffs, deck, 100)).toBe(false);

		const launch = stepIntro(
			deck,
			defaultIntroTuning.deckSeconds * 1000,
			false,
			defaultIntroTuning,
			10
		);
		expect(launch.phase).toBe('launch');
		expect(emitCatapultSteam(puffs, launch, 1000)).toBe(true);
		expect(livePuffs(puffs, 1000)).toBe(1);

		const flight = {
			...launch,
			phase: 'flight' as const,
			craft: {
				...launch.craft,
				position: { ...launch.craft.position, x: PROMETHEUS_DECK.bowX + 20 }
			}
		};
		expect(emitCatapultSteam(puffs, flight, 1200)).toBe(false);
		expect(livePuffs(puffs, 1000 + CATAPULT_STEAM.lifeMs)).toBe(0);
	});
});
