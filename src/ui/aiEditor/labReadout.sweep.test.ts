// The slower cases of labReadout.test.ts, moved out of the edit loop (#2713).
import { beforeAll, describe, expect, it } from 'vitest';
import { GENERATIONS, loadGeneration } from '../../core/guide/regultLab';
import { STEP_MS } from '../../core/loop';
import { loseIt, play, runs, trials } from './labReadout.checks';

describe('the I panel over a witnessed entry (#2100)', () => {
	beforeAll(async () => {
		for (const g of GENERATIONS) {
			trials[g] = await loadGeneration(g);
			runs[g] = play(trials[g], 'inside');
		}
	});

	it('plays the same encounter twice the same, for each generation', () => {
		for (const g of GENERATIONS) {
			const again = play(trials[g], 'inside');
			expect(again.lead, g).toEqual(runs[g].lead);
			expect(again.frames, g).toEqual(runs[g].frames);
		}
	});
});

describe('the I panel over a witnessed entry (#2100)', () => {
	beforeAll(async () => {
		for (const g of GENERATIONS) {
			trials[g] = await loadGeneration(g);
			runs[g] = play(trials[g], 'inside');
		}
	});

	it('shows the same evidence, search and choice when the pilot slips out unseen', () => {
		// Up to the first sight again: from then on the histories differ honestly.
		for (const g of GENERATIONS) {
			const gone = play(trials[g], 'br', 8000).frames;
			expect(gone, g).toEqual(runs[g].frames.slice(0, gone.length));
		}
	});
});

describe('three wrong lines (#2498)', () => {
	it('keeps "lost sight of it" and its clock through the alert’s fade', async () => {
		for (const g of GENERATIONS) {
			const frames = loseIt(await loadGeneration(g));
			const fading = frames.filter((f) => f.perception === 'heard' && !f.sees);
			expect(fading.length, g).toBeGreaterThan(60);
			expect(new Set(fading.map((f) => f.evidence?.kind)), g).toEqual(
				new Set(['lost sight of it'])
			);
			const lost = frames.filter((f) => f.evidence);
			for (let k = 1; k < lost.length; k++)
				expect(lost[k]!.evidence!.ms - lost[k - 1]!.evidence!.ms, g).toBeCloseTo(STEP_MS, 6);
		}
	});
});
