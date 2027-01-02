/**
 * The hive's sleepers in `stepRun` (#4502; the pods themselves are ./hivePods): what breaks a
 * pod, which of the rest wake and when, and how one gets out.
 *
 * - **Broken from without**, by a player's rounds or a blast beside it, a pod is done with: what
 *   was in it died there. Nothing of the Invid's own breaks one.
 * - **Waking.** For each of its guards put down with somebody inside, the hive wakes one sleeper,
 *   one after another and only so many a raid. Its pod stirs first, and can still be broken; then
 *   it shatters, and the Shock Trooper steps down out of that very hole, a guard like the others.
 *   With nobody inside any more, those that stirred go back to sleep.
 * - **What one knows** (Decision 0021): where somebody was as it woke, as the alarm tells the
 *   guards. From then on it has its own eyes and no more.
 *
 * Engine-free, on the fixed tick, and the same every time: the draw is `seeded`.
 */
import { seeded } from '../breach/random';
import { nearestOn, rayBox, type Box } from '../collision/proxy';
import { createAlert } from '../guide/alert';
import { STEP_MS } from '../loop';
import { clamp, length, sub, type Vec3 } from '../math';
import type { Run, RunRules, RunStep } from '../run';
import { inHive, type Hive, type HiveRun } from './hive';
import {
	PODS,
	podSolid,
	podWhole,
	type Pod,
	type PodState,
	type PodStates,
	type PodsTold
} from './hivePods';
import { openGroundOf, type Spot } from './openGround';
import { scoutUp, TROOPER_GROUND, type Scout, type ScoutStep, type ScoutWorld } from './scout';
import { TROOPER, trooperAt } from './trooper';

type Around = ReturnType<NonNullable<RunRules['foot']>['world']['near']>;
type Near = NonNullable<RunRules['foot']>['world'];

const FRESH: PodState = { hits: 0 };
const withPod = (
	states: PodStates | undefined,
	k: number,
	change: Partial<PodState>
): PodStates => ({ ...states, [k]: { ...(states?.[k] ?? FRESH), ...change } });

const told = (step: RunStep, more: PodsTold): RunStep => {
	const was = step.pods;
	const all = (a?: readonly Vec3[], b?: readonly Vec3[]) => [...(a ?? []), ...(b ?? [])];
	const [cracked, stirs, shattered] = [
		all(was?.cracked, more.cracked),
		all(was?.stirs, more.stirs),
		all(was?.shattered, more.shattered)
	];
	if (!cracked.length && !stirs.length && !shattered.length) return step;
	return {
		...step,
		pods: {
			...(cracked.length ? { cracked } : {}),
			...(stirs.length ? { stirs } : {}),
			...(shattered.length ? { shattered } : {})
		}
	};
};

/** The middle of a pod's cover. */
const coverOf = ({ at, yaw }: Pod): Vec3 => ({
	x: at.x + Math.sin(yaw) * PODS.proud,
	y: at.y,
	z: at.z + Math.cos(yaw) * PODS.proud
});
/** Where the feet of what sleeps in it are, its back in the wall. */
export const podFeet = ({ at, yaw }: Pod): Vec3 => ({
	x: at.x - Math.sin(yaw) * PODS.sunk,
	y: at.y - PODS.mouth[1] + PODS.feet,
	z: at.z - Math.cos(yaw) * PODS.sunk
});

/** What the whole step did to the pods: a player's rounds, and what blew up by one. */
export function podsStruck(step: RunStep, hive: Hive): RunStep {
	const { run } = step;
	const gun = step.gun?.muzzle ?? step.gun?.from;
	const shots: { readonly from: Vec3; readonly to: Vec3 }[] = [
		...[step.blaster?.shot, step.armour?.shot].filter((s) => s !== undefined),
		// A jet's (#4473), which the big way in has room for.
		...(gun ? step.gun!.shots.map((s) => ({ from: gun, to: s.to })) : [])
	];
	const blasts = [
		...(step.mines?.blew ?? []),
		...(step.armour?.bursts ?? []).map((b) => b.at),
		...(step.missiles?.bursts ?? []).map((b) => b.at),
		...[...(step.carBlasts ?? []), ...(step.street?.blasts ?? [])].map((b) => b.at)
	];
	if (!run.hive || (!shots.length && !blasts.length)) return step;
	let { pods } = run.hive;
	const cracked: Vec3[] = [];
	const shattered: Vec3[] = [];
	const hit = (k: number, by: number) => {
		const hits = (pods?.[k]?.hits ?? 0) + by;
		const goes = hits >= PODS.hits;
		pods = withPod(pods, k, { hits, ...(goes ? { broke: run.clock } : {}) });
		(goes ? shattered : cracked).push(coverOf(hive.pods[k]!));
	};
	for (const { from, to } of shots) {
		const way = sub(to, from);
		const far = length(way);
		if (far < 1e-6) continue;
		const dir = { x: way.x / far, y: way.y / far, z: way.z / far };
		// The first it comes to from the chamber's side, and no other behind it (#4540).
		const k = first(hive.pods, pods, (pod) =>
			chamberSide(pod, from) > 0 ? rayBox(wide(pod), from, dir, far) : null
		);
		if (k !== null) hit(k, 1);
	}
	for (const b of blasts) {
		if (!inChamber(hive, b)) continue;
		const k = first(hive.pods, pods, (pod) => {
			const d = length(sub(b, nearestOn(podSolid(pod, true), b)));
			return d <= PODS.blast ? d : null;
		});
		if (k !== null) hit(k, PODS.hits);
	}
	if (!cracked.length && !shattered.length) return step;
	return told(
		{ ...step, run: { ...run, hive: { ...run.hive, pods: pods! } } },
		{ cracked, shattered }
	);
}

/** Signed distance from `pod`'s inner wall plate into the chamber (m): positive on the chamber's side. */
function chamberSide(pod: Pod, p: Vec3): number {
	const [s, c] = [Math.sin(pod.yaw), Math.cos(pod.yaw)];
	const inward = (p.x - pod.at.x) * s + (p.z - pod.at.z) * c;
	return inward * Math.cos(pod.lean) - (p.y - pod.at.y) * Math.sin(pod.lean);
}

/** Whether `p` is inside the dome's chamber (up to `PODS.pad` into its inner wall, never out through it). */
function inChamber(hive: Hive, p: Vec3): boolean {
	const { center: c, cuts = [] } = hive.chamber;
	const [x, y, z] = [p.x - c.x, p.y - c.y, p.z - c.z];
	return (
		cuts.length > 0 &&
		cuts.every(({ normal: n, offset }) => x * n.x + y * n.y + z * n.z <= offset + PODS.pad)
	);
}

/** `pod`'s cover, widened by `PODS.pad` and clipped to the chamber's side of its leaning wall (#4540). */
function wide(pod: Pod): Box {
	const b = podSolid(pod, true);
	const off = (PODS.proud - PODS.deep) / 2;
	return {
		...b,
		half: { x: b.half.x + PODS.pad, y: b.half.y + PODS.pad, z: b.half.z + PODS.pad },
		cuts: [
			{
				normal: { x: 0, y: Math.sin(pod.lean), z: -Math.cos(pod.lean) },
				offset: off * Math.cos(pod.lean) + PODS.pad
			}
		]
	};
}
/** The whole pod for which `far` is least; null where it is null for all. */
function first(
	pods: readonly Pod[],
	states: PodStates | undefined,
	far: (pod: Pod) => number | null
): number | null {
	let best: number | null = null;
	let least = Infinity;
	pods.forEach((pod, k) => {
		if (!podWhole(states, k)) return;
		const d = far(pod);
		if (d === null || d >= least) return;
		best = k;
		least = d;
	});
	return best;
}

/** `hive` with nobody in it: what stirred sleeps on, its turn given back, and once the alarm has settled the raid is over. */
function asleep(hive: HiveRun): HiveRun {
	const stirring = Object.entries(hive.pods ?? {}).filter(
		([, p]) => p.stirs !== undefined && p.broke === undefined
	);
	const over = !hive.alarm && !!hive.wakes;
	if (!stirring.length && !over) return hive;
	const { wakes, pods, ...rest } = hive;
	const now: Record<number, PodState> = { ...pods };
	for (const [k, { hits }] of stirring) now[Number(k)] = { hits };
	return {
		...rest,
		...(pods ? { pods: now } : {}),
		...(wakes && !over ? { wakes: { ...wakes, woken: wakes.woken - stirring.length } } : {})
	};
}

/**
 * The sleepers a step on, before the Invid move. `players` is everybody alive, `world` the
 * hive's guards' own, and no more of the Invid than `room` may come.
 */
export function podsWake(
	step: RunStep,
	hive: Hive,
	players: readonly Vec3[],
	world: ScoutWorld,
	room: number
): RunStep {
	const { run } = step;
	if (!run.hive || !hive.pods.length) return step;
	const inside = players.filter((p) => inHive(hive, p));
	// Each of its dead is counted once, and only with somebody in here.
	const fresh = (run.scouts ?? []).filter((s) => s.hive && !scoutUp(s) && !s.missed).length;
	const scouts = fresh
		? run.scouts!.map((s) => (s.hive && !scoutUp(s) && !s.missed ? fallen(s) : s))
		: run.scouts;
	const counted: Run = fresh ? { ...run, scouts: scouts! } : run;
	if (!inside.length) {
		const now = asleep(run.hive);
		return now === run.hive && !fresh ? step : { ...step, run: { ...counted, hive: now } };
	}
	const { clock } = run;
	let { pods, wakes } = run.hive;
	if (fresh) {
		const was = wakes ?? { cleared: 0, woken: 0, nextAt: 0 };
		wakes = {
			...was,
			cleared: was.cleared + fresh,
			nextAt: was.cleared > was.woken ? was.nextAt : Math.max(was.nextAt, clock + PODS.firstMs)
		};
	}
	if (!wakes) return step;
	const stirs: Vec3[] = [];
	const shattered: Vec3[] = [];
	const freed: Scout[] = [];
	// Those that have stirred long enough are out.
	hive.pods.forEach((pod, k) => {
		const s = pods?.[k];
		if (s?.stirs === undefined || s.broke !== undefined || clock < s.stirs + PODS.stirMs) return;
		pods = withPod(pods, k, { broke: clock, freed: true });
		shattered.push(coverOf(pod));
		const id = Math.max(0, ...(scouts ?? []).map((o) => o.id)) + 1 + freed.length;
		freed.push(hatched(world, pod, k, id, nearest(pod.at, inside)));
	});
	const { cleared, woken, nextAt } = wakes;
	if (cleared > woken && woken < PODS.most && clock >= nextAt) {
		const rnd = seeded((Math.floor(Math.abs(hive.x * 71 + hive.z * 37)) + woken * 977) ^ 0x4502);
		const spread = 1 + PODS.spread * (2 * rnd() - 1);
		const k = room > freed.length ? sleeper(hive.pods, pods, players, rnd) : null;
		if (k === null) wakes = { ...wakes, nextAt: clock + PODS.againMs };
		else {
			pods = withPod(pods, k, { stirs: clock });
			stirs.push(coverOf(hive.pods[k]!));
			wakes = { ...wakes, woken: woken + 1, nextAt: clock + PODS.everyMs * spread };
		}
	}
	const now: Run = {
		...counted,
		hive: { ...run.hive, wakes, ...(pods ? { pods } : {}) },
		...(freed.length ? { scouts: [...(scouts ?? []), ...freed] } : {})
	};
	return told({ ...step, run: now }, { stirs, shattered });
}

/** One begins to fall this fast (m/s): at 0 it would be down already (./trooper). */
const FALLS = 0.01;

/** A dead one the hive has counted; killed on its way out of a pod, it comes down from where it is. */
function fallen({ hatch, ...s }: Scout): Scout {
	return { ...s, missed: true, ...(hatch && s.position.y > 0.05 ? { drop: FALLS } : {}) };
}

const nearest = (to: Vec3, of: readonly Vec3[]): Vec3 =>
	of.reduce((a, b) => (length(sub(b, to)) < length(sub(a, to)) ? b : a));

/** Which of the whole pods wakes next: about `best` from whoever is nearest it, never by them. */
function sleeper(
	pods: readonly Pod[],
	states: PodStates | undefined,
	players: readonly Vec3[],
	rnd: () => number
): number | null {
	let pick: number | null = null;
	let least = Infinity;
	pods.forEach((pod, k) => {
		const by = rnd() * 14;
		if (!podWhole(states, k) || states?.[k]?.stirs !== undefined) return;
		const d = Math.min(...players.map((p) => Math.hypot(p.x - pod.at.x, p.z - pod.at.z)));
		const cost = Math.abs(d - PODS.best) + by;
		if (d < PODS.clear || cost >= least) return;
		pick = k;
		least = cost;
	});
	return pick;
}

/** Where one out of `pod` has room to stand: the first spot straight before it that its own size leaves it. */
export function podExit(world: ScoutWorld, { at, yaw }: Pod): Spot {
	const ground = openGroundOf(world.layout, world.world, undefined, TROOPER_GROUND);
	const [from, to] = PODS.out;
	const before = (d: number) => ({ x: at.x + Math.sin(yaw) * d, z: at.z + Math.cos(yaw) * d });
	for (let d: number = from; d <= to; d += 0.4) {
		const p = before(d);
		const free = ground.free(p);
		if (Math.hypot(free.x - p.x, free.z - p.z) < 0.02) return p;
	}
	return ground.free(before(to));
}

/** The Shock Trooper out of `pod`, as its cover goes: a guard, told where `lead` is. */
function hatched(world: ScoutWorld, pod: Pod, k: number, id: number, lead: Vec3): Scout {
	const at = podFeet(pod);
	const one = trooperAt(world, at, pod.yaw, id, true);
	return {
		...one,
		guest: true,
		hive: true,
		position: at,
		before: { position: at, heading: pod.yaw },
		alert: { ...createAlert(), state: 'heard', at: { x: lead.x, y: lead.y, z: lead.z } },
		trooper: { ...one.trooper!, phase: 'up', farLatch: false, restMs: TROOPER.burrow.upMs },
		hatch: { pod: k, ms: 0, to: podExit(world, pod) }
	};
}

const smooth = (k: number) => k * k * (3 - 2 * k);
/** How long one takes from its cover going to the floor at `to` (ms). */
const outMs = (from: Vec3, to: Spot): number =>
	PODS.wakeMs + (Math.hypot(to.x - from.x, to.z - from.z) / PODS.speed) * 1000;

/** One on its way out of its pod, a step on; null for any other, and for one killed on the way. */
export function hatches(s: Scout, hive: Hive): ScoutStep | null {
	if (!s.hatch || !scoutUp(s)) return null;
	const { hatch, ...rest } = s;
	const pod = hive.pods[hatch.pod];
	if (!pod) return { scout: rest };
	const ms = hatch.ms + STEP_MS;
	const from = podFeet(pod);
	const long = outMs(from, hatch.to);
	const k = smooth(clamp((ms - PODS.wakeMs) / (long - PODS.wakeMs), 0, 1));
	const position = {
		x: from.x + (hatch.to.x - from.x) * k,
		// Down off the sill only once it is over it.
		y: from.y * (1 - smooth(clamp((k - 0.35) / 0.65, 0, 1))),
		z: from.z + (hatch.to.z - from.z) * k
	};
	const went = Math.hypot(position.x - s.position.x, position.z - s.position.z);
	const { knocked, ...stood } = rest;
	void knocked;
	const scout: Scout = {
		...stood,
		position,
		heading: pod.yaw,
		before: { position: s.position, heading: s.heading },
		speed: 0,
		walked: s.walked + went,
		trooper: { ...s.trooper!, health: s.health.left }
	};
	return ms >= long ? { scout, step: position } : { scout: { ...scout, hatch: { ...hatch, ms } } };
}

/** `world` with the hive's pods standing in it, as the run has left them. */
export function podsAround(states: PodStates | undefined, hive: Hive, world: Near): Near {
	return {
		...world,
		near(x, z, reach, y0, y1): Around {
			const all = world.near(x, z, reach, y0, y1);
			const off = Math.hypot(x - hive.x, z - hive.z);
			if (off > 46 + reach || off < 34 - reach || y0 > PODS.up + PODS.rim[1]) return all;
			const by = hive.pods.flatMap((pod, k) =>
				Math.hypot(pod.at.x - x, pod.at.z - z) < reach + 5
					? podWhole(states, k)
						? [podSolid(pod, true), podSolid(pod, false)]
						: [podSolid(pod, false)]
					: []
			);
			return by.length ? [...all, ...by] : all;
		}
	};
}
