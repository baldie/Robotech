/**
 * What the player has in the air, held with the run (#3943, core/run `frozen`).
 * Each is drawn between its last two steps, so one that is not stepped must have
 * been where it is, or it slides back and forth between them. Every kind that
 * flies is here, all of it the player's own (core/players/world `OWNER`); the
 * foes' (discs, a Royal's swarm) are the world's, and `frozen`'s.
 */
import type { Vec3 } from './math';
import type { MissileState } from './missile/missile';
import type { Run } from './run';

const same = (a: Vec3, b: Vec3): boolean => a.x === b.x && a.y === b.y && a.z === b.z;

/** `list` with each one that `moves` put through `hold`: the same list when none does. */
function heldOf<T>(
	list: readonly T[],
	moves: (one: T) => boolean,
	hold: (one: T) => T
): readonly T[] {
	return list.some(moves) ? list.map((one) => (moves(one) ? hold(one) : one)) : list;
}

/** A pool with its missiles held: copies, never a slot another run holds (#1980). */
function poolHeld<P extends MissileState | null>(pool: P): P {
	if (!pool) return pool;
	const slots = heldOf(
		pool.slots,
		(m) => m.live && !same(m.before, m.position),
		(m) => (m.live ? { ...m, before: { ...m.position } } : m)
	);
	return slots === pool.slots ? pool : { ...pool, slots };
}

/** Those thrown, or on their way to the pilot. */
const looseHeld = <C extends { readonly at: Vec3; readonly before: Vec3 }>(list: readonly C[]) =>
	heldOf(
		list,
		(c) => !same(c.before, c.at),
		(c) => ({ ...c, before: c.at })
	);

/** `run` with everything the player has in flight held where it is: the same run when nothing was moving. */
export function flyingHeld(run: Run): Run {
	const { drive, aloft, cells } = run;
	const missiles = poolHeld(run.missiles);
	const armoury = drive?.armour && poolHeld(drive.armour.missiles);
	const left = aloft && poolHeld(aloft.missiles);
	const thrown = cells?.thrown && looseHeld(cells.thrown);
	const flying = cells?.flying && looseHeld(cells.flying);
	let out = run;
	if (missiles !== run.missiles) out = { ...out, missiles };
	if (armoury && armoury !== drive.armour.missiles)
		out = { ...out, drive: { ...drive, armour: { ...drive.armour, missiles: armoury } } };
	if (left && left !== aloft.missiles) out = { ...out, aloft: { ...aloft, missiles: left } };
	if (cells && (thrown !== cells.thrown || flying !== cells.flying))
		out = {
			...out,
			cells: { ...cells, ...(thrown ? { thrown } : {}), ...(flying ? { flying } : {}) }
		};
	return out;
}
