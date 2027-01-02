/**
 * Raid cutscene camera (#4572): flying the real enemies (`stepDrop` via `flyIn`)
 * through waves 2 and 3 and a boss wave, through `raidView` -> `shotView` ->
 * `keepCutInHull` exactly as `main.ts` builds the eye.
 *
 * Guards against the wall-pin / fly-through-lens / spin bug (camera audit, 1):
 * - no sharp single-frame turn of the view;
 * - the camera stays off the wall while watching the hole, and the lead stays
 *   in the picture once through the wall;
 * - the camera never comes close to the lead;
 * - on a boss wave, her close-up (`bossMoment` / `momentZoom`) visibly moves
 *   in and back out even after `keepCutInHull`.
 */
import { describe, expect, it } from 'vitest';
import { keepCutInHull } from '../camera/cut';
import { HOLD_CLEARANCE } from '../camera/hull';
import { shotView } from '../cassette/cassette';
import { STEP_MS } from '../loop';
import { dot, sub, type Vec3 } from '../math';
import { cityOf, flyIn } from './flight.checks';
import { RAID, raidView } from './raid';
import { SLOTS, type Slot } from './waves';

const CITIES = [1, 3, 5, 7, 10] as const;
const SEEDS = [1, 2, 3] as const;
const BOSS_WAVE: readonly Slot[] = [{ ...SLOTS.boss, ace: true }, SLOTS.tactical, SLOTS.tactical];

const unit = (v: Vec3): Vec3 => {
	const n = Math.hypot(v.x, v.y, v.z);
	return n > 1e-9 ? { x: v.x / n, y: v.y / n, z: v.z / n } : { x: 0, y: 0, z: 1 };
};
const deg = (rad: number) => (rad * 180) / Math.PI;
const angleDeg = (a: Vec3, b: Vec3) =>
	deg(Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))));
const dist = (a: Vec3, b: Vec3) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

interface RaidCamReport {
	readonly maxTurnDeg: number;
	readonly minLeadDist: number;
	readonly minHoleDistBeforeEntry: number;
	readonly maxOffCenterDeg: number;
	readonly maxHoleOffCenterDeg: number;
}

/** Flies one raid and measures the clipped cut camera as `main.ts` draws it. */
function measureRaidCam(
	city: number,
	seed: number,
	wave: number,
	opts: { rigid?: boolean; landing?: boolean; slots?: readonly Slot[] } = {}
): RaidCamReport {
	const { volume } = cityOf(city);
	const { hole, foes } = flyIn(
		city,
		seed,
		wave,
		opts.rigid ?? false,
		opts.landing ?? true,
		opts.slots
	);
	const lead = foes[0]!;
	const steps = Math.min(
		Math.floor(RAID.maxMs / STEP_MS),
		lead.landedAt + Math.ceil(RAID.tailMs / STEP_MS)
	);
	let prevDir: Vec3 | null = null;
	let maxTurnDeg = 0;
	let minLeadDist = Infinity;
	let minHoleDistBeforeEntry = Infinity;
	let maxOffCenterDeg = 0;
	let maxHoleOffCenterDeg = 0;

	for (let i = 0; i <= steps; i++) {
		const ms = (i + 1) * STEP_MS;
		const pos = lead.at[Math.min(i, lead.at.length - 1)]!;
		const moment = lead.moment[Math.min(i, lead.moment.length - 1)] ?? null;
		const raw = raidView(hole, lead.to, pos, ms, RAID, moment);
		const view = keepCutInHull(
			shotView(raw.eye, { x: raw.target.x, y: raw.target.y - 4, z: raw.target.z }),
			volume,
			HOLD_CLEARANCE.craft
		);
		const dir = unit(sub(view.target, view.eye));
		if (prevDir) maxTurnDeg = Math.max(maxTurnDeg, angleDeg(prevDir, dir));
		prevDir = dir;

		const into = dot(sub(pos, hole.hole), hole.heading);
		if (into < 0) {
			minHoleDistBeforeEntry = Math.min(minHoleDistBeforeEntry, dist(view.eye, hole.hole));
			maxHoleOffCenterDeg = Math.max(maxHoleOffCenterDeg, angleDeg(dir, sub(hole.hole, view.eye)));
		} else {
			maxOffCenterDeg = Math.max(maxOffCenterDeg, angleDeg(dir, sub(pos, view.eye)));
		}
		if (into >= -10) {
			minLeadDist = Math.min(minLeadDist, dist(view.eye, pos));
		}
	}

	return {
		maxTurnDeg,
		minLeadDist,
		minHoleDistBeforeEntry,
		maxOffCenterDeg,
		maxHoleOffCenterDeg
	};
}

describe('raid cutscene camera (#4572)', () => {
	it('tracks waves 2 and 3 smoothly across several cities without pinning to the wall, spinning, or letting the lead leave the picture or crowd the lens', () => {
		for (const city of CITIES)
			for (const seed of SEEDS)
				for (const wave of [1, 2]) {
					const tag = `city ${city} seed ${seed} wave ${wave + 1}`;
					const r = measureRaidCam(city, seed, wave);
					expect(r.maxTurnDeg, `${tag} sharp single-frame turn`).toBeLessThan(8);
					expect(r.minLeadDist, `${tag} camera too close to lead`).toBeGreaterThanOrEqual(30);
					expect(
						r.minHoleDistBeforeEntry,
						`${tag} pinned against wall before entry`
					).toBeGreaterThan(100);
					expect(r.maxHoleOffCenterDeg, `${tag} hole out of frame before entry`).toBeLessThan(15);
					expect(r.maxOffCenterDeg, `${tag} lead out of frame`).toBeLessThan(15);
				}
	});

	it('also stays smooth with `?raidflight=rigid` and `?landing=off`', () => {
		for (const city of [1, 5, 7])
			for (const seed of [1, 2])
				for (const wave of [1, 2]) {
					for (const [label, opts] of [
						['rigid', { rigid: true }],
						['hover', { landing: false }]
					] as const) {
						const tag = `city ${city} seed ${seed} wave ${wave + 1} (${label})`;
						const r = measureRaidCam(city, seed, wave, opts);
						expect(r.maxTurnDeg, `${tag} sharp single-frame turn`).toBeLessThan(8);
						expect(r.minLeadDist, `${tag} camera too close to lead`).toBeGreaterThanOrEqual(30);
						expect(r.maxOffCenterDeg, `${tag} lead out of frame`).toBeLessThan(15);
					}
				}
	});

	it('keeps a boss wave smooth without pinning to the wall or crowding her lens', () => {
		for (const city of CITIES) {
			for (const seed of SEEDS) {
				const tag = `city ${city} seed ${seed} boss`;
				const r = measureRaidCam(city, seed, 2, { slots: BOSS_WAVE });
				expect(r.maxTurnDeg, `${tag} sharp single-frame turn`).toBeLessThan(8);
				expect(r.minLeadDist, `${tag} camera too close to boss`).toBeGreaterThanOrEqual(30);
				expect(r.maxOffCenterDeg, `${tag} boss out of frame`).toBeLessThan(15);
			}
		}
	});

	it('lets the boss close-up visibly move in and back out after the hull clip', () => {
		for (const city of CITIES) {
			const { volume } = cityOf(city);
			for (const seed of SEEDS) {
				const tag = `city ${city} seed ${seed} boss`;
				const { hole, foes } = flyIn(city, seed, 2, false, true, BOSS_WAVE);
				const boss = foes[0]!;
				const during = boss.moment.map((m, i) => ({ m, i })).filter(({ m }) => m !== null);
				expect(during.length, `${tag} boss moment steps`).toBeGreaterThan(0);
				const first = during[0]!.i;
				const mid = during[Math.floor(during.length / 2)]!.i;
				const last = during[during.length - 1]!.i;

				const clippedDist = (i: number, zoom: boolean) => {
					const ms = (i + 1) * STEP_MS;
					const pos = boss.at[i]!;
					const raw = raidView(hole, boss.to, pos, ms, RAID, zoom ? boss.moment[i] : null);
					const view = keepCutInHull(
						shotView(raw.eye, { x: raw.target.x, y: raw.target.y - 4, z: raw.target.z }),
						volume,
						HOLD_CLEARANCE.craft
					);
					return dist(view.eye, pos);
				};

				const dBefore = clippedDist(first - 1, true);
				const dMidZoom = clippedDist(mid, true);
				const dMidNoZoom = clippedDist(mid, false);
				const dAfter = clippedDist(last + 1, true);
				const dAfterNoZoom = clippedDist(last + 1, false);

				// Clearly zoomed in compared to unzoomed AND to before/after the moment.
				expect(dMidZoom / dMidNoZoom, `${tag} close-up ratio vs unzoomed`).toBeLessThan(0.6);
				expect(dMidZoom, `${tag} moves in from before moment`).toBeLessThan(dBefore * 0.7);
				expect(dAfter, `${tag} pulls back out after moment`).toBeGreaterThan(dMidZoom * 1.4);
				expect(dAfter, `${tag} rejoins unzoomed shot after moment`).toBeCloseTo(dAfterNoZoom, 4);
			}
		}
	});
});
