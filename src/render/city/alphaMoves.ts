// How the Alpha Fighter moves in each of its three forms (#4361): each act a pose for a
// moment in it, worked out from nothing but how far through it is. Its feet keep to the
// ground as every heavy machine's in the Earth town do (./jointedMoves), and a blow, a
// landing and the step that catches it are the player's own machine's (../battloidMoves).
// It is shorter and heavier than that one: its steps are short and its shoulders work.
// Every number is a guess (taste: pacing, silhouettes), not yet seen by David.
import { MOVES } from '../battloidMoves';
import type { AlphaHold, ArmHold, LegHang, Limb, Side } from './alphaChange';
import { FORMS } from './alphaForms';
import { ACTS as FIGHTER_ACTS, HOVER, engines, height, type AlphaAct } from './alphaPreview';
import { gearAt } from './fighterGear';
import {
	feetOf,
	held,
	mix,
	pace,
	smooth,
	step,
	type BodyMove,
	type FootPlace,
	type Gait
} from './jointedMoves';

export interface AlphaPose extends AlphaHold {
	/** Where it has gone from where it began: m ahead, radians to its left, and m off the ground. */
	readonly ahead: number;
	readonly turned: number;
	readonly up: number;
	/** Its engines, 0 to 1. */
	readonly burn: number;
}

/** Moves the Guardian and the Battloid both make, and how long each takes (s). */
const BOTH = {
	stand: 2.5,
	aim: 3.4,
	crouch: 2.8,
	hop: 2.6,
	stagger: 1.8,
	walk: 5,
	turn: 3,
	back: 5,
	round: 3
} as const;
type Move = keyof typeof BOTH;
const of = <F extends 'guardian' | 'battloid'>(form: F) =>
	Object.fromEntries(Object.entries(BOTH).map(([m, s]) => [`${form}-${m}`, s])) as Record<
		`${F}-${Move}`,
		number
	>;

/** Every act and its seconds, in the order the show plays them: the changes first, each way, then the moves. */
export const ACTS = {
	parked: 3,
	start: FIGHTER_ACTS.start,
	takeoff: FIGHTER_ACTS.takeoff,
	fly: 2,
	'to-guardian': 2.6,
	hover: 1.4,
	settle: 2.6,
	'to-battloid': 2.4,
	...of('battloid'),
	'battloid-half': 3,
	'from-battloid': 2.4,
	...of('guardian'),
	rise: 2.4,
	'from-guardian': 2.6,
	'fighter-half': 3,
	straight: 3.6,
	attention: 1.4,
	'straight-back': 3.6,
	land: FIGHTER_ACTS.land,
	stop: FIGHTER_ACTS.stop
} as const;
export type AlphaVeritechAct = keyof typeof ACTS;
export const ALPHA_ACTS = Object.keys(ACTS) as AlphaVeritechAct[];

const DEG = Math.PI / 180;
const TURN = 2 * Math.PI;
const limb = (back: number, roll = 0, out = 0): Limb => [back * DEG, roll * DEG, out * DEG];
const hold = (arm: Limb, fore: Limb, hand: Limb = [0, 0, 0]): ArmHold => ({ arm, fore, hand });
const limbs = (a: Limb, b: Limb, k: number): Limb => [
	mix(a[0], b[0], k),
	mix(a[1], b[1], k),
	mix(a[2], b[2], k)
];
const arms = (a: ArmHold, b: ArmHold, k: number): ArmHold => ({
	arm: limbs(a.arm, b.arm, k),
	fore: limbs(a.fore, b.fore, k),
	hand: limbs(a.hand, b.hand, k)
});
const both = (a: Arms, b: Arms, k: number): Arms => ({
	L: arms(a.L, b.L, k),
	R: arms(a.R, b.R, k)
});
type Arms = AlphaHold['arms'];

/** The arms as each form holds them, with the gun brought up, and thrown out by a blow or a drop. */
const EASY = {
	guardian: { L: hold(limb(-12, 0, 10), limb(-42)), R: hold(limb(-8, 0, 8), limb(-58)) },
	battloid: { L: hold(limb(4), limb(-14)), R: hold(limb(2), limb(-16)) }
} as const satisfies Record<string, Arms>;
const AIM: Arms = {
	L: hold(limb(-22, 0, -4), limb(-52, 0, -14)),
	R: hold(limb(-44, 0, -4), limb(-30, 0, -6))
};
const FLUNG: Arms = { L: hold(limb(10, 0, 34), limb(-30)), R: hold(limb(6, 0, 30), limb(-34)) };

/** How its legs hang in the air: the Guardian's under it, knees ahead; the Battloid's drawn up. */
const hang = (thigh: number, shin: number, foot: number, out = 2): LegHang => ({
	thigh: thigh * DEG,
	shin: shin * DEG,
	foot: foot * DEG,
	out: out * DEG
});
const HANGS = {
	guardian: { L: hang(-46, 62, -4), R: hang(-40, 56, -4) },
	battloid: { L: hang(-30, 44, 4), R: hang(-10, 26, 8) }
} as const;

/** The gaits, and how each form goes: how far it walks (m), how deep it sinks into a crouch and a landing, and how high it hops. */
const FAR = { guardian: 5, battloid: 6 } as const;
const DEEP = { guardian: 0.75, battloid: 1.5 } as const;
const HIGH = { guardian: 3.4, battloid: 3 } as const;
type Walker = keyof typeof FAR;

const STILL = { L: {}, R: {} } as const;
function standing(form: Walker): AlphaPose {
	return {
		form: FORMS[form],
		// A Battloid's knees are never locked.
		body: { up: form === 'battloid' ? -0.1 : 0 },
		feet: STILL,
		aloft: 0,
		legs: HANGS[form],
		arms: EASY[form],
		head: [0, 0],
		gear: 0,
		ahead: 0,
		turned: 0,
		up: 0,
		burn: 0
	};
}
const FIGHTER: AlphaPose = { ...standing('guardian'), form: FORMS.fighter, aloft: 1, gear: 1 };

const plus = (a: BodyMove, b: BodyMove): BodyMove => {
	const sum = (k: keyof BodyMove) => (a[k] ?? 0) + (b[k] ?? 0);
	return {
		side: sum('side'),
		up: sum('up'),
		ahead: sum('ahead'),
		pitch: sum('pitch'),
		yaw: sum('yaw'),
		roll: sum('roll')
	};
};

function going(form: Walker, move: 'walk' | 'turn' | 'back' | 'round', k: number): AlphaPose {
	const still = standing(form);
	const battloid = form === 'battloid';
	const [walks, home] = [move === 'walk' || move === 'back', move === 'back' || move === 'round'];
	const gait: Gait = {
		go: (at) => ({
			ahead:
				FAR[form] *
				(move === 'walk' ? pace(at, 0.2) : move === 'back' ? 1 - pace(at, 0.2) : home ? 0 : 1),
			turned: Math.PI * ((home ? 1 : 0) + (walks ? 0 : pace(at, 0.2)))
		}),
		steps: walks ? 6 : 5,
		air: 0.8,
		high: battloid ? 0.5 : 0.42
	};
	const { ahead, turned } = gait.go(k);
	const under = Math.min(step(k, 0, 0.14), 1 - step(k, 0.86, 1));
	const beat = k * (gait.steps + 1);
	const sway = Math.sin((beat - 0.5) * Math.PI) * under;
	const bob = Math.cos(beat * TURN) * under;
	// It leans into a turn, as the player's own machine does.
	const into = walks ? 0 : Math.sin(Math.PI * k) * (battloid ? 7 : 11) * DEG;
	const swing = (walks ? (battloid ? 0.26 : 0.12) : 0.06) * sway;
	const arm = (side: Side): ArmHold => {
		const { arm: a, fore, hand } = still.arms[side];
		const by = side === 'L' ? swing : -swing;
		return {
			arm: [a[0] + by, a[1], a[2] + 0.05 * under],
			fore: [fore[0] - Math.abs(by) * 0.5, 0, 0],
			hand
		};
	};
	return {
		...still,
		ahead,
		turned,
		body: plus(still.body, {
			up: (battloid ? -0.26 : -0.16) * under + 0.07 * bob,
			side: (walks ? 0.2 : 0.1) * sway,
			pitch: (walks ? 0.05 : 0.02) * under - 0.014 * bob,
			yaw: walks ? -0.09 * sway : 0,
			roll: (walks ? 0.04 * sway : 0) + into
		}),
		feet: feetOf(gait, k),
		arms: { L: arm('L'), R: arm('R') },
		head: [0, walks ? 0.09 * sway : 0.3 * Math.sin(Math.PI * k)]
	};
}

/** Crouched: hips down and back, chest over the knees, the gun arm ready. */
function crouched(form: Walker, by: number): AlphaPose {
	const still = standing(form);
	const deep = DEEP[form] * by;
	return {
		...still,
		body: plus(still.body, {
			up: -deep,
			ahead: -0.22 * deep,
			pitch: (form === 'battloid' ? 13 : 5) * DEG * by
		}),
		arms: both(still.arms, AIM, 0.35 * by),
		head: [-0.16 * by, 0]
	};
}

function hopping(form: Walker, k: number): AlphaPose {
	const still = standing(form);
	// Down to spring, up, and down again; then its knees take it, and it stands up out of that.
	const [go, down] = [0.24, 0.7];
	const t = (k - go) / (down - go);
	const air = t > 0 && t < 1;
	const sink =
		k <= go
			? step(k, 0, go * 0.75) * (1 - step(k, go * 0.75, go) * 0.9)
			: step(k, down - 0.02, down + 0.06) * (1 - step(k, down + 0.1, 1));
	const low = crouched(form, sink * 0.8);
	const loose = air ? Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.5 || 0 : 0;
	return {
		...low,
		body: plus(low.body, {
			pitch: (k > down ? MOVES.land.tip * sink : 0) + (air ? 0.05 * Math.sin(TURN * t) : 0)
		}),
		up: air ? HIGH[form] * 4 * t * (1 - t) : 0,
		aloft: loose,
		arms: both(low.arms, both(still.arms, FLUNG, 0.6), loose),
		burn: air ? 1 - t : 0
	};
}

/** Hit from ahead on its left: rocked back, and a step back with its right foot to catch itself. */
function staggering(form: Walker, k: number): AlphaPose {
	const still = standing(form);
	const s = k * BOTH.stagger * 1000;
	const { rock, step: catches } = MOVES;
	const blow = step(s, 0, 110) * (1 - step(s, 260, 900));
	const out = step(s, 60, 60 + catches.outMs);
	const back = step(
		s,
		60 + catches.outMs + catches.holdMs,
		60 + catches.outMs + catches.holdMs + catches.backMs * 1.6
	);
	const gone = out - back;
	const lifted = Math.sin(Math.PI * out) + Math.sin(Math.PI * back);
	const right: FootPlace = {
		z: -0.95 * gone,
		x: -0.2 * gone,
		up: catches.up * 0.7 * lifted,
		hang: 0.15 * lifted
	};
	return {
		...still,
		body: plus(still.body, {
			pitch: -rock.most * 1.35 * blow,
			roll: -0.35 * rock.most * blow,
			yaw: -0.16 * blow,
			up: -catches.sink * Math.max(gone, blow),
			ahead: -0.5 * gone
		}),
		feet: { L: {}, R: right },
		arms: both(still.arms, FLUNG, blow),
		head: [-0.2 * blow, 0.16 * blow]
	};
}

function aiming(form: Walker, k: number): AlphaPose {
	const still = standing(form);
	const up = held(k, 0.02, 0.98, 0.18);
	// Three rounds, each a shove on the arm and the shoulder behind it.
	const kick = [0.4, 0.52, 0.64].reduce(
		(most, at) => Math.max(most, k < at ? 0 : Math.exp((at - k) * 45)),
		0
	);
	const aimed = both(still.arms, AIM, up);
	return {
		...still,
		body: plus(still.body, {
			yaw: -0.14 * up,
			up: -0.14 * up,
			pitch: 0.03 * up - 0.035 * kick,
			ahead: -0.07 * kick
		}),
		arms: {
			L: aimed.L,
			R: { ...aimed.R, arm: [aimed.R.arm[0] + 0.07 * kick, aimed.R.arm[1], aimed.R.arm[2]] }
		},
		head: [0, 0.14 * up]
	};
}

const MOVE: Readonly<Record<Move, (form: Walker, k: number) => AlphaPose>> = {
	stand: (form, k) => {
		const still = standing(form);
		const breath = Math.sin(k * TURN);
		return {
			...still,
			body: plus(still.body, { up: -0.015 * (1 - Math.cos(k * TURN)) }),
			head: [0, 0.3 * breath]
		};
	},
	aim: aiming,
	crouch: (form, k) => crouched(form, held(k, 0, 1, 0.3)),
	hop: hopping,
	stagger: staggering,
	walk: (form, k) => going(form, 'walk', k),
	turn: (form, k) => going(form, 'turn', k),
	back: (form, k) => going(form, 'back', k),
	round: (form, k) => going(form, 'round', k)
};

/** Changing, `form` of the way: on its feet from the Guardian on, and its arms from one form's hold to the other's. */
export function changing(form: number, air: number): AlphaPose {
	const g = standing('guardian');
	const b = standing('battloid');
	const to = smooth(form - 1);
	const dip = Math.sin(Math.PI * smooth(form - 1));
	return {
		...g,
		form,
		body: { up: mix(0, b.body.up!, to) - 0.12 * dip * (1 - air), pitch: 0.05 * dip },
		aloft: form < 1 ? 1 : air,
		legs: {
			L: hangs(HANGS.guardian.L, HANGS.battloid.L, to),
			R: hangs(HANGS.guardian.R, HANGS.battloid.R, to)
		},
		arms: both(g.arms, b.arms, to),
		burn: 1 - step(form, 0.2, 0.45)
	};
}
const hangs = (a: LegHang, b: LegHang, k: number): LegHang => ({
	thigh: mix(a.thigh, b.thigh, k),
	shin: mix(a.shin, b.shin, k),
	foot: mix(a.foot, b.foot, k),
	out: mix(a.out, b.out, k)
});

/** In the air as the Guardian, or coming down on its legs (`k` 1 is down and standing). */
function settling(k: number): AlphaPose {
	const land = 0.68;
	const sink = step(k, land - 0.02, land + 0.07) * (1 - step(k, land + 0.1, 1));
	const low = crouched('guardian', sink * 0.8);
	return {
		...low,
		up: HOVER * (1 - step(k, 0, land) ** 0.9),
		aloft: 1 - step(k, land - 0.22, land)
	};
}

/** Act `act`, `k` (0 to 1) of the way through it. */
export function alphaPose(act: AlphaVeritechAct, k: number): AlphaPose {
	const [form, move] = act.split('-') as [Walker, Move];
	if ((form === 'guardian' || form === 'battloid') && move in MOVE) return MOVE[move](form, k);
	const flies = { up: HOVER };
	switch (act) {
		case 'to-guardian':
			return { ...changing(smooth(k), 1), ...flies };
		case 'from-guardian':
			return { ...changing(1 - smooth(k), 1), ...flies };
		case 'hover':
			return { ...changing(1, 1), ...flies };
		case 'settle':
			return settling(k);
		case 'rise':
			return settling(1 - k);
		case 'to-battloid':
			return changing(1 + smooth(k), 0);
		case 'from-battloid':
			return changing(2 - smooth(k), 0);
		// Halfway, and it thinks better of it.
		case 'battloid-half':
			return changing(2 - 0.5 * Math.sin(Math.PI * smooth(k)), 0);
		case 'fighter-half':
			return { ...changing(0.5 * Math.sin(Math.PI * smooth(k)), 1), ...flies };
		case 'straight':
			return { ...changing(2 * smooth(k), 1), ...flies };
		case 'attention':
			return { ...changing(2, 1), ...flies };
		case 'straight-back':
			return { ...changing(2 - 2 * smooth(k), 1), ...flies };
		default: {
			const up = height(act as AlphaAct, k);
			return { ...FIGHTER, up, gear: gearAt(up), burn: engines(act as AlphaAct, k) };
		}
	}
}
