// Experiment C (#3509): fast sample proving held-out layout guards, A/B & B/C equality,
// order switch isolation, real command movement, commander loss without stale authority,
// and natural recovery. ./directed.sweep.test.ts plays all nine directed cases and the course Arm C suite.
import { describe, expect, it } from 'vitest';
import { DIRECTED_NAMES, runDirected } from './directed';
import { seedsOf, TOWNS } from './protocol';
import { make, runCase } from './runner';

describe('Experiment C directed fixtures (#3509)', () => {
	it('refuses held-out test layout seeds and allows only dev seeds or development towns', () => {
		const held = [
			...seedsOf('validation', { purpose: 'select' }, false).values(),
			...seedsOf('final', { purpose: 'final', artifact: 'a'.repeat(64) }, false).values()
		];
		expect(held[0]!).toBeGreaterThanOrEqual(TOWNS.from);
		expect(() => runDirected('call', { town: held[0]! })).toThrow('outside development layouts');
		expect(() => runDirected('call', { town: TOWNS.from + 1 })).toThrow(
			'outside development layouts'
		);
		expect(DIRECTED_NAMES).toHaveLength(9);
	});

	it('proves isolated A/B equality without neighbors and B/C equality without delivered orders', () => {
		const solo = {
			...make({ scenario: 'ride', town: 5, rng: 1, scouts: 1, mind: 'A' }),
			horizon: 120,
			player: { x: 0, z: 560, yaw: 0 },
			script: []
		};
		const aSolo = runCase({ ...solo, mind: 'A', orders: 'muted' });
		const bSolo = runCase({ ...solo, mind: 'B', orders: 'muted' });
		const cSolo = runCase({ ...solo, mind: 'B' });
		expect(bSolo.digest).toBe(aSolo.digest);
		expect(cSolo.digest).toBe(bSolo.digest);

		const squad = {
			...make({ scenario: 'stand', town: 5, rng: 1, scouts: 5, mind: 'B' }),
			horizon: 120
		};
		expect(runCase({ ...squad, orders: 'muted' }).digest).toBe(runCase(squad).digest);
	});

	it('isolates Soldier call and delivery: B mutes without deleting memory, C changes movement', () => {
		const res = runDirected('call');
		const [b, c] = res.runs;
		expect(b!.counts).toEqual(c!.counts);
		expect(b!.orders.byKind.call.issued).toBeGreaterThanOrEqual(1);
		expect(c!.orders.byKind.call.issued).toBeGreaterThanOrEqual(1);
		expect(b!.orders.received).toBe(0);
		expect(b!.orders.muted).toBe(b!.orders.issued);
		expect(c!.orders.byKind.call.received).toBe(4);
		expect(c!.orders.byKind.give.received).toBe(4);
		expect(res.comparison).toMatchObject({
			stoppedOnCall: { B: 0, C: 4 },
			turnedToCaller: { B: 0, C: 4 }
		});
		expect(Number(res.comparison.maxScoutShiftM)).toBeGreaterThan(10);
	});

	it('clears authority on leader death during call, preserves cutStrings pause, and recovers naturally', () => {
		const res = runDirected('loss-call');
		const [living, loss] = res.runs;
		expect(living!.orders.byKind.give.issued).toBe(1);
		expect(loss!.orders.byKind.give.issued).toBe(0);
		expect(loss!.orders.byKind.cut.received).toBe(4);
		expect(res.comparison).toMatchObject({
			staleAuthority: false,
			recoveredNaturally: 4,
			lostPauseMs: [1300, 1300, 1300, 1300]
		});
	});
});
