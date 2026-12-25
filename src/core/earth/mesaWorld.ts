/**
 * The mesa, its rocks and the yard's fence as the Earth town's box set has them
 * (#2905; the shapes are ./mesa's): core/world/city lays them with the rest.
 */
import { box } from '../collision/proxy';
import { LAYER } from '../world/layers';
import type { WorldBox } from '../world/world';
import { boulders, KEEP_TALL, mesaRocks, YARD_KEEPS, type Mesa } from './mesa';

/** Built, so whatever meets the street's solids meets them: the mesa by the town, its rocks, and the yard's own. */
export function mesaBoxes({ yard }: Mesa): WorldBox[] {
	const rock = [...mesaRocks('town'), ...(yard ? mesaRocks('yard') : [])];
	return [
		...rock.map((r): WorldBox => ({ box: r.box, layers: LAYER.STRUCTURE })),
		...boulders().map((b): WorldBox => ({ box: b.box, layers: LAYER.STRUCTURE, rock: true }))
	];
}

/** What keeps the pilot in the yard, as the ground's own edge does: the Cyclone's is drive/fence `rideFence`. */
export const yardEdges = (): WorldBox[] =>
	YARD_KEEPS.map((r): WorldBox => ({
		box: box(
			{ x: (r.x0 + r.x1) / 2, y: KEEP_TALL / 2, z: (r.z0 + r.z1) / 2 },
			{ x: (r.x1 - r.x0) / 2, y: KEEP_TALL / 2, z: (r.z1 - r.z0) / 2 }
		),
		layers: LAYER.DRESSING
	}));
