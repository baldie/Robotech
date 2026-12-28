import { expect, it } from 'vitest';
import { cityLayout } from './layout';
import { planterFaults } from './planters.checks';
import { settlePlanters } from './planterSpots';

const layout = cityLayout(5);

it('leaves a settled city as it is', () => {
	const again = settlePlanters(layout.props, layout);
	expect(again).toHaveLength(layout.props.length);
	expect(again.every((p, i) => p === layout.props[i])).toBe(true);
});

it('stands a planter off the avenue, the lamp and the planter it is laid on, and moves nothing else', () => {
	const planters = layout.props.flatMap((p, i) => (p.kind === 'planter' && p.y === 0 ? [i] : []));
	const [a, b, c] = planters.slice(-3) as [number, number, number];
	const lamp = layout.props.find((p) => p.kind === 'lamp' && p.y === 0)!;
	const onto = layout.props[planters[0]!]!;
	const road = layout.streets.find((s) => s.axis === 'z' && s.width < 30)!;
	const spots = new Map([
		[a, { x: lamp.x, z: lamp.z }],
		[b, { x: onto.x + 1, z: onto.z }],
		[c, { x: road.at + road.width / 2 + 2, z: lamp.z }]
	]);
	const laid = layout.props.map((p, i) => (spots.has(i) ? { ...p, ...spots.get(i)! } : p));
	const settled = settlePlanters(laid, layout);
	expect(settled).toHaveLength(laid.length);
	expect(settled.flatMap((p, i) => (p === laid[i] ? [] : [i])).sort()).toEqual([a, b, c].sort());
	const { count, ...faults } = planterFaults({ ...layout, props: settled });
	expect(count).toBe(planters.length);
	expect(faults).toEqual({ road: [], doors: [], lamp: [], pairs: [] });
});
