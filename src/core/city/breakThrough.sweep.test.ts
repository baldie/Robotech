// The slower cases of breakThrough.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { offPlanter } from './median';
import { dressCity, MODELLED_KINDS, shellLayout } from './dressing';
import { macrossCity } from './levels';
import { SEEDS } from './breakThrough.checks';

describe('one kind of street object, one behaviour (#412)', () => {
	it('the shell bakes no kind a kit draws; lamps, signals, trees and benches are placements', () => {
		const bad: string[] = [];
		for (const seed of SEEDS) {
			const layout = macrossCity(seed);
			const shell = shellLayout(layout);
			for (const p of shell.props) if (MODELLED_KINDS.has(p.kind)) bad.push(`${seed}: ${p.kind}`);
			const placed = new Set(dressCity(layout, { lowPower: false }).map((p) => p.prop));
			// But a median tree off its planter (#1715): on the bare road, planted nowhere.
			const bare = offPlanter(layout);
			layout.props.forEach((p, i) => {
				if (p.kind === 'tree' && p.y === 0 && bare(p.x, p.z)) return;
				if (['lamp', 'signal', 'tree', 'bench'].includes(p.kind) && !placed.has(i))
					bad.push(`${seed}: ${p.kind} ${i} not placed`);
			});
		}
		expect(bad).toEqual([]);
	});
});
