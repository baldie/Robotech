// Deals the tests to CI's shards by what they cost: the sweeps to `ci sweep` (#2752)
// and the quick tests to `ci fast` (#3680).
//
// Vitest's own sharding hands each shard the same number of files, picked by a
// hash of the path. The sweeps cost from under 1 s to over 200 s, so one shard
// could take 13 of its 15 minutes while another took 4. Here each file goes,
// heaviest first, to the lightest shard so far. Every shard is its own process
// and works out the same deal, so it must depend on nothing but the file list.
//
// Vitest calls `shard` only when run with `--shard`; the order files run in is
// unchanged.
import { relative } from 'node:path';

import { BaseSequencer, type TestSpecification } from 'vitest/node';

/**
 * Seconds of worker time per file: the median of three full CI runs on
 * 2026-12-23 (51362916908, 51363775355, 51364319876), for files of 15 s or
 * more. Only the ratios matter. A stale or missing entry makes the split less
 * even, never wrong; re-measure when a shard runs long.
 */
export const SWEEP_SECONDS: Readonly<Record<string, number>> = {
	'tools/regult/course/course.sweep.test.ts': 25,
	'src/core/camera/hullEdge.sweep.test.ts': 215,
	'src/core/net/mp/carLeft.sweep.test.ts': 204,
	'src/render/city/officeFloors.sweep.test.ts': 132,
	'src/core/city/towerRelief.sweep.test.ts': 125,
	'src/core/world/barriers.sweep.test.ts': 120,
	'src/core/world/placement.sweep.test.ts': 92,
	'src/core/earth/royalQuiet.sweep.test.ts': 90,
	'src/core/city/alleys.sweep.test.ts': 91,
	'src/core/onfoot/furniture.sweep.test.ts': 85,
	'src/core/city/relief.ruin.sweep.test.ts': 84,
	'src/core/net/predict.sweep.test.ts': 79,
	'src/core/city/relief.sweep.test.ts': 71,
	// One cloud-session run, not CI's median (#3324).
	'src/core/drive/parkLawn.sweep.test.ts': 71,
	// The same, for #3501.
	'tools/invid/swarm/runner.sweep.test.ts': 25,
	// The same, for #3504.
	'tools/invid/swarm/scenarios.sweep.test.ts': 50,
	'tools/invid/swarm/scenarios.lures.sweep.test.ts': 68,
	// The same, for #3510.
	'tools/invid/swarm/course.shipped.sweep.test.ts': 66,
	'tools/invid/swarm/course.a.sweep.test.ts': 66,
	'tools/invid/swarm/course.b.sweep.test.ts': 66,
	'tools/invid/swarm/course.broken.sweep.test.ts': 44,
	// The same, for #3570.
	'src/core/earth/armourJump.sweep.test.ts': 185,
	'src/core/earth/soldierIndoors.sweep.test.ts': 90,
	'src/render/city/armouredRider.sweep.test.ts': 129,
	'src/core/net/mp/menuOpen.sweep.test.ts': 60,
	'src/render/city/enforcer.sweep.test.ts': 45,
	'src/core/earth/cycloneRam.sweep.test.ts': 34,
	'src/render/city/shockTrooper.sweep.test.ts': 32,
	'src/core/earth/cells.sweep.test.ts': 24,
	'src/core/players/felled.sweep.test.ts': 19,
	'src/core/net/mp/heldItem.sweep.test.ts': 18,
	'src/core/earth/invidWaves.sweep.test.ts': 15,
	'src/core/city/tunnel.sweep.test.ts': 68,
	'src/core/city/spacyHangarFoot.sweep.test.ts': 65,
	'src/core/city/stairwell.sweep.test.ts': 64,
	'src/core/city/checkpoints.sweep.test.ts': 55,
	'src/core/city/bedReach.sweep.test.ts': 54,
	'src/core/net/json.sweep.test.ts': 52,
	'src/render/city/seams.sweep.test.ts': 50,
	'tools/assets/bakedCollision.sweep.test.ts': 49,
	'src/core/golden.sweep.test.ts': 49,
	'src/core/net/delta.sweep.test.ts': 48,
	'src/core/net/view.sweep.test.ts': 46,
	'src/core/camera/footClip.sweep.test.ts': 45,
	'src/core/city/skyBattle.sweep.test.ts': 44,
	'src/core/city/shopFit.sweep.test.ts': 43,
	// One run on David's PC, not CI's median (#3427).
	'src/render/city/royal.sweep.test.ts': 43,
	'src/core/city/rooms.sweep.test.ts': 41,
	'src/core/city/hull.sweep.test.ts': 41,
	'src/core/city/office.sweep.test.ts': 37,
	'src/core/city/depotStores.sweep.test.ts': 36,
	'src/core/city/aprons.sweep.test.ts': 36,
	'src/core/arrival/diorama.sweep.test.ts': 35,
	'src/core/city/whiteDragonSeeds.sweep.test.ts': 35,
	'src/core/city/stackStair.sweep.test.ts': 31,
	'src/core/city/solids.sweep.test.ts': 31,
	'src/core/city/signedFronts.sweep.test.ts': 28,
	'src/core/city/prefabs.sweep.test.ts': 28,
	'src/render/city/groundOpenings.sweep.test.ts': 28,
	'src/core/city/floor.sweep.test.ts': 28,
	'src/core/beacon/hatch.sweep.test.ts': 27,
	'src/core/depot/bunker.sweep.test.ts': 24,
	'src/core/foes/unstick.sweep.test.ts': 24,
	'src/core/onfoot/fall.sweep.test.ts': 24,
	'src/core/city/ways.sweep.test.ts': 23,
	'src/core/camera/cut.sweep.test.ts': 23,
	'src/core/onfoot/flights.sweep.test.ts': 22,
	'src/core/city/tvs.sweep.test.ts': 22,
	'src/render/city/biome.sweep.test.ts': 22,
	'src/core/drive/fence.sweep.test.ts': 21,
	'src/core/city/glassFloor.sweep.test.ts': 21,
	'src/render/city/interiorMesh.sweep.test.ts': 21,
	'src/core/city/holdJoin.sweep.test.ts': 20,
	'src/core/collision/rams.sweep.test.ts': 60,
	'src/core/cassette/shopRoofs.sweep.test.ts': 19,
	'src/core/depot/console.sweep.test.ts': 19,
	'src/core/city/openPrefabs.sweep.test.ts': 18,
	'src/core/onfoot/speed.sweep.test.ts': 18,
	'src/core/mind/dither.sweep.test.ts': 18,
	'src/core/city/deadEnds.sweep.test.ts': 17,
	'src/core/camera/hull.sweep.test.ts': 17,
	'src/core/city/shopNames.sweep.test.ts': 17,
	'src/core/net/mp/worldBytes.sweep.test.ts': 17,
	'src/core/spare/runway.sweep.test.ts': 17,
	'src/core/city/acUnits.sweep.test.ts': 16,
	'src/core/city/bridgeWalk.sweep.test.ts': 16,
	'src/render/city/bridgeJoin.sweep.test.ts': 16,
	'src/core/city/roofPlant.sweep.test.ts': 15,
	// One CI run, not the median (#3509).
	'tools/invid/swarm/directed.sweep.test.ts': 74
};

/** The mean of the sweeps not listed. */
const OTHER_SECONDS = 6;

/**
 * Seconds per quick test file (`npm run ci:fast`, no bakes or sweeps) of 4 s or
 * more: one full run on 2026-12-29 on a 4-core cloud machine, files started 4 at
 * a time, so each time includes the wait for a free core. Only the ratios
 * matter. The 1,169 files under 4 s are not listed and count as
 * `OTHER_QUICK_SECONDS`. A stale or missing entry makes the split less even,
 * never wrong; re-measure when `ci fast` shard 1/2 and 2/2 differ by much.
 */
export const QUICK_SECONDS: Readonly<Record<string, number>> = {};

/** The mean of the quick test files not listed. */
const OTHER_QUICK_SECONDS = 1;

/**
 * Seconds of head start shard 1 of `ci fast` is given: it also runs the
 * typechecks, prettier and eslint (`tools/ci/fast-plan.mjs`). Measured with
 * no caches on the 4-core machine above: the four took 61 s side by side.
 */
export const FIRST_SHARD_EXTRA_SECONDS = 60;

const isSweep = (file: string) => file.endsWith('.sweep.test.ts');

/**
 * The files of each of `count` shards: heaviest first, each to the lightest shard.
 * A deal of quick tests only (no sweep among them) is a `ci fast` deal: shard 1
 * starts loaded with the other checks it runs.
 */
export function dealShards(files: readonly string[], count: number): string[][] {
	const cost = (file: string) =>
		isSweep(file)
			? (SWEEP_SECONDS[file] ?? OTHER_SECONDS)
			: (QUICK_SECONDS[file] ?? OTHER_QUICK_SECONDS);
	const quick = !files.some(isSweep);
	const shards = Array.from({ length: count }, (_, i) => ({
		total: quick && i === 0 && count > 1 ? FIRST_SHARD_EXTRA_SECONDS : 0,
		files: [] as string[]
	}));
	// Ties break by name, so every shard's process deals alike.
	const queue = [...files].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : a > b ? 1 : 0));
	for (const file of queue) {
		const lightest = shards.reduce((least, shard) => (shard.total < least.total ? shard : least));
		lightest.total += cost(file);
		lightest.files.push(file);
	}
	return shards.map((shard) => shard.files);
}

export class SweepSequencer extends BaseSequencer {
	override async shard(specs: TestSpecification[]): Promise<TestSpecification[]> {
		const { root, shard } = this.ctx.config;
		if (!shard) return specs;
		const name = (spec: TestSpecification) => relative(root, spec.moduleId).replaceAll('\\', '/');
		const mine = new Set(dealShards(specs.map(name), shard.count)[shard.index - 1]);
		return specs.filter((spec) => mine.has(name(spec)));
	}
}
