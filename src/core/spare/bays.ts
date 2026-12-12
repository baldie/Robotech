/**
 * Where the spare's bay can open (#451), apart from core/spare/spare so the
 * run (and the space boot with it) never pulls in the city's layout code.
 * Engine-free.
 */
import type { CityLayout } from '../city/layout';
import { groundAt } from '../city/levels';
import { onAnyWay, openRoad } from '../city/ways';
import { overTunnel } from '../city/tunnel';
import type { Vec3 } from '../math';
import { SPARE, type SpareTuning } from './spare';

/**
 * Where a bay can open: the street grid's intersections, on the street, with
 * nothing standing near their middle (a stopped car, a lamp, a highway pylon,
 * or anything in `clutter`: the evacuation's cars and debris, the dressing).
 */
export function bayCandidates(
	layout: CityLayout,
	clutter: readonly { readonly x: number; readonly z: number }[] = [],
	t: SpareTuning = SPARE
): Vec3[] {
	const xs = layout.streets.filter((s) => s.axis === 'z');
	const zs = layout.streets.filter((s) => s.axis === 'x');
	const ground = layout.props.filter((p) => p.y <= 0.5);
	const pylons = layout.highway?.pylons ?? [];
	const out: Vec3[] = [];
	for (const a of xs)
		for (const b of zs) {
			const x = a.at;
			const z = b.at;
			// Both streets reach the crossing.
			if (z < a.from || z > a.to || x < b.from || x > b.to) continue;
			// A planted median through it is no place for a lift, nor the avenue's
			// bow-tie over it, its median's ends and its lanes at a slant (#664).
			if (a.median > 0 || b.median > 0) continue;
			if (onAnyWay(layout, x, z, t.clearOfProps) || !openRoad(layout, x, z, t.clearOfProps))
				continue;
			const near = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z) < t.clearOfProps;
			if (ground.some(near) || pylons.some(near) || clutter.some(near)) continue;
			// Not on a terrace (#297): the street itself.
			if (groundAt(layout, x, z) > 0) continue;
			// Never over the tunnel (#671): the shaft would come up through it.
			if (overTunnel(layout.tunnel, x, z, t.clearOfProps)) continue;
			out.push({ x, y: 0, z });
		}
	return out;
}
