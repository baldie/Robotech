/** What the foot stomp's tests share (#3017): a walking Intruder at a street corner and a pilot on foot near it, in the shipped city's own rules. */
import { createHealth } from '../combat/damage';
import { createAlert } from '../guide/alert';
import type { Lead } from '../guide/lead';
import { startRoam } from '../guide/roam';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { afoot, hands, rules as city, sim } from '../players/stepWorld.checks';
import { stepRun, type Run, type RunInput, type RunRules, type RunStep } from '../run';
import type { Role } from '../waves/waves';
import { BOSS_MOVES, createBoss } from './bossMoves';
import { FOE_LOOKS, foeModel, type ExtraLook } from './pods';

const w = sim.roam;
const I = Math.floor(w.xs.length / 2);
const J = Math.floor(w.zs.length / 2);
/** The crossing it stands in, open street all round. */
export const CORNER = { x: w.xs[I]!, z: w.zs[J]! };

export interface Walks {
	readonly role: Role;
	readonly look?: ExtraLook;
}

/** Every kind that walks. */
export const WALKERS: readonly Walks[] = [
	{ role: 'tactical' },
	{ role: 'officer' },
	{ role: 'siege' },
	{ role: 'tactical', look: 'battlesuit' }
];

/** `kind` stood in the corner facing +z, on to the pilot by it. */
export function intruder(kind: Walks, r: RunRules = city): Lead {
	const stand = FOE_LOOKS[foeModel(kind, r.pods)].stand!;
	const position = { ...CORNER, y: stand };
	return standing(
		{
			...bare(position),
			...kind,
			walker: { stand, grounded: true, stride: 0, hopMs: 60_000 }
		},
		r
	);
}

/** The boss come down on her feet there, with a long stay ahead of her. */
export function bossAfoot(r: RunRules = city): Lead {
	const position = { ...CORNER, y: BOSS_MOVES.stand };
	const boss = { ...createBoss(1), feet: 'afoot' as const, feetMs: 60_000, upright: 1 };
	return standing({ ...bare(position), role: 'boss', boss }, r);
}

const bare = (position: Vec3): Lead => ({
	id: 1,
	travelled: 0,
	position,
	before: position,
	orientation: lookRotation({ x: 0, y: 0, z: 1 }),
	moving: false,
	health: createHealth('leader')
});

function standing(foe: Lead, r: RunRules): Lead {
	const made = startRoam(foe, r.roam!, 1);
	const from = { i: I, j: J - 1 };
	const alert = {
		...createAlert(),
		state: 'spotted' as const,
		at: { ...CORNER, y: 0 },
		sees: true
	};
	const roam = { ...made.roam!, joined: true, node: { i: I, j: J }, from, alert };
	return { ...made, roam };
}

/** `metres` from the corner, `round` radians round it from the way the foe faces. */
export const spot = (metres: number, round: number): Vec3 => ({
	x: CORNER.x + Math.sin(round) * metres,
	y: 0.2,
	z: CORNER.z + Math.cos(round) * metres
});

/** A player on foot at `at`, their back to the corner, their Veritech gone, in a fight with `foe` alone. */
export function pilotAt(foe: Lead, at: Vec3, r: RunRules = city): Run {
	const base = afoot(r);
	const yaw = Math.atan2(at.x - CORNER.x, at.z - CORNER.z);
	const foot = { ...base.foot!, position: at, facing: yaw, yaw, vx: 0, vy: 0, vz: 0 };
	return {
		...base,
		foeSerial: 7,
		lead: foe,
		waves: { index: 1, phase: 'fighting', phaseMs: 0, escorts: [] },
		foot,
		footBefore: foot,
		hangar: null
	};
}

export interface Played {
	readonly run: Run;
	readonly steps: readonly RunStep[];
	/** Seconds in, the pilot was lost; null, never. */
	readonly lostAt: number | null;
	/** Rounds and shells the foe fired. */
	readonly shots: number;
	/** How often a foe's foot came down hard. */
	readonly stomps: number;
}

export const shotsIn = (steps: readonly RunStep[]) =>
	steps.reduce((n, s) => n + (s.intruderFire?.shots.length ?? 0), 0);
export const stompsIn = (steps: readonly RunStep[]) =>
	steps.reduce((n, s) => n + (s.events?.filter((e) => e.kind === 'land').length ?? 0), 0);

/** `seconds` of it, or until the pilot is lost. */
export function play(
	run: Run,
	seconds: number,
	input: (t: number, run: Run) => RunInput = () => hands(),
	r: RunRules = city
): Played {
	const steps: RunStep[] = [];
	let lostAt: number | null = null;
	for (let t = 0; t < (seconds * 1000) / STEP_MS && lostAt === null; t++) {
		const step = stepRun(run, input(t, run), r);
		run = step.run;
		steps.push(step);
		if (run.death.mia) lostAt = (t * STEP_MS) / 1000;
	}
	return { run, steps, lostAt, shots: shotsIn(steps), stomps: stompsIn(steps) };
}
