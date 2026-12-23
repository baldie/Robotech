// What glass.test.ts and glass.sweep.test.ts share (#2713).
import { Panes } from './glass';
import { type Building, type CityLayout, type Part } from './layout';

export const part = (over: Partial<Part>): Part => ({
	x0: 0,
	x1: 60,
	z0: 0,
	z1: 30,
	y0: 0,
	y1: 4.4,
	shape: 'box',
	facade: 'plain',
	color: 0,
	shops: false,
	...over
});

/** One block: a shop storey, a curtain-walled tower over it; and one more on a raised terrace. */
export function layout(): CityLayout {
	const shops: Building = {
		lot: { x0: 0, x1: 60, z0: 0, z1: 30 },
		archetype: 'podium',
		roof: 'bare',
		parapet: false,
		parts: [part({ shops: true }), part({ y0: 4.4, y1: 80, facade: 'curtain' })]
	};
	const raised: Building = {
		lot: { x0: 200, x1: 240, z0: 0, z1: 30 },
		archetype: 'block',
		roof: 'bare',
		parapet: false,
		parts: [part({ x0: 200, x1: 240, y0: 6, y1: 40, facade: 'grid', shops: true })]
	};
	// No streets: lots with no street doors (#732), so every shopfront pane is glass to break.
	return { buildings: [shops, raised], streets: [] } as unknown as CityLayout;
}

/** In front of the shops' -z wall, at a Guardian's knee. */
export const SHOPFRONT = { x: 33, y: 2, z: -3 };

/** The wall's real top at (x, z) on a wedge: the roof falls linearly toward its slope side. */
export function wedgeTop(p: Part, x: number, z: number): number {
	const { side, drop } = p.slope!;
	const t =
		side === 'x0'
			? (p.x1 - x) / (p.x1 - p.x0)
			: side === 'x1'
				? (x - p.x0) / (p.x1 - p.x0)
				: side === 'z0'
					? (p.z1 - z) / (p.z1 - p.z0)
					: (z - p.z0) / (p.z1 - p.z0);
	return p.y1 - drop * t;
}

/** Every pane on a part's walls: one wide hit from just out of each wall's middle. */
export function panesOn(panes: Panes, building: number, index: number, p: Part) {
	const cx = (p.x0 + p.x1) / 2,
		cz = (p.z0 + p.z1) / 2;
	const y = (p.y0 + p.y1) / 2;
	const reach = Math.hypot(p.x1 - p.x0, p.z1 - p.z0, p.y1 - p.y0) + 2;
	const fronts = [
		{ x: cx, y, z: p.z0 - 1 },
		{ x: cx, y, z: p.z1 + 1 },
		{ x: p.x0 - 1, y, z: cz },
		{ x: p.x1 + 1, y, z: cz }
	];
	const found = new Map<string, ReturnType<Panes['near']>[number]['pane']>();
	for (const at of fronts)
		for (const { pane } of panes.near(at, reach))
			if (pane.id.startsWith(`${building}.${index}.`)) found.set(pane.id, pane);
	return [...found.values()];
}

/** The panes whose glass pokes above a wedge's real outline. */
export function overTheRoof(panes: Panes, building: number, index: number, p: Part): string[] {
	const out: string[] = [];
	for (const pane of panesOn(panes, building, index, p)) {
		const top = pane.y + pane.height / 2;
		for (const s of [-1, 1]) {
			const x = pane.x + (pane.along[0] * pane.width * s) / 2,
				z = pane.z + (pane.along[1] * pane.width * s) / 2;
			const roof = wedgeTop(p, x, z);
			if (top > roof + 1e-6) out.push(`${pane.id}: top ${top.toFixed(2)} over ${roof.toFixed(2)}`);
		}
	}
	return out;
}
