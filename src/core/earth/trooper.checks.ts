// What the Shock Trooper's tests share (#3425): its ground, and a way to run one.
import { STEP_MS } from '../loop';
import type { Vec3 } from '../math';
import { atFlowers } from './flowers';
import { garageApron, garagePlan } from './garage';
import { toldOn } from './invidOrders';
import { landSurface, landTop } from './land';
import type { Spot } from './openGround';
import type { Scout, ScoutWorld } from './scout';
import { apart } from './scout.checks';
import { SIDEWALK } from '../city/layout';
import { stepTrooper, TROOPER, type TrooperSenses, type TrooperStep } from './trooper';
import { truckPlan } from './trucks';

/** What of `world` is hard at `p`, worked out here and not by ./softGround: null where it is soft. */
export function hardBy({ layout }: ScoutWorld, p: Spot): string | null {
	const on = (r: { x0: number; x1: number; z0: number; z1: number }) =>
		p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;
	for (const s of layout.streets) {
		const half = s.width / 2 + SIDEWALK;
		const r =
			s.axis === 'x'
				? { x0: s.from, x1: s.to, z0: s.at - half, z1: s.at + half }
				: { x0: s.at - half, x1: s.at + half, z0: s.from, z1: s.to };
		if (on(r)) return 'street';
	}
	if (layout.buildings.some((b) => on(b.lot))) return 'house';
	if (layout.garages?.some((g) => on(garagePlan(g)) || on(garageApron(g)))) return 'garage';
	if (layout.trucks?.some((t) => on(truckPlan(t)))) return 'truck';
	if (atFlowers(layout.flowers, p.x, p.z, 0)) return 'flower';
	const mounds = (layout.land ?? []).filter((m) => m.kind !== 'dune');
	if (landTop({ land: mounds }, p.x, p.z) > 0) return 'ruin';
	if (landSurface(layout, p.x, p.z) !== 'grass') return 'concrete';
	return null;
}

/** ...anywhere under one's body, `by` round `p`. */
export function hardUnder(w: ScoutWorld, p: Spot, by = 1.7): string | null {
	const ring = Array.from({ length: 8 }, (_, k) => {
		const a = (k / 8) * 2 * Math.PI;
		return { x: p.x + Math.sin(a) * by, z: p.z + Math.cos(a) * by };
	});
	for (const q of [p, ...ring]) {
		const hard = hardBy(w, q);
		if (hard) return hard;
	}
	return null;
}

export type Watched = TrooperStep & { readonly ms: number; readonly quarry: Vec3 | null };

/** `s` for `seconds`, its quarry where `where` says, felt where `shakes` has it; `until` ends it. */
export function watch(
	s: Scout,
	w: ScoutWorld,
	seconds: number,
	where: (ms: number, s: Scout) => Vec3 | null,
	senses: (ms: number, s: Scout) => TrooperSenses = () => ({}),
	until: (step: TrooperStep) => boolean = () => false
): { s: Scout; steps: Watched[] } {
	const steps: Watched[] = [];
	for (let t = 0; t < (seconds * 1000) / STEP_MS; t++) {
		const ms = t * STEP_MS;
		const quarry = where(ms, s);
		const crowded = (p: Spot) => !!quarry && apart(p, quarry) < TROOPER.spot.near;
		const step = stepTrooper(
			toldOn(s, STEP_MS),
			quarry && { position: quarry, afoot: true },
			w,
			STEP_MS,
			{ crowded, ...senses(ms, s) }
		);
		steps.push({ ...step, ms, quarry });
		s = step.scout;
		if (until(step)) break;
	}
	return { s, steps };
}

/** What is wrong with how it came up in `steps`, if anything: every time, the ridge, then the swell, then out, on soft ground and never near its quarry. */
export function surfacings(w: ScoutWorld, steps: readonly Watched[]) {
	const wrong: string[] = [];
	let came = 0;
	let ridge = 0;
	let swelled: number | null = null;
	for (const { scout, swells, breaks, quarry, ms } of steps) {
		const { position: p, trooper, before } = scout;
		if (trooper!.phase === 'under') ridge = trooper!.ridge ? ridge + apart(p, before.position) : 0;
		if (swells) {
			swelled = ms;
			if (ridge < TROOPER.ridge - 1) wrong.push(`only ${ridge.toFixed(1)} m of ridge at ${ms}`);
		}
		if (breaks) {
			came++;
			if (swelled === null || ms - swelled < TROOPER.swellMs - 2 * STEP_MS)
				wrong.push(`no swell at ${ms}`);
			const hard = hardUnder(w, p);
			if (hard) wrong.push(`up through ${hard} at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`);
			if (quarry && apart(p, quarry) < TROOPER.spot.near)
				wrong.push(`${apart(p, quarry).toFixed(1)} m from its quarry`);
			swelled = null;
		}
		if (trooper!.sunk < TROOPER.sunk.under - 1e-6 && trooper!.phase === 'under')
			wrong.push(`half out and gone at ${ms}`);
	}
	return { came, wrong };
}
