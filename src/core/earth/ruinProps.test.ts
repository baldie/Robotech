// Whatever stands in a building of the Earth town goes down with it (#4410): in
// every kind of standing ruin, and on the office's roof, whatever the thing is.
import { describe, expect, it } from 'vitest';
import type { Placement } from '../city/dressing';
import { NO_TEARS } from '../city/reliefRuin';
import { RUIN, type Hurt } from '../city/ruin';
import { RuinSim } from '../city/ruinSim';
import type { Box } from '../collision/proxy';
import { isRuinId, RUIN_IDS } from './ruinPlans';
import { townOf } from './scout.checks';

const SEEDS = [1, 5, 9, 42] as const;
/** The wrecked gas stations, and those that stand whole until their pumps blow (#4019). */
const TOWNS = ['', '&gaspumps=on'] as const;

const DOWN: Hurt = {
	hp: 0,
	level: 4,
	wound: true,
	rumbleAt: 0,
	fallAt: RUIN.rumbleS,
	settled: true,
	hits: []
};
const topOf = (b: Box) => b.center.y + b.half.y;

/** Each building of the town with the things on its plan, and the solid boxes of those. */
function furnished(seed: number, more: string) {
	const { sim } = townOf(seed, more);
	const { layout, world, dressing } = sim;
	const all = layout.buildings.map((b, id) => {
		const { x0, x1, z0, z1 } = b.lot;
		const props = dressing.filter((p) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1);
		const on = new Set<Placement>(props);
		const boxes = world.boxes.flatMap((e) => (e.placement && on.has(e.placement) ? [e.box] : []));
		return { id, kind: b.prefab?.id ?? 'house', props, boxes };
	});
	return { sim, all };
}

describe('what stands in a building of the Earth town (#4410)', () => {
	it.each(TOWNS.flatMap((more) => SEEDS.map((seed) => [seed, more] as const)))(
		'is solid no more once it has come down, and is back on a new run (seed %i%s)',
		(seed, more) => {
			const { sim, all } = furnished(seed, more);
			const ruins = new RuinSim(sim);
			for (const { id, kind, props, boxes } of all) {
				if (!boxes.length) continue;
				const stood = boxes.map(topOf);
				const clock = (RUIN.rumbleS + RUIN.sinkS + 2) * 1000;
				const buildings = { hurt: { [id]: DOWN }, pending: [] };
				ruins.stand({ buildings, tears: NO_TEARS, thrown: [] }, clock);
				try {
					expect(ruins.fallen(id)).toBe(true);
					const left = boxes.filter((b) => topOf(b) > 0).length;
					const what = props.map((p) => p.item).join(', ');
					expect(left, `${kind} ${id}: boxes left standing of ${what}`).toBe(0);
				} finally {
					ruins.stand(undefined, 0);
				}
				expect(boxes.map(topOf)).toEqual(stood);
			}
		}
	);

	it.each(TOWNS)('names the building it goes down with, drawn or solid (%s)', (more) => {
		const kinds = new Set<string>();
		const solid = new Set<string>();
		for (const seed of SEEDS)
			for (const { id, kind, props } of furnished(seed, more).all) {
				kinds.add(kind);
				for (const p of props) {
					// A bush can stand in a home's garden, which is on its lot and outlives it.
					if (!p.solid && !isRuinId(kind)) continue;
					expect(p.hungOn, `seed ${seed}: ${p.item} in ${kind} ${id}`).toBe(id);
					if (p.solid) solid.add(`${kind}: ${p.item}`);
				}
			}
		// Every kind of ruin was looked in, and this is all there is to find.
		for (const kind of RUIN_IDS) expect(kinds).toContain(kind);
		expect([...solid].sort()).toEqual([
			'house: salvage/ac-group',
			'ruin-gas: salvage/air-station',
			'ruin-gas: salvage/fuel-pump',
			'ruin-gas: salvage/fuel-pump-open',
			'ruin-shop: office/copier',
			'ruin-warehouse: salvage/forklift',
			'ruin-warehouse: salvage/radio-table'
		]);
	});
});
