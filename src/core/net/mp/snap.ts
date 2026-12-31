/**
 * The snapshot, packed (#1556, spec section 4.5): the room's tick, then each
 * posed seat's id, its pose's tick, its body (#1607), its form and transform
 * (#1644) and planted stance (#2244), position and orientation, then 1 and the parked craft's form,
 * transform, position and orientation for a pilot on foot, or 0 (#1737), as
 * one list of numbers. The flag also carries a pilot's stance (#2348): 2 more
 * crouched, 4 more in the air, so a crouch or a jump costs no number; and 8
 * more in a car (#2489), whose numbers come next; and 16 more a Battloid whose
 * arms are said (#3006), theirs last. Over those bits, what the pilot holds
 * (#3037): 32 times its place in `HELD`, so it costs no number either; and 128
 * more a Veritech whose damaged hull smokes (#3038), the one they fly or left.
 * Last of a pilot's, where the helmet looks, if off the body (#4080), then what the
 * body reacts to (#4082), a claw's with the way it shoved them, and
 * what their hands are at (#4083).
 */
import type { Form } from '../../guardian/mode';
import type { ItemKind } from '../../hand/hand';
import { JOBS } from '../../onfoot/handJobs';
import { REACTS, SHOVE_MAX, type Reacts } from '../../onfoot/reactions';
import { decodeArms, encodeArms } from './arms';
import type { CarRide, ParkedCraft, PilotStance, SeatBody, Snap } from './messages';

/** Numbers each seat takes: id, the pose's tick, its body, form, progress, stand, park (#2244), x, y, z, qx, qy, qz, qw, and the parked flag. */
const PER_SEAT = 15;
/** Numbers a parked craft adds (#1737): form, progress, stand, park (#2244), x, y, z, qx, qy, qz, qw. */
const PER_PARKED = 11;
/** The body as a number on the wire (#1607): its index here. */
const BODIES: readonly SeatBody[] = ['craft', 'pilot'];
/** The form as a number on the wire (#1644): its index here. */
const FORMS: readonly Form[] = ['fighter', 'guardian', 'battloid'];
const unit = (n: number) => n >= 0 && n <= 1;
/** The flag's bits: a parked craft follows (#1737); the pilot's stance (#2348). */
const PARKED = 1;
const CAR = 8;
const ARMS = 16;
/** The flags a seat can have: parked or not, standing, crouched or in the air (never both), in a car or not; or a Battloid's arms, with none of those. */
const FLAGS = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, ARMS] as const;
/** What a pilot holds (#3037), by its index here times `HELD_STEP`, over the flag's bits: an empty hand is 0. */
const HELD: readonly (ItemKind | undefined)[] = [undefined, 'kit', 'tape', 'beacon'];
const HELD_STEP = 32;
/** Over all of those (#3038): the Veritech smokes, flown or, for a pilot out of it, parked. */
const SMOKES = HELD.length * HELD_STEP;
/** Craft and pilot animation bits (#3646), over SMOKES: zero cost when absent. */
const BOOST = SMOKES * 2;
const CRAFT_AIR = BOOST * 2;
const CROUCH = CRAFT_AIR * 2;
const RADAR = CROUCH * 2;
/** A pilot sliding (#4042): instead of the stance's own bits, and never in a car. */
const SLIDE = RADAR * 2;
/** ...or lying where a throw left them (#4073): this alone on their back, with the slide's on their front. */
const LYING = SLIDE * 2;
/** ...or braking (#4080), this alone; and a pilot looking off their body, whose angle comes last. */
const BRAKE = LYING * 2;
const LOOK = BRAKE * 2;
/** ...and one whose body reacts to something (#4082): which, by its place in `REACTS`, comes after that, and a claw's shove after it. */
const REACTING = LOOK * 2;
/** ...and one with their hands at a job (#4083): which, by its place in `JOBS`, comes last. */
const WORKING = REACTING * 2;
const FLAGS_MAX = WORKING * 2;
/** A pilot's stance (#2348) as its bits, one stance at a time. */
const STANCE_BITS: Readonly<Record<PilotStance, number>> = {
	crouch: 2,
	air: 4,
	slide: SLIDE,
	back: LYING,
	front: LYING + SLIDE,
	brake: BRAKE,
	// Two of those bits at once are no stance of their own (#4093): thrown off a Cyclone, and rolling.
	thrown: BRAKE + SLIDE,
	roll: BRAKE + LYING
};
const ALL_STANCES = 2 + 4 + SLIDE + LYING + BRAKE;
const STANCES = Object.keys(STANCE_BITS) as readonly PilotStance[];
/** Numbers a car adds (#2489): its key, the seat, pitch, roll, lift, health, and its state's bits. */
const PER_CAR = 7;
const SEATS: readonly CarRide['seat'][] = ['driver', 'passenger'];
/** The car's state's bits: it will not start; it blew up. */
const DEAD = 1;
const BLOWN = 2;

export function encodeSnap(snap: Snap): number[] {
	const out = [snap.tick, snap.players.length];
	for (const { id, pose: p } of snap.players) {
		const crouch = p.crouch ?? 0;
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
			(p.parked ? PARKED : 0) +
				(p.stance ? STANCE_BITS[p.stance] : 0) +
				(p.car ? CAR : 0) +
				(p.arms ? ARMS : 0) +
				HELD.indexOf(p.held) * HELD_STEP +
				((p.body === 'craft' ? p.smokes : p.parked?.smokes) ? SMOKES : 0) +
				(p.boost ? BOOST : 0) +
				(p.air ? CRAFT_AIR : 0) +
				(crouch > 0 ? CROUCH : 0) +
				(p.radar ? RADAR : 0) +
				(p.look ? LOOK : 0) +
				(p.reacts ? REACTING : 0) +
				(p.job ? WORKING : 0)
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
		const c = p.car;
		if (c)
			out.push(
				c.key,
				SEATS.indexOf(c.seat),
				c.pitch,
				c.roll,
				c.lift,
				c.health,
				(c.dead ? DEAD : 0) + (c.blown ? BLOWN : 0)
			);
		if (p.arms) out.push(...encodeArms(p.arms));
		if (crouch > 0) out.push(crouch);
		if (p.look) out.push(p.look);
		if (p.reacts) out.push(REACTS.indexOf(p.reacts));
		if (p.reacts === 'claw') out.push(p.shove ?? 0);
		if (p.job) out.push(JOBS.indexOf(p.job));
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
		const [id, t, b, f, progress, stand, park, x, y, z, qx, qy, qz, qw, flags] = data.slice(
			at,
			at + PER_SEAT
		) as number[];
		at += PER_SEAT;
		const body = BODIES[b!];
		const form = FORMS[f!];
		if (!body || !form || !unit(progress!) || !unit(stand!) || !unit(park!)) return null;
		if (!Number.isInteger(flags!) || flags! < 0 || flags! >= FLAGS_MAX) return null;
		const low = (flags! & (SLIDE | LYING | BRAKE)) !== 0;
		const looks = (flags! & LOOK) !== 0;
		const reacting = (flags! & REACTING) !== 0;
		const working = (flags! & WORKING) !== 0;
		const radar = (flags! & RADAR) !== 0;
		const hasCrouch = (flags! & CROUCH) !== 0;
		const air = (flags! & CRAFT_AIR) !== 0;
		const boost = (flags! & BOOST) !== 0;
		const smokes = (flags! & SMOKES) !== 0;
		const flag = flags! % SMOKES;
		if ((boost || air || hasCrouch) && body !== 'craft') return null;
		if ((radar || low || looks || reacting || working) && body !== 'pilot') return null;
		if (low && flag & (STANCE_BITS.crouch | STANCE_BITS.air | CAR)) return null;
		// Of the craft they fly, or the one parked: with neither, of nothing.
		if (smokes && body !== 'craft' && !(flag & PARKED)) return null;
		const held = HELD[Math.floor(flag / HELD_STEP)];
		if (!(FLAGS as readonly number[]).includes(flag % HELD_STEP)) return null;
		const bits = flags! & ALL_STANCES;
		const stance = STANCES.find((k) => STANCE_BITS[k] === bits);
		// Two at once (#4080): no stance there is.
		if (bits && !stance) return null;
		let parked: ParkedCraft | undefined;
		if (flag & PARKED) {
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
				qw: kqw!,
				...(smokes && body === 'pilot' && { smokes })
			};
		}
		let car: CarRide | undefined;
		if (flag & CAR) {
			if (at + PER_CAR > data.length) return null;
			const [key, s, pitch, roll, lift, health, state] = data.slice(at, at + PER_CAR) as number[];
			at += PER_CAR;
			const seat = SEATS[s!];
			if (!seat || !Number.isSafeInteger(key) || key! < 0 || ![0, 1, 2, 3].includes(state!))
				return null;
			car = {
				key: key!,
				seat,
				pitch: pitch!,
				roll: roll!,
				lift: lift!,
				health: health!,
				dead: !!(state! & DEAD),
				blown: !!(state! & BLOWN)
			};
		}
		const said = flag & ARMS ? decodeArms(data, at) : null;
		if (flag & ARMS) {
			if (!said) return null;
			at = said.end;
		}
		let crouch: number | undefined;
		if (hasCrouch) {
			if (at >= data.length) return null;
			crouch = data[at++]!;
			if (!unit(crouch) || crouch <= 0) return null;
		}
		let look: number | undefined;
		if (looks) {
			if (at >= data.length) return null;
			look = data[at++]!;
			if (!look || Math.abs(look) > Math.PI) return null;
		}
		let reacts: Reacts | undefined;
		let shove: number | undefined;
		if (reacting) {
			reacts = REACTS[data[at++]!];
			if (!reacts) return null;
			if (reacts === 'claw') {
				shove = data[at++];
				if (shove === undefined || Math.abs(shove) > SHOVE_MAX) return null;
			}
		}
		const job = working ? JOBS[data[at++]!] : undefined;
		if (working && !job) return null;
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
				...(parked && { parked }),
				...(smokes && body === 'craft' && { smokes }),
				...(stance && { stance }),
				...(held && { held }),
				...(radar && { radar: true as const }),
				...(look !== undefined && { look }),
				...(reacts && { reacts }),
				...(shove !== undefined && { shove }),
				...(job && { job }),
				...(car && { car }),
				...(boost && { boost: true as const }),
				...(air && { air: true as const }),
				...(crouch !== undefined && { crouch }),
				...(said && { arms: said.arms })
			}
		});
	}
	if (at !== data.length) return null;
	return { tick, players };
}
