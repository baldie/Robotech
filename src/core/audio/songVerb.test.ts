import { describe, expect, it } from 'vitest';
import { SONG_VERB, songImpulse, songVerbEnabled } from './songVerb';

const RATE = 8000;
const energy = (a: Float32Array, from: number, to: number) => {
	let e = 0;
	for (let i = Math.round(from * RATE); i < Math.round(to * RATE); i++) e += a[i]! ** 2;
	return e;
};

describe("Minmei's song's ghost-town reverb (#748)", () => {
	it('is on unless ?songverb=off', () => {
		expect(songVerbEnabled('')).toBe(true);
		expect(songVerbEnabled('?songverb=on')).toBe(true);
		for (const off of ['?songverb=off', '?songverb=0', '?songverb=false'])
			expect(songVerbEnabled(off)).toBe(false);
	});

	it('is a long, wet tail: seconds long, two channels, the same every run', () => {
		expect(SONG_VERB.seconds).toBeGreaterThanOrEqual(2.5);
		expect(SONG_VERB.wet).toBeGreaterThan(0);
		expect(SONG_VERB.wet).toBeLessThan(SONG_VERB.dry);
		const [l, r] = songImpulse(RATE);
		expect(l.length).toBe(Math.round(SONG_VERB.seconds * RATE));
		expect(r.length).toBe(l.length);
		const [l2] = songImpulse(RATE);
		expect(Array.from(l2.slice(0, 2000))).toEqual(Array.from(l.slice(0, 2000)));
		// Left and right are different noises: a wide room, not a mono echo.
		expect(Array.from(l.slice(1000, 1100))).not.toEqual(Array.from(r.slice(1000, 1100)));
		for (const v of [...l, ...r]) expect(Number.isFinite(v)).toBe(true);
	});

	it('starts with the walls’ early reflections, then dies away', () => {
		const [l, r] = songImpulse(RATE);
		// Silent before the first wall's echo.
		const first = Math.min(SONG_VERB.preDelayMs, ...SONG_VERB.reflections.map((x) => x.ms));
		expect(energy(l, 0, (first - 1) / 1000) + energy(r, 0, (first - 1) / 1000)).toBe(0);
		// Each reflection is a tap that stands out of the tail.
		for (const x of SONG_VERB.reflections) {
			const i = Math.round((x.ms / 1000) * RATE);
			expect(Math.max(Math.abs(l[i]!), Math.abs(r[i]!))).toBeGreaterThan(x.level * 0.5);
		}
		// It decays: each half second quieter than the last, near silence at its end.
		const s = SONG_VERB.seconds;
		let last = Infinity;
		for (let t = 0.3; t + 0.5 <= s; t += 0.5) {
			const e = energy(l, t, t + 0.5) + energy(r, t, t + 0.5);
			expect(e).toBeLessThan(last);
			last = e;
		}
		const head = energy(l, 0.25, 0.5);
		const tail = energy(l, s - 0.25, s);
		expect(tail / head).toBeLessThan(1e-4);
	});
});
