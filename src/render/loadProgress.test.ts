import { describe, expect, it } from 'vitest';
import { createLoadProgress, expectedBytes } from './loadProgress';

const sized = (loaded: number, total: number) => ({ lengthComputable: true, loaded, total });
const unsized = (loaded: number) => ({ lengthComputable: false, loaded, total: 0 });

function track(sizes: readonly (number | undefined)[]) {
	const seen: number[] = [];
	const progress = createLoadProgress(sizes, (f) => seen.push(f));
	return { progress, seen, last: () => seen[seen.length - 1] ?? 0 };
}

/** The vermillion slice today: a 94,628-byte JSON in front of 2.45 MB of bin and textures. */
const JSON_BYTES = 94_628;
const MODEL_BYTES = 2_547_145;

describe('createLoadProgress', () => {
	it('does not read full when only the glTF JSON has arrived (#71)', () => {
		const { progress, last } = track([MODEL_BYTES]);
		// The JSON reports its own Content-Length: that is not the model's.
		progress.update(0, 'scene.gltf', sized(JSON_BYTES, JSON_BYTES));
		expect(last()).toBeCloseTo(JSON_BYTES / MODEL_BYTES, 3);
		// The bin joins the sum: the bar climbs with its bytes.
		progress.update(0, 'scene.bin', sized(500_000, 1_130_845));
		expect(last()).toBeCloseTo((JSON_BYTES + 500_000) / MODEL_BYTES, 3);
	});

	it('weighs each file by its bytes, not as an equal share', () => {
		const { progress, last } = track([3_000_000, 1_000_000]);
		progress.done(1);
		expect(last()).toBeCloseTo(0.25, 6);
		progress.update(0, 'file', sized(1_500_000, 3_000_000));
		expect(last()).toBeCloseTo(0.625, 6);
	});

	it('counts bytes without Content-Length against the expected size', () => {
		const { progress, last } = track([2_000_000]);
		progress.update(0, 'file', unsized(500_000));
		expect(last()).toBeCloseTo(0.25, 6);
		progress.update(0, 'file', unsized(1_000_000));
		expect(last()).toBeCloseTo(0.5, 6);
	});

	it('keeps moving, short of whole, when the expected size was too small', () => {
		const { progress, seen, last } = track([1_000_000]);
		for (const loaded of [900_000, 1_000_000, 1_500_000, 3_000_000, 1e9]) {
			progress.update(0, 'file', unsized(loaded));
			expect(last()).toBeLessThan(1);
		}
		// Every step past the estimate still moved the bar.
		expect(seen.length).toBe(5);
		progress.done(0);
		expect(last()).toBe(1);
	});

	it('sums the requests of a file, each counted once at its latest bytes', () => {
		const { progress, last } = track([1_000_000]);
		progress.update(0, 'a.webp', unsized(100_000));
		progress.update(0, 'scene.bin', unsized(200_000));
		progress.update(0, 'a.webp', unsized(150_000));
		expect(last()).toBeCloseTo(0.35, 6);
		// A request that reports fewer bytes (a retry) does not pull the bar back.
		progress.update(0, 'a.webp', unsized(10_000));
		expect(last()).toBeCloseTo(0.35, 6);
	});

	it('moves with the first request to report, without waiting for the others (#71)', () => {
		// Babylon's own sum stays silent until every open request has reported once.
		const { progress, last } = track([1_000_000]);
		progress.update(0, 'scene.bin', sized(300_000, 800_000));
		expect(last()).toBeCloseTo(0.3, 6);
	});

	it('trusts server totals larger than the expected size', () => {
		const { progress, last } = track([1_000_000]);
		progress.update(0, 'a.webp', sized(0, 1_000_000));
		progress.update(0, 'scene.bin', sized(1_000_000, 3_000_000));
		expect(last()).toBeCloseTo(0.25, 6);
	});

	it('moves without Content-Length or an expected size: bytes creep the bar, short of done', () => {
		const { progress, last } = track([undefined, undefined]);
		progress.update(0, 'file', unsized(200_000));
		const early = last();
		expect(early).toBeGreaterThan(0);
		progress.update(0, 'file', unsized(2_000_000));
		expect(last()).toBeGreaterThan(early);
		progress.update(0, 'file', unsized(1e12));
		expect(last()).toBeLessThan(0.5);
	});

	it('counts a file whole once it has loaded, whatever it reported', () => {
		const { progress, last } = track([MODEL_BYTES, 1_000_000]);
		progress.update(0, 'file', sized(JSON_BYTES, JSON_BYTES));
		progress.done(0);
		expect(last()).toBeLessThan(1);
		progress.done(1);
		expect(last()).toBe(1);
	});

	it('never goes backwards', () => {
		const { progress, seen } = track([100, 1000]);
		progress.update(0, 'file', sized(80, 100));
		progress.update(0, 'other', sized(10, 1000)); // a later request, with a larger total
		progress.update(1, 'file', unsized(5_000_000));
		progress.update(1, 'file', sized(1, 100));
		progress.done(0);
		progress.done(1);
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1]!);
		expect(seen[seen.length - 1]).toBe(1);
	});
});

describe('expectedBytes', () => {
	const manifest = [
		{ id: 'vermillion', variant: 'rig', bytes: 5_936_057 },
		{ id: 'vermillion', variant: 'slice', bytes: 2_547_145 },
		{ id: 'sdf1', variant: 'slice', bytes: 1_022_636 }
	];

	it('reads the variant the scene loads', () => {
		expect(expectedBytes(manifest, 'vermillion', 'slice')).toBe(2_547_145);
		expect(expectedBytes(manifest, 'sdf1', 'slice')).toBe(1_022_636);
	});

	it('is unknown for a model the manifest does not list', () => {
		expect(expectedBytes(manifest, 'veritech', 'slice')).toBeUndefined();
	});
});
