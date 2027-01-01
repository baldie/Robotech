// The colony's cases (#4063): what is staged, that the arms differ in one thing alone, and what is made of a run.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Scout } from '../../../../src/core/earth/scout';
import { played, TEMPERS } from './scorecard.checks';
import { casesOf, KIND_NAMES, planOf, SPLITS, type Case, type KindName } from './scorecard.plan';
import { only, reduce, type Encounter, type Event, type Sample } from './scorecard.reduce';
import { causesOf, countsOf, emergentIn, linksOf, partsAt, type ChainRuns } from './trial.cause';
import { control } from './trial.controls';
import { FIRST, HANDOVER, msAt } from './trial.lay';
import { DIRECTED, HANDSET, weightsHash, weightsOf } from './trial.play';
import { linesOf, reportOf, type Row } from './trial.report';
import { SCRIPTS, scriptHash } from './trial.scripts';
import { groundOf, seedFor, stage } from './trial.sites';
import { audit, jammedAt, tell, type Told } from './trial.tell';

const TOWN = 'development-01';
const seed = seedFor({ town: TOWN, split: 'development' });
const cases = (kind: KindName, total: number, leaders: 0 | 1 = 0) =>
	casesOf('development', [TOWN], [{ total, leaders }], [kind]);
const caseOf = (kind: KindName, variant: string, total: number, leaders: 0 | 1 = 0): Case =>
	cases(kind, total, leaders).find((c) => c.variant === variant)!;

describe('the scripts', () => {
	it('are one a split, none of them told twice', () => {
		const all = KIND_NAMES.flatMap((k) => SPLITS.map((s) => scriptHash(k, s)));
		expect(new Set(all.map(([id]) => id)).size).toBe(40);
		expect(new Set(all.map(([, hash]) => hash)).size).toBe(40);
		for (const k of KIND_NAMES) {
			const four = SPLITS.map((s) => JSON.stringify(SCRIPTS[k][s]));
			expect(new Set(four).size, k).toBe(4);
		}
	});
	it('open no town but a development one', () => {
		for (const split of ['validation', 'final', 'reserve'] as const)
			expect(() => seedFor({ town: `v2-${split}-01`, split })).toThrow('stay shut');
	});
});

describe('the staging', () => {
	it.each(KIND_NAMES)('%s is fair at every size, and its variants begin as one', (kind) => {
		const ground = groundOf(seed);
		for (const { total, leaders } of planOf(kind).sizes) {
			const all = cases(kind, total, leaders).map((c) => stage(c, ground));
			for (const s of all) expect(s.faults, s.case.id).toEqual([]);
			const starts = new Set(all.map((s) => JSON.stringify(s.fixture!.starts)));
			expect(starts.size).toBe(1);
			expect(all[0]!.fixture!.starts).toHaveLength(total);
		}
	});
	it('gives a chain one witness, and hides one link in its broken twin alone', () => {
		const at = (v: string) => stage(caseOf('relay', v, 5), groundOf(seed)).fixture!;
		expect(at('linked').staging.cues[0]!.witnesses).toEqual([1]);
		expect(at('common').staging.cues[0]!.witnesses).toEqual([1, 2, 3]);
		expect(at('broken').staging.cut).toEqual([2, 3]);
		expect(at('broken').hidden).toEqual({ from: 3, of: 2 });
		expect([at('linked').hidden, at('muted').hidden]).toEqual([undefined, undefined]);
	});
});

it('the pilot who passes is out of sight of them all while something goes off before two (#4297)', () => {
	const c = caseOf('passing', 'play', 5, 1);
	const f = stage(c, groundOf(seed)).fixture!;
	const { waitMs } = SCRIPTS.passing.development;
	expect(f.staging.cues[0]).toMatchObject({ as: 'real', witnesses: [1, 2] });
	// Nobody stands nearer to it than those who are meant to see it, at any size.
	const all = stage(caseOf('passing', 'play', 16, 1), groundOf(seed)).fixture!;
	const { nearM } = all.staging.cues[0]!;
	const offs = all.starts.map((s) =>
		Math.hypot(s.x - all.script[0]!.at.x, s.z - all.script[0]!.at.z)
	);
	expect(Math.min(...offs)).toBeGreaterThan(nearM - 0.1);
	const out = Math.min(...f.hands.map((b) => b.from));
	expect(msAt(out)).toBeCloseTo(msAt(FIRST) + waitMs, 0);
	const run = (arm: 'directed' | 'candidate') => tell(c, f, seed, { arm, ticks: out });
	const [was, now] = [run('directed'), run('candidate')];
	expect(now.encounter.before).toBe(was.encounter.before);
	for (const t of [was, now]) {
		expect(t.playing.run.scouts!.map((s) => s.alert.sees)).toEqual(Array(5).fill(false));
		expect(only(t.encounter.events, 'fail')).toEqual([]);
	}
	// Curiosity has its say before anybody has seen the pilot, and in today's Scouts there is none.
	expect([was.provenance.choices, now.provenance.choices > 0]).toEqual([0, true]);
});

describe('a chain, played', () => {
	const ticks = HANDOVER + 200;
	const play = (variant: string, arm: Parameters<typeof tell>[3]['arm'] = 'candidate') => {
		const c = caseOf('relay', variant, 3);
		return tell(c, stage(c, groundOf(seed)).fixture!, seed, { arm, ticks });
	};
	let linked: Told;
	beforeAll(() => void (linked = play('linked')));

	it('begins as one and the same run in every arm and variant', () => {
		const others = [play('muted'), play('broken'), play('linked', 'directed')];
		for (const o of others) expect(o.encounter.before).toBe(linked.encounter.before);
		const [muted, broken, directed] = others as [Told, Told, Told];
		// Muted, nobody is given the sight of anybody; hidden, the third never has the second in view.
		expect([...muted.tracks.saw.keys()]).toEqual([]);
		const after = (t: Told) => (t.tracks.saw.get('3 2') ?? []).filter((k) => k >= HANDOVER);
		expect(after(linked).length).toBeGreaterThan(0);
		expect(after(broken)).toEqual([]);
		expect(after(muted)).toEqual([]);
		// Today's Scouts sense it as well, and do nothing about it.
		expect(directed.provenance.ways.sight!.who).toBe(1);
		expect(directed.provenance.choices).toBe(0);
		expect(linked.provenance.choices).toBeGreaterThan(0);
	});
	it('is told of whole: one witness, on its tick, and every ms of every Scout', () => {
		const { events, endMs } = linked.encounter;
		const seen = only(events, 'exposure');
		expect(new Set(seen.map((v) => v.id))).toEqual(new Set([1]));
		expect(seen[0]!.t).toBe(msAt(FIRST));
		for (const id of [1, 2, 3]) {
			const own = only(events, 'sample').filter((s) => s.id === id);
			let at = 0;
			for (const s of own) {
				expect(s.t).toBeCloseTo(at, 2);
				at = s.t + s.ms;
			}
			expect(at).toBeCloseTo(endMs, 2);
		}
		expect(only(events, 'fail')).toEqual([]);
		expect(linked.provenance.strays).toEqual([]);
		// The other two never had it, and took notice each of the one before it (#4297).
		const muted = play('muted');
		expect(causesOf(linked, muted).map((e) => [e.id, e.cause])).toEqual([
			[1, 'own senses'],
			[2, 'passed on'],
			[3, 'passed on']
		]);
		expect(causesOf(muted).map((e) => e.id)).toEqual([1]);
		expect(only(play('broken').encounter.events, 'link').filter((v) => v.id === 3)).toEqual([]);
	});
	it('is the same whoever is not there, and replays to the last bit', () => {
		const c = caseOf('relay', 'linked', 3);
		const { fixture } = stage(c, groundOf(seed));
		const { encounter } = audit(c, fixture!, seed, { arm: 'candidate', ticks });
		expect(encounter.again).toBe(encounter.digest);
		expect(encounter.digest).toBe(linked.encounter.digest);
	});
	it('cut short, is no fair record of its case', () => {
		const c = caseOf('relay', 'linked', 3);
		const { staging } = stage(c, groundOf(seed)).fixture!;
		expect(reduce(c, staging, linked.encounter).broken).toEqual(['it stopped early']);
	});
});

it('sight of each other and a Soldier’s words are switched apart, on the same bodies', () => {
	const c = caseOf('leaderless', 'killed', 5, 1);
	const { fixture } = stage(c, groundOf(seed));
	const arms = ['candidate', 'socialMuted', 'orderMuted', 'bothMuted'] as const;
	const four = arms.map((arm) => tell(c, fixture!, seed, { arm, ticks: HANDOVER + 100 }));
	expect(new Set(four.map((t) => t.encounter.before)).size).toBe(1);
	const saw = (t: Told) => [...t.tracks.saw.values()].some((all) => all.some((k) => k >= HANDOVER));
	expect(four.map((t) => [saw(t), t.provenance.told > 0])).toEqual([
		[true, true],
		[false, true],
		[true, false],
		[false, false]
	]);
	// The Soldier is there and has heard the blast in all four: only its words are gone.
	for (const t of four) expect(t.playing.run.scouts!.at(-1)!.alert.state).toBe('heard');
	expect(countsOf(causesOf(four[0]!))['commanded flank']).toBeGreaterThan(0);
});

it('one engine felt by all of them is one cause, and no swarm', () => {
	const held = control('engine', TOWN, seed);
	expect(held.wrong).toEqual([]);
	expect(held.causes).toEqual({ 'common cause': 5 });
});

it('gives each arm the weights its plan names', () => {
	expect(weightsOf('directed')).toBe(DIRECTED);
	expect(weightsOf('candidate')).toBe(HANDSET);
	expect(new Set([DIRECTED, HANDSET].map(weightsHash)).size).toBe(2);
});

// ---- Made-up runs ----

const roster = [1, 2, 3].map((id) => ({ id, role: 'scout' as const }));
const sample = (id: number, t: number, ms: number, act: Sample['act']): Sample => ({
	...{ type: 'sample', id, t, ms, act, moved: 0 }
});
interface Made {
	readonly events?: readonly Event[];
	/** Whom each parted from its twin at, by tick. */
	readonly moved?: Readonly<Record<number, number>>;
	readonly saw?: Readonly<Record<string, readonly number[]>>;
	readonly direct?: Readonly<Record<number, number>>;
	readonly via?: readonly number[];
}
/** A run of ten ticks of three Scouts, as far as anything here reads one. */
function made({ events = [], moved = {}, saw = {}, direct = {}, via = [] }: Made = {}): Told {
	const poses = Float64Array.from(
		Array.from({ length: 10 }, (_, t) =>
			roster.flatMap(({ id }) => [t >= (moved[id] ?? Infinity) ? 1 : 0, 0, 0])
		).flat()
	);
	const numbers = (o: Readonly<Record<number, number>>) =>
		new Map(Object.entries(o).map(([k, v]) => [Number(k), v]));
	const encounter = { case: 'made', roster, events, before: 'one' } as unknown as Encounter;
	return {
		encounter,
		provenance: { via },
		tracks: { poses, saw: new Map(Object.entries(saw)), direct: numbers(direct), told: new Map() }
	} as unknown as Told;
}

describe('whose doing it was', () => {
	const notices = (id: number, t: number) => [
		sample(id, 0, t, 'rounds'),
		sample(id, t, 1000, 'notice'),
		sample(id, t + 1000, 5000, 'rounds')
	];
	const passed = [
		...[1, 2, 3].flatMap((id) => notices(id, id * 1000)),
		{ type: 'exposure', t: 900, id: 1, cue: 1 },
		{ type: 'link', t: 1900, id: 2, from: 1 },
		{ type: 'link', t: 2900, id: 3, from: 2 }
	] as const;
	const sorted = (list: readonly Event[]) => [...list].sort((a, b) => a.t - b.t);

	it('is word passed on only against a run where nobody saw anybody', () => {
		const run = made({ events: sorted(passed) });
		const alone = made({ events: sorted([...notices(1, 1000), passed[9]!]) });
		expect(causesOf(run, alone).map((e) => e.cause)).toEqual([
			...['own senses', 'passed on', 'passed on']
		]);
		expect(emergentIn(causesOf(run, alone))).toBe('candidate');
		expect(causesOf(run).map((e) => e.cause)).toEqual(['own senses', 'unproven', 'unproven']);
		// It would have noticed all the same: then what it saw did nothing.
		const anyway = made({
			events: sorted([...notices(2, 2500), { type: 'exposure', t: 2400, id: 2, cue: 1 }])
		});
		expect(causesOf(run, anyway).map((e) => e.cause)[1]).toBe('unproven');
	});
	it('is nobody’s where all of them turn at one cue, or for nothing', () => {
		const at = [1, 2, 3].flatMap((id) => notices(id, 1000));
		const cue = [1, 2, 3].map((id) => ({ type: 'exposure', t: 900, id, cue: 1 }) as const);
		const all = causesOf(made({ events: sorted([...at, ...cue]) }));
		expect([countsOf(all), emergentIn(all)]).toEqual([{ 'common cause': 3 }, 'none']);
		const nothing = made({ events: sorted(at) });
		expect(countsOf(causesOf(nothing))).toEqual({ unfounded: 3 });
		const seen = { ...nothing, provenance: { ...nothing.provenance, player: true } };
		expect(countsOf(causesOf(seen))).toEqual({ 'the player': 3 });
	});
	it('is the Soldier’s where they were sent, round both sides or not', () => {
		const events = sorted([1, 2].flatMap((id) => [sample(id, 0, 900, 'called')]));
		const all = causesOf(made({ events, via: [1] }));
		expect([countsOf(all), emergentIn(all)]).toEqual([
			{ 'commanded flank': 1, commanded: 1 },
			'none'
		]);
	});
});

describe('a chain, link by link', () => {
	const still = made();
	const saw = { '2 1': [3], '3 2': [5] };
	const runs = (own: Partial<ChainRuns>): ChainRuns => ({
		...{ cue: made({ moved: { 1: 2, 2: 4, 3: 6 }, saw }), still },
		...{ mutedCue: made({ moved: { 1: 2 } }), mutedStill: still },
		...{ cutCue: made({ moved: { 1: 2, 2: 4 } }), cutStill: still },
		...own
	});
	const outcomes = (own: Partial<ChainRuns>) => {
		const r = linksOf('made', [1, 2, 3], runs(own));
		return [...r.links.map((l) => l.outcome), r.whole, r.leaked];
	};
	it('is whole only with each moved by the one before it, in that order', () => {
		expect(partsAt(runs({}).cue, still, 2)).toBe(4);
		expect(outcomes({})).toEqual(['by sight', 'by sight', true, false]);
	});
	it('puts nothing down to sight that has another cause', () => {
		// The second had the cue itself.
		const direct = made({ moved: { 1: 2, 2: 4, 3: 6 }, saw, direct: { 1: 1, 2: 3 } });
		expect(outcomes({ cue: direct })[0]).toBe('direct');
		// It moves as soon with nobody in view: a plant booked, say.
		expect(outcomes({ mutedCue: made({ moved: { 1: 2, 2: 4 } }) })[0]).toBe('another way');
		// Before it had seen the first move; as a step begins is soon enough for that step (#4297).
		const late = { ...saw, '2 1': [4] };
		expect(outcomes({ cue: made({ moved: { 1: 2, 2: 3 }, saw: late }) })[0]).toBe('another way');
		expect(outcomes({ cue: made({ moved: { 1: 2, 2: 3 }, saw }) })[0]).toBe('by sight');
		// The third moves with its link hidden.
		const leaks = outcomes({ cutCue: made({ moved: { 1: 2, 2: 4, 3: 6 } }) });
		expect(leaks).toEqual(['by sight', 'another way', false, true]);
	});
	it('counts as no trial what was never one', () => {
		const eligible = (own: Partial<ChainRuns>) =>
			linksOf('made', [1, 2, 3], runs(own)).links.map((l) => [l.outcome, l.eligible]);
		expect(eligible({ cue: still, cutCue: still })).toEqual([
			['nothing to see', false],
			['nothing to see', false]
		]);
		expect(eligible({ cue: made({ moved: { 1: 2 } }), cutCue: still })[0]).toEqual([
			...['never in view', false]
		]);
		expect(eligible({ cue: made({ moved: { 1: 2 }, saw }), cutCue: still })[0]).toEqual([
			...['unmoved', true]
		]);
	});
});

describe('standing about and being stuck', () => {
	const at = (x: number, z: number) => ({ x, y: 0, z });
	const scout = (id: number, z: number, more: Partial<Scout> = {}): Scout =>
		({
			...{ id, position: at(0, z), heading: 0, speed: 5.5, health: { left: 1, max: 1 } },
			...{ alert: { state: 'unaware' }, mind: { way: [{ x: 0, z: z + 20 }] } },
			...more
		}) as unknown as Scout;
	const free = () => false;
	it('are told apart', () => {
		const was = scout(1, 0);
		const pressed = [was, scout(2, 1)];
		expect(jammedAt(was, was, pressed, free)).toBe(true);
		expect(jammedAt(was, was, [was], () => true)).toBe(true);
		// Alone in the open, or getting on, it is not.
		expect(jammedAt(was, was, [was], free)).toBe(false);
		expect(jammedAt(was, scout(1, 0.09), pressed, free)).toBe(false);
		// Nor is one that means to stand, or that is there.
		expect(jammedAt(was, scout(1, 0, { speed: 0 }), pressed, free)).toBe(false);
		const there = scout(1, 0, { mind: { way: [{ x: 0, z: 1 }] } as never });
		expect(jammedAt(was, there, pressed, free)).toBe(false);
	});
});

describe('the report', () => {
	const own = cases('notice', 1);
	const staged = new Map(
		own.map((c) => {
			const { fixture, faults } = stage(c, groundOf(seed));
			return [c.id, { staging: fixture!.staging, faults }] as const;
		})
	);
	const row = (c: Case, arm: Row['arm'], before = 'one'): Row => ({
		...{ case: c.id, arm, suspects: [], causes: {} },
		encounter: { ...played(c, staged.get(c.id)!.staging, arm, TEMPERS.sound, 'one table'), before },
		provenance: {
			...{
				ways: {},
				player: false,
				strays: [],
				dropped: 0,
				told: 0,
				via: [],
				choices: 0,
				bySight: 0,
				acts: { open: 0, held: 0, weighed: 0, settled: [], offered: {}, chose: {}, ran: {} }
			}
		},
		time: { up: 1, resting: 1, jammed: 0, aimless: 0, tending: 0, moving: 0, noticing: 0 }
	});
	it('scores nothing with a run missing, and says which', () => {
		const r = reportOf(own, staged, [row(own[0]!, 'directed')]);
		const [arm] = r.arms;
		expect([r.planned, r.eligible, arm!.composite, arm!.missing.length]).toEqual([3, 3, null, 2]);
		expect([arm!.scored, arm!.cells]).toEqual([0, 1]);
		expect(linesOf(r).join('\n')).toContain('composite none');
		const whole = reportOf(
			own,
			staged,
			own.map((c) => row(c, 'directed'))
		).arms[0]!;
		expect([whole.scored, whole.chances, whole.missing]).toEqual([1, { notice: 1 }, []]);
		expect(whole.saturation.responsive).toEqual({ cells: 1, top: 1, bottom: 0 });
	});
	it('takes a whole cell out for every arm where one of it cannot be staged', () => {
		const lame = new Map(staged).set(own[1]!.id, { staging: null as never, faults: ['no ground'] });
		const r = reportOf(own, lame, [row(own[0]!, 'directed')]);
		expect([r.eligible, r.ineligible]).toEqual([0, [{ case: own[1]!.id, why: ['no ground'] }]]);
		expect(r.arms[0]!.missing).toEqual([]);
	});
	it('pairs two arms only where they began alike', () => {
		const both = (before: string) => [
			...own.map((c) => row(c, 'directed')),
			...own.map((c) => row(c, 'reference', before))
		];
		expect(reportOf(own, staged, both('one')).pairs[0]).toMatchObject({ whole: 1, of: 1 });
		expect(reportOf(own, staged, both('two')).pairs[0]).toMatchObject({ whole: 0, of: 1 });
	});
});
