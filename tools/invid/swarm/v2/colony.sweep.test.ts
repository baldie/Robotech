// The whole five minutes with nobody watching (#4053), each played twice with the player missing from two places.
import { describe, expect, it } from 'vitest';
import { ACTS, caseNamed, playColony, totals } from './colony';
import { PLACEHOLDERS } from './colony.scene';

describe.each(['development-01/quiet/n5', 'development-02/mixed/n5', 'development-01/mixed/n16'])(
	'%s',
	(id) => {
		it('goes on to the end, the same whoever is not there', () => {
			const c = caseNamed(id);
			const [first, again] = PLACEHOLDERS.map((placeholder) => playColony({ ...c, placeholder }));
			expect(first!.faults).toEqual([]);
			expect(again).toEqual(first);
			expect(first).toMatchObject({ ticks: 18_000, ms: 300_000 });

			const t = totals(first!);
			// Every tick of every Scout is accounted for, and none is lost or stands frozen.
			expect(ACTS.reduce((n, a) => n + t.shares[a], 0)).toBeCloseTo(1, 2);
			expect(t.up).toBe(c.scouts);
			expect(first!.scouts.every((s) => s.metres > 300 && s.visits > 0)).toBe(true);
			// There were plants to see to and places to go, and both were done.
			expect(t.withPlant).toBeGreaterThan(0);
			expect(t.withWalk).toBeGreaterThan(0);
			expect(t.tended).toBeGreaterThan(0);
			expect(t.visits).toBeGreaterThan(t.tended);
			expect(t.fallbacks).toBe(0);

			const [blast, cell, flower] = first!.disturbances;
			if (c.script === 'quiet') {
				expect(first!.disturbances).toEqual([]);
				expect(t.shares.investigates).toBe(0);
			} else {
				expect(first!.blasts).toBe(1);
				expect(blast!.drew).toEqual([]);
				expect(cell!.drew.length).toBeGreaterThan(0);
				expect(flower!.drew).toHaveLength(c.scouts);
				expect(flower!.drew.every((d) => d.backMs !== null)).toBe(true);
			}
		});
	}
);
