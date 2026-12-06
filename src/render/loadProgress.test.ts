import { describe, expect, it } from 'vitest';
import { createLoadProgress } from './loadProgress';

const sized = (loaded: number, total: number) => ({ lengthComputable: true, loaded, total });
const unsized = (loaded: number) => ({ lengthComputable: false, loaded, total: 0 });

function track(files: number) {
	const seen: number[] = [];
	const progress = createLoadProgress(files, (f) => seen.push(f));
	return { progress, seen, last: () => seen[seen.length - 1] ?? 0 };
}

describe('createLoadProgress', () => {
	it('averages each file over the known file count, not the totals reported so far', () => {
		const { progress, last } = track(2);
		// Only the first file has reported: it is half of the load, not all of it.
		progress.update(0, sized(50, 100));
		expect(last()).toBeCloseTo(0.25, 6);
		progress.update(1, sized(10, 1000));
		expect(last()).toBeCloseTo(0.255, 6);
	});

	it('moves without Content-Length: bytes still arriving creep the bar, short of done', () => {
		const { progress, last } = track(2);
		progress.update(0, unsized(200_000));
		const early = last();
		expect(early).toBeGreaterThan(0);
		progress.update(0, unsized(2_000_000));
		expect(last()).toBeGreaterThan(early);
		progress.update(0, unsized(1e12));
		expect(last()).toBeLessThan(0.5);
	});

	it('counts a file whole once it has loaded, whatever it reported', () => {
		const { progress, last } = track(2);
		progress.done(0);
		expect(last()).toBeCloseTo(0.5, 6);
		progress.done(1);
		expect(last()).toBe(1);
	});

	it('never goes backwards', () => {
		const { progress, seen } = track(2);
		progress.update(0, sized(80, 100));
		progress.update(0, sized(10, 1000)); // a later request, with a larger total
		progress.update(1, unsized(5_000_000));
		progress.update(1, sized(1, 100));
		progress.done(0);
		progress.done(1);
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThanOrEqual(seen[i - 1]!);
		expect(seen[seen.length - 1]).toBe(1);
	});
});
