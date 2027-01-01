/**
 * The mesa, its rocks and the yard's fence as the Earth town's box set has them
 * (#2905; the shapes are ./mesa's): the town's layout carries them, and
 * core/world/city lays them with the rest.
 */
import { box } from '../collision/proxy';
import { LAYER } from '../world/layers';
import type { WorldBox } from '../world/world';
import { openingStores } from './opening';
import {
	boulders,
	FENCES,
	KEEP_TALL,
	mesaRocks,
	YARD,
	YARD_KEEPS,
	yardStores,
	type Mesa
} from './mesa';

/** The yard's fence (#4330): solid boards, which stop an Invid's eyes as a wall does. */
export const yardFence = (): WorldBox[] =>
	FENCES.map(([a, b]): WorldBox => ({
		box: box(
			{ x: (a.x + b.x) / 2, y: YARD.fence / 2, z: (a.z + b.z) / 2 },
			{
				x: Math.abs(b.x - a.x) / 2 + BOARDS,
				y: YARD.fence / 2,
				z: Math.abs(b.z - a.z) / 2 + BOARDS
			}
		),
		layers: LAYER.STRUCTURE
	}));
/** Half as thick as it is (m). */
const BOARDS = 0.05;

/** Built, so whatever meets the street's solids meets them: the mesa by the town, its rocks, and the yard's own. */
export function mesaBoxes(yard: boolean): WorldBox[] {
	const rock = [...mesaRocks('town'), ...(yard ? mesaRocks('yard') : [])];
	return [
		...rock.map(({ box, plan }): WorldBox => ({
			box,
			layers: LAYER.STRUCTURE,
			...(plan ? { plan } : {})
		})),
		...(yard ? yardFence() : []),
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

/** The mesa for a town, with the yard beyond it or without; `hide`: with the opening's crates in it (#2913). */
export const layMesa = (yard: boolean, hide = false): Mesa => ({
	yard,
	built: mesaBoxes(yard),
	edges: yard ? yardEdges() : [],
	keeps: yard ? YARD_KEEPS : [],
	keepTall: KEEP_TALL,
	stores: [...(yard ? yardStores() : []), ...(hide ? openingStores() : [])]
});
