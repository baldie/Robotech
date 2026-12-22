import { beforeAll, describe, expect, it } from 'vitest';
import { encounters } from '../../../tools/regult/gen2/harness';
import type { Lead } from '../../core/guide/lead';
import {
	experimentOf,
	GENERATIONS,
	loadGeneration,
	type Generation,
	type Trial
} from '../../core/guide/regultLab';
import { stepRoam, type RoamTrace } from '../../core/guide/roam';
import { STEP_MS } from '../../core/loop';
import { evidenceLine, evidenceOf, labLines, outcome } from './labReadout';
import { explain, recorder } from './recorder';

/** One witnessed entry (#2115's encounter), watched through the panel's recorder. */
function play(
	trial: Trial | null,
	exit: 'inside' | 'br',
	ms = 16000,
	/** When a car alarm starts in the street (#2498). */
	alarmAt = Infinity
) {
	const e = encounters(7)[2]!;
	const log = recorder();
	let lead: Lead = { ...e.lead, id: 1 };
	log.select(1);
	const traces: (RoamTrace | null)[] = [];
	let now = 0;
	const alarms = () => (now >= alarmAt ? [{ at: e.pts.far! }] : []);
	const rules = {
		...e.rules,
		lab: trial && experimentOf(trial, alarms),
		observe: (id: number | undefined, trace: RoamTrace) => {
			traces.push(trace);
			log.observe(id, trace);
		}
	};
	const from = e.pts.outside!;
	const inside = e.pts.inside!;
	const far = Math.hypot(inside.x - from.x, inside.z - from.z);
	for (let t = 0; t < ms; t += STEP_MS) {
		now = t;
		// Seen at the door, walks in, and from 6 s is wherever `exit` says.
		const k = Math.max(0, Math.min(1, (5.2 * (t - 1500)) / 1000 / far));
		const position =
			t >= 6000
				? e.pts[exit]!
				: { x: from.x + (inside.x - from.x) * k, y: 1, z: from.z + (inside.z - from.z) * k };
		lead = stepRoam(lead, rules, { position, afoot: true, forward: null }, STEP_MS).lead;
		log.tick(t + STEP_MS, [lead], trial?.generation);
	}
	return { lead, log, frames: log.history(), traces };
}

describe('the I panel over a witnessed entry (#2100)', () => {
	const trials = {} as Record<Generation, Trial | null>;
	const runs = {} as Record<Generation, ReturnType<typeof play>>;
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

	it('shows the same evidence, search and choice when the pilot slips out unseen', () => {
		// Up to the first sight again: from then on the histories differ honestly.
		for (const g of GENERATIONS) {
			const gone = play(trials[g], 'br', 8000).frames;
			expect(gone, g).toEqual(runs[g].frames.slice(0, gone.length));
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
		for (const g of ['gen1', 'gen2'] as const) {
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

/** The same pod after an ordinary loss: seen in the street, then gone with no sound and no way in watched. */
function loseIt(
	trial: Trial | null,
	{
		ms = 12000,
		soundAt = Infinity,
		pickAt = 0
	}: { ms?: number; soundAt?: number; pickAt?: number } = {}
) {
	const e = encounters(7)[2]!;
	const log = recorder();
	let lead: Lead = { ...e.lead, id: 1 };
	log.select(pickAt ? 2 : 1);
	const rules = { ...e.rules, lab: trial && experimentOf(trial, () => []), observe: log.observe };
	const from = e.pts.outside!;
	const gone = { x: from.x, y: 1, z: from.z + 5000 };
	for (let t = 0; t < ms; t += STEP_MS) {
		if (pickAt && t >= pickAt && log.id() !== 1) log.select(1);
		const sound = t >= soundAt && t < soundAt + STEP_MS;
		const quarry = {
			position: t < 2000 ? from : gone,
			afoot: true,
			forward: null,
			...(sound ? { noise: [{ at: from, reach: 1000 }] } : {})
		};
		lead = stepRoam(lead, rules, quarry, STEP_MS).lead;
		log.tick(t + STEP_MS, [lead]);
	}
	return log.history();
}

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
