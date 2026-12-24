/**
 * Other players' spent brass (#3007). Nothing of it crosses the wire but the
 * rounds their gun has fired, on their pose (`PoseArms.fired`): this page
 * throws one casing out of their pod, as it draws it, for each round more, by
 * the same rules as its own (core/gun/casings).
 *
 * Every shooter has a pile of their own with this page's own cap, so theirs lie
 * as long as this player's do and never push this player's out. There is a
 * pile for each other seat of a full room and never one more.
 *
 * A look (`view`), as the brass is: nothing in the run reads it.
 */
import { seeded } from '../../breach/random';
import {
	clampCarry,
	createCasingPool,
	drawn,
	ejectCasing,
	podPort,
	stepCasings,
	type CasingPool,
	type FloorAt,
	type Pod
} from '../../gun/casings';
import { STEP_MS } from '../../loop';
import type { Vec3 } from '../../math';
import type { RemotePlayer } from './client';
import type { Pose, SeatId } from './messages';

export const OTHERS_BRASS = {
	/** Piles kept: the seven others of a full room. */
	piles: 7,
	/** A gun farther from the eye than this (m) drops none: its casings would be under a pixel. */
	range: 250
} as const;

/** What a seat's gun has fired since it was last drawn. */
export interface RoundsFired {
	readonly id: SeatId;
	readonly rounds: number;
	/** The machine's own drift (m/s), which the casings keep. */
	readonly carry: Vec3;
}

/** ...and the gun pod it left, as this page draws it. */
export interface SpentRounds extends RoundsFired {
	readonly pod: Pod;
}

export interface RoundsHeard {
	/** The rounds fired since the last call, of the seats drawn now. */
	step(remotes: readonly Pick<RemotePlayer, 'id' | 'pose'>[]): readonly RoundsFired[];
}

/** The rounds a pose counts, in the forms that drop brass; null in any other. */
const counted = ({ body, form, arms }: Pose): number | null =>
	body === 'craft' && form !== 'fighter' && arms ? arms.fired : null;

export function createRoundsHeard(): RoundsHeard {
	/** Each seat as last drawn, while its brass counts. */
	let last = new Map<SeatId, Pose>();
	return {
		step(remotes) {
			const now = new Map<SeatId, Pose>();
			const out: RoundsFired[] = [];
			for (const { id, pose } of remotes) {
				const fired = counted(pose);
				if (fired === null) continue;
				now.set(id, pose);
				const was = last.get(id);
				// First seen, whatever it fired before is not news; a new craft counts from nothing.
				const rounds = was ? fired - was.arms!.fired : 0;
				if (!was || rounds <= 0) continue;
				const dtS = ((pose.tick - was.tick) * STEP_MS) / 1000;
				const per = (a: number, b: number) => (dtS > 0 ? (b - a) / dtS : 0);
				const carry = clampCarry({
					x: per(was.x, pose.x),
					y: per(was.y, pose.y),
					z: per(was.z, pose.z)
				});
				out.push({ id, rounds, carry });
			}
			last = now;
			return out;
		}
	};
}

export interface OthersBrass {
	/** A casing for each round, out of its pod to the floor below; none for a gun out of range of `eye`. */
	fire(spent: readonly SpentRounds[], floorAt: FloorAt, eye: Vec3): void;
	/** Moves them all on, as `stepCasings` does. */
	step(dtS: number, floorAt: FloorAt, floorsMove?: boolean, gravityScale?: number): void;
	/** The piles, to draw. */
	readonly pools: readonly CasingPool[];
	clear(): void;
}

export function createOthersBrass(cap: number): OthersBrass {
	const random = seeded(3007);
	/** Least lately fired first. */
	const piles: { seat: SeatId; readonly pool: CasingPool }[] = [];
	const pools: CasingPool[] = [];
	const empty = (pool: CasingPool) => {
		for (const c of pool.casings) c.live = false;
	};
	const pileOf = (seat: SeatId): CasingPool => {
		let at = piles.findIndex((p) => p.seat === seat);
		if (at < 0 && piles.length < OTHERS_BRASS.piles) {
			const pool = createCasingPool(cap);
			pools.push(pool);
			at = piles.push({ seat, pool }) - 1;
		} else if (at < 0) {
			// Somebody new in a room that was full: a pile that has cleared, or else the stalest.
			at = Math.max(
				0,
				piles.findIndex((p) => drawn(p.pool) === 0)
			);
			empty(piles[at]!.pool);
			piles[at]!.seat = seat;
		}
		const [pile] = piles.splice(at, 1);
		piles.push(pile!);
		return pile!.pool;
	};
	return {
		fire(spent, floorAt, eye) {
			for (const { id, rounds, carry, pod } of spent) {
				const { port, right } = podPort(pod);
				if (Math.hypot(port.x - eye.x, port.y - eye.y, port.z - eye.z) > OTHERS_BRASS.range)
					continue;
				const pool = pileOf(id);
				const floorY = floorAt(port.x, port.z, port.y);
				// Past the cap, only the last of them would be left lying.
				for (let i = 0; i < Math.min(rounds, cap); i++)
					ejectCasing(pool, port, right, floorY, random, carry);
			}
		},
		step(dtS, floorAt, floorsMove, gravityScale) {
			for (const pool of pools) stepCasings(pool, dtS, [], floorAt, floorsMove, gravityScale);
		},
		pools,
		clear() {
			for (const pool of pools) empty(pool);
		}
	};
}
