// The pilots the pilot's own map draws (#935, #2344): the local pilot on foot
// and every other player's pilot standing near them, in one square fitted
// round them all. A remote pilot left to the cascades cast a smudge (a
// cascade texel is 7 cm, its bias 25 cm: the legs' shadow fell under it);
// in this map it casts a body, as the local pilot does. Engine-free, so a
// test runs it on plain records.
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { PilotCaster, RemoteCaster } from '../casters';
import { PILOT_MAP } from './shadowMath';

/** How far (m) from the first pilot another may stand and share its map. */
export const PILOT_GROUP_REACH = 4;

/** The pilots this frame's pilot map draws, and the square that holds them. */
export interface PilotGroup {
	/** The first is the local pilot when on foot, else the remote pilot nearest the focus. */
	readonly members: readonly PilotCaster[];
	/** The square's centre: the middle of the members' feet, raised to a pilot's middle. */
	readonly center: readonly [number, number, number];
	/** Half the square's side (m): a pilot's map, widened to hold them all. */
	readonly half: number;
	/** Every member's meshes: the cascades leave them out while this map draws them. */
	readonly meshes: ReadonlySet<AbstractMesh>;
	/** Changes whenever any member's pose does, for the map's redraw check. */
	readonly pose: number;
}

/** Whether a pilot has a mesh to draw: none until its model is in. */
function drawn(pilot: PilotCaster): boolean {
	return pilot.meshes.some((m) => !m.isDisposed() && m.getTotalVertices() > 0);
}

const dist2 = (a: PilotCaster, b: { readonly x: number; readonly y: number; readonly z: number }) =>
	(a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2;

/**
 * This frame's pilot map: the local pilot on foot, else the remote pilot
 * nearest `focus`, with every remote pilot within PILOT_GROUP_REACH of it.
 * The square is a lone pilot's (PILOT_MAP) widened by how far the farthest
 * pair of feet stands from the middle of them all: no point of a pilot is
 * farther than that from the centre, seen down any light. Null: no pilot.
 */
export function pilotGroup(
	local: PilotCaster | null,
	remotes: Iterable<RemoteCaster>,
	focus: { readonly x: number; readonly y: number; readonly z: number }
): PilotGroup | null {
	const others: PilotCaster[] = [];
	for (const r of remotes) if (r.pilot && drawn(r.pilot)) others.push(r.pilot);
	let first: PilotCaster | null = local && drawn(local) ? local : null;
	if (!first) {
		for (const p of others) if (!first || dist2(p, focus) < dist2(first, focus)) first = p;
		if (!first) return null;
	}
	const members = [first];
	const reach = PILOT_GROUP_REACH ** 2;
	for (const p of others) if (p !== first && dist2(p, first) <= reach) members.push(p);
	let x0 = Infinity,
		y0 = Infinity,
		z0 = Infinity,
		x1 = -Infinity,
		y1 = -Infinity,
		z1 = -Infinity;
	let pose = 0;
	const meshes = new Set<AbstractMesh>();
	for (const p of members) {
		x0 = Math.min(x0, p.x);
		x1 = Math.max(x1, p.x);
		y0 = Math.min(y0, p.y);
		y1 = Math.max(y1, p.y);
		z0 = Math.min(z0, p.z);
		z1 = Math.max(z1, p.z);
		pose += p.pose;
		for (const m of p.meshes) meshes.add(m);
	}
	const mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: (z0 + z1) / 2 };
	let spread = 0;
	for (const p of members) spread = Math.max(spread, Math.sqrt(dist2(p, mid)));
	return {
		members,
		center: [mid.x, mid.y + PILOT_MAP.middle, mid.z],
		half: PILOT_MAP.half + spread,
		pose,
		meshes
	};
}
