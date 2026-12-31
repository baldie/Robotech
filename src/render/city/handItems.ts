/**
 * What is in the hands while they do a job on foot (#4083, core/onfoot/handJobs),
 * drawn there and not where core has it: a canister drawn back, on its way out of
 * the hand or held over the tank; a mine on its way to the ground (the beacon is
 * ./setDown's). Each ends exactly where core put it. Render only reads.
 */
import { CELLS } from '../../core/earth/cells';
import type { ThrownCell } from '../../core/earth/decoy';
import {
	add,
	cross,
	normalizeQuat,
	scale,
	smoothstep,
	sub,
	type Quat,
	type Vec3
} from '../../core/math';
import { DOWN_MS, type Job } from '../../core/onfoot/handJobs';
import { CELL_SIZE, type CellShown } from './cellView';
import type { MineShown, MineView } from './mineView';
import type { Palm } from './pilotView';
import { lets, mix, turns } from './setDown';

/** The hands at a job, as this frame drew them (./footStage). */
export interface HandsAt {
	readonly how: Job;
	readonly ms: number;
	/** The way the body is drawn facing (radians). */
	readonly facing: number;
	readonly palm: Palm;
}

/** Ms: the hand has the canister off the belt this long after the press; and one thrown is on its own way this long after it leaves the hand. */
export const HAND_ITEMS = { takes: 90, freeBy: 240 } as const;

/** The turn taking +y to `up`, a unit vector. */
function standing(up: Vec3): Quat {
	if (up.y < -0.9999) return { x: 1, y: 0, z: 0, w: 0 };
	const axis = cross({ x: 0, y: 1, z: 0 }, up);
	return normalizeQuat({ ...axis, w: 1 + up.y });
}

/** The canister, or the pod, in the fist of somebody drawing it back or pouring it: gripped round its middle. Null: none is. */
export function canisterIn(hands: HandsAt | null | undefined): CellShown | null {
	if (!hands) return null;
	const { how, ms, palm } = hands;
	if (how !== 'pour' && !(how === 'wind' && ms >= HAND_ITEMS.takes)) return null;
	const foot = add(palm.at, scale(palm.up, -CELL_SIZE.tall / 2));
	return { ...foot, yaw: 0, turn: standing(palm.up) };
}

/** What is left to draw on a belt of `ticks` with one of its canisters in the hand. */
export const beltLeft = (ticks: number): number =>
	Math.max(0, Math.ceil(ticks / CELLS.cell - 1e-6) - 1) * CELLS.cell;

/** The canisters thrown, each coming out of the hand it was in. One a page. */
export function createHandThrows() {
	let left = Number.NaN;
	/** From where core has it to the hand, as it left it. */
	let off: Vec3 | null = null;
	return {
		/** `shown`, `cell` as core has it at the run's `clock` (ms): the newest thrown, on its way from the hand. */
		from(shown: CellShown, cell: ThrownCell, clock: number, hands: HandsAt | null): CellShown {
			const ms = clock - cell.thrownAt;
			if (ms >= HAND_ITEMS.freeBy || ms < -100) return shown;
			if (hands?.how === 'throw' && cell.thrownAt !== left) {
				left = cell.thrownAt;
				const foot = { ...hands.palm.at, y: hands.palm.at.y - CELL_SIZE.tall / 2 };
				off = sub(foot, shown);
			}
			if (cell.thrownAt !== left || !off) return shown;
			const k = 1 - smoothstep(0, HAND_ITEMS.freeBy, ms);
			return { ...shown, ...add(shown, scale(off, k)) };
		}
	};
}

/** The mine just set, `shown` where core has it, on its way there in the hand. */
export function mineFrom(
	shown: MineShown,
	hands: HandsAt | null | undefined,
	view: Pick<MineView, 'carried'>
): MineShown {
	if (hands?.how !== 'mine' || hands.ms >= DOWN_MS) return shown;
	const { palm, facing, ms } = hands;
	// Hung long the way they face, it goes down turned to lie across it.
	const round = shown.yaw - (facing - Math.PI / 2);
	const turn = Math.atan2(Math.sin(round), Math.cos(round)) * turns(ms);
	const held = view.carried({ ...palm.at, y: shown.y, facing, grip: palm.at }, turn);
	return { ...shown, ...mix(held, shown, lets(ms)), yaw: held.yaw };
}
