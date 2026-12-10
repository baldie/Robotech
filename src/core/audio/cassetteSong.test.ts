import { describe, expect, it } from 'vitest';
import {
	pickSongStyle,
	renderSong,
	songFalloff,
	songLength,
	songVoice,
	SONG_VOICE
} from './cassetteSong';

describe("the cassette's placeholder song (#450)", () => {
	for (const style of ['pop', 'ballad'] as const)
		it(`renders a ${style} loop that is the same every time, never clips, and meets itself`, () => {
			const rate = 22050;
			const a = renderSong(rate, style);
			expect(a.length).toBe(songLength(rate, style));
			// Four bars: about 8 s of pop, 12.6 s of ballad.
			expect(a.length / rate).toBeGreaterThan(style === 'pop' ? 8 : 12);
			let peak = 0;
			let energy = 0;
			for (const v of a) {
				peak = Math.max(peak, Math.abs(v));
				energy += v * v;
			}
			expect(peak).toBeCloseTo(0.8, 5);
			expect(Math.sqrt(energy / a.length)).toBeGreaterThan(0.05);
			// The seam: the end and the start are both near silence, so the loop does not click.
			expect(Math.abs(a[a.length - 1]!)).toBeLessThan(0.02);
			expect(Math.abs(a[0]!)).toBeLessThan(0.02);
			expect(renderSong(rate, style)).toEqual(a);
		});

	it('is the synth-pop unless the card picks the ballad', () => {
		expect(pickSongStyle('')).toBe('pop');
		expect(pickSongStyle('?cassettesong=ballad')).toBe('ballad');
		expect(pickSongStyle('?cassettesong=nonsense')).toBe('pop');
	});

	it('is heard loud near the stereo, fading out by its earshot, and panned to its side', () => {
		expect(songFalloff(0)).toBe(1);
		expect(songFalloff(SONG_VOICE.halfAt)).toBeCloseTo(0.5);
		expect(songFalloff(SONG_VOICE.farthest)).toBe(0);
		const ear = {
			eye: { x: 0, y: 0, z: 0 },
			target: { x: 0, y: 0, z: 1 },
			up: { x: 0, y: 1, z: 0 }
		};
		expect(songVoice({ x: 50, y: 0, z: 0 }, ear).pan).toBeGreaterThan(0);
		expect(songVoice({ x: -50, y: 0, z: 0 }, ear).pan).toBeLessThan(0);
		expect(songVoice({ x: 0, y: 0, z: 10 }, null).gain).toBe(0);
	});
});
