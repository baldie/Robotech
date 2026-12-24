import { seeded } from '../breach/random';
import { stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { InputIntent } from '../input/intent';
import {
	rotateVector,
	scale,
	sub,
	add,
	length,
	normalizeQuat,
	type Quat,
	type Vec3
} from '../math';
import { buildSpaceRules, spaceRulesData } from '../net/rules';
import { createRun, stepRun, type RunRules } from '../run';
import { nearBoxes } from './near';
import { raycast } from './proxy';
import { hullProxies } from './sdf1b';

/**
 * Sustained rams of the SDF-1's hull (#2930), flown through `stepRun` under the
 * space run's own rules with the breach sealed. The hull is thin plates with
 * nothing behind them, so what a ram must never do is carry the craft's middle
 * across one.
 */
export type Form = 'fighter' | 'guardian' | 'battloid';

export interface Ram {
	readonly from: Vec3;
	readonly to: Vec3;
	readonly orientation: Quat;
	readonly speed: number;
	readonly throttle: number;
	readonly boost: boolean;
	readonly roll: number;
	/** Keeps the nose on the spot it aims at, however the hull turns it off; else the stick is let go. */
	readonly steers: boolean;
	readonly form: Form;
}

let rules: RunRules | null = null;
/** The page's space rules, less the intro, the intruder and dying: only the hull is in the way. */
export function ramRules(): RunRules {
	rules ??= {
		...buildSpaceRules(spaceRulesData('?intro=0&death=off&enemy=off', { intruderAi: null }), {
			core: { stepGuardian },
			view: { gunAim }
		}),
		intro: null
	};
	return rules;
}

/** The turn that points the nose (+Z) along `way`, rolled by `roll`. */
export function facing(way: Vec3, roll: number): Quat {
	const yaw = Math.atan2(way.x, way.z) / 2;
	const pitch = -Math.asin(Math.max(-1, Math.min(1, way.y))) / 2;
	const mul = (a: Quat, b: Quat): Quat => ({
		w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
		x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
		y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
		z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w
	});
	const turn = mul(
		{ x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) },
		{ x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) }
	);
	return normalizeQuat(mul(turn, { x: 0, y: 0, z: Math.sin(roll / 2), w: Math.cos(roll / 2) }));
}

/** `count` rams at the hull from every side, each begun in open space with a clear line to where it hits. */
export function* rams(seed: number, count: number, form: Form): Generator<Ram> {
	const rnd = seeded(seed);
	const { sealed } = hullProxies();
	const near = nearBoxes(sealed);
	for (let made = 0; made < count;) {
		const target = sealed[Math.floor(rnd() * sealed.length)]!.center;
		const v = { x: rnd() * 2 - 1, y: rnd() * 2 - 1, z: rnd() * 2 - 1 };
		if (length(v) < 0.1 || length(v) > 1) continue;
		const way = scale(v, 1 / length(v));
		// Nothing between it and the open, 8 km out: past the whole ship.
		const back = scale(way, -1);
		const start = add(target, scale(back, 60));
		if (raycast(near(start, target, 1), start, way, 58) !== null) continue;
		if (raycast(sealed, start, back, 8000) !== null) continue;
		const speed = [60, 120, 200, 250, 320][Math.floor(rnd() * 5)]!;
		made++;
		yield {
			from: form === 'fighter' ? start : add(start, scale(way, 45)),
			to: target,
			orientation: facing(way, rnd() * Math.PI * 2),
			speed: form === 'fighter' ? speed : 20,
			throttle: Math.min(1, Math.max(0, (speed - 40) / 160)),
			boost: speed > 200,
			roll: rnd() < 0.3 ? rnd() * 2 - 1 : 0,
			steers: rnd() < 0.5,
			form
		};
	}
}

export interface Crossing {
	readonly ram: Ram;
	readonly tick: number;
	readonly before: Vec3;
	readonly after: Vec3;
}

/** The ram flown for `ticks`, or until it lands: the first step that carried its middle across a plate, or null. */
export function fly(ram: Ram, ticks: number): Crossing | null {
	const rules = ramRules();
	const near = nearBoxes(hullProxies().sealed);
	let run = createRun(rules, 'deck');
	const craft = { position: ram.from, orientation: ram.orientation, speed: ram.speed };
	run = { ...run, craft, craftBefore: craft };
	if (ram.form !== 'fighter' && run.mode)
		run = {
			...run,
			mode: { ...run.mode, form: ram.form, progress: 1, stand: ram.form === 'battloid' ? 1 : 0 }
		};
	const intent = (): InputIntent => {
		let pitch = 0;
		let yaw = 0;
		if (ram.steers) {
			const q = run.craft.orientation;
			const to = rotateVector(
				{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
				sub(ram.to, run.craft.position)
			);
			const n = length(to) || 1;
			const stick = (v: number) => Math.max(-1, Math.min(1, (v / n) * 4));
			yaw = to.z < 0 && Math.abs(to.x) < 1 ? 1 : stick(to.x);
			pitch = stick(to.y);
		}
		return ram.form === 'fighter'
			? { pitch, yaw, roll: ram.roll, throttle: ram.throttle, boost: ram.boost }
			: { pitch: 1, yaw, roll: 0, throttle: 1, boost: false };
	};
	// A machine's thrusters push along the view: its stick tilts that at the spot it aims at.
	const look = () => {
		const to = sub(ram.to, run.craft.position);
		const tilt = Math.atan2(to.y, Math.hypot(to.x, to.z)) - (run.look ?? 0);
		return Math.max(-1, Math.min(1, tilt * 4));
	};
	for (let tick = 0; tick < ticks; tick++) {
		const before = run.craft.position;
		run = stepRun(run, { launch: () => false, intent, look }, rules).run;
		// Down on its wheels it rolls, by the wheels' own rules (core/spare/takeoff): the ram is over.
		if (run.wheels) return null;
		const after = run.craft.position;
		if (crosses(near(before, after, 1), before, after) && !roundsEdge(before, after))
			return { ram, tick, before, after };
	}
	return null;
}

/** Rams that carried the fighter through the hull before #2930, each at the tick it says. */
export const KNOWN: readonly Ram[] = [
	// Tick 278: 11 m in one step.
	{
		from: { x: -1963.8940861712456, y: -363.398742886906, z: -766.11111842447 },
		to: { x: -2000.25, y: -387.65, z: -725 },
		orientation: {
			x: -0.3168701328396491,
			y: 0.23874812120084452,
			z: 0.3033615912621154,
			w: -0.8663511981201201
		},
		speed: 60,
		throttle: 0.125,
		boost: false,
		roll: 0,
		steers: true,
		form: 'fighter'
	},
	// Tick 168: 16 m in one step.
	{
		from: { x: -2317.25593647867, y: -710.5158757749098, z: -1253.5290083966204 },
		to: { x: -2339.5, y: -654.8, z: -1254.5 },
		orientation: {
			x: 0.13389597076129078,
			y: 0.7001167514841516,
			z: 0.5909240858199033,
			w: -0.37777920549321076
		},
		speed: 320,
		throttle: 1,
		boost: true,
		roll: 0,
		steers: true,
		form: 'fighter'
	},
	// Tick 18: 16 m in one step.
	{
		from: { x: -2123.3779622944994, y: -830.4343640952599, z: 755.1917925378104 },
		to: { x: -2145.2, y: -774.5500000000001, z: 756.05 },
		orientation: {
			x: 0.07737348010363415,
			y: 0.6977546959534369,
			z: 0.6307744300066999,
			w: -0.33056821883130594
		},
		speed: 250,
		throttle: 1,
		boost: true,
		roll: 0,
		steers: false,
		form: 'fighter'
	},
	// Tick 26: 15 m in one step.
	{
		from: { x: -2018.3303275839376, y: -37.32899788606205, z: 582.4146935691542 },
		to: { x: -2030.5500000000002, y: -68.30000000000001, z: 532.5 },
		orientation: {
			x: -0.8736483486537977,
			y: -0.3907612348192234,
			z: 0.20723310885349183,
			w: -0.20272804160245053
		},
		speed: 200,
		throttle: 1,
		boost: false,
		roll: 0,
		steers: true,
		form: 'fighter'
	}
];

/** Way `i` of `n` spread evenly over the sphere. */
function spread(i: number, n: number): Vec3 {
	const y = (2 * i + 1) / n - 1;
	const r = Math.sqrt(1 - y * y);
	const turn = i * Math.PI * (3 - Math.sqrt(5));
	return { x: Math.cos(turn) * r, y, z: Math.sin(turn) * r };
}

/**
 * Whether a step went round the edge of a plate its straight line clips, not
 * through it: there is a clear way there in two legs, and open space is still
 * in sight from where it ended.
 */
function roundsEdge(before: Vec3, after: Vec3): boolean {
	const { sealed } = hullProxies();
	const near = nearBoxes(sealed)(before, after, 12);
	const N = 400;
	let round = false;
	for (let i = 0; i < N && !round; i++) {
		const by = add(before, scale(spread(i, N), 2 + (i % 5) * 2));
		round = !crosses(near, before, by) && !crosses(near, by, after);
	}
	if (!round) return false;
	for (let i = 0; i < N; i++) if (raycast(sealed, after, spread(i, N), 8000) === null) return true;
	return false;
}

/** Whether the line from `a` to `b` meets any of `boxes`. */
export function crosses(boxes: Parameters<typeof raycast>[0], a: Vec3, b: Vec3): boolean {
	const d = sub(b, a);
	const l = length(d);
	return l > 0 && raycast(boxes, a, scale(d, 1 / l), l) !== null;
}
