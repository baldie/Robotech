/** A town with something stood on its ground from outside (#4063): what ../runner does for `SwarmCase.shuts`, for as many as there are. */
import type { Rect } from '../../../../src/core/city/layout';
import { box } from '../../../../src/core/collision/proxy';
import { LAYER } from '../../../../src/core/world/layers';
import type { World, WorldBox } from '../../../../src/core/world/world';
import type { RunRules } from '../../../../src/core/run';

/** `world` with `blocks` in it. Another world by name, so nothing worked out for the open one is kept; what breaks in it is shared. */
export function blockedWorld(world: World, blocks: readonly Rect[]): World {
	if (!blocks.length) return world;
	const all = blocks.map((r): WorldBox => ({
		box: box(
			{ x: (r.x0 + r.x1) / 2, y: 1.5, z: (r.z0 + r.z1) / 2 },
			{ x: (r.x1 - r.x0) / 2, y: 1.5, z: (r.z1 - r.z0) / 2 }
		),
		layers: LAYER.STRUCTURE
	}));
	return { ...world, boxes: [...world.boxes, ...all] };
}

/** `rules` with `blocks` on the ground the Invid walk, and nowhere else: they see past them. */
export function blockedTo(rules: RunRules, blocks: readonly Rect[]): RunRules {
	const { scouts } = rules;
	if (!scouts || !blocks.length) return rules;
	const world = { ...scouts.world, world: blockedWorld(scouts.world.world, blocks) };
	return { ...rules, scouts: { ...scouts, world } };
}
