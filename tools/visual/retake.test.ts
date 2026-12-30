import { describe, expect, it } from 'vitest';
import { unexpectedErrors } from '../release/console.ts';
import { onlyLate, retriedReport, takeShot, type Taken } from './retake.ts';

const fine: Taken = { errors: [], unsettled: [], layout: [] };
/** A capture whose wait on each of `loads` ran out, as capture.ts reports it. */
const late = (...loads: string[]): Taken => ({
	errors: loads.map((what) => `${what} not settled after 8000 ms: the shot may miss it`),
	unsettled: loads,
	layout: []
});

/** Runs `takes` in order, saying how many were used. */
async function run(takes: Taken[], pictureFine = true) {
	let used = 0;
	let retriedFor: string[] = [];
	const taken = await takeShot(
		async () => takes[used++]!,
		() => pictureFine,
		(loads) => (retriedFor = loads)
	);
	return { taken, retriedFor, used };
}

describe('takeShot (#3898)', () => {
	it.each(['backdrop', 'city props', 'breach'])(
		'passes a shot whose %s ran out once and settled on the second try',
		async (load) => {
			const { taken, retriedFor, used } = await run([late(load), fine]);
			expect(used).toBe(2);
			expect(unexpectedErrors(taken.errors)).toEqual([]);
			expect(retriedFor).toEqual([load]);
		}
	);

	it('fails a shot that runs out twice, and never tries a third time', async () => {
		const { taken, retriedFor, used } = await run([late('breach'), late('breach'), fine]);
		expect(used).toBe(2);
		expect(unexpectedErrors(taken.errors)).toHaveLength(1);
		expect(retriedFor).toEqual(['breach']);
	});

	it('takes a good shot once', async () => {
		expect(await run([fine, fine])).toEqual({ taken: fine, retriedFor: [], used: 1 });
	});

	it('never retries a picture that differs, slow load or not', async () => {
		expect((await run([fine, fine], false)).used).toBe(1);
		const { taken, used } = await run([late('city props'), fine], false);
		expect(used).toBe(1);
		expect(unexpectedErrors(taken.errors)).toHaveLength(1);
	});

	it('never retries any other console error, slow load or not', async () => {
		const broken = { ...fine, errors: ['TypeError: x is undefined'] };
		expect((await run([broken, fine])).used).toBe(1);
		const both = late('breach');
		both.errors.push('TypeError: x is undefined');
		expect((await run([both, fine])).used).toBe(1);
	});

	it('never retries touch controls that overlap', () => {
		expect(onlyLate(late('breach'), true)).toBe(true);
		expect(onlyLate({ ...late('breach'), layout: ['#jump overlaps #fire'] }, true)).toBe(false);
	});

	it('lets a capture that throws (stuck, too slow) fail at once', async () => {
		let used = 0;
		const stuck = async (): Promise<Taken> => {
			used++;
			throw new Error('stuck at frame 3');
		};
		await expect(
			takeShot(
				stuck,
				() => true,
				() => {}
			)
		).rejects.toThrow('stuck');
		expect(used).toBe(1);
	});
});

describe('retriedReport (#3898)', () => {
	it('names every retried shot and what it waited on', () => {
		const line = retriedReport([
			{ name: 'city-roofs', loads: ['city props'] },
			{ name: 'deck', loads: ['backdrop', 'breach'] }
		]);
		expect(line).toContain('city-roofs (city props)');
		expect(line).toContain('deck (backdrop, breach)');
	});

	it('says nothing when no shot was', () => {
		expect(retriedReport([])).toBeNull();
	});
});
