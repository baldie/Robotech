/**
 * The checks behind cut.test.ts (a seeded sample) and cut.sweep.test.ts
 * (every seed, with and without the tunnel) (#1126): every cutscene's every
 * shot, over a city's spots and its moments, its eye built as main.ts builds
 * it (`shotView` on the cut's own stand), then kept in the hold by the one
 * clip main.ts applies (`keepCutInHull`). The kept eye has the lens's
 * clearance, its near plane is inside, and the target never moves.
 *
 *   cassette (#450)   behind a Zentraedi, anywhere it roams, facing any way;
 *   raid (#834)       watching the hole, then following the lead down to its spot;
 *   Destroid (#1030)  all six shots, from the hatch picked for beacons across the city.
 */
import { expect } from 'vitest';
import { keepCutInHull } from './cut';
import { cityVolume, HOLD_CLEARANCE, type HullVolume } from './hull';
import { nearCorners } from './hull.checks';
import { CAMERA_NEAR } from '../sdf1';
import type { Vec3 } from '../math';
import { macrossCity } from '../city/levels';
import { CITY, type CityLayout } from '../city/layout';
import { roamWorld } from '../guide/roam';
import { cityWorld } from '../world/city';
import { wallBreach } from '../arrival/wall';
import { shotEye, shotView } from '../cassette/cassette';
import { lookRotation } from '../mission/sequencer';
import { pickHole, pickLanding, raidView, RAID } from '../waves/raid';
import { WAVES } from '../waves/waves';
import { BEACON, createBeacon, plant, roundsAim, volley, type Beacon } from '../beacon/beacon';
import { hatchSites, pickHatch } from '../beacon/hatch';
import { cutFlight, cutTimes, cutView, cutShot, withCut } from '../beacon/cutscene';
import type { Lead } from '../guide/lead';

export type CutKind = 'cassette' | 'raid' | 'destroid';

export interface CutEye {
	readonly kind: CutKind;
	readonly label: string;
	readonly view: ReturnType<typeof shotView>;
}

/** Zentraedi spots for the cassette's cut: every few street crossings, at roam height and walking. */
function cassetteEyes(layout: CityLayout, every: number, yaws: number): CutEye[] {
	const world = roamWorld(layout, cityWorld(layout));
	const out: CutEye[] = [];
	const xs = world.xs.filter((_, i) => i % every === 0 || i === world.xs.length - 1);
	const zs = world.zs.filter((_, i) => i % every === 0 || i === world.zs.length - 1);
	for (const x of xs)
		for (const z of zs)
			for (const y of [WAVES.settle, 12])
				for (let i = 0; i < yaws; i++) {
					const a = (i / yaws) * Math.PI * 2;
					const lead = {
						position: { x, y, z },
						orientation: lookRotation({ x: Math.sin(a), y: 0, z: Math.cos(a) })
					} as unknown as Lead;
					out.push({
						kind: 'cassette',
						label: `at ${x | 0},${y | 0},${z | 0} facing ${((a * 180) / Math.PI) | 0}`,
						view: shotView(shotEye(lead), lead.position)
					});
				}
	return out;
}

/** A raid's cut for runs `runs`: the hole, then the lead flying in from it and down onto its spot. */
function raidEyes(layout: CityLayout, runs: readonly number[], stepMs: number): CutEye[] {
	const world = roamWorld(layout, cityWorld(layout));
	const doors = wallBreach(layout);
	const out: CutEye[] = [];
	const players = [
		{ x: (CITY.x0 + CITY.x1) / 2, y: 40, z: (CITY.z0 + CITY.z1) / 2 },
		{ x: CITY.x1 - 200, y: 40, z: CITY.z0 + 300 }
	];
	for (const seed of runs)
		for (const wave of [1, 2]) {
			const first = pickHole(CITY, doors, [], seed, 1);
			const hole = wave === 1 ? first : pickHole(CITY, doors, [first], seed, 2);
			for (const player of players) {
				const to = pickLanding(world, hole.hole, player, [], seed, wave, 1, WAVES.settle)[0];
				if (!to) continue;
				// The lead's way: through the hole at the blast's end, across at `pace`, then down to the street.
				const over = { x: to.x, y: to.y, z: to.z };
				const across = Math.hypot(over.x - hole.hole.x, over.y - hole.hole.y, over.z - hole.hole.z);
				const flyMs = (across / RAID.pace) * 1000;
				const downMs = (to.y / RAID.pace) * 1000;
				const leadAt = (ms: number): Vec3 | null => {
					const t = ms - RAID.blastMs;
					if (t < 0) return null;
					if (t < flyMs) {
						const k = t / flyMs;
						return {
							x: hole.hole.x + (over.x - hole.hole.x) * k,
							y: hole.hole.y + (over.y - hole.hole.y) * k,
							z: hole.hole.z + (over.z - hole.hole.z) * k
						};
					}
					const k = Math.min(1, (t - flyMs) / Math.max(1, downMs));
					return { x: to.x, y: to.y * (1 - k), z: to.z };
				};
				const end = Math.min(RAID.maxMs, RAID.blastMs + flyMs + downMs + RAID.tailMs);
				for (let ms = 0; ms <= end; ms += stepMs) {
					const lead = leadAt(ms);
					const { eye, target } = raidView(hole, to, lead, ms);
					out.push({
						kind: 'raid',
						label: `run ${seed} wave ${wave} player ${player.x | 0} ms ${ms | 0}`,
						view: shotView(eye, { x: target.x, y: target.y - 4, z: target.z })
					});
				}
			}
		}
	return out;
}

/** Beacon spots across the city, inside the hold: the middle, the corners' ends and the long walls. */
const BEACON_SPOTS: readonly { x: number; z: number }[] = [
	{ x: 0, z: 0 },
	{ x: -800, z: -400 },
	{ x: 800, z: 400 },
	{ x: -900, z: 450 },
	{ x: 600, z: -500 },
	{ x: CITY.x0 + 150, z: CITY.z0 + 150 },
	{ x: CITY.x1 - 150, z: CITY.z1 - 150 },
	{ x: CITY.x0 + 150, z: CITY.z1 - 150 },
	{ x: CITY.x1 - 150, z: CITY.z0 + 150 }
];

/** The Destroid's cut, all six shots, for a beacon at each spot (its hatch picked as core/run picks it). */
function destroidEyes(layout: CityLayout, stepMs: number): CutEye[] {
	const sites = hatchSites(layout);
	const out: CutEye[] = [];
	for (const spot of BEACON_SPOTS) {
		const at = { x: spot.x, y: 20, z: spot.z };
		const hatch = pickHatch(sites, at);
		if (!hatch) continue;
		const roof = {
			building: 3,
			x0: at.x - 20,
			x1: at.x + 20,
			z0: at.z - 20,
			z1: at.z + 20,
			y0: 0,
			y1: 20
		};
		const carried: Beacon = { ...createBeacon(), phase: 'carried' };
		const b = withCut(
			plant(carried, at, [roof], 10_000, { from: hatch.at, post: hatch.at }),
			hatch
		);
		const s0 = b.strike;
		if (!s0?.cut) continue;
		// Two Zentraedi marked 120 m off the beacon toward the city's middle (#1282): what it fires at.
		const d = Math.hypot(at.x, at.z);
		const ux = d > 1 ? -at.x / d : 1,
			uz = d > 1 ? -at.z / d : 0;
		const foes = [
			{ x: at.x + ux * 120, y: 0, z: at.z + uz * 120 },
			{ x: at.x + ux * 120 - uz * 40, y: 0, z: at.z + uz * 120 + ux * 40 }
		];
		const rounds = volley(s0.post, at, foes, s0.fireAt, 7, 0, cutFlight(BEACON));
		const aim = roundsAim(rounds);
		const s = { ...s0, rounds, ...(aim ? { aim } : {}) };
		const k = cutTimes(s);
		for (let clock = k.hatch; clock < k.end; clock += stepMs) {
			const v = cutView(s, at, clock);
			if (!v) continue;
			out.push({
				kind: 'destroid',
				label: `beacon ${spot.x},${spot.z} shot ${cutShot(s, clock)} at +${(clock - k.hatch) | 0} ms`,
				view: shotView(v.eye, { x: v.target.x, y: v.target.y - 4, z: v.target.z })
			});
		}
	}
	return out;
}

export interface CutSample {
	/** Every `every`th street crossing, `yaws` facings, for the cassette. */
	readonly every: number;
	readonly yaws: number;
	/** Raid runs. */
	readonly runs: readonly number[];
	/** Moments apart in the raid and the Destroid's cuts, ms. */
	readonly stepMs: number;
}

/** Every cutscene's eyes in city `seed`, sampled as `s` asks. */
export function cutEyes(layout: CityLayout, s: CutSample): CutEye[] {
	return [
		...cassetteEyes(layout, s.every, s.yaws),
		...raidEyes(layout, s.runs, s.stepMs),
		...destroidEyes(layout, s.stepMs)
	];
}

/** What a kept eye must be: clear of every face by the lens, its near plane in, on the same target. */
export function cutFaults(volume: HullVolume, e: CutEye): string[] {
	const kept = keepCutInHull(e.view, volume, HOLD_CLEARANCE.craft);
	const why: string[] = [];
	const d = volume.depth(kept.eye);
	if (!(d >= HOLD_CLEARANCE.craft - 1e-6))
		why.push(`eye depth ${d.toFixed(3)} < ${HOLD_CLEARANCE.craft.toFixed(3)}`);
	const corners = nearCorners(kept, CAMERA_NEAR).map((p) => volume.depth(p));
	if (Math.min(...corners) <= 0)
		why.push(`near plane out by ${(-Math.min(...corners)).toFixed(3)}`);
	if (kept.target !== e.view.target) why.push('target moved');
	return why;
}

/** Every cutscene, in city `seed` (and with its tunnel), keeps its eye in the hold once clipped. */
export function checkCutEyes(seed: number, tunnel: boolean, s: CutSample): void {
	const layout = macrossCity(seed, { tunnel });
	const volume = cityVolume(layout);
	const eyes = cutEyes(layout, s);
	for (const kind of ['cassette', 'raid', 'destroid'] as const)
		expect(
			eyes.some((e) => e.kind === kind),
			`${kind} sampled`
		).toBe(true);
	let failures = 0;
	const first: string[] = [];
	for (const e of eyes) {
		const why = cutFaults(volume, e);
		if (why.length) {
			failures++;
			if (first.length < 5) first.push(`${e.kind} ${e.label}: ${why.join(', ')}`);
		}
	}
	expect(first, `${failures} of ${eyes.length} cut eyes`).toEqual([]);
}
