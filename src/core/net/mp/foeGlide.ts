/**
 * The Intruders of a shared world between two words of the room (#3030). It
 * sends them 20 times a second and a page steps 60: standing where they were
 * last told, they would be drawn over the same step three times and then jump.
 * They go on as they were moving instead. For the eye and the page's own aim:
 * the prediction (../predict) and the server know nothing of it.
 */
import { isDown } from '../../combat/damage';
import type { Lead } from '../../guide/lead';
import type { Vec3 } from '../../math';
import type { View } from '../view';

/** The most ticks a foe goes on without a word: two snapshots. A longer silence is a stalled pipe. */
export const GLIDE_MOST = 6;

function on(foe: Lead, ticks: number): Lead {
	// In somebody's hands or thrown, the prediction flies it (core/run `thrownOn`).
	if (isDown(foe.health) || foe.grappled) return foe;
	const { before: a, position: b, drop } = foe;
	if (a.x === b.x && a.y === b.y && a.z === b.z) return foe;
	const floor = drop?.stage === 'down' ? (drop.land ?? -Infinity) : -Infinity;
	const after = (n: number): Vec3 => {
		const k = Math.min(n, GLIDE_MOST);
		return {
			x: b.x + (b.x - a.x) * k,
			y: Math.max(floor, b.y + (b.y - a.y) * k),
			z: b.z + (b.z - a.z) * k
		};
	};
	return { ...foe, before: after(ticks - 1), position: after(ticks) };
}

/** `view` with its Intruders `ticks` of the page's own ticks on from where the room last told them. */
export function glided(view: View, ticks: number): View {
	if (ticks <= 0 || !(view.lead || view.waves)) return view;
	const { lead, waves } = view;
	return {
		...view,
		...(lead ? { lead: on(lead, ticks) } : {}),
		...(waves?.escorts.length
			? { waves: { ...waves, escorts: waves.escorts.map((foe) => on(foe, ticks)) } }
			: {})
	};
}
