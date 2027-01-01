// What the tests of several Invid in the air share (#4346): them stepped as the run does, and how long any stayed up.
import { clearLine } from '../guide/alert';
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { enforcerAt, stepEnforcer } from './enforcer';
import type { Spot } from './openGround';
import { SCOUT, scoutAt, scoutsApart, stepScout, type Scout } from './scout';
import { apart, townOf } from './scout.checks';
import { skyOf, type Landing } from './scoutFly';
import { soldierAt, stepSoldier } from './soldier';
import { stepTrooper, trooperAt } from './trooper';

type Town = ReturnType<typeof townOf>;
export type Kind = 'scout' | 'soldier' | 'trooper' | 'enforcer';

/** One of `kind` on its feet at `p`. */
export function oneOf(kind: Kind, { world }: Town, p: Spot, id: number): Scout {
	if (kind === 'scout') return scoutAt(world, p, 0, id);
	if (kind === 'soldier') return soldierAt(world, p, 0, id);
	if (kind === 'enforcer') return enforcerAt(world, p, 0, id);
	const s = trooperAt(world, p, 0, id);
	return { ...s, trooper: { ...s.trooper!, phase: 'up', sunk: 0, sunkBefore: 0 } };
}

/** `s` in the air at `p`, `ms` into a flight to `to`. */
export const flying = (s: Scout, p: Vec3, to: Landing, ms = 3000): Scout => ({
	...s,
	position: p,
	before: { position: p, heading: s.heading },
	flight: { phase: 'air', ms, to, vy: 0, legs: 0 }
});

function stepOne(s: Scout, q: Vec3 | null, { world }: Town, others: readonly Scout[]): Scout {
	const quarry = q && { position: q, afoot: true };
	if (s.enforcer) return stepEnforcer(s, quarry, world, STEP_MS).scout;
	if (s.trooper) return stepTrooper(s, quarry, world, STEP_MS, { others }).scout;
	if (s.kind) return stepSoldier(s, quarry, world, STEP_MS, { others }).scout;
	return stepScout(
		...([s, quarry, world, STEP_MS, undefined, [], [], undefined, []] as const),
		others
	).scout;
}

/** `all` for `seconds` with `quarry` where it is, as `scouted` in core/run steps them: every step of it. */
export function together(
	all: readonly Scout[],
	town: Town,
	seconds: number,
	quarry: Vec3 | null,
	still: readonly number[] = []
): (readonly Scout[])[] {
	const steps: (readonly Scout[])[] = [];
	for (let k = 0; k < seconds * 60; k++) {
		const now = [...all];
		all.forEach((s, i) => {
			if (!still.includes(s.id))
				now[i] = stepOne(
					s,
					quarry,
					town,
					now.filter((_, j) => j !== i)
				);
		});
		all = scoutsApart(now, town.world, STEP_MS);
		steps.push(all);
	}
	return steps;
}

export const inAir = (s: Scout) => s.flight?.phase === 'air';
/** The longest any of them was up in one flight, ms. */
export const longestUp = (steps: readonly (readonly Scout[])[]): number =>
	Math.max(0, ...steps.flat().map((s) => (inAir(s) ? s.flight!.ms : 0)));

/** Those of them, by id, that were up in the air the whole time: none came down. */
export const neverDown = (steps: readonly (readonly Scout[])[]): number[] =>
	steps[0]!.flatMap(({ id }, i) => (steps.every((all) => inAir(all[i]!)) ? [id] : []));

const up = (p: Vec3, y: number): Vec3 => ({ ...p, y: p.y + y });

/** Somebody on the roof of house `id`, off its middle toward `side`, and where a Scout sees them from; null where none can. */
export function roofHunt(town: Town, id: number, side: number): { p: Vec3; from: Scout } | null {
	const { sim, world, ground } = town;
	const roof = skyOf(sim.layout, sim.world).roof(id);
	if (!roof) return null;
	const { lot } = sim.layout.buildings[id]!;
	const a = (side * Math.PI) / 2;
	const q = roof.free({
		x: (lot.x0 + lot.x1) / 2 + Math.sin(a) * 3,
		z: (lot.z0 + lot.z1) / 2 + Math.cos(a) * 3
	});
	const p = { ...q, y: roof.surface(q.x, q.z) };
	for (let k = 0; k < 16; k++) {
		const b = (k / 16) * 2 * Math.PI;
		const spot = { x: p.x + Math.sin(b) * 26, z: p.z + Math.cos(b) * 26 };
		if (apart(ground.free(spot), spot) > 0.01) continue;
		const from = scoutAt(world, spot, b + Math.PI);
		if (clearLine(world.sight, up(from.position, SCOUT.eye), up(p, 1.4))) return { p, from };
	}
	return null;
}

/** `from`, and another beside it. */
export const twoOf = ({ world, ground }: Town, from: Scout): Scout[] => {
	const beside = ground.free({ x: from.position.x + 4.5, z: from.position.z });
	return [from, scoutAt(world, beside, from.heading, 2)];
};
