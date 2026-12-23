// The slower cases of prefabSeat.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { createPilot, PILOT } from '../onfoot/pilot';
import { walkTo } from '../onfoot/walk';
import { groundTop } from './ground';
import { interiorFor } from './interior';
import { OPEN_PREFAB_IDS } from './kits';
import { OPEN_PREFABS, prefabOf, type PrefabKind } from './prefabs';
import { cityLayout } from './simCity';
import { near, cityOf, atOf, pavementOf } from './prefabSeat.checks';

describe('the pilot walks in from the pavement with no step down (#1500)', () => {
	/** A pilot on the pavement at a point of `b`'s frame, walked to another; and the floor it ends on. */
	function walkIn(
		search: string,
		kind: PrefabKind,
		from: [number, number],
		to: [number, number],
		open = false,
		seed = 5
	) {
		const { sim, world } = cityOf(search, seed);
		const b = sim.layout.buildings.find((q) => q.prefab?.id === kind && !!q.prefab.open === open)!;
		expect(b, kind).toBeDefined();
		const at = atOf(b);
		const a = at(...from);
		const pavement = groundTop(sim.layout, a.x, a.z);
		const pilot = createPilot({ x: a.x, y: pavement, z: a.z }, 0);
		const walked = walkTo(pilot, [at(...to)], world, PILOT, { seconds: 10 });
		return { b, walked, pavement };
	}

	// Each: from the pavement before its front into its ground floor, in its own frame.
	for (const [kind, from, to] of [
		// Into the garage's ground floor beside the entrance's booth, between its columns.
		['parking_garage', [3, 21], [3, 4]],
		// Under the bank's portico to its door.
		['bank', [0, 12], [0, 7.6]],
		// Up the city hall's portico, between its columns, to its front wall.
		['city_hall', [0, 13], [0, 6.6]]
	] as const)
		it(`${kind}: onto its floor, level with the pavement`, () => {
			const { b, walked, pavement } = walkIn('?prefabdoors=sealed', kind, [...from], [...to]);
			expect(walked.reached).toBe(1);
			expect(walked.lowest).toBeGreaterThan(pavement - near);
			// On the model's own floor's top, not on paving over it nor a kerb under it.
			const top = b.prefab!.y + (prefabOf(b.prefab!).floor?.top ?? 0);
			expect(walked.pilot.position.y).toBeCloseTo(top, 2);
			expect(walked.pilot.position.y).toBeCloseTo(pavement, 1);
		});

	// Its steps are at each end of its dock, as drawn (#1525: its baked collision has them where the
	// model does; the hand-made boxes ran them along its whole front).
	it('the warehouse: up its steps from the pavement, the first a step up, never down', () => {
		const { b, walked, pavement } = walkIn('', 'warehouse', [16.3, 20.5], [15.5, 15]);
		expect(walked.reached).toBe(1);
		expect(walked.lowest).toBeGreaterThan(pavement - near);
		expect(walked.pilot.position.y).toBeCloseTo(b.prefab!.y + 1.2, 2);
	});

	for (const kind of OPEN_PREFAB_IDS)
		it(`the walk-in ${kind}: through each street door onto its ground floor, a step up at most`, () => {
			// The first city with one (seed 5's has no shops row).
			const seeds = [5, 2, 1, 3, 4, 6, 7, 8, 9, 10, 11, 12];
			const seed = seeds.find((n) =>
				cityLayout('?prefabdoors=open', n).buildings.some(
					(q) => q.prefab?.id === kind && q.prefab.open
				)
			);
			expect(seed, `no city of seeds ${seeds.join(', ')} has a walk-in ${kind}`).toBeDefined();
			const { sim } = cityOf('?prefabdoors=open', seed!);
			const id = sim.layout.buildings.findIndex((q) => q.prefab?.id === kind && q.prefab.open);
			const b = sim.layout.buildings[id]!;
			const p = OPEN_PREFABS[kind];
			const body = p.parts.at(-1)!;
			const ground = interiorFor(sim.layout, id).floors.find((f) => f.level === 0)!;
			// Our ground floor over the model's (5 cm, as every building's: interior GROUND).
			expect(ground.y - pavementOf(sim.layout, b, body.z1 + 3)).toBeGreaterThanOrEqual(-near);
			expect(ground.y - pavementOf(sim.layout, b, body.z1 + 3)).toBeLessThan(0.1);
			// Every door, the shops row's last (5 cm in from its end wall) among them.
			for (const u of p.enter!.doors) {
				const { walked, pavement } = walkIn(
					'?prefabdoors=open',
					kind,
					[u, body.z1 + 3],
					[u, body.z1 - 3],
					true,
					seed!
				);
				expect(walked.reached, `${kind} door at ${u}`).toBe(1);
				expect(walked.lowest).toBeGreaterThan(pavement - near);
				expect(walked.pilot.position.y).toBeCloseTo(ground.y, 2);
			}
		});
});
