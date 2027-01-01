/**
 * The first thing the Regis says in a run, shown (#4164): the picture cuts to the Invid
 * she speaks through, pulls back to the ones that hear it, and glides home to the player.
 * Once a run, and only where the player is alone in a world that plays cut scenes
 * (guardian/windowCut `playsCutScenes`): never in multiplayer (#1599).
 *
 * The record (`Regis.shot`) is made in the step the line starts in: who she is in, who
 * hears her, where the eye stands. All else is a function of it and the run's clock, so
 * nothing here is stepped, and no eye or hand of the player's is moved. The game goes on
 * meanwhile: the player keeps the controls, and nothing hurts them till they have their own
 * eye back (`spares`), as after a hit (#3739).
 *
 * Who hears her: the one she speaks to, if she speaks to one of hers; and the rest of hers
 * within `REGIS.tells` of the one she is in, the distance she already goes by. Of those,
 * as many as one picture holds, the nearest first.
 *
 * Engine-free. Every number is a guess (taste:pacing), not yet seen by David.
 */
import type { ChaseView } from '../camera/chase';
import { STEP_MS } from '../loop';
import { clamp, smoothstep, type Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import type { PilotHurt } from '../onfoot/pilotHealth';
import { CAMERA_FOV } from '../sdf1';
import { inside, ray } from '../world/occlusion';
import { ENFORCER_SIZE } from './enforcerBody';
import { REGIS, type Regis, type RegisLine, type RegisSaid } from './regis';
import { cueOf } from './regisLines';
import {
	ROYAL_SIZE,
	SCOUT,
	scoutUp,
	SOLDIER_SIZE,
	TROOPER_SIZE,
	type Scout,
	type ScoutWorld
} from './scout';

export const REGIS_SHOT = {
	/** Close on the one she is in: this share of the line, but no less and no more (ms). */
	close: { share: 0.5, least: 900, most: 1500 },
	/** Pulling back (ms), how long the rest are looked at, at least, and the way home. */
	pullMs: 900,
	restMs: 1100,
	backMs: 1000,
	/** With nobody to hear her the eye stays on the one she is in this long, at least (ms). */
	aloneMs: 1600,
	/** It ends early this long after she is cut short (ms). */
	cutMs: 250,
	/** How many that hear her are framed, at most, and how much of the picture they may fill (0 to 1) (no film bars: she keeps the player in control, #4408). */
	most: 5,
	fill: 0.55,
	/** How far back the wide eye may stand (m), the least and the most, and by what steps; and how high for how far back. */
	back: { least: 9, most: 70, step: 4 },
	rise: [0.6, 0.9, 1.3],
	/** ...and how much further back it may draw to keep them in the picture as they run (m). */
	drawn: 60,
	/** The eye keeps this clear of walls, and of the ground (m). */
	clear: 0.8,
	ground: 1.2
} as const;

/** Where the eye stands and who is in the picture. Plain data, on the wire with the rest of her. */
export interface RegisShot {
	/** The run's clock (ms) as the line began, as the eye pulls back, and as it starts home. */
	readonly at: number;
	readonly pulls: number;
	readonly leaves: number;
	/** The Invid she is in, and those that hear her and are framed, the nearest first. */
	readonly who: number;
	readonly to: readonly number[];
	/** The eye close on the one she is in, and stood back; null: nobody hears her. */
	readonly close: Vec3;
	readonly wide: Vec3 | null;
}

/** How high `s` stands (m). */
const highOf = (s: Scout): number =>
	s.kind === 'royalCommand'
		? ROYAL_SIZE.y
		: s.kind === 'enforcer'
			? ENFORCER_SIZE.y
			: s.kind === 'shockTrooper'
				? TROOPER_SIZE.y
				: s.kind === 'soldier'
					? SOLDIER_SIZE.y
					: SCOUT.size.y;
const headOf = (s: Scout, p: Vec3 = s.position): Vec3 => ({ ...p, y: p.y + highOf(s) * 0.7 });

const mix = (a: Vec3, b: Vec3, k: number): Vec3 => ({
	x: a.x + (b.x - a.x) * k,
	y: a.y + (b.y - a.y) * k,
	z: a.z + (b.z - a.z) * k
});
const away = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const mean = (ps: readonly Vec3[]): Vec3 => ({
	x: ps.reduce((n, p) => n + p.x, 0) / ps.length,
	y: ps.reduce((n, p) => n + p.y, 0) / ps.length,
	z: ps.reduce((n, p) => n + p.z, 0) / ps.length
});

/** Those of `invid` that hear `line`: the one it is said to, then the rest of hers, the nearest first. */
export function hearers(line: RegisLine, invid: readonly Scout[]): Scout[] {
	const by = invid.find((s) => s.id === line.who);
	if (!by) return [];
	const rest = invid
		.filter((s) => s.id !== by.id && scoutUp(s) && away(s.position, by.position) <= REGIS.tells)
		.sort((a, b) => away(a.position, by.position) - away(b.position, by.position));
	// Said to one of hers, that one is whom she tells.
	const one = cueOf(line.moment).to && rest.find((s) => s.id === line.whom);
	return one ? [one] : rest;
}

/** `p` seen from `eye` looking at `to` (m): how deep in the picture, and how far off its middle, across or up. */
function seenAt(eye: Vec3, to: Vec3, p: Vec3): { readonly deep: number; readonly off: number } {
	const f = { x: to.x - eye.x, y: to.y - eye.y, z: to.z - eye.z };
	const fn = Math.hypot(f.x, f.y, f.z) || 1;
	const flat = Math.hypot(f.x, f.z) || 1;
	const d = { x: p.x - eye.x, y: p.y - eye.y, z: p.z - eye.z };
	const side = (d.x * f.z - d.z * f.x) / flat;
	const up = (d.y * flat * flat - f.y * (d.x * f.x + d.z * f.z)) / (flat * fn);
	const deep = (d.x * f.x + d.y * f.y + d.z * f.z) / fn;
	return { deep, off: Math.max(Math.abs(side), Math.abs(up)) };
}
/** Half the narrower side of the picture, a metre deep in it. */
const HALF = Math.tan(CAMERA_FOV / 2);

/** How far off the middle of the picture `p` is, seen from `eye` looking at `to`, as a share of its half (the narrower side's): over 1 is out of it. */
export function offCentre(eye: Vec3, to: Vec3, p: Vec3): number {
	const { deep, off } = seenAt(eye, to, p);
	return deep <= 0.1 ? Infinity : off / deep / HALF;
}

/** What stands in the eye's way in `w`. */
function sightOf(w: ScoutWorld) {
	const o = w.sight.occluders;
	const { clear } = REGIS_SHOT;
	const sides = [
		[0, 0],
		[clear, 0],
		[-clear, 0],
		[0, clear],
		[0, -clear]
	] as const;
	return {
		sees: (eye: Vec3, p: Vec3) => !ray(o, eye, p, 'enemySight', { short: 0.5 }),
		stands: (eye: Vec3) =>
			sides.every(([x, z]) => !inside(o, { x: eye.x + x, y: eye.y, z: eye.z + z }, 'enemySight'))
	};
}
type Sight = ReturnType<typeof sightOf>;

/** Ways round from straight on, the nearest first (radians). */
const ROUND = [0.6, -0.6, 0.2, 1, -1, 1.5, -1.5, 2.1, -2.1, 2.7, -2.7, Math.PI];

/** The eye close on `s`, before its face as it will stand, `faces` what it turns to. */
function closeOn(s: Scout, faces: Vec3 | null, sight: Sight): Vec3 {
	const high = highOf(s);
	const { x, y, z } = s.position;
	const turned = faces && Math.hypot(faces.x - x, faces.z - z) > 0.3;
	const front = turned ? Math.atan2(faces.x - x, faces.z - z) : s.heading;
	const off = 3 + high * 1.8;
	let best: { eye: Vec3; worth: number } | null = null;
	// Low before it, or over whatever is in the way.
	for (const lift of [0.75, 1.6, 3])
		for (const turn of ROUND) {
			const eye = {
				x: x + Math.sin(front + turn) * off,
				y: y + Math.max(REGIS_SHOT.ground, high * lift),
				z: z + Math.cos(front + turn) * off
			};
			const worth = (sight.stands(eye) ? 2 : 0) + (sight.sees(eye, headOf(s)) ? 1 : 0);
			if (worth === 3) return eye;
			if (!best || worth > best.worth) best = { eye, worth };
		}
	return best!.eye;
}

/** The eye stood back from `s` with `heard` in the picture too, from about where `close` was; null: none of them fits. */
function wideOf(s: Scout, heard: readonly Scout[], close: Vec3, sight: Sight) {
	const { back, rise, fill, most } = REGIS_SHOT;
	/** The best stand for these; `all` as near in as every one is in the picture and in sight. */
	const standFor = (group: readonly Scout[]) => {
		const heads = [s, ...group].map((o) => headOf(o));
		const mid = mean(heads);
		const from = Math.atan2(close.x - mid.x, close.z - mid.z);
		let best: { eye: Vec3; seen: number; far: number } | null = null;
		for (const turn of [0, ...ROUND])
			for (const up of rise)
				for (let far: number = back.least; far <= back.most; far += back.step) {
					const eye = {
						x: mid.x + Math.sin(from + turn) * far,
						y: mid.y + far * up,
						z: mid.z + Math.cos(from + turn) * far
					};
					if (heads.some((p) => offCentre(eye, mid, p) > fill)) continue;
					if (!sight.stands(eye)) continue;
					// ...and nothing in the way of the eye as it draws back.
					const seen =
						heads.filter((p) => sight.sees(eye, p)).length + (sight.sees(close, eye) ? 1 : 0);
					if (!best || seen > best.seen || (seen === best.seen && far < best.far))
						best = { eye, seen, far };
					// Further back is only smaller.
					if (seen > heads.length) break;
				}
		return best && { ...best, all: best.seen > heads.length };
	};
	// As many as fit with all of them in sight; else whoever can be got in at all.
	let some: { eye: Vec3; to: readonly number[]; seen: number } | null = null;
	for (let many = Math.min(most, heard.length); many > 0; many--) {
		const group = heard.slice(0, many);
		const stand = standFor(group);
		if (!stand) continue;
		const is = { eye: stand.eye, to: group.map((o) => o.id), seen: stand.seen };
		if (stand.all) return is;
		if (!some || is.seen > some.seen) some = is;
	}
	return some;
}

/** The shot of the line she has just begun, the run's clock at `clock`. */
export function shotOf(
	line: RegisLine,
	invid: readonly Scout[],
	w: ScoutWorld,
	clock: number
): RegisShot | null {
	const by = invid.find((s) => s.id === line.who);
	if (!by) return null;
	const sight = sightOf(w);
	const one = line.whom === undefined ? undefined : invid.find((s) => s.id === line.whom);
	const close = closeOn(by, one?.position ?? line.at, sight);
	const wide = wideOf(by, hearers(line, invid), close, sight);
	const { pullMs, restMs, aloneMs } = REGIS_SHOT;
	const { share, least: soonest, most } = REGIS_SHOT.close;
	const pulls = clamp(line.lastsMs * share, soonest, most);
	const least = wide ? pulls + pullMs + restMs : aloneMs;
	return {
		...{ at: clock, pulls: clock + pulls, leaves: clock + Math.max(least, line.lastsMs) },
		...{ who: by.id, to: wide?.to ?? [], close, wide: wide?.eye ?? null }
	};
}

/** When the player has their own eye back (the run's clock). */
export const shotEnds = (shot: RegisShot): number => shot.leaves + REGIS_SHOT.backMs;

/** Whether the shot has the picture at `clock`. */
export const shotOn = (shot: RegisShot | undefined, clock: number): shot is RegisShot =>
	!!shot && clock >= shot.at && clock < shotEnds(shot);

/** What `shown` reads of a run. */
interface Shown {
	readonly clock: number;
	readonly regis?: Regis;
	readonly scouts?: readonly Scout[];
	readonly pilotHurt?: PilotHurt;
	readonly others?: unknown;
	readonly death: { readonly mia?: unknown };
}

/**
 * `run`, its step's words `said`, with the first line of all shown, `was` her as the step
 * began; and a shot of one cut short on its way home. `plays`: this world plays cut scenes.
 */
export function shown<R extends Shown>(
	run: R,
	was: Regis | undefined,
	said: readonly RegisSaid[],
	w: ScoutWorld,
	plays: boolean
): R {
	const { regis, clock } = run;
	if (!regis || !said.length) return run;
	const { shot, speaks } = regis;
	if (shot) {
		const leaves = clock + REGIS_SHOT.cutMs;
		if (!said.some((s) => s.kind === 'cut') || shot.leaves <= leaves) return run;
		return { ...run, regis: { ...regis, shot: { ...shot, leaves } } };
	}
	const first = !Object.keys(was?.used ?? {}).length;
	if (!plays || !first || !speaks || run.others || run.death.mia) return run;
	const made = shotOf(speaks, run.scouts ?? [], w, clock);
	if (!made) return run;
	const { damage = 0, safeUntil = 0 } = run.pilotHurt ?? {};
	const pilotHurt = { ...run.pilotHurt, damage, safeUntil: Math.max(safeUntil, shotEnds(made)) };
	return { ...run, regis: { ...regis, shot: made }, pilotHurt };
}

/**
 * `eye`, drawn straight back by as much as keeps `heads` in the picture: told, they run for the
 * player, and spread. It looks down on them (`rise`), so back is up over the roofs too.
 */
function holding(eye: Vec3, heads: readonly Vec3[]): Vec3 {
	const mid = mean(heads);
	const need = heads.map((p) => {
		const { deep, off } = seenAt(eye, mid, p);
		return off / (HALF * REGIS_SHOT.fill) - deep;
	});
	const back = clamp(Math.max(...need), 0, REGIS_SHOT.drawn);
	const far = away(eye, mid) || 1;
	return mix(mid, eye, 1 + back / far);
}

/** The way `eye` looks at `to`: round and up (radians). */
const wayOf = (eye: Vec3, to: Vec3) => ({
	yaw: Math.atan2(to.x - eye.x, to.z - eye.z),
	pitch: Math.atan2(to.y - eye.y, Math.hypot(to.x - eye.x, to.z - eye.z))
});

/** `a` turned into `b` by `k`, the short way round; `lift` keeps the eye up over the roofs on its way down. */
function glide(a: ChaseView, b: ChaseView, k: number, lift = k): ChaseView {
	const flat = mix(a.eye, b.eye, k);
	const eye = { ...flat, y: a.eye.y + (b.eye.y - a.eye.y) * lift };
	const [from, to] = [wayOf(a.eye, a.target), wayOf(b.eye, b.target)];
	const round = to.yaw - from.yaw;
	const yaw = from.yaw + Math.atan2(Math.sin(round), Math.cos(round)) * k;
	const pitch = from.pitch + (to.pitch - from.pitch) * k;
	const far = away(a.eye, a.target) * (1 - k) + away(b.eye, b.target) * k;
	return seenFrom(
		eye,
		{
			x: eye.x + Math.sin(yaw) * Math.cos(pitch) * far,
			y: eye.y + Math.sin(pitch) * far,
			z: eye.z + Math.cos(yaw) * Math.cos(pitch) * far
		},
		(a.zoom ?? 1) + ((b.zoom ?? 1) - (a.zoom ?? 1)) * k
	);
}
const seenFrom = (eye: Vec3, target: Vec3, zoom = 1): ChaseView => ({
	...{ eye, target, up: { x: 0, y: 1, z: 0 }, zoom },
	boomOrientation: lookRotation({
		x: target.x - eye.x,
		y: target.y - eye.y,
		z: target.z - eye.z
	})
});

/**
 * The picture `alpha` of the way through the step from `clock`, `own` the player's own eye,
 * which it has become by its end; null while the picture is the player's.
 */
export function shotView(
	shot: RegisShot | undefined,
	invid: readonly Scout[],
	clock: number,
	alpha: number,
	own: ChaseView
): ChaseView | null {
	const now = clock + alpha * STEP_MS;
	if (!shotOn(shot, now)) return null;
	const at = (id: number): Vec3 | null => {
		const s = invid.find((o) => o.id === id);
		return s ? headOf(s, mix(s.before.position, s.position, alpha)) : null;
	};
	const by = at(shot.who) ?? mix(shot.close, shot.wide ?? shot.close, 0.5);
	const near = seenFrom(shot.close, by);
	/** The picture of her and hers at `t`, the way home aside. */
	const there = (t: number): ChaseView => {
		if (!shot.wide) return near;
		const heads = [by, ...shot.to.flatMap((id) => at(id) ?? [])];
		const far = seenFrom(holding(shot.wide, heads), mean(heads));
		return glide(near, far, smoothstep(shot.pulls, shot.pulls + REGIS_SHOT.pullMs, t));
	};
	if (now <= shot.leaves) return there(now);
	const t = (now - shot.leaves) / REGIS_SHOT.backMs;
	return glide(there(shot.leaves), own, smoothstep(0, 1, t), smoothstep(0.15, 1, t));
}
