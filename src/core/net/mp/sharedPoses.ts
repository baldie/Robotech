/**
 * The other players of a shared world as the page draws any other seat
 * (#2434): a view's players and Veritechs (core/net/view) as the poses a relay
 * would have sent, so the tracks, the tags, the radar and the remote bodies are
 * one code for both.
 */
import type { MovedCar } from '../../drive';
import type { PlayerId } from '../../players/id';
import type { RunRules } from '../../run';
import type { MachineView, PlayerView, View } from '../view';
import { packArms } from './arms';
import { carName, packRide } from './cars';
import type { CarRide, ParkedCraft, Pose, SeatId } from './messages';

/** `m` where it stands and in what form. */
const craftOf = ({ craft, form, progress, stand, park, smokes }: MachineView): ParkedCraft => {
	const { position: p, orientation: q } = craft;
	const at = { x: p.x, y: p.y, z: p.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
	return { form, progress, stand, park, ...at, ...(smokes && { smokes }) };
};
const NO_CRAFT = { form: 'fighter', progress: 0, stand: 0, park: 0 } as const;

/** The car `p` sits in: this page's own, with them beside its pilot, or one of the world's. */
function rideOf(view: View, car: PlayerView['car'], rules: RunRules): CarRide | undefined {
	const stock = rules.drive?.cars;
	if (!car || !stock) return undefined;
	const own = view.drive?.id === car.id ? view.drive : undefined;
	const now: MovedCar | undefined = own ?? view.cars?.find((c) => c.id === car.id);
	return now && packRide(now, car.seat, stock);
}

/** The last blow on `m`'s shield (#4079), for its body to rock from; nothing before any. */
const struckOf = ({ shield }: MachineView): Pick<Pose, 'struck'> => {
	const { hitAt, strength, direction, down } = shield;
	return hitAt === null ? {} : { struck: { atMs: hitAt, strength, direction, down } };
};

function poseOf(view: View, id: PlayerId, tick: number, rules: RunRules): Pose | null {
	const p = view.players?.[id];
	if (!p) return null;
	if ('hangar' in p) {
		// Down in a hangar: its lift is all anybody is told (spec 4.6), and all the radar shows.
		const h = rules.places?.hangars[p.hangar];
		if (!h) return null;
		const at = { x: h.at.x, y: h.floor + 1, z: h.at.z, qx: 0, qy: 0, qz: 0, qw: 1 };
		return { tick, body: 'craft', ...NO_CRAFT, ...at };
	}
	const m = Object.values(view.machines ?? {}).find((x) => x.owner === id || x.reservedFor === id);
	// Missing in action (#3032): lost with their Veritech, nothing is left to draw; lost out of it, it is.
	if (p.mia) return p.foot && m ? { tick, body: 'craft', ...craftOf(m), lost: true } : null;
	if (!p.foot) {
		if (!m) return null;
		const arms = packArms(m.arms, (car) => carName(rules.drive?.cars ?? [], car));
		return {
			tick,
			body: 'craft',
			...craftOf(m),
			...(p.boost && { boost: true as const }),
			...(m.air && { air: true as const }),
			...(m.crouch && { crouch: m.crouch }),
			...struckOf(m),
			...(arms && { arms })
		};
	}
	const { position, facing, stance, radar, look, reacts, shove, job } = p.foot;
	const car = rideOf(view, p.car, rules);
	const half = facing / 2;
	return {
		tick,
		body: 'pilot',
		...NO_CRAFT,
		x: position.x,
		y: position.y,
		z: position.z,
		qx: 0,
		qy: Math.sin(half),
		qz: 0,
		qw: Math.cos(half),
		...(m ? { parked: craftOf(m) } : {}),
		...(p.held ? { held: p.held } : {}),
		...(radar ? { radar: true as const } : {}),
		...(car
			? { car }
			: {
					...(stance !== 'stand' && { stance }),
					...(look && { look }),
					...(reacts && { reacts }),
					...(shove !== undefined && { shove }),
					...(job && { job })
				})
	};
}

/** Everybody else in `view`, at the room's `tick`, by the seats `roster` gives them. */
export function othersIn(
	view: View,
	roster: readonly { readonly id: SeatId; readonly player?: PlayerId }[],
	tick: number,
	rules: RunRules
): { readonly id: SeatId; readonly pose: Pose }[] {
	return roster.flatMap(({ id, player }) => {
		const pose = player === undefined ? null : poseOf(view, player, tick, rules);
		return pose ? [{ id, pose }] : [];
	});
}
