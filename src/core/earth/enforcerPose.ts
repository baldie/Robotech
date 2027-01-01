/**
 * `?shotenforcer=<m>` (#3426, capture and test only; `sim`): the pilot on foot in the
 * Earth town's main street, an Enforcer that far down it. `?shotenforcer=<m>,house`: a
 * house between them, which it saw them go behind; `,back`: right behind it; `,crowd`:
 * the rest of its wave round it, for timing (#3418); `,dune`: out on the sand, its beam
 * coming down on the side of a dune behind them (#4290); `,down`: killed where it stands,
 * for its defeat blast (#4295); `,gas`: at the last of the town's gas stations instead,
 * about to fire at where they stood behind a pump, with three Scouts in among the pumps
 * (#4345). Standard on Earth (`#3745`); `?bigger=off` turns it off.
 */
import { footprintOf } from '../city/ruin';
import type { Vec3 } from '../math';
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { ENFORCER, enforcerAt, FRESH, LIGHTS_MS, muzzleOf } from './enforcer';
import { beamLine, housesTo } from './enforcerBeam';
import { landTop } from './land';
import type { Spot } from './openGround';
import { scoutAt, type Scout, type ScoutWorld } from './scout';

/** Which way the pilot looks up the street. */
const UP = -Math.PI / 2;
/** A house it shows over the roof of (m). */
const LOW = 7;

const WHERE = ['street', 'house', 'back', 'crowd', 'dune', 'down', 'gas'] as const;
export interface EnforcerStage {
	readonly kind: 'enforcer';
	readonly off: number;
	readonly where: (typeof WHERE)[number];
}

export const isEnforcerStage = (x: { readonly off?: unknown; readonly where?: unknown }): boolean =>
	typeof x.off === 'number' && x.off >= 5 && x.off <= 200 && WHERE.some((w) => w === x.where);

export function pickShotEnforcer(search: string): EnforcerStage | null {
	const [off, where = 'street'] = (new URLSearchParams(search).get('shotenforcer') ?? '').split(
		','
	);
	const stage = { kind: 'enforcer', off: off ? Number(off) : NaN, where } as EnforcerStage;
	return isEnforcerStage(stage) ? stage : null;
}

/** The fifteen Scouts of a full wave (./waveCounts) with it: either side of the street, on past it. */
const crowd = (world: ScoutWorld, off: number): Scout[] =>
	Array.from({ length: 15 }, (_, k) => {
		const z = [-9, 9, 13][k % 3]!;
		return scoutAt(world, { x: 8 - off - 5 * Math.floor(k / 3), z }, -UP, k + 2);
	});

/**
 * `gas` (m, along the line of the pumps and across it): where they stood as it took aim, and
 * have run to since; where the Scouts are, from the pump it is about to hit; and how long till it fires (ms).
 */
const GAS = {
	aim: { on: 2.5, side: 0 },
	pilot: { on: 1, side: 11 },
	scouts: [
		{ on: -3.4, side: 1 },
		{ on: 2.6, side: 3 },
		{ on: 6.8, side: -2.5 }
	],
	inMs: 500
} as const;

/** By the last gas station that stands whole; the same run in a town with none. */
function atTheGas(run: Run, rules: RunRules, world: ScoutWorld, off: number): Run {
	const [a, b] = rules.pumps?.at.at(-1)?.pumps.map((p) => p.prop) ?? [];
	if (!a || !b) return run;
	const long = Math.hypot(b.x - a.x, b.z - a.z);
	const [x, z] = [(b.x - a.x) / long, (b.z - a.z) / long];
	const from = ({ on, side }: { readonly on: number; readonly side: number }): Vec3 => ({
		x: a.x + x * on + z * side,
		y: 0,
		z: a.z + z * on - x * side
	});
	const one = enforcerAt(world, from({ on: -off, side: 0 }), Math.atan2(x, z), 1);
	const aim = from(GAS.aim);
	const heading = Math.atan2(aim.x - one.position.x, aim.z - one.position.z);
	const ms = LIGHTS_MS - GAS.inMs;
	const pilot = from(GAS.pilot);
	return {
		...placePilot(run, rules, pilot, Math.atan2(a.x - pilot.x, a.z - pilot.z)),
		scouts: [
			{ ...one, heading, enforcer: { ...FRESH, phase: 'lights', ms, aim } },
			...GAS.scouts.map((s, k) => scoutAt(world, from(s), heading, k + 2))
		]
	};
}

/** `run` staged so; the same run where there are no Enforcers. */
export function enforcerPose(run: Run, rules: RunRules, { off, where }: EnforcerStage): Run {
	const kit = rules.scouts;
	if (!kit?.enforcers) return run;
	const { world } = kit;
	if (where === 'gas') return atTheGas(run, rules, world, off);
	const set = (pilot: Vec3, yaw: number, spot: Spot, heading: number, knows: boolean): Run => {
		const one = enforcerAt(world, spot, heading, 1);
		const alert = { ...one.alert, state: 'heard' as const, at: pilot };
		return {
			...placePilot(run, rules, pilot, yaw),
			scouts: [knows ? { ...one, alert } : one, ...(where === 'crowd' ? crowd(world, off) : [])]
		};
	};
	if (where === 'dune') {
		for (const { kind, box } of world.layout.land ?? []) {
			if (kind !== 'dune') continue;
			// Before the dune's middle, on the side the Enforcer is.
			for (let short = 10; short < 40; short += 2) {
				const [x, z] = [box.center.x - short, box.center.z];
				const pilot = { x, y: landTop(world.layout, x, z), z };
				const one = enforcerAt(world, { x: x - off, z }, -UP);
				if (Math.abs(one.position.x - x + off) > 0.1 || pilot.y > 0.05) continue;
				const { to } = beamLine(world, muzzleOf(one), { ...pilot, y: pilot.y + ENFORCER.at });
				if (landTop(world.layout, to.x, to.z) > 0.5)
					return set(pilot, -UP, one.position, -UP, true);
			}
		}
		return run;
	}
	if (where !== 'house') {
		const back = where === 'back';
		const staged = set({ x: 0, y: 0, z: 0 }, UP, { x: -off, z: 0 }, back ? UP : -UP, !back);
		if (where !== 'down') return staged;
		// Nothing left of it: the run's first step puts it down.
		const dead = (s: Scout): Scout => ({ ...s, health: { ...s.health, left: 0 } });
		return { ...staged, scouts: staged.scouts!.map(dead) };
	}
	// The first low house with a road before it that its beam meets on the way to somebody a few steps behind.
	for (const [k, b] of world.layout.buildings.entries()) {
		const p = footprintOf(b);
		const x = (p.x0 + p.x1) / 2;
		if (Math.max(...b.parts.map((q) => q.y1)) > LOW) continue;
		for (const r of world.layout.streets) {
			if (r.axis !== 'x' || x < r.from || x > r.to) continue;
			const side = Math.sign((p.z0 + p.z1) / 2 - r.at);
			const pilot = { x: x + 4, y: 0, z: (side > 0 ? p.z1 : p.z0) + side * 12 };
			if (Math.abs(Math.abs(pilot.z - r.at) - off) > 12) continue;
			const spot = { x, z: r.at };
			const from = enforcerAt(world, spot, side > 0 ? 0 : Math.PI);
			const at = { ...pilot, y: ENFORCER.at };
			if (!housesTo(world, muzzleOf(from), at)?.includes(k)) continue;
			return set(pilot, side > 0 ? Math.PI : 0, spot, from.heading, true);
		}
	}
	return run;
}
