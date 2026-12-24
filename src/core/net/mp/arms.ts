/**
 * Another player's Battloid's arms (#3006): on the wire, and between two poses.
 * Without them the other page drew it with the arms of the clip, whatever it
 * was doing: no standing at ease, and a car it held afloat over its head.
 */
import type { ArmsSeen } from '../../guardian/arms';
import { followedMs, releaseMs, throwReach } from '../../guardian/carThrow';
import { headingOf } from '../../onfoot/shape';
import type { Pose, PoseArms } from './messages';

type Held = NonNullable<PoseArms['carry']>;

/** `seen` with its car by the name every page knows it by; a car this city has not is not said. */
export function packArms(
	seen: ArmsSeen | undefined,
	nameOf: (car: number) => number | undefined
): PoseArms | undefined {
	if (!seen?.carry) return seen as Omit<ArmsSeen, 'carry'> | undefined;
	const { carry, ...said } = seen;
	const { car, ...hold } = carry;
	const key = nameOf(car);
	return key === undefined ? said : { ...said, carry: { key, ...hold } };
}

/**
 * The arms `agoMs` before `b`, `t` (0..1) of the way there from `a`: each clock
 * runs on by itself, so a lift, a pull or a release falls when it fell, not at
 * the next pose. The rounds fired are counted up between the two (#3007), so
 * their brass falls one by one.
 */
export function blendArms(
	a: PoseArms | undefined,
	b: PoseArms | undefined,
	t: number,
	agoMs: number
): PoseArms | undefined {
	if (!b) return undefined;
	const { carry, threw } = b;
	// Fewer than before: a new craft's.
	const more = Math.max(0, b.fired - (a?.fired ?? b.fired));
	const said = { idle: b.idle, fired: b.fired - more + Math.floor(more * t) };
	const busy = { ...said, idle: false };
	if (threw !== undefined) {
		const ms = threw - agoMs;
		if (ms >= 0) return { ...busy, threw: ms };
		// Not let go yet: the last of the drive.
		if (a?.carry) return { ...busy, carry: { ...a.carry, throwMs: Math.max(0, releaseMs() + ms) } };
	}
	const was = a?.carry;
	if (carry) {
		const same = was?.key === carry.key;
		const ms = same ? was.ms + (carry.ms - was.ms) * t : carry.ms - agoMs;
		if (ms >= 0) {
			const from = carry.from ?? (same ? was.from : undefined);
			const held: Held = {
				key: carry.key,
				ms,
				...(from ? { from } : {}),
				...(carry.throwMs === undefined ? {} : { throwMs: Math.max(0, carry.throwMs - agoMs) })
			};
			return { ...busy, carry: held };
		}
	}
	// Set down since: in the hand till then.
	else if (was && threw === undefined) return { ...busy, carry: was };
	if (a?.threw !== undefined && t < 1) {
		const ms = a.threw + (agoMs * t) / (1 - t);
		if (ms < followedMs()) return { ...busy, threw: ms };
	}
	// Not lifted yet: as it stood.
	return carry ? { ...said, idle: a?.idle ?? false } : said;
}

/** What render poses the left arm by at `pose`: under the car, or following through. Null for neither. */
export function armReach({ arms, x, y, z, ...q }: Pose): ReturnType<typeof throwReach> {
	if (!arms?.carry && arms?.threw === undefined) return null;
	const { carry, threw } = arms;
	const hold = carry ? { carry } : { threw: { ms: threw! } };
	return throwReach(hold, { x, y, z }, facing(q));
}

/** Which way a pose faces (radians, 0 along +z). */
export function facing({ qx, qy, qz, qw }: Pick<Pose, 'qx' | 'qy' | 'qz' | 'qw'>): number {
	const orientation = { x: qx, y: qy, z: qz, w: qw };
	return headingOf({ position: { x: 0, y: 0, z: 0 }, orientation, speed: 0 });
}

/** What follows in a snapshot's list, by its first number's bits. */
const IDLE = 1;
const CARRY = 2;
const FROM = 4;
const PITCH = 8;
const THREW = 16;

/** The arms as numbers, for a snapshot (./snap). */
export function encodeArms({ idle, fired, carry, threw }: PoseArms): number[] {
	const from = carry?.from;
	const bits =
		(idle ? IDLE : 0) +
		(carry ? CARRY : 0) +
		(from ? FROM : 0) +
		(carry?.throwMs === undefined ? 0 : PITCH) +
		(threw === undefined ? 0 : THREW);
	return [
		bits,
		fired,
		...(carry ? [carry.key, carry.ms] : []),
		...(from ? [from.x, from.y, from.z, from.heading] : []),
		...(carry?.throwMs === undefined ? [] : [carry.throwMs]),
		...(threw === undefined ? [] : [threw])
	];
}

/** The arms at `at` in `data`, and where they end; null for numbers that are none. */
export function decodeArms(
	data: readonly number[],
	at: number
): { readonly arms: PoseArms; readonly end: number } | null {
	const bits = data[at]!;
	const has = (bit: number) => (bits & bit) !== 0;
	if (!Number.isInteger(bits) || bits < 0 || bits >= 2 * THREW) return null;
	if (!has(CARRY) && (has(FROM) || has(PITCH))) return null;
	const count =
		2 + (has(CARRY) ? 2 : 0) + (has(FROM) ? 4 : 0) + (has(PITCH) ? 1 : 0) + (has(THREW) ? 1 : 0);
	const end = at + count;
	if (end > data.length) return null;
	let next = at + 1;
	const take = () => data[next++]!;
	const said = { idle: has(IDLE), fired: take() };
	const carry = has(CARRY) && {
		key: take(),
		ms: take(),
		...(has(FROM) && { from: { x: take(), y: take(), z: take(), heading: take() } }),
		...(has(PITCH) && { throwMs: take() })
	};
	return { arms: { ...said, ...(carry && { carry }), ...(has(THREW) && { threw: take() }) }, end };
}
