/**
 * The hands a stepped room makes of a seat's record (#2434; multiplayer spec
 * section 4.4). The record's aim is a point and nothing more, through the
 * camera its `zoom` says (#3396): how far that
 * reticle can go, which turns and tilts the machine, is worked out here from
 * the seat's screen, the rules and the machine as it stands. The page's
 * prediction makes the same hands from the same record.
 */
import type { CameraZoom } from '../../camera/zoom';
import { aimLimits, aimToScreen, arcAim, type AimPoint, type Sight } from '../../gun/aim';
import { gunReady } from '../../gun/gun';
import { heldSight } from '../../gun/sight';
import { tuningAt } from '../../guardian/mode';
import { gunner } from '../../guardian/view';
import type { Run, RunRules } from '../../run';
import { CAMERA_FOV } from '../../sdf1';
import { clamp } from '../axes';
import { NET_VERSION, type InputRecord } from '../messages';
import type { Screen, WireRecord } from './messages';
import { clampWire } from './wire';

/** A seat that has not said: 16:9, the whole of it in play. */
export const PLAIN_SCREEN: Screen = {
	fov: CAMERA_FOV,
	aspect: 16 / 9,
	left: -1,
	right: 1,
	top: -1,
	bottom: 1
};

/** `s` as a real screen could be. */
export function cleanScreen(s: Screen): Screen {
	const side = (v: number) => clamp(v, -1, 1);
	const span = (a: number, b: number) => (a <= b ? [a, b] : [(a + b) / 2, (a + b) / 2]);
	const [left, right] = span(side(s.left), side(s.right)) as [number, number];
	const [top, bottom] = span(side(s.top), side(s.bottom)) as [number, number];
	return {
		fov: clamp(s.fov, 0.2, 1.5),
		aspect: clamp(s.aspect, 0.25, 4),
		left,
		right,
		top,
		bottom
	};
}

/** Never minus nought: JSON has none, and a page steps on what the room will. */
const plain = <T extends object>(o: T): T =>
	Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === 0 ? 0 : (v as unknown)])) as T;

const NO_FLIGHT = {
	pitch: 0,
	yaw: 0,
	roll: 0,
	throttle: 0,
	boost: false,
	hop: false,
	crouch: false,
	ground: null
};

/** A wire record as one to step: clamped, its aim a point still to be held (`withSight`). */
export function fromWire(wire: WireRecord): InputRecord {
	const { tick, presses, stick, held } = clampWire(wire);
	const point = held.aim && plain(held.aim);
	const { ground, ...flight } = stick?.intent ?? NO_FLIGHT;
	return {
		v: NET_VERSION,
		tick,
		presses,
		stick: stick && {
			intent: { ...plain(flight), ...(ground ? { ground: plain(ground) } : {}) },
			foot: stick.foot && plain(stick.foot)
		},
		held: { ...plain(held), aim: point && { point, limits: point } }
	};
}

/** `record` with the room's own sight for its aim, on `run` before the step. */
export function withSight(
	record: InputRecord,
	screen: Screen,
	run: Run,
	rules: RunRules
): InputRecord {
	const { aim } = record.held;
	if (!aim) return record;
	const sight = sightAt(aim.point, screen, run, rules, record.held.zoom);
	return { ...record, held: { ...record.held, aim: sight } };
}

/** The cursor at `point`, held in the seat's play area and the gun's arc; null with no gun to aim. */
function sightAt(
	point: AimPoint,
	screen: Screen,
	run: Run,
	rules: RunRules,
	zoom?: CameraZoom
): Sight | null {
	const { mode, craft } = run;
	const g = rules.guardian;
	if (!g?.aim || !mode || run.foot || !gunReady(mode)) return null;
	const lens = { fov: screen.fov, aspect: screen.aspect, vertical: screen.aspect >= 1 };
	const limits = aimLimits(lens);
	const { footHeight } = tuningAt(g.tuning, mode.stand);
	const from = gunner(craft, mode.stand, run.look ?? 0, footHeight, zoom);
	return heldSight(aimToScreen(point, lens), lens, screen, (p) => arcAim(p, limits, from));
}
