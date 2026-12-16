/**
 * The snapshot, packed (#1556, spec section 4.5): the room's tick, then each
 * posed seat's id, its pose's tick, its body (#1607), position and orientation, as one list of
 * numbers.
 */
import type { SeatBody, Snap } from './messages';

/** Numbers each seat takes: id, the pose's tick, its body, x, y, z, qx, qy, qz, qw. */
const PER_SEAT = 10;
/** The body as a number on the wire (#1607): its index here. */
const BODIES: readonly SeatBody[] = ['craft', 'pilot'];

export function encodeSnap(snap: Snap): number[] {
	const out = [snap.tick, snap.players.length];
	for (const { id, pose: p } of snap.players)
		out.push(id, p.tick, BODIES.indexOf(p.body), p.x, p.y, p.z, p.qx, p.qy, p.qz, p.qw);
	return out;
}

/** The snapshot back, or null for a list that is not one. */
export function decodeSnap(data: readonly number[]): Snap | null {
	if (data.length < 2 || !data.every((n) => Number.isFinite(n))) return null;
	const [tick, count] = data as [number, number];
	if (data.length !== 2 + count * PER_SEAT) return null;
	const players: Snap['players'][number][] = [];
	for (let i = 0; i < count; i++) {
		const [id, t, b, x, y, z, qx, qy, qz, qw] = data.slice(
			2 + i * PER_SEAT,
			2 + (i + 1) * PER_SEAT
		) as number[];
		const body = BODIES[b!];
		if (!body) return null;
		players.push({
			id: id!,
			pose: {
				tick: t!,
				body,
				form: 'fighter',
				progress: 0,
				stand: 0,
				x: x!,
				y: y!,
				z: z!,
				qx: qx!,
				qy: qy!,
				qz: qz!,
				qw: qw!
			}
		});
	}
	return { tick, players };
}
