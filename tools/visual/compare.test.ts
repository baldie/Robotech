import { describe, expect, it } from 'vitest';
import { compareImages, type Image } from './compare.ts';

function solid(width: number, height: number, rgb: [number, number, number]): Image {
	const data = new Uint8Array(width * height * 4);
	for (let i = 0; i < width * height; i++) data.set([...rgb, 255], i * 4);
	return { width, height, data };
}

function paint(image: Image, x0: number, y0: number, w: number, h: number, rgb: number[]) {
	for (let y = y0; y < y0 + h; y++)
		for (let x = x0; x < x0 + w; x++) image.data.set([...rgb, 255], (y * image.width + x) * 4);
}

const opts = { block: 16, blockThreshold: 8, maxBlocks: 0 };

describe('compareImages', () => {
	it('passes identical images', () => {
		const a = solid(64, 32, [10, 20, 30]);
		const result = compareImages(a, solid(64, 32, [10, 20, 30]), opts);
		expect(result).toMatchObject({ pass: true, failedBlocks: 0, worstBlock: 0 });
	});

	it('ignores scattered single-pixel noise', () => {
		const a = solid(64, 64, [40, 40, 40]);
		const b = solid(64, 64, [40, 40, 40]);
		// One badly-off pixel per block, as SwiftShader edge noise looks.
		for (let y = 3; y < 64; y += 16)
			for (let x = 5; x < 64; x += 16) paint(b, x, y, 1, 1, [255, 0, 0]);
		expect(compareImages(a, b, opts).pass).toBe(true);
	});

	it('ignores a uniform shift of a few levels', () => {
		const result = compareImages(solid(32, 32, [40, 40, 40]), solid(32, 32, [44, 43, 41]), opts);
		expect(result.pass).toBe(true);
	});

	it('fails a missing patch the size of a HUD readout', () => {
		const a = solid(128, 64, [5, 5, 10]);
		paint(a, 20, 20, 24, 12, [240, 170, 40]);
		const b = solid(128, 64, [5, 5, 10]);
		const result = compareImages(a, b, opts);
		expect(result.pass).toBe(false);
		expect(result.failedBlocks).toBeGreaterThan(0);
	});

	it('fails a size mismatch outright', () => {
		const result = compareImages(solid(32, 32, [0, 0, 0]), solid(32, 16, [0, 0, 0]), opts);
		expect(result).toMatchObject({ pass: false, sizeMismatch: true });
	});

	it('allows up to maxBlocks failing blocks', () => {
		const a = solid(64, 64, [0, 0, 0]);
		const b = solid(64, 64, [0, 0, 0]);
		paint(b, 0, 0, 16, 16, [255, 255, 255]);
		expect(compareImages(a, b, { ...opts, maxBlocks: 1 }).pass).toBe(true);
		expect(compareImages(a, b, { ...opts, maxBlocks: 0 }).pass).toBe(false);
	});

	it('handles edge blocks smaller than the block size', () => {
		const a = solid(20, 20, [0, 0, 0]);
		const b = solid(20, 20, [0, 0, 0]);
		paint(b, 16, 16, 4, 4, [255, 255, 255]);
		const result = compareImages(a, b, opts);
		expect(result.failedBlocks).toBe(1);
		expect(result.worstBlock).toBe(255);
	});

	it('draws a diff that marks failing blocks red over a dimmed actual', () => {
		const a = solid(32, 16, [100, 100, 100]);
		const b = solid(32, 16, [100, 100, 100]);
		paint(b, 16, 0, 16, 16, [0, 0, 0]);
		const { diff } = compareImages(a, b, opts);
		expect(diff.width).toBe(32);
		const at = (x: number, y: number) =>
			Array.from(diff.data.slice((y * 32 + x) * 4, (y * 32 + x) * 4 + 3));
		const calm = at(2, 2);
		const hot = at(20, 2);
		expect(calm[0]).toBe(calm[1]);
		expect(calm[0]).toBeLessThan(100);
		expect(hot[0]).toBeGreaterThan(150);
		expect(hot[1]).toBeLessThan(80);
	});
});
