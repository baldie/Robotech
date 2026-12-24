import { beforeAll, describe, expect, it } from 'vitest';
import { GENERATIONS, loadGeneration } from '../../core/guide/regultLab';
import { type RoamTrace } from '../../core/guide/roam';
import { STEP_MS } from '../../core/loop';
import { evidenceLine, evidenceOf, labLines, outcome } from './labReadout';
import { loseIt, play, runs, trials } from './labReadout.checks';
import { explain } from './recorder';

describe('the I panel over a witnessed entry (#2100)', () => {
	beforeAll(async () => {
		for (const g of GENERATIONS) {
			trials[g] = await loadGeneration(g);
			runs[g] = play(trials[g], 'inside');
		}
	});

	it('names the evidence and how long it has searched, under the rules too', () => {
		for (const g of GENERATIONS) {
			const searching = runs[g].frames.filter(
				(f) => f.evidence?.kind === 'watched it enter a building'
			);
			expect(searching.length, g).toBeGreaterThan(60);
			const [first, second] = searching;
			expect(second!.evidence!.ms).toBeGreaterThan(first!.evidence!.ms);
			expect(explain(second!)).toContain('Evidence · watched it enter a building at');
		}
	});

	it('the body does what the policy chose, every step no retreat has it', () => {
		for (const g of ['gen1', 'gen2', 'patient'] as const) {
			const chosen = runs[g].traces.filter((t) => t?.proposal);
			expect(chosen.length, g).toBeGreaterThan(300);
			for (const t of chosen) expect(outcome(t!.proposal!, t!), g).not.toBe('MISMATCH');
		}
	});

	it('owns up when the rules’ building search, not Gen 1’s patrol, walks the body', () => {
		const words = (g: 'gen1' | 'gen2') =>
			runs[g].frames
				.filter((f) => f.trace?.proposal?.choice === 'patrol')
				.map((f) => outcome(f.trace!.proposal!, f.trace!, f.evidence));
		expect(words('gen1')).toContain('overridden: the rules still search the building');
		// Gen 2's patrol is a real one: it dropped the building with the choice.
		expect(new Set(words('gen2'))).toEqual(new Set(['as chosen']));
	});

	it('Gen 2 gives up where Gen 1 searches on, and the panel still says so later', () => {
		expect(runs.gen1.frames.some((f) => f.gaveUp)).toBe(false);
		const quit = runs.gen2.frames.find((f) => f.gaveUp)!;
		expect(quit.gaveUp!.afterMs).toBeGreaterThanOrEqual(3000);
		// The lead is gone from its memory with the choice, not only from the text.
		expect(quit.evidence).toBeNull();
		const later = runs.gen2.frames[runs.gen2.frames.indexOf(quit) + 60]!;
		const text = labLines(trials.gen2!, later.trace, later.gaveUp, later.ms).join('\n');
		expect(text).toMatch(/Gave up a search 1\.0 s ago, after 3\.\d s/);
		runs.gen2.log.select(1);
		runs.gen2.log.tick(STEP_MS, [runs.gen2.lead]);
		expect(runs.gen2.log.latest()?.gaveUp).toBeNull();
	});

	it('Patient Gen 2 is still searching the building past 3 s, and gives up at 8 s (#2887)', () => {
		const quitOf = (g: 'gen2' | 'patient') => runs[g].frames.find((f) => f.gaveUp)!.gaveUp!;
		expect(quitOf('gen2').afterMs).toBeLessThan(3000 + 2 * STEP_MS);
		const quit = quitOf('patient');
		expect(quit.afterMs).toBeGreaterThanOrEqual(8000);
		expect(quit.afterMs).toBeLessThan(8000 + 2 * STEP_MS);
		const between = runs.patient.frames.filter((f) => f.ms > quitOf('gen2').ms && f.ms < quit.ms);
		expect(between.length).toBeGreaterThan(250);
		for (const f of between) expect(f.evidence?.kind).toBe('watched it enter a building');
		// Until Gen 2 leaves, the two are the same pod.
		const shared = (g: 'gen2' | 'patient') =>
			runs[g].frames
				.filter((f) => f.ms < quitOf('gen2').ms)
				.map((f) => ({ ...f, trace: f.trace?.waypoint }));
		expect(shared('patient')).toEqual(shared('gen2'));
	});

	it('lists what was allowed, the objective and both tables’ scores while Gen 2 searches', () => {
		const f = runs.gen2.frames.find((f) => f.trace?.proposal?.lost === 2)!;
		const text = labLines(trials.gen2!, f.trace, f.gaveUp, f.ms).join('\n');
		expect(text).toContain('Gen 2 is driving · gen2-outcome-label-30-s1');
		expect(text).toContain('Objective · search at');
		expect(text).toContain('Allowed · search, give up');
		expect(text).toContain('Search · keep 57% / give up 43%');
		expect(text).toContain('new to it');
		const gen1 = runs.gen1.frames.find((g) => g.ms === f.ms)!;
		expect(labLines(trials.gen1!, gen1.trace, gen1.gaveUp, gen1.ms).join('\n')).not.toMatch(
			/give up/
		);
	});
});

describe('the readout’s words (#2100)', () => {
	it('says when a retreat, not the policy, has the body', () => {
		const trace = (action: RoamTrace['action'], source: string) => ({ action, source });
		expect(outcome({ choice: 'search' }, trace('wary', 'retreat'))).toMatch(/^overridden/);
		expect(outcome({ choice: 'withdraw' }, trace('wary', 'retreat'))).toBe('as chosen');
		expect(outcome({ choice: 'withdraw' }, trace('hunt', 'stand ground'))).toMatch(/^overridden/);
		expect(outcome({ choice: 'search' }, trace('hunt', 'policy'))).toBe('MISMATCH');
	});
	it('has nothing to look for without a lead', () => {
		expect(evidenceOf(undefined)).toBeNull();
		expect(evidenceLine(null)).toBe('Evidence · none');
	});
});

describe('three wrong lines (#2498)', () => {
	it('says so of a pod picked in mid-fade too', () => {
		const all = loseIt(null);
		const pickAt = all.find((f) => f.perception === 'heard')!.ms + 1000;
		const picked = loseIt(null, { pickAt });
		expect(picked[0]!.evidence?.kind).toBe('lost sight of it');
		expect(picked[0]!.evidence).toEqual(all.find((f) => f.ms === picked[0]!.ms)!.evidence);
	});

	it('says "heard something", from 0, once a real sound takes over the fade', () => {
		const quiet = loseIt(null);
		const fade = quiet.find((f) => f.perception === 'heard')!.ms;
		const frames = loseIt(null, { soundAt: fade + 1000, ms: fade + 3000 });
		const first = frames.find((f) => f.evidence?.kind === 'heard something')!;
		expect(first.ms).toBeGreaterThan(fade + 900);
		expect(first.evidence!.ms).toBe(0);
		expect(frames.at(-1)!.evidence!.kind).toBe('heard something');
	});

	it('names the building search when an alarm sounds during it, under Gen 1', async () => {
		const frames = play(await loadGeneration('gen1'), 'inside', 17000, 15500).log.history();
		const alarmed = frames.filter(
			(f) =>
				f.trace?.proposal?.choice === 'investigate' &&
				f.evidence?.kind === 'watched it enter a building'
		);
		expect(alarmed.length).toBeGreaterThan(10);
		expect(new Set(alarmed.map((f) => outcome(f.trace!.proposal!, f.trace!, f.evidence)))).toEqual(
			new Set(['overridden: the rules still search the building'])
		);
	});

	it('drops the give-up line when the generation is switched', async () => {
		const { lead, log } = play(await loadGeneration('gen2'), 'inside');
		const { ms, gaveUp } = log.latest()!;
		expect(gaveUp).not.toBeNull();
		log.tick(ms + STEP_MS, [lead], 'gen2');
		expect(log.latest()!.gaveUp).toEqual(gaveUp);
		log.tick(ms + 2 * STEP_MS, [lead], 'gen1');
		expect(log.latest()!.gaveUp).toBeNull();
	});
});
