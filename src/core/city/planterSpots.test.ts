import { expect, it } from 'vitest';
import { cityLayout } from './layout';
import { planterFaults } from './planters.checks';
import { settlePlanters } from './planterSpots';
import { unplantedTree } from './treeSpots';

const layout = cityLayout(5);

it('leaves a settled city as it is', () => {
	const again = settlePlanters(layout.props, layout);
	expect(again).toHaveLength(layout.props.length);
	expect(again.every((p, i) => p === layout.props[i])).toBe(true);
});

it('stands a planter off the avenue, the lamp, the tree, the bench and the planter it is laid on, and moves nothing else', () => {
	const planters = layout.props.flatMap((p, i) => (p.kind === 'planter' && p.y === 0 ? [i] : []));
	const [a, b, c, d, e] = planters.slice(-5) as [number, number, number, number, number];
	const lamp = layout.props.find((p) => p.kind === 'lamp' && p.y === 0)!;
	const unplanted = unplantedTree(layout);
	const openSpot = (q: (typeof layout.props)[number]) =>
		layout.buildings.every(
			(w) => q.x < w.lot.x0 - 8 || q.x > w.lot.x1 + 8 || q.z < w.lot.z0 - 8 || q.z > w.lot.z1 + 8
		) &&
		layout.streets.every((s) =>
			s.axis === 'x'
				? Math.abs(q.z - s.at) > s.width / 2 + 8
				: Math.abs(q.x - s.at) > s.width / 2 + 8
		) &&
		layout.props.every(
			(o) => (o.kind !== 'lamp' && o.kind !== 'planter') || Math.hypot(o.x - q.x, o.z - q.z) > 10
		);
	const tree = layout.props.find(
		(p) => p.kind === 'tree' && p.y === 0 && !unplanted(p) && openSpot(p)
	)!;
	const bench = layout.props.find((p) => p.kind === 'bench' && p.y === 0 && openSpot(p))!;
	const onto = layout.props[planters[0]!]!;
	const road = layout.streets.find((s) => s.axis === 'z' && s.width < 30)!;
	const spots = new Map([
		[a, { x: lamp.x, z: lamp.z }],
		[b, { x: onto.x + 1, z: onto.z }],
		[c, { x: road.at + road.width / 2 + 2, z: lamp.z }],
		[d, { x: tree.x + 1, z: tree.z }],
		[e, { x: bench.x + 0.5, z: bench.z }]
	]);
	const laid = layout.props.map((p, i) => (spots.has(i) ? { ...p, ...spots.get(i)! } : p));
	const settled = settlePlanters(laid, layout);
	expect(settled).toHaveLength(laid.length);
	expect(settled.flatMap((p, i) => (p === laid[i] ? [] : [i])).sort((u, v) => u - v)).toEqual(
		[a, b, c, d, e].sort((u, v) => u - v)
	);
	const { count, ...faults } = planterFaults({ ...layout, props: settled });
	expect(count).toBe(planters.length);
	expect(faults).toEqual({ road: [], doors: [], lamp: [], pairs: [], tree: [], bench: [] });
});
