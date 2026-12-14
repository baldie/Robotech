import { describe, expect, it } from 'vitest';
import {
	INSERT_NEAR,
	insertVoice,
	musicDuck,
	songFalloff,
	songVoice,
	SONG_VOICE
} from './cassetteSong';

describe("the cassette's song, heard from the stereo (#450, #569)", () => {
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
		expect(songVoice({ x: 0, y: 0, z: 0 }, ear).gain).toBeCloseTo(SONG_VOICE.level);
		expect(songVoice({ x: 0, y: 0, z: 10 }, null).gain).toBe(0);
	});

	it('ducks the soundtrack under it beside the stereo, and not at all out of earshot', () => {
		expect(musicDuck(0)).toBe(1);
		expect(musicDuck(SONG_VOICE.level)).toBeCloseTo(1 - SONG_VOICE.duck);
		// Louder than its level never ducks past the floor.
		expect(musicDuck(SONG_VOICE.level * 2)).toBeCloseTo(1 - SONG_VOICE.duck);
		const half = musicDuck(SONG_VOICE.level * songFalloff(SONG_VOICE.halfAt));
		expect(half).toBeGreaterThan(1 - SONG_VOICE.duck);
		expect(half).toBeLessThan(1);
	});

	it('hears the disc go in at the boombox (#881): full by it, falling off past, panned to its side', () => {
		const ear = {
			eye: { x: 0, y: 0, z: 0 },
			target: { x: 0, y: 0, z: 1 },
			up: { x: 0, y: 1, z: 0 }
		};
		expect(insertVoice({ x: 0, y: 0, z: 3 }, ear)).toEqual({ scale: 1, pan: 0 });
		expect(insertVoice({ x: 0, y: 0, z: 2 * INSERT_NEAR }, ear).scale).toBeCloseTo(0.5, 9);
		expect(insertVoice({ x: 4, y: 0, z: 0 }, ear).pan).toBeCloseTo(SONG_VOICE.panWidth, 9);
		expect(insertVoice({ x: -4, y: 0, z: 0 }, ear).pan).toBeLessThan(0);
		expect(insertVoice({ x: 0, y: 0, z: 3 }, null).scale).toBe(0);
	});
});
