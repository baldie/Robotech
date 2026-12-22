// The visual check's judgement (#107), engine-free so it is unit tested.
//
// SwiftShader is not bit-stable at polygon edges and in noise-like textures, so
// a per-pixel comparison either flakes or needs a threshold so loose it misses
// real damage. Comparing the mean difference over small blocks averages the
// edge speckle away while a missing wing, a black material or a vanished HUD
// readout still moves a whole block.

export interface Image {
	width: number;
	height: number;
	/** RGBA, 8 bits a channel, row-major. */
	data: Uint8Array;
}

export interface CompareOptions {
	/** Block edge in pixels. */
	block: number;
	/** A block fails when its mean per-pixel difference (0-255, worst channel) exceeds this. */
	blockThreshold: number;
	/** The image passes with at most this many failing blocks. */
	maxBlocks: number;
}

export interface Comparison {
	pass: boolean;
	sizeMismatch: boolean;
	failedBlocks: number;
	/** The largest block mean seen, 0-255: how close the image came to failing. */
	worstBlock: number;
	/** The actual image dimmed to grey, failing blocks tinted red. */
	diff: Image;
}

export function compareImages(expected: Image, actual: Image, opts: CompareOptions): Comparison {
	const { width, height } = actual;
	const diff: Image = { width, height, data: new Uint8Array(width * height * 4) };
	if (expected.width !== width || expected.height !== height) {
		diff.data.fill(255);
		return { pass: false, sizeMismatch: true, failedBlocks: 0, worstBlock: 255, diff };
	}
	const a = expected.data,
		b = actual.data,
		out = diff.data;
	for (let i = 0; i < width * height; i++) {
		const o = i * 4;
		const grey = Math.round((b[o]! * 0.3 + b[o + 1]! * 0.59 + b[o + 2]! * 0.11) * 0.35);
		out[o] = out[o + 1] = out[o + 2] = grey;
		out[o + 3] = 255;
	}
	let failedBlocks = 0,
		worstBlock = 0;
	for (let by = 0; by < height; by += opts.block) {
		for (let bx = 0; bx < width; bx += opts.block) {
			const x1 = Math.min(bx + opts.block, width),
				y1 = Math.min(by + opts.block, height);
			let sum = 0;
			for (let y = by; y < y1; y++) {
				for (let x = bx; x < x1; x++) {
					const o = (y * width + x) * 4;
					sum += Math.max(
						Math.abs(a[o]! - b[o]!),
						Math.abs(a[o + 1]! - b[o + 1]!),
						Math.abs(a[o + 2]! - b[o + 2]!)
					);
				}
			}
			const mean = sum / ((x1 - bx) * (y1 - by));
			worstBlock = Math.max(worstBlock, mean);
			if (mean <= opts.blockThreshold) continue;
			failedBlocks++;
			for (let y = by; y < y1; y++) {
				for (let x = bx; x < x1; x++) {
					const o = (y * width + x) * 4;
					out[o] = Math.min(255, 160 + out[o]!);
					out[o + 1] = out[o + 1]! >> 1;
					out[o + 2] = out[o + 2]! >> 1;
				}
			}
		}
	}
	return {
		pass: failedBlocks <= opts.maxBlocks,
		sizeMismatch: false,
		failedBlocks,
		worstBlock: Math.round(worstBlock * 10) / 10,
		diff
	};
}
