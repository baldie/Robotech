// Experiment C (#3509) sweep: all nine named directed cases with replay determinism,
// plus Arm B vs Arm C and fixed-count replacement through the development obstacle course.
import { describe, expect, it } from 'vitest';
import { DIRECTED_NAMES, runDirected, type DirectedName } from './directed';
import { casesOf, seedsOf } from './protocol';
import { parity } from './protocol.judge';
import { groundOf, play } from './scenarios';

const played = new Map<DirectedName, ReturnType<typeof runDirected>>();
/** The case's first playing, kept for the tests that read it. */
function first(name: DirectedName) {
	const had = played.get(name) ?? runDirected(name);
	played.set(name, had);
	return had;
}

describe('Experiment C directed suite (#3509)', () => {
	// Each case is played once, by its own test, so no one test holds them all (CI is slower than a PC).
	it.each(DIRECTED_NAMES)('plays %s to its end', (name) => {
		expect(first(name).runs.length).toBeGreaterThan(0);
	});

	it('tells scripted flanking from spontaneous splitting', () => {
		// Two-sided flanking separates scripted flanking from spontaneous splitting.
		const flank = first('flank');
		expect(flank.runs[0]!.flanking.scripted).toBe(0);
		expect(flank.runs[1]!.flanking.scripted).toBe(6);
		expect(flank.runs[1]!.flanking.left).toBeGreaterThanOrEqual(2);
		expect(flank.runs[1]!.flanking.right).toBeGreaterThanOrEqual(2);
	});

	it('dismisses Scouts from a lure in C alone', () => {
		// Lure dismissal pulls Scouts off a calling cracked cell in C and not in B.
		const lure = first('lure-dismiss');
		expect(lure.comparison).toMatchObject({
			lured: { B: 4, C: 4 },
			receivedLeave: { B: 0, C: 4 }
		});
		expect((lure.comparison.dismissedFromLure as { B: number; C: number }).B).toBe(0);
		expect((lure.comparison.dismissedFromLure as { B: number; C: number }).C).toBeGreaterThan(0);
	});

	it('has the orders of two Soldiers conflict in C alone', () => {
		// Conflicting equal-rank orders from two Soldiers reassign Scouts between leaders in C.
		const conflict = first('conflict');
		expect(conflict.comparison).toMatchObject({
			leadersIssuingGives: { B: [5, 6], C: [5, 6] },
			scoutsReassignedBetweenLeaders: { B: 0, C: 4 }
		});
	});

	it('leaves Scouts out of range alone', () => {
		// Out-of-range Scouts receive zero orders and have zero trajectory shift.
		const far = first('out-of-range');
		expect(far.comparison).toMatchObject({
			inRangeReceived: { B: 0, C: 4 },
			outOfRangeReceived: { B: 0, C: 0 },
			outOfRangeMaxShiftM: 0
		});
		expect(Number(far.comparison.inRangeMaxShiftM)).toBeGreaterThan(5);
	});

	it('recovers from a leader lost mid-approach', () => {
		// Leader death mid-approach recovers unseeing Scouts and preserves a seeing Scout's own sight.
		const approach = first('loss-approach');
		expect(approach.comparison).toMatchObject({
			cutsReceived: 4,
			unseeingRecoveredNaturally: 3,
			seeingScoutKeptOwnSightOnCut: true,
			seeingScoutContacted: { living: true, loss: true },
			staleAuthority: false
		});
	});

	it('keeps the orders of the higher rank over those of a Soldier', () => {
		// Higher-rank precedence (#3432): Royal Command orders Soldier + Scouts; Soldier never overrides rank 2.
		const rank = first('rank-priority');
		expect(rank.comparison).toMatchObject({
			soldierOrderedByRoyal: { B: false, C: true },
			soldierOverrodeRoyalOnScouts: false
		});
		expect(rank.runs[0]!.orders.received).toBe(0);
		expect(rank.runs[1]!.orders.byKind.keepOn.received).toBeGreaterThan(0);
	});

	it('reports both counts when a Soldier replaces a Scout', () => {
		// Fixed-total replacement reports both counts and separates scripted flanking from muted control.
		const rep = first('replacement');
		expect(rep.runs.map((r) => r.counts)).toEqual([
			{ total: 5, scouts: 5, soldiers: 0, royals: 0 },
			{ total: 5, scouts: 4, soldiers: 1, royals: 0 },
			{ total: 5, scouts: 4, soldiers: 1, royals: 0 }
		]);
		expect(rep.runs[1]!.flanking.scripted).toBe(0);
		expect(rep.runs[2]!.flanking.scripted).toBe(4);
	});

	// Replay determinism on a representative pair (same weights, same digests).
	it.each(['call', 'lure-dismiss', 'loss-approach'] as const)('replays %s the same', (name) => {
		expect(runDirected(name).runs.map((r) => r.digest)).toEqual(
			first(name).runs.map((r) => r.digest)
		);
	});
});

describe('Arm C on the development obstacle course (#3509)', () => {
	const g = groundOf(seedsOf('development', { purpose: 'course' }).get('development-01')!);

	it('has a Scout on its own go the same way in A, B and C', () => {
		const solo = casesOf('development', ['development-01'], [{ total: 1, leaders: 0 }]).find(
			(c) => c.kind === 'decoy'
		)!;
		const [sa, sb, sc] = (['A', 'B', 'C'] as const).map((arm) => play(solo, 'main', g, arm));
		expect(sb!.row.digest).toBe(sa!.row.digest);
		expect(sc!.row.digest).toBe(sb!.row.digest);
		expect(parity([solo], [sa!.encounter!, sb!.encounter!, sc!.encounter!])).toEqual([]);
	});

	it('has B and C go the same way without a leader', () => {
		const noLeader = casesOf('development', ['development-01'], [{ total: 5, leaders: 0 }]).find(
			(c) => c.kind === 'pursuit'
		)!;
		const [b0, c0] = (['B', 'C'] as const).map((arm) => play(noLeader, 'main', g, arm));
		expect(b0!.row.outcome).toBe('played');
		expect(c0!.row.outcome).toBe('played');
		expect(c0!.row.digest).toBe(b0!.row.digest);
		expect(parity([noLeader], [b0!.encounter!, c0!.encounter!])).toEqual([]);
		// Replacement comparison reports both Scout and Soldier counts explicitly.
		expect(b0!.row.measures).toMatchObject({ scouts: 5, leaders: 0 });
	});

	it('pairs B with C under a Soldier in place of one Scout', () => {
		const withLeader = casesOf('development', ['development-01'], [{ total: 5, leaders: 1 }]).find(
			(c) => c.kind === 'pursuit'
		)!;
		const [b1, c1] = (['B', 'C'] as const).map((arm) => play(withLeader, 'main', g, arm));
		expect([b1!.row.outcome, b1!.row.faults]).toEqual(['played', []]);
		expect([c1!.row.outcome, c1!.row.faults]).toEqual(['played', []]);
		expect(c1!.encounter!.inputs).toBe(b1!.encounter!.inputs);
		expect(c1!.encounter!.shared).toBe(b1!.encounter!.shared);
		expect(c1!.encounter!.weights).toBe(b1!.encounter!.weights);
		expect(b1!.row.agents!.orders.received).toBe(0);
		expect(b1!.row.measures!.ordered).toBe(0);
		expect(c1!.row.measures).toMatchObject({ scouts: 4, leaders: 1 });
	});
});
