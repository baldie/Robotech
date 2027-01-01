/**
 * The pose a page sends for its own seat (#1607): the body the player is in
 * right now. On foot, `run.craft` is the machine parked where they got out,
 * so the pose is the pilot's, carrying the parked craft and its form (#1737);
 * in the seat, the craft's, in its form and partway through a transform as
 * core has it (#1644).
 */
import { foeById, type FoeHolder } from '../../body/foes';
import { hullSmokes, type DeathState } from '../../death/death';
import type { FlightState } from '../../flight/model';
import { armsSeen, reachSeen } from '../../guardian/arms';
import type { ModeState } from '../../guardian/mode';
import type { GunState } from '../../gun/gun';
import type { Drive, ParkedCar } from '../../drive';
import { heldOf } from '../../hand/hand';
import { lookSeen } from '../../onfoot/footPoses';
import { jobSeen } from '../../onfoot/handJobs';
import { reactionSeen } from '../../onfoot/reactions';
import type { Pilot } from '../../onfoot/pilot';
import { suitPressOf } from '../../onfoot/suitRadar';
import { lyingOn } from '../../onfoot/tossed';
import { packArms } from './arms';
import { carName, rideOf } from './cars';
import type { PilotStance, Pose } from './messages';

/** The Fighter, no transform under way. */
const AT_REST = { form: 'fighter', progress: 0, stand: 0, park: 0 } as const;

/** What of the run the seat's pose is read from. */
export interface SeatSource {
	readonly craft: FlightState;
	readonly foot: Pilot | null;
	/** The craft's form and its transform (#1644); null for a craft with no modes. */
	readonly mode: ModeState | null;
	/** Thrusters boosting (#2978, #3646): Fighter wing sweep; Guardian/Battloid dash skate. */
	readonly boost?: boolean;
	/** Foes in the run, to locate a foe held in a Battloid's grapple (#3646). */
	readonly lead?: FoeHolder['lead'];
	readonly waves?: FoeHolder['waves'];
	/** The car the pilot sits in (#2489). */
	readonly drive?: Drive | null;
	/** The gun: its count brings a Battloid's arms out of standing at ease (#3006). */
	readonly gun?: GunState | null;
	/** What says what the hand holds (#3037, core/hand `heldOf`). */
	readonly repair?: Parameters<typeof heldOf>[0];
	readonly cassette?: Parameters<typeof heldOf>[1];
	readonly beacon?: Parameters<typeof heldOf>[2];
	/** The hull's hits (#3038): whether its Veritech smokes. */
	readonly death?: Pick<DeathState, 'hits'>;
}

/**
 * What the pilot's motion cannot tell the other pages (#2348): in the air, or
 * thrown off a Cyclone and rolling (#4093), sliding off one (#4042), lying where a throw left them (#4073), crouched past halfway, or braking (#4080). Nothing on its feet, so a walking pose costs no byte.
 */
function stanceOf(foot: Pilot): { stance?: PilotStance } {
	if (foot.tumble) return { stance: foot.grounded ? 'roll' : 'thrown' };
	if (!foot.grounded) return { stance: 'air' };
	if (foot.slide) return { stance: 'slide' };
	const lies = lyingOn(foot.tossed);
	if (lies) return { stance: lies };
	if ((foot.crouch ?? 0) >= 0.5) return { stance: 'crouch' };
	return foot.brake === undefined ? {} : { stance: 'brake' };
}

export function seatPose(
	seat: SeatSource,
	tick: number,
	/** The city's drivable cars (`rules.drive.cars`), to name the one driven or held. */
	cars: readonly ParkedCar[] = []
): Pose {
	const foot = seat.foot;
	const car = seat.drive ? rideOf(seat.drive, cars) : undefined;
	const { position: p, orientation: q } = seat.craft;
	const m = seat.mode;
	// The legs' planted stance too (#2244): the feet the other page draws on the street.
	const form = m ? { form: m.form, progress: m.progress, stand: m.stand, park: m.park } : AT_REST;
	/** Its hull's smoke (#3038), whoever is in it. */
	const smoke = seat.death && hullSmokes(seat.death) ? ({ smokes: true } as const) : {};
	if (foot) {
		// The soles, and the body's heading as a turn about up (render/city/pilotView draws it so).
		const { x, y, z } = foot.position;
		const half = foot.facing / 2;
		const held = heldOf(seat.repair, seat.cassette, seat.beacon)?.kind;
		const radar = suitPressOf(foot.radar) > 0.01;
		const look = lookSeen(foot.facing, foot.yaw);
		return {
			tick,
			body: 'pilot',
			...AT_REST,
			x,
			y,
			z,
			qx: 0,
			qy: Math.sin(half),
			qz: 0,
			qw: Math.cos(half),
			parked: { ...form, x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w, ...smoke },
			...(held && { held }),
			...(radar && { radar: true as const }),
			// Sat in a car (#2489), the car's is the whole of it.
			...(car
				? { car }
				: {
						...stanceOf(foot),
						...(look && { look }),
						...reactionSeen(foot.reaction),
						...jobSeen(foot.job)
					})
		};
	}
	const foeAt =
		m?.grip && (seat.lead || seat.waves)
			? (foeById({ lead: seat.lead ?? null, waves: seat.waves ?? null }, m.grip.foe)?.position ??
				null)
			: null;
	const reach = reachSeen(m, seat.craft, foeAt);
	const arms = packArms(armsSeen(m, seat.gun?.fired ?? 0, reach, seat.gun?.last), (id) =>
		carName(cars, id)
	);
	const crouch = m?.crouch ? Math.round(m.crouch * 10000) / 10000 : 0;
	const air = !!m && m.progress > 0 && !m.grounded;
	return {
		tick,
		body: 'craft',
		...form,
		x: p.x,
		y: p.y,
		z: p.z,
		qx: q.x,
		qy: q.y,
		qz: q.z,
		qw: q.w,
		...smoke,
		...(seat.boost && { boost: true as const }),
		...(air && { air: true as const }),
		...(crouch > 0 && { crouch }),
		...(arms && { arms })
	};
}
