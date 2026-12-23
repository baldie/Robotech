/**
 * One player's own record, as the client's prediction and the server's truth
 * compare it (#2432; multiplayer spec section 4.7): the player and their
 * Veritech (core/players/world), nothing of the world they stand in.
 *
 * Three questions, each its own measure. Is it the same but for the last bits
 * another engine's `Math.sin` leaves (`near`): else the client corrects itself.
 * Is it drawn where it should be (`poseError`): past `TOLERANCE` a snapshot
 * counts as a desync. Is it the very same (`ownHash`): asked in tests alone, on
 * one engine, for between two it would never be.
 */
import type { Quat } from '../math';
import {
	createWorld,
	machineOf,
	SOLO,
	type Machine,
	type Player,
	type PlayerId
} from '../players/world';
import type { Run } from '../run';
import { fnv } from '../world/fingerprint';
import { ownSeen } from './view';

export interface Own {
	readonly player: Player;
	readonly machine: Machine;
}

/** How far apart two states draw one player: the pilot, the car they sit in, or the craft. */
export interface PoseError {
	readonly metres: number;
	readonly radians: number;
}

/** Two numbers this close are one: a tenth of a millimetre, or of a millisecond. */
export const EPSILON = 1e-4;

/** Past either of these a snapshot is a desync (multiplayer spec section 4.7). */
export const TOLERANCE: PoseError = { metres: 0.01, radians: 0.001 };

export function ownOf(run: Run, me: PlayerId = SOLO): Own {
	const world = createWorld(ownSeen(run), me);
	return { player: world.players[me]!, machine: machineOf(world, me) };
}

/** Whether `a` and `b` say the same, each number within `EPSILON`; a field left out is one undefined. */
export function near(a: unknown, b: unknown): boolean {
	if (a === b) return true;
	if (typeof a === 'number' && typeof b === 'number')
		return Math.abs(a - b) <= EPSILON || (Number.isNaN(a) && Number.isNaN(b));
	if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
	if (Array.isArray(a) !== Array.isArray(b)) return false;
	const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
	for (const k in x) if (!near(x[k], y[k])) return false;
	for (const k in y) if (!(k in x) && y[k] !== undefined) return false;
	return true;
}

/** `value` as text, every number to its last bit and every object's keys in order. */
export function exact(value: unknown): string {
	if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value);
	if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'undefined';
	if (Array.isArray(value)) return `[${value.map(exact).join()}]`;
	const fields = value as Record<string, unknown>;
	const keys = Object.keys(fields).filter((k) => fields[k] !== undefined);
	return `{${keys
		.sort()
		.map((k) => `${k}:${exact(fields[k])}`)
		.join()}}`;
}

export function ownHash(run: Run, me: PlayerId = SOLO): string {
	return fnv(exact(ownOf(run, me)));
}

/** The angle between two orientations. */
function between(a: Quat, b: Quat): number {
	// By the difference's own length, not the cosine: near nothing a cosine has no digits left.
	const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
	const d = Math.hypot(a.x - s * b.x, a.y - s * b.y, a.z - s * b.z, a.w - s * b.w);
	return 4 * Math.asin(Math.min(1, d / 2));
}

const turned = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

export function poseError(a: Run, b: Run): PoseError {
	const apart = (p: { readonly x: number; readonly y: number; readonly z: number }, q: typeof p) =>
		Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z);
	if (a.drive && b.drive)
		return { metres: apart(a.drive, b.drive), radians: turned(a.drive.heading, b.drive.heading) };
	if (a.foot && b.foot)
		return {
			metres: apart(a.foot.position, b.foot.position),
			radians: turned(a.foot.facing, b.foot.facing)
		};
	return {
		metres: apart(a.craft.position, b.craft.position),
		radians: between(a.craft.orientation, b.craft.orientation)
	};
}

export const isDesync = ({ metres, radians }: PoseError): boolean =>
	metres > TOLERANCE.metres || radians > TOLERANCE.radians;
