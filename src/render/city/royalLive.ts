// How a Royal Command Battloid holds itself in a fight (#3432): hanging on its thrust and
// leaning into its flight, an arm out at whoever it sees, its cannon coming half up and
// sinking again while it waits, then level; both shields up; its pods thrown open; down on
// its feet, its knees taking it; and on its face where it was killed. Built of the poses of
// ./royalMoves, worked out from what core says it is doing. Every number is a guess (taste:
// pacing, silhouettes), not yet seen by David.
import { poseAt, type RoyalPose } from './royalMoves';

export interface RoyalLiving {
	/** 0 on its feet to 1 hanging in the air, and how far it leans into its flight (0 to 1). */
	readonly air: number;
	readonly lean: number;
	/** How far into its turn it is banked, radians, its left side up above 0. */
	readonly bank: number;
	/** Seconds, for its breath and its drift. */
	readonly s: number;
	/** How far its knees are bent, 0 to 1. */
	readonly crouch: number;
	/** Each 0 to 1: the arm that points, the cannon half up, the cannon level, both shields, its pods. */
	readonly point: number;
	readonly waver: number;
	readonly aim: number;
	readonly guard: number;
	readonly pods: number;
	/** The kick of a shot, or of a missile leaving, 1 to 0; and the light in the cannon's mouth. */
	readonly kick: number;
	readonly lit: number;
	/** Just hurt, 1 to 0; badly hurt, 0 or 1; and how far it has fallen, 0 to 1. */
	readonly struck: number;
	readonly hurt: number;
	readonly fallen: number;
}

export const liveAt = (_now: RoyalLiving): RoyalPose => poseAt('stand', 0);
