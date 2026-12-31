// How an Enforcer holds itself in a fight (#3426): its walk by the footfalls core counts,
// turning on the spot, its big guns brought to one point, their kick, and how it goes
// over. The model preview's acts (./enforcerMoves) stay as they are; this is the game's
// own, worked out from what core says it is doing. Every number is a guess (taste:
// pacing, silhouettes), not yet seen by David.
import { ENFORCER } from '../../core/earth/enforcer';
import type { ArmPose, EnforcerPose } from './enforcerMoves';
import { clamp, mix, smooth, type FootPlace } from './jointedMoves';
import { NO_REGARD, type Regard } from './regard';

export interface EnforcerLiving {
	/** Footfalls so far, and how much of its stride it is taking: straight ahead (0 to 1), and round to its left (-1 to 1). */
	readonly tread: number;
	readonly ahead: number;
	readonly round: number;
	/** Its big guns: 0 as they ride, 1 on `point`, metres up and ahead of its feet; and how hard they shove it back, 1 to 0. */
	readonly aim: number;
	readonly point: { readonly up: number; readonly ahead: number };
	readonly shove: number;
	/** The light of each round in them, and of its chin's guns. */
	readonly ports: readonly [number, number, number];
	readonly chin: number;
	/** Its head brought down on somebody close, 0 to 1. */
	readonly bows: number;
	/** Just hurt, 1 to 0. */
	readonly struck: number;
	/** Its eye turned to its left, radians. */
	readonly look: number;
	/** Each arm's part in what the Regis says through it, 0 to 1 (#3916). */
	readonly says?: { readonly L: number; readonly R: number };
	/** What its eye is on, and how an order takes it (#4060). */
	readonly regard?: Regard;
}

/** How far its great shell goes round after its eye. */
const TURNS = 0.16;

/** A foot is on the ground for this much of the two footfalls it takes to come round again; how high it goes (m). */
const STANCE = 0.6;
const HIGH = 0.4;
/** Its feet come down further in front of it than they are left behind (m): its shin is too long at the back to lean far. */
const REACH = 0.35;
/** Where each gun turns, from the middle of its feet (m), and the way it rides: down, and in toward the other (radians). */
const GUN = { side: 3.27, up: 8.36, ahead: 0.74, down: 0.225, in: 0.224 } as const;

/** Its foot that comes down on every other footfall, `late` 0 the even ones. */
function foot({ tread, ahead, round }: EnforcerLiving, late: 0 | 1): FootPlace {
	const u = ((((tread + late) / 2) % 1) + 1) % 1;
	const over = clamp((u - STANCE) / (1 - STANCE));
	// From in front of it to behind as it goes over it; then through the air to the front again.
	const at = u < STANCE ? 0.5 - u / STANCE : smooth(over) - 0.5;
	const up = Math.sin(Math.PI * over) * Math.max(Math.abs(ahead), Math.abs(round));
	return {
		z: (at * STANCE * 2 * ENFORCER.stride + REACH) * ahead,
		yaw: at * STANCE * 2 * ENFORCER.pivot * round,
		up: HIGH * up,
		hang: 0.2 * up ** 2
	};
}

export function liveAt(now: EnforcerLiving): EnforcerPose {
	const { tread, ahead, round, aim, point, shove, struck, bows, regard: g = NO_REGARD } = now;
	const goes = Math.max(Math.abs(ahead), Math.abs(round));
	// Over the foot that has it: its left at the even ones.
	const sway = Math.sin((tread + 0.5 - 0.18) * Math.PI) * goes;
	const bob = Math.cos((tread - 0.18) * 2 * Math.PI) * goes;
	const straight = Math.abs(ahead);
	// On the move its legs have no room for more of a turn: then its eye goes alone.
	const turns = TURNS * g.head * (1 - goes);
	const lost = g.lost * (1 - goes);
	const said = (side: 1 | -1) => now.says?.[side === 1 ? 'L' : 'R'] ?? 0;
	const arm = (side: 1 | -1): ArmPose => ({
		arm: [-0.12 * said(side), 0, 0.04 * aim],
		fore: [
			0.06 * goes + 0.08 * side * sway * straight + 0.15 * aim - 0.45 * said(side) - 0.12 * g.start,
			0.1 * goes + 0.2 * Math.max(aim, struck),
			0
		],
		// Open as it listens.
		claws: -0.1 * goes - 0.4 * struck - 0.4 * said(side) - 0.3 * g.heed
	});
	const far = Math.max(4, point.ahead - GUN.ahead);
	const down = Math.atan2(GUN.up - point.up, far) - GUN.down;
	const out = GUN.in - Math.atan2(GUN.side, far);
	const gun = (side: 1 | -1) =>
		[
			mix(0.03 * bob - 0.03 * side * sway, down, aim) - 0.16 * shove - 0.12 * struck,
			mix(0.02 * side * sway, out, aim)
		] as const;
	return {
		ahead: 0,
		turned: 0,
		body: {
			up:
				-0.1 * goes -
				0.12 * straight +
				0.05 * bob -
				0.16 * aim -
				0.05 * struck -
				0.12 * bows -
				0.12 * lost,
			ahead: 0.1 * straight + 0.15 * aim - 0.35 * shove - 0.2 * struck - 0.1 * g.start,
			side: (0.05 + 0.27 * straight) * sway,
			pitch:
				0.03 * straight - 0.06 * shove - 0.07 * struck + 0.09 * bows + 0.05 * lost - 0.03 * g.start,
			yaw: -0.04 * sway * straight + turns,
			roll: 0.045 * sway * straight
		},
		feet: { L: foot(now, 0), R: foot(now, 1) },
		arms: { L: arm(1), R: arm(-1) },
		guns: { L: gun(1), R: gun(-1) },
		look: mix(now.look, g.eye - turns, g.on),
		eye: clamp(0.85 + 0.15 * Math.max(aim, bows) - 0.45 * struck - 0.35 * g.lost),
		chin: mix(0.3, 1, now.chin),
		ports: now.ports,
		fallen: 0
	};
}
