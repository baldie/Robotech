// The opening frame against the real Earth map. It reads a raw source, which
// lives in Git LFS, so it runs in the asset tier, not the edit loop (#814).
import { readFile } from 'node:fs/promises';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { globeUv, toGlobe } from './looks';
import { openingFrame } from './opening.checks';

describe('the surface reads under the clouds (#170: "only the cloud cover shows")', () => {
	const { frame, frameRays, hits } = openingFrame();

	it('puts both land and open sea in the opening frame, not only ocean', async () => {
		// The source specular map: white over water, black over land.
		const { data, info } = await sharp(
			await readFile('assets/source/earth/2k_earth_specular_map.tif')
		)
			.greyscale()
			.raw()
			.toBuffer({ resolveWithObject: true });
		const water = hits.map(({ n }) => {
			const [u, v] = globeUv(toGlobe(frame, n));
			const x = Math.min(info.width - 1, Math.floor(u * info.width));
			const y = Math.min(info.height - 1, Math.floor((1 - v) * info.height));
			return data[y * info.width + x]! > 128;
		});
		expect(hits.length).toBeGreaterThan(frameRays.length / 4);
		const land = water.filter((w) => !w).length / water.length;
		expect(land).toBeGreaterThan(0.15);
		expect(land).toBeLessThan(0.85);
	});
});
