/**
 * `?shotfoes=<n>` (#1315, capture and test only; `sim`): `n` battle pods
 * stood on the street round the planted beacon (or the craft, without one),
 * on their feet and loose, for `npm run shot`: the Destroid's volley on the
 * marked, a foe to aim at. Staged on the new run (core/net/start) after the
 * other poses, so a `?beaconpose=` has planted first; from then on `stepRun`
 * does the rest (the beacon marks them, the volley flies at them).
 *
 * `?shotgrab=<m>` (#2355, capture only; `sim`): one pod alone, `m` metres in
 * front of the craft on its street, facing it: a foe to grab and throw.
 *
 * Each is the run's own intruder, cloned: the same model and tier the city
 * sends. Escorts need a wave to hold them, so without the waves' rules only
 * the lead is placed. Engine-free and seeded: the same run every time.
 */
import { createHealth } from '../combat/damage';
import { heightAbove } from '../gear/gear';
import type { Lead } from '../guide/lead';
import { startRoam, type RoamWorld } from '../guide/roam';
import type { Vec3 } from '../math';
import { asWalker } from '../foes/pods';
import { lookRotation } from '../mission/sequencer';
import { createWaves } from '../waves/waves';
import { createRun, type Run, type RunRules } from '../run';
import { headingOf } from '../onfoot/shape';
import { withFoes } from './foes';

/** The most a shot places: a wave's worth. */
export const SHOT_FOES_MAX = 6;

/** Where the pods stand from the centre, on plan (m): off the pilot, inside the beacon's marks. */
export const SHOT_FOES_RING = { near: 35, far: 120, apart: 16, step: 8 } as const;

/** `?shotfoes=` as asked: a whole number 1 to SHOT_FOES_MAX, else 0 (none). */
export function shotFoes(search: string): number {
	const n = Number(new URLSearchParams(search).get('shotfoes'));
	return Number.isInteger(n) && n > 0 ? Math.min(n, SHOT_FOES_MAX) : 0;
}

/**
 * Spots down the middle of the streets round `centre`, `apart` from each
 * other, nearest first to the middle of the ring: street middles, so clear of
 * every building.
 */
export function streetSpots(
	world: Pick<RoamWorld, 'xs' | 'zs'>,
	centre: { x: number; z: number },
	count: number,
	ring: typeof SHOT_FOES_RING = SHOT_FOES_RING
): { x: number; z: number }[] {
	const candidates: { x: number; z: number; d: number }[] = [];
	const along = (fixed: number, axis: 'x' | 'z') => {
		for (let s = -ring.far; s <= ring.far; s += ring.step) {
			const p = axis === 'x' ? { x: fixed, z: centre.z + s } : { x: centre.x + s, z: fixed };
			const d = Math.hypot(p.x - centre.x, p.z - centre.z);
			if (d >= ring.near && d <= ring.far) candidates.push({ ...p, d });
		}
	};
	for (const x of world.xs) if (Math.abs(x - centre.x) <= ring.far) along(x, 'x');
	for (const z of world.zs) if (Math.abs(z - centre.z) <= ring.far) along(z, 'z');
	const mid = (ring.near + ring.far) / 2;
	candidates.sort((a, b) => Math.abs(a.d - mid) - Math.abs(b.d - mid) || a.x - b.x || a.z - b.z);
	const out: { x: number; z: number }[] = [];
	for (const c of candidates) {
		if (out.length >= count) break;
		if (out.every((o) => Math.hypot(o.x - c.x, o.z - c.z) >= ring.apart))
			out.push({ x: c.x, z: c.z });
	}
	return out;
}

/** `?shotgrab=` as asked (#2355): metres in front, 1 to 40, else null (none). */
export function shotGrab(search: string): number | null {
	const n = Number(new URLSearchParams(search).get('shotgrab'));
	return Number.isFinite(n) && n >= 1 && n <= 40 ? n : null;
}

/**
 * `run` with `count` pods on the street round its beacon or craft, or (`ahead`,
 * #2355) one `ahead` m in front of the craft; the same run where it cannot.
 */
export function placeFoes(run: Run, rules: RunRules, count: number, ahead?: number): Run {
	const roam = rules.roam;
	const g = rules.guardian;
	// The one in front (#2355) needs only the ground: a pose with no roam brain still takes it.
	if (!g || count <= 0 || (!roam && ahead === undefined)) return run;
	// The one in front (#2355) is a grunt, made here where no lead comes in this pose.
	const template =
		ahead === undefined
			? (run.lead ?? createRun(rules, 'chase', 150).lead)
			: {
					travelled: 0,
					position: run.craft.position,
					before: run.craft.position,
					orientation: run.craft.orientation,
					moving: false,
					health: createHealth('grunt')
				};
	if (!template) return run;
	const waves = run.waves ?? (rules.waves ? createWaves(rules.waves) : null);
	const n = waves ? count : 1;
	const h = headingOf(run.craft);
	const centre =
		ahead === undefined ? (run.beacon?.planted?.at ?? run.craft.position) : run.craft.position;
	const spots =
		ahead === undefined
			? streetSpots(roam!.world, centre, n)
			: [{ x: centre.x + Math.sin(h) * ahead, z: centre.z + Math.cos(h) * ahead }];
	const foes: Lead[] = [];
	spots.forEach((s, k) => {
		const drop = heightAbove(g.ground, { x: s.x, y: centre.y + 200, z: s.z });
		if (!Number.isFinite(drop)) return;
		const street = centre.y + 200 - drop;
		// Facing the centre, as if come to the beacon's street.
		const at: Vec3 = { x: s.x, y: street, z: s.z };
		const to = { x: centre.x - s.x, z: centre.z - s.z };
		const n2 = Math.hypot(to.x, to.z) || 1;
		const base: Lead = {
			...template,
			orientation: lookRotation({ x: to.x / n2, y: 0, z: to.z / n2 }),
			position: at,
			before: at,
			drop: null,
			roam: null,
			walker: null,
			transfix: null,
			stuck: null,
			role: 'tactical'
		};
		const walker = asWalker(roam ? startRoam(base, roam, k + 1) : base, rules.pods);
		if (!walker.walker) {
			foes.push(walker);
			return;
		}
		const feet = { x: s.x, y: street + walker.walker.stand, z: s.z };
		foes.push({
			...walker,
			position: feet,
			before: feet,
			walker: { ...walker.walker, grounded: true }
		});
	});
	if (!foes.length) return run;
	return withFoes({ ...run, waves }, foes);
}
