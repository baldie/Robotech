/**
 * The snapshot, packed (#1556, spec section 4.5): the room's tick, then each
 * posed seat's id, its pose's tick, its body (#1607), its form and transform
 * (#1644), position and orientation, as one list of numbers.
 */
import type { Form } from '../../guardian/mode';
import type { SeatBody, Snap } from './messages';

/** Numbers each seat takes: id, the pose's tick, its body, form, progress, stand, x, y, z, qx, qy, qz, qw. */
const PER_SEAT = 13;
/** The body as a number on the wire (#1607): its index here. */
const BODIES: readonly SeatBody[] = ['craft', 'pilot'];
/** The form as a number on the wire (#1644): its index here. */
const FORMS: readonly Form[] = ['fighter', 'guardian', 'battloid'];
const unit = (n: number) => n >= 0 && n <= 1;

export function encodeSnap(snap: Snap): number[] {
	const out = [snap.tick, snap.players.length];
	for (const { id, pose: p } of snap.players)
		out.push(
			id,
			p.tick,
			BODIES.indexOf(p.body),
			FORMS.indexOf(p.form),
			p.progress,
			p.stand,
			p.x,
			p.y,
			p.z,
			p.qx,
			p.qy,
			p.qz,
			p.qw
		);
	return out;
}

/** The snapshot back, or null for a list that is not one. */
export function decodeSnap(data: readonly number[]): Snap | null {
	if (data.length < 2 || !data.every((n) => Number.isFinite(n))) return null;
	const [tick, count] = data as [number, number];
	if (data.length !== 2 + count * PER_SEAT) return null;
	const players: Snap['players'][number][] = [];
	for (let i = 0; i < count; i++) {
		const [id, t, b, f, progress, stand, x, y, z, qx, qy, qz, qw] = data.slice(
			2 + i * PER_SEAT,
			2 + (i + 1) * PER_SEAT
		) as number[];
		const body = BODIES[b!];
		const form = FORMS[f!];
		if (!body || !form || !unit(progress!) || !unit(stand!)) return null;
		players.push({
			id: id!,
			pose: {
				tick: t!,
				body,
				form,
				progress: progress!,
				stand: stand!,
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
