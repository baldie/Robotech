/**
 * An Intruder stomps the pilot at its feet (#3017). Its guns are 10 m and more
 * over their head, so a pilot who got that close was safe there for good. Now
 * one on its legs that knows of a pilot on foot within its foot's reach stops
 * firing, turns onto them and lifts a foot; once square on, the foot comes
 * down where they were as it began to fall, and whoever is under it is lost,
 * whatever they have left.
 *
 * - **Its reach is its body's.** How far out its foot lands is read off its
 *   legs' block (core/foes/bodies), so a new walker stomps as it stands.
 * - **Seen, never felt through a wall.** It stomps only one in plain view of
 *   its eyes (guide/alert `glimpse`), so a doorway beside it is still a way out;
 *   and the pilot it hunts only once it has spotted them.
 * - **It can be dodged.** The foot goes up for `raiseMs` first, and falls on
 *   the spot, not on the pilot: one who runs as it rises is clear of it.
 * - **Anybody's feet.** The pilots are an argument, every one in the world
 *   (core/run `underfoot`), not "the player": in a shared world it stomps
 *   whoever is there.
 *
 * All of it is on the foe's own record (`Lead.stomp`), stepped on the fixed
 * tick; the render only reads its pose (`stompAt`). Nothing is random.
 * Who the foot lands on is core/run `reckon`'s, each player's own step.
 *
 * Engine-free. Taste call (pacing, silhouettes): every number is a guess, not
 * yet seen by David.
 */
import { FOE_BODIES, standOf } from './bodies';
import { staring } from './dollStare';
import { FOOT_STOMP, type FootStomp, type FootStompTuning } from './footStompPose';
import { holdStep, squatting } from './mien';
import { foeModel, type FoeModelId, type PodTuning } from './pods';
import { ALERT, glimpse } from '../guide/alert';
import { leadAlive, type Lead } from '../guide/lead';
import { awareOf, type Quarry, type RoamRules, type RoamStep } from '../guide/roam';
import { rotateVector, type Vec3 } from '../math';
import { ray, type Occluders } from '../world/occlusion';

/** On for everyone (#3017); `?footstomp=off` is the kill switch: `sim`, it changes who a foe can hurt. */
export function pickFootStomp(search: string): FootStompTuning | null {
	const word = new URLSearchParams(search).get('footstomp')?.trim().toLowerCase();
	return word === 'off' ? null : FOOT_STOMP;
}

/** A pilot on foot in the world: their soles. */
export interface Underfoot {
	readonly at: Vec3;
	/** The one it hunts, whom it must have spotted: its alert is on them. */
	readonly hunted: boolean;
}

interface Legs {
	/** Its feet either side of its middle, m. */
	readonly lat: number;
	/** The furthest ahead a foot lands, m. */
	readonly out: number;
	/** The furthest off a pilot it stomps, m on plan: under the foot wherever in `square` it lands. */
	readonly reach: number;
}

function legsOf(model: FoeModelId, t: FootStompTuning): Legs {
	const block = FOE_BODIES[model].at(-1)!;
	const lat = block.half.x / 2;
	const out = block.center.z + block.half.z + t.beyond;
	return { lat, out, reach: Math.hypot(out, lat) + t.radius * 0.75 };
}

/** The height of what it stands on, m. */
const solesY = (foe: Lead, model: FoeModelId): number =>
	foe.walker ? (foe.walker.ground ?? 0) : foe.position.y - standOf(model);

/** On its feet, nothing else moving it: a walker down on the street, or the boss come down on hers. */
const onItsFeet = (foe: Lead): boolean =>
	foe.walker
		? foe.walker.grounded
		: foe.boss?.feet === 'afoot' && foe.boss.bay !== 'lock' && foe.boss.bay !== 'away';

const wrap = (a: number): number => a - 2 * Math.PI * Math.floor((a + Math.PI) / (2 * Math.PI));

/** `foe` with no stomp under way: something else has hold of it. */
export function stompless(foe: Lead): Lead {
	if (!foe.stomp) return foe;
	const out: { -readonly [K in keyof Lead]: Lead[K] } = { ...foe };
	delete out.stomp;
	return out;
}

/** The nearest of `pilots` it knows of within `reach` of it, on the ground it stands on. */
function nearest(
	foe: Lead,
	soles: number,
	pilots: readonly Underfoot[],
	reach: number,
	roam: RoamRules,
	t: FootStompTuning
): Vec3 | null {
	let best: Vec3 | null = null;
	let gap = reach;
	const alert = foe.roam!.alert;
	for (const { at, hunted } of pilots) {
		const d = Math.hypot(at.x - foe.position.x, at.z - foe.position.z);
		if (d > gap || Math.abs(at.y - soles) > t.over) continue;
		if (hunted && alert && alert.state !== 'spotted') continue;
		const seen = { position: at, afoot: true };
		if (glimpse(roam.world, foe.position, foe.orientation, seen, roam.alert ?? ALERT) !== 'open')
			continue;
		gap = d;
		best = at;
	}
	return best;
}

/**
 * One step of `foe`'s stomp at whichever of `pilots` is at its feet, in place
 * of its roam; null when there is nobody to stomp and none under way. While it
 * stomps it stands, its guns hold and the burst under way is dropped, its
 * shells still land, and it hears and sees `quarry` as ever.
 */
export function stepFootStomp(
	foe: Lead,
	pilots: readonly Underfoot[],
	quarry: Quarry,
	roam: RoamRules,
	pods: PodTuning | null | undefined,
	/** The run's clock at the end of this step. */
	clock: number,
	dtMs: number,
	t: FootStompTuning
): RoamStep | null {
	const was = foe.stomp;
	if ((!was && !pilots.length) || !foe.roam) return null;
	if (!onItsFeet(foe) || (!was && (squatting(foe) || staring(foe)))) return null;
	const model = foeModel(foe, pods);
	const legs = legsOf(model, t);
	const soles = solesY(foe, model);
	const near = nearest(foe, soles, pilots, legs.reach + (was ? t.slack : 0), roam, t);
	if (!was && !near) return null;

	const f = rotateVector(foe.orientation, { x: 0, y: 0, z: 1 });
	const yaw = Math.atan2(f.x, f.z);
	let turnTo: number | null = null;
	let stomp: FootStomp | null;
	if (!was || was.phase === 'raise' || was.phase === 'lower') {
		if (near) {
			const dx = near.x - foe.position.x;
			const dz = near.z - foe.position.z;
			// The foot on their side of it, and the way it must face to bring that foot down on them.
			const side = was?.side ?? (dx * f.z - dz * f.x >= 0 ? 0 : 1);
			const lat = side === 0 ? legs.lat : -legs.lat;
			const ahead = Math.sqrt(Math.max(1, dx * dx + dz * dz - lat * lat));
			turnTo = Math.atan2(dx, dz) - Math.atan2(lat, ahead);
			const out = Math.min(ahead, legs.out);
			const ms = Math.min(t.raiseMs, (was?.ms ?? 0) + dtMs);
			const up = ms >= t.raiseMs && Math.abs(wrap(turnTo - yaw)) <= t.square;
			stomp = up
				? {
						phase: 'drop',
						ms: 0,
						side,
						out,
						at: {
							x: foe.position.x + Math.sin(yaw) * out + Math.cos(yaw) * lat,
							y: soles,
							z: foe.position.z + Math.cos(yaw) * out - Math.sin(yaw) * lat
						}
					}
				: { phase: 'raise', ms, side, out };
			if (up) turnTo = null;
		} else {
			const ms = was!.ms - dtMs;
			stomp = ms > 0 ? { ...was!, phase: 'lower', ms } : null;
		}
	} else {
		const ms = was.ms + dtMs;
		if (was.phase === 'drop')
			stomp = ms >= t.dropMs ? { ...was, phase: 'plant', ms: 0, landedAt: clock } : { ...was, ms };
		else stomp = ms >= t.plantMs ? null : { ...was, ms };
	}

	const toward =
		turnTo === null
			? null
			: {
					x: foe.position.x + Math.sin(turnTo) * 10,
					y: foe.position.y,
					z: foe.position.z + Math.cos(turnTo) * 10
				};
	const stood = holdStep(foe, toward, dtMs, { face: t.turn, brake: t.brake });
	const aware = awareOf(foe, roam, quarry, dtMs, (a) => a);
	// Its shells in the air land all the same; its burst is over.
	const shells: { leftMs: number; at: Vec3 }[] = [];
	const blasts: Vec3[] = [];
	for (const s of foe.roam.shells) {
		const leftMs = s.leftMs - dtMs;
		if (leftMs > 0) shells.push({ leftMs, at: s.at });
		else blasts.push(s.at);
	}
	const lead: Lead = {
		...stompless(stood),
		...(stomp ? { stomp } : {}),
		roam: {
			...stood.roam!,
			...(aware ? { alert: aware.alert } : {}),
			shells,
			left: 0,
			aimFrom: null,
			aimTo: null
		}
	};
	return { lead, shots: [], blasts, ...(aware?.raised ? { raised: aware.raised } : {}) };
}

/**
 * The foe whose foot came down this step, at `clock`, on a pilot whose soles
 * are at `soles`; null for none. A wall or a deck between the foot and them
 * keeps it off.
 */
export function stompedBy(
	foes: readonly (Lead | null)[],
	clock: number,
	soles: Vec3,
	t: FootStompTuning,
	occluders: Occluders | null
): Lead | null {
	for (const foe of foes) {
		const s = foe?.stomp;
		if (!foe || !s?.at || s.landedAt !== clock || !leadAlive(foe)) continue;
		if (Math.hypot(soles.x - s.at.x, soles.z - s.at.z) > t.radius) continue;
		if (Math.abs(soles.y - s.at.y) > t.over) continue;
		const chest = (p: Vec3) => ({ x: p.x, y: p.y + 1.4, z: p.z });
		if (occluders && ray(occluders, chest(s.at), chest(soles), 'enemySight')) continue;
		return foe;
	}
	return null;
}
