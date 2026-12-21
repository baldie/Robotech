import { describe, expect, it } from 'vitest';
import { BLOOMS } from '../bloom/looks';
import { SIGN_INKS } from './build';
import { EMBLEM_COLOUR } from './emblem/emblemColour';
import { shutterTexels } from './shutterTexture';

// #1248: unlit surfaces are drawn at their own colour, so one past bloom's
// threshold glows like a lamp. Signs' letters smeared into the glow and shut
// doors blew out. Neither is a light: both stay under every look's threshold.

/** Displayed luma, as Babylon's highlight pass weighs it. */
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const lowest = Math.min(...Object.values(BLOOMS).map((l) => l.threshold));
/** Headroom under the threshold, for filtering and the haze. */
const UNDER = lowest - 0.03;

describe('unlit signs and doors stay under bloom (#1248)', () => {
	it('letters every shop sign in an ink that does not bloom', () => {
		for (const ink of SIGN_INKS) {
			const n = parseInt(ink.slice(1), 16);
			const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((c) => c / 255);
			expect(luma(r!, g!, b!), ink).toBeLessThan(UNDER);
		}
	});

	it('paints no texel of a door leaf bright enough to bloom', () => {
		const t = shutterTexels();
		let brightest = 0;
		for (let i = 0; i < t.length; i += 4)
			brightest = Math.max(brightest, luma(t[i]! / 255, t[i + 1]! / 255, t[i + 2]! / 255));
		expect(brightest).toBeLessThan(UNDER);
	});

	it('paints the UN Spacy emblem in colours that do not bloom over the pilot (#2446)', () => {
		for (const [name, c] of Object.entries(EMBLEM_COLOUR))
			expect(luma(c[0], c[1], c[2]), name).toBeLessThan(UNDER);
	});
});
