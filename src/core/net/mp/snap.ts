/**
 * The snapshot, packed (#1556, spec section 4.5): the room's tick, then each
 * posed seat's id, its pose's tick, its body (#1607), its form and transform
 * (#1644) and planted stance (#2244), position and orientation, then 1 and the parked craft's form,
 * transform, position and orientation for a pilot on foot, or 0 (#1737), as
 * one list of numbers.
 */
import type { Form } from '../../guardian/mode';
import type { ParkedCraft, SeatBody, Snap } from './messages';

/** Numbers each seat takes: id, the pose's tick, its body, form, progress, stand, park (#2244), x, y, z, qx, qy, qz, qw, and the parked flag. */
const PER_SEAT = 15;
/** Numbers a parked craft adds (#1737): form, progress, stand, park (#2244), x, y, z, qx, qy, qz, qw. */
const PER_PARKED = 11;
/** The body as a number on the wire (#1607): its index here. */
const BODIES: readonly SeatBody[] = ['craft', 'pilot'];
/** The form as a number on the wire (#1644): its index here. */
const FORMS: readonly Form[] = ['fighter', 'guardian', 'battloid'];
const unit = (n: number) => n >= 0 && n <= 1;

export function encodeSnap(snap: Snap): number[] {
	const out = [snap.tick, snap.players.length];
	for (const { id, pose: p } of snap.players) {
		out.push(
			id,
			p.tick,
			BODIES.indexOf(p.body),
			FORMS.indexOf(p.form),
			p.progress,
			p.stand,
			p.park,
			p.x,
			p.y,
			p.z,
			p.qx,
			p.qy,
			p.qz,
			p.qw,
			p.parked ? 1 : 0
		);
		const k = p.parked;
		if (k)
			out.push(
				FORMS.indexOf(k.form),
				k.progress,
				k.stand,
				k.park,
				k.x,
				k.y,
				k.z,
				k.qx,
				k.qy,
				k.qz,
				k.qw
			);
	}
	return out;
}

/** The snapshot back, or null for a list that is not one. */
export function decodeSnap(data: readonly number[]): Snap | null {
	if (data.length < 2 || !data.every((n) => Number.isFinite(n))) return null;
	const [tick, count] = data as [number, number];
	if (!Number.isInteger(count) || count < 0) return null;
	const players: Snap['players'][number][] = [];
	let at = 2;
	for (let i = 0; i < count; i++) {
		if (at + PER_SEAT > data.length) return null;
		const [id, t, b, f, progress, stand, park, x, y, z, qx, qy, qz, qw, flag] = data.slice(
			at,
			at + PER_SEAT
		) as number[];
		at += PER_SEAT;
		const body = BODIES[b!];
		const form = FORMS[f!];
		if (!body || !form || !unit(progress!) || !unit(stand!) || !unit(park!)) return null;
		if (flag !== 0 && flag !== 1) return null;
		let parked: ParkedCraft | undefined;
		if (flag === 1) {
			if (at + PER_PARKED > data.length) return null;
			const [kf, kp, ks, kk, kx, ky, kz, kqx, kqy, kqz, kqw] = data.slice(
				at,
				at + PER_PARKED
			) as number[];
			at += PER_PARKED;
			const kform = FORMS[kf!];
			if (!kform || !unit(kp!) || !unit(ks!) || !unit(kk!)) return null;
			parked = {
				form: kform,
				progress: kp!,
				stand: ks!,
				park: kk!,
				x: kx!,
				y: ky!,
				z: kz!,
				qx: kqx!,
				qy: kqy!,
				qz: kqz!,
				qw: kqw!
			};
		}
		players.push({
			id: id!,
			pose: {
				tick: t!,
				body,
				form,
				progress: progress!,
				stand: stand!,
				park: park!,
				x: x!,
				y: y!,
				z: z!,
				qx: qx!,
				qy: qy!,
				qz: qz!,
				qw: qw!,
				...(parked && { parked })
			}
		});
	}
	if (at !== data.length) return null;
	return { tick, players };
}
