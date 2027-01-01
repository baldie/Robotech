import { describe, expect, it } from 'vitest';
import {
	currentVoice,
	fadeMusic,
	endVoice,
	MUSIC_MIX,
	NO_MUSIC,
	requestMusic,
	stepMix,
	swapMusic,
	voiceGain,
	type MusicMix
} from './musicMix';
import { WAVES } from '../waves/waves';

const STEP = 20;
/** `ms` later, and the tracks heard on the way, never asking for anything. */
function later(mix: MusicMix, ms: number): MusicMix {
	for (let t = 0; t < ms; t += STEP) mix = stepMix(mix, STEP);
	return mix;
}
const urls = (mix: MusicMix) => mix.voices.map((v) => v.url);
const calm = swapMusic(NO_MUSIC, { url: 'calm', battle: false });
const battle = swapMusic(NO_MUSIC, { url: 'battle', battle: true });
const FADE = MUSIC_MIX.fadeMs + STEP;

describe('the soundtrack between tracks (#4101)', () => {
	it('outside battle, fades to silence over 5 s without overlap', () => {
		const mix = requestMusic(calm, { url: 'stealth', battle: false });
		expect(urls(mix)).toEqual(['calm']);
		expect(later(mix, 2500).voices[0]!.level).toBeCloseTo(0.5);
		expect(urls(later(mix, 4900))).toEqual(['calm']);
		expect(urls(later(mix, FADE))).toEqual([]);
	});

	it('crossfades into battle at once, and between battle tracks', () => {
		let mix = requestMusic(calm, { url: 'battle', battle: true });
		expect(urls(mix)).toEqual(['calm', 'battle']);
		mix = later(mix, 2500);
		expect(mix.voices.map((v) => v.level)).toEqual([
			expect.closeTo(0.5) as number,
			expect.closeTo(0.5) as number
		]);
		mix = later(mix, 2520);
		expect(urls(mix)).toEqual(['battle']);
		expect(mix.voices[0]!.level).toBe(1);
		mix = requestMusic(mix, { url: 'danger', battle: true });
		expect(urls(mix)).toEqual(['battle', 'danger']);
	});

	it('battle begun while exploration music fades out still crossfades', () => {
		const fading = later(requestMusic(calm, { url: 'stealth', battle: false }), 2000);
		const mix = requestMusic(fading, { url: 'battle', battle: true });
		expect(urls(mix)).toEqual(['calm', 'battle']);
		expect(currentVoice(mix)!.url).toBe('battle');
	});

	it('a track asked back while it fades comes up again rather than starting twice', () => {
		let mix = later(requestMusic(battle, { url: 'danger', battle: true }), 1000);
		mix = later(requestMusic(mix, { url: 'battle', battle: true }), FADE);
		expect(mix.voices).toMatchObject([{ url: 'battle', level: 1 }]);
	});

	it('never sounds more than three at once', () => {
		let mix = battle;
		for (const url of ['a', 'b', 'c', 'd'])
			mix = later(requestMusic(mix, { url, battle: true }), 100);
		expect(mix.voices).toHaveLength(MUSIC_MIX.most);
		expect(currentVoice(mix)!.url).toBe('d');
	});

	it("battle's end fades its music, even when the same file fits what follows", () => {
		for (const url of ['calm', 'battle', null]) {
			const mix = requestMusic(battle, { url, battle: false });
			expect(urls(mix)).toEqual(['battle']);
			expect(urls(later(mix, FADE))).toEqual([]);
		}
		// A track that carried on into battle counts as its music.
		const kept = requestMusic(calm, { url: 'calm', battle: true });
		expect(currentVoice(requestMusic(kept, { url: 'calm', battle: false }))).toBeNull();
	});

	it('MIA mid-crossfade fades both sides to silence within 5 s, and nothing comes up (#4287)', () => {
		let mix = swapMusic(NO_MUSIC, { url: 'calm', battle: false });
		mix = stepMix(requestMusic(mix, { url: 'battle', battle: true }), 2000);
		const before = mix.voices.map(voiceGain);
		expect(before).toHaveLength(2);
		mix = stepMix(fadeMusic(mix), 1000);
		expect(mix.current).toBeNull();
		mix.voices.forEach((v, k) => expect(voiceGain(v)).toBeLessThan(before[k]!));
		expect(mix.voices).toHaveLength(2);
		expect(stepMix(mix, 4001).voices).toEqual([]);
	});

	it('a track that ends is followed by silence for good, not by itself or another', () => {
		const mix = later(endVoice(calm, calm.current!), 10 * 60_000);
		expect(mix.voices).toEqual([]);
	});

	it('drops events during the quiet interval and starts on one after it', () => {
		const silent = [
			endVoice(calm, calm.current!),
			later(requestMusic(battle, { url: 'calm', battle: false }), FADE)
		];
		for (const start of silent) {
			for (const inBattle of [false, true]) {
				const during = requestMusic(later(start, MUSIC_MIX.quietMs - 200), {
					url: 'next',
					battle: inBattle
				});
				expect(during.voices).toEqual([]);
				// The timer running out does not play what was asked for.
				const after = later(during, 60_000);
				expect(after.voices).toEqual([]);
				expect(urls(requestMusic(after, { url: 'later', battle: inBattle }))).toEqual(['later']);
			}
		}
	});

	it("the quiet interval is over before the city's next wave", () => {
		expect(MUSIC_MIX.fadeMs + MUSIC_MIX.quietMs).toBeLessThan(WAVES.quietMs);
	});
});
