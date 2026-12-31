/**
 * Small poses on foot tied to what the player just did (#4080): the body leans
 * the way it goes, the head looks before the body turns, and a sprint let go
 * is braked.
 */

/** Which foot, as the rig names them. */
export type Side = 'L' | 'R';

/** One foot stepping round on the spot. */
export interface FootTurn {
	/** How far (rad) it stands turned from the body, to the model's left. */
	readonly yaw: number;
	/** 0 planted .. 1 at the top of its step. */
	readonly up: number;
}

/** What the poses add to the body this frame (pilotRig PilotBodyInput). */
export interface FootPoses {
	readonly ahead: number;
	readonly left: number;
	readonly bank: number;
	readonly look: number;
	readonly chest: number;
	readonly feet: Readonly<Record<Side, FootTurn>>;
	readonly brake: {
		readonly k: number;
		readonly ahead: number;
		readonly left: number;
		readonly foot: Side;
	};
}

export interface FootPoseInput {
	readonly facing: number;
	readonly look: number;
	readonly vx: number;
	readonly vz: number;
	readonly grounded: boolean;
	readonly braking: boolean;
	readonly stride: number;
}

export interface FootPoser {
	step(input: FootPoseInput, dtMs: number): FootPoses;
}

export const LOOK_ROUND = { reach: 1.15 } as const;
export const BRAKE = { from: 7, ms: 380 } as const;

const NONE: FootPoses = {
	ahead: 0,
	left: 0,
	bank: 0,
	look: 0,
	chest: 0,
	feet: { L: { yaw: 0, up: 0 }, R: { yaw: 0, up: 0 } },
	brake: { k: 0, ahead: 1, left: 0, foot: 'L' }
};

export function createFootPoser(): FootPoser {
	return { step: () => NONE };
}

export function pickFootPoses(search: string): boolean {
	return search === '';
}

export function pickStepRound(search: string): boolean {
	return search === '';
}
