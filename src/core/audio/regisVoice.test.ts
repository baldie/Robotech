import { describe, expect, it } from 'vitest';
import { REGIS } from '../earth/regis';
import { REGIS_WORDS } from '../earth/regisLines';
import {
	regisFalloff,
	regisGain,
	regisHeard,
	REGIS_CLIPS,
	REGIS_VOICE,
	type RegisClip
} from './regisVoice';

const CLIPS = Object.keys(REGIS_CLIPS) as RegisClip[];
const db = (gain: number) => 20 * Math.log10(gain);

describe('the Regis’s voice (#3917)', () => {
	it('has a level for each line she can say, and no other', () => {
		expect([...CLIPS].sort()).toEqual(REGIS_WORDS.map((w) => w.clip).sort());
	});

	it('plays them all as loud as they go, and none too hot', () => {
		for (const clip of CLIPS) {
			const { lufs, peakDb } = REGIS_CLIPS[clip];
			const by = db(regisGain(clip));
			expect(peakDb + by, clip).toBeLessThanOrEqual(REGIS_VOICE.peakDb + 1e-9);
			expect(lufs + by, clip).toBeLessThanOrEqual(REGIS_VOICE.lufs + 1e-9);
			// As loud as it can be with no word of it clipped, or as loud as the rest (#4164).
			const full = [REGIS_VOICE.lufs - lufs, REGIS_VOICE.peakDb - peakDb];
			expect(by, clip).toBeCloseTo(Math.min(...full));
			expect(lufs + by, clip).toBeGreaterThan(REGIS_VOICE.lufs - 8.5);
		}
	});

	it('falls off with distance, and is still heard from as far as she takes one', () => {
		expect(regisFalloff(0)).toBe(1);
		expect(regisFalloff(REGIS_VOICE.near)).toBe(1);
		let last = 1;
		for (let d = 13; d < 170; d++) {
			expect(regisFalloff(d)).toBeLessThan(last);
			last = regisFalloff(d);
		}
		expect(regisFalloff(REGIS_VOICE.far)).toBe(0);
		expect(regisFalloff(Number.NaN)).toBe(0);
		expect(db(regisFalloff(REGIS.reach))).toBeGreaterThan(-4);
	});

	it('comes from the Invid’s side', () => {
		const ear = {
			eye: { x: 0, y: 0, z: 0 },
			target: { x: 0, y: 0, z: 1 },
			up: { x: 0, y: 1, z: 0 }
		};
		expect(regisHeard({ x: 30, y: 0, z: 0 }, ear).pan).toBeGreaterThan(0.5);
		expect(regisHeard({ x: -30, y: 0, z: 0 }, ear).pan).toBeLessThan(-0.5);
		expect(regisHeard({ x: 0, y: 0, z: 30 }, ear).pan).toBeCloseTo(0);
		expect(regisHeard({ x: 0, y: 0, z: 30 }, null)).toEqual({ level: 0, pan: 0 });
	});
});
