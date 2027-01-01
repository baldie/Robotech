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
 * Seconds of worker time per file of 15 s or more, what it does as it loads with it:
 * every sweep in one run on 2026-12-30, on a 4-core cloud machine, once the code they
 * share was made cheaper (#4032). Only the ratios matter. A stale or missing entry
 * makes the split less even, never wrong; re-measure when a shard runs long.
 */
export const SWEEP_SECONDS: Readonly<Record<string, number>> = {
	// One cloud-session run (#4053).
	'tools/invid/swarm/v2/colony.sweep.test.ts': 50,
	'src/core/net/mp/carLeft.sweep.test.ts': 121,
	'src/render/city/armouredRider.sweep.test.ts': 115,
	'src/core/world/barriers.sweep.test.ts': 111,
	'tools/invid/swarm/scenarios.lures.sweep.test.ts': 108,
	'src/core/earth/soldierMaps.sweep.test.ts': 107,
	'src/render/city/officeFloors.sweep.test.ts': 107,
	'src/core/earth/royalQuiet.sweep.test.ts': 104,
	'src/core/earth/soldierIndoors.porch2.sweep.test.ts': 104,
	'src/core/onfoot/furniture.sweep.test.ts': 99,
	'src/core/earth/armourJump.folds.sweep.test.ts': 96,
	'src/core/earth/land.sweep.test.ts': 91,
	'tools/invid/swarm/final.sweep.test.ts': 87,
	'src/core/beacon/hatch.sweep.test.ts': 85,
	'src/core/earth/soldierIndoors.porch1.sweep.test.ts': 84,
	'src/core/world/placement.sweep.test.ts': 83,
	'src/core/city/towerRelief.sweep.test.ts': 76,
	'src/core/earth/armourJump.tops1.sweep.test.ts': 76,
	'src/core/camera/hullEdge.sweep.test.ts': 75,
	'tools/invid/swarm/course.b.sweep.test.ts': 73,
	'tools/invid/swarm/course.a.sweep.test.ts': 72,
	'tools/invid/swarm/course.c.sweep.test.ts': 72,
	'tools/invid/swarm/course.shipped.sweep.test.ts': 71,
	'tools/invid/swarm/directed.sweep.test.ts': 68,
	'src/core/drive/parkLawn.sweep.test.ts': 67,
	'src/core/earth/armourJump.tops2.sweep.test.ts': 67,
	'src/core/earth/armourJump.tops3.sweep.test.ts': 67,
	'src/core/earth/soldierIndoors.sweep.test.ts': 67,
	'src/core/earth/cycloneRam.sweep.test.ts': 66,
	'src/core/net/predict.sweep.test.ts': 65,
	'src/core/earth/armourJump.roofs.sweep.test.ts': 64,
	'tools/invid/swarm/scenarios.sweep.test.ts': 64,
	'src/core/city/alleys.sweep.test.ts': 62,
	'src/core/earth/skyfall.sweep.test.ts': 59,
	'src/core/city/relief.ruin.sweep.test.ts': 58,
	'src/core/city/spacyHangarFoot.sweep.test.ts': 58,
	'src/core/city/stairwell.sweep.test.ts': 57,
	'src/core/earth/scrap.sweep.test.ts': 57,
	'src/render/city/seams.sweep.test.ts': 52,
	'src/core/collision/rams.sweep.test.ts': 51,
	'src/core/earth/houses.sweep.test.ts': 50,
	'src/core/earth/flyApart.sweep.test.ts': 50,
	'src/core/net/json.sweep.test.ts': 48,
	'src/core/city/checkpoints.sweep.test.ts': 47,
	'tools/assets/bakedCollision.sweep.test.ts': 44,
	'src/core/city/roadMarks.sweep.test.ts': 43,
	'src/core/city/shopFit.sweep.test.ts': 43,
	'src/core/city/tunnel.sweep.test.ts': 43,
	'src/core/earth/rubbleRamp.sweep.test.ts': 43,
	'src/core/golden.sweep.test.ts': 43,
	'src/core/camera/roomClip.rooms1.sweep.test.ts': 42,
	'src/core/net/delta.sweep.test.ts': 42,
	'src/core/net/mp/menuOpen.sweep.test.ts': 42,
	'src/render/city/enforcer.sweep.test.ts': 42,
	'tools/invid/swarm/runner.sweep.test.ts': 42,
	'src/core/city/rooms.sweep.test.ts': 39,
	'src/core/net/view.sweep.test.ts': 39,
	'src/core/city/floor.sweep.test.ts': 38,
	'src/core/earth/cells.sweep.test.ts': 38,
	'src/core/earth/swingDoors.in.sweep.test.ts': 38,
	'src/core/earth/swingDoors.out.sweep.test.ts': 38,
	'src/render/city/interiorMesh.sweep.test.ts': 38,
	'tools/invid/swarm/course.broken.sweep.test.ts': 38,
	'src/core/camera/roomClip.rooms2.sweep.test.ts': 37,
	'src/core/city/office.sweep.test.ts': 36,
	'src/core/city/relief.sweep.test.ts': 36,
	'src/core/city/stackStair.sweep.test.ts': 36,
	'src/core/earth/town.sweep.test.ts': 35,
	'src/render/city/royal.sweep.test.ts': 35,
	'src/core/city/skyBattle.sweep.test.ts': 34,
	'src/core/foes/unstick.sweep.test.ts': 34,
	'tools/invid/swarm/course.found.sweep.test.ts': 34,
	'src/core/city/deadEnds.sweep.test.ts': 33,
	'src/core/city/solids.sweep.test.ts': 32,
	'src/core/earth/debris.sweep.test.ts': 32,
	'src/render/city/shockTrooper.sweep.test.ts': 32,
	'src/core/camera/roomClip.doorways.sweep.test.ts': 30,
	'src/core/earth/storm.sweep.test.ts': 29,
	'src/core/onfoot/fall.sweep.test.ts': 29,
	'src/core/city/tvs.sweep.test.ts': 28,
	'src/render/city/groundOpenings.sweep.test.ts': 28,
	'src/core/city/hull.sweep.test.ts': 27,
	'src/core/earth/armourSkid.sweep.test.ts': 27,
	'src/core/camera/footClip.sweep.test.ts': 26,
	'src/core/camera/cut.sweep.test.ts': 25,
	'src/core/city/aprons.sweep.test.ts': 25,
	'src/core/arrival/diorama.sweep.test.ts': 24,
	'src/core/city/whiteDragonSeeds.sweep.test.ts': 24,
	'src/core/city/depotStores.sweep.test.ts': 23,
	'src/core/city/signedFronts.sweep.test.ts': 23,
	'src/core/onfoot/flights.sweep.test.ts': 23,
	'src/core/onfoot/speed.sweep.test.ts': 23,
	'src/core/earth/airHunt.sweep.test.ts': 90,
	'src/core/earth/hiveRaid.sweep.test.ts': 23,
	'src/core/camera/hull.sweep.test.ts': 21,
	'src/core/camera/miaClear.sweep.test.ts': 21,
	'src/core/city/bedReach.sweep.test.ts': 21,
	'src/core/city/prefabs.sweep.test.ts': 21,
	'src/core/drive/fence.sweep.test.ts': 21,
	'src/core/earth/enforcerTowns.sweep.test.ts': 21,
	'src/core/beacon/stand.sweep.test.ts': 20,
	'src/core/city/bridgeWalk.sweep.test.ts': 20,
	'src/core/earth/brakeSlide.sweep.test.ts': 20,
	'src/core/earth/garage.sweep.test.ts': 20,
	'src/core/city/glassFrames.city1.sweep.test.ts': 19,
	'src/core/depot/bunker.sweep.test.ts': 19,
	'src/core/depot/console.sweep.test.ts': 19,
	'src/render/city/biome.sweep.test.ts': 19,
	'src/core/city/glassFloor.sweep.test.ts': 18,
	'src/core/city/glassFrames.city7.sweep.test.ts': 18,
	'src/core/earth/flowers.sweep.test.ts': 18,
	'src/core/foes/bossOverhead.sweep.test.ts': 18,
	'src/core/net/mp/worldBytes.sweep.test.ts': 18,
	'src/core/players/felled.sweep.test.ts': 18,
	'src/core/spare/runway.sweep.test.ts': 18,
	'src/render/city/bridgeJoin.sweep.test.ts': 18,
	'src/core/city/holdJoin.sweep.test.ts': 17,
	'src/core/net/mp/coopWaves.sweep.test.ts': 17,
	'src/core/net/mp/heldItem.sweep.test.ts': 17,
	'src/core/city/floorUses.sweep.test.ts': 16,
	'src/core/city/hold.sweep.test.ts': 16,
	'src/core/city/openPrefabs.sweep.test.ts': 16,
	'src/core/city/ways.sweep.test.ts': 16,
	'src/core/waves/endlessApart.sweep.test.ts': 16,
	'src/render/city/slantRoof.sweep.test.ts': 16,
	'src/core/cassette/shopRoofs.sweep.test.ts': 15,
	'src/core/city/trams.run.sweep.test.ts': 15,
	'src/core/mind/dither.sweep.test.ts': 15,
	'src/render/city/soldier.sweep.test.ts': 15,
	// Not measured in that run: the median of three CI runs on 2026-12-23.
	'tools/regult/course/course.sweep.test.ts': 25,
	// One cloud-session run, once it had more to do (#3991).
	'src/core/earth/salvageProps.sweep.test.ts': 28,
	// The same (#4051).
	'tools/invid/swarm/v2/parity.sweep.test.ts': 62,
	'tools/invid/swarm/v2/batch.sweep.test.ts': 25,
	// The same (#4062).
	'tools/invid/swarm/colony.trace.sweep.test.ts': 50,
	// The same (#4063).
	'tools/invid/swarm/v2/trial.sweep.test.ts': 60,
	'tools/invid/swarm/v2/trial.cases.sweep.test.ts': 90,
	// The same (#4067).
	'tools/invid/swarm/v2/pilot.sweep.test.ts': 22
};

/** The mean of the sweeps not listed. */
const OTHER_SECONDS = 7;

/**
 * Seconds per quick test file (`npm run ci:fast`, no bakes or sweeps) of 4 s or
 * more: one full run on 2026-12-29 on a 4-core cloud machine, files started 4 at
 * a time, so each time includes the wait for a free core. Only the ratios
 * matter. The 1,169 files under 4 s are not listed and count as
 * `OTHER_QUICK_SECONDS`. A stale or missing entry makes the split less even,
 * never wrong; re-measure when `ci fast` shard 1/2 and 2/2 differ by much.
 */
export const QUICK_SECONDS: Readonly<Record<string, number>> = {
	'tools/invid/swarm/scenarios.test.ts': 46,
	// One cloud-session run (#4051), and `scene` below.
	'tools/invid/swarm/v2/batch.test.ts': 32,
	'tools/invid/swarm/v2/scene.test.ts': 24,
	// One cloud-session run (#4063).
	'tools/invid/swarm/v2/trial.test.ts': 12,
	'tools/invid/swarm/earth.test.ts': 22,
	'tools/invid/swarm/runner.test.ts': 21,
	'src/core/earth/airHunt.test.ts': 20,
	'src/core/net/airHunt.test.ts': 7,
	'src/core/earth/invidWaves.test.ts': 19,
	'src/core/earth/scoutFly.test.ts': 18,
	'src/core/earth/flowerShelter.test.ts': 17,
	'src/core/earth/flowerTear.test.ts': 15,
	'src/core/net/mp/damageSmoke.test.ts': 15,
	'src/render/scene.test.ts': 15,
	// One cloud-session run (#4060).
	'src/render/city/regard.body.test.ts': 10,
	'src/core/net/regultWave.test.ts': 15,
	'src/core/earth/scout.test.ts': 15,
	'src/core/earth/soldierIndoors.test.ts': 15,
	'tools/regult/gen3/lostContact.test.ts': 15,
	'src/core/guide/fallenBuildingSight.test.ts': 14,
	'src/render/city/footStage.test.ts': 14,
	'src/core/earth/land.test.ts': 13,
	'tools/invid/swarm/bench.test.ts': 13,
	'src/core/net/cityRules.test.ts': 13,
	'tools/budget/stepWorld.test.ts': 13,
	'src/core/earth/royal.test.ts': 13,
	'src/core/world/locale.test.ts': 13,
	'src/core/net/clearedGlass.test.ts': 12,
	'src/core/earth/royalRun.test.ts': 12,
	'src/core/earth/royalQuiet.test.ts': 12,
	'src/render/city/royalView.test.ts': 12,
	'src/core/earth/armourJump.test.ts': 12,
	'src/core/net/mp/idleSeat.test.ts': 12,
	'src/core/city/hold.test.ts': 12,
	'tools/ci/tdd-gate.test.ts': 11,
	'src/core/earth/moundAir.test.ts': 11,
	'src/core/net/mp/menuOpen.test.ts': 11,
	'src/core/net/mp/beaconFall.test.ts': 11,
	'src/core/net/mp/stall.test.ts': 10,
	'src/core/players/mia.test.ts': 10,
	'src/core/city/office.test.ts': 10,
	'src/core/earth/homeSolids.test.ts': 10,
	'src/core/players/held.test.ts': 9,
	'tools/invid/swarm/verify.test.ts': 10,
	'tools/invid/swarm/course.test.ts': 9,
	'src/core/earth/skyfall.test.ts': 9,
	'src/core/net/useElsewhere.test.ts': 9,
	'src/core/net/mp/view.test.ts': 9,
	'src/core/rehearse.test.ts': 9,
	'src/core/earth/royalGreen.test.ts': 9,
	'src/core/earth/mines.test.ts': 9,
	'src/core/net/predict.test.ts': 9,
	'src/core/earth/homeWindows.test.ts': 8,
	'src/ui/hud/waves.wire.test.ts': 8,
	'tools/regult/occlusion/scenario.test.ts': 8,
	'src/core/net/mp/mia.test.ts': 8,
	'src/core/net/mp/mend.test.ts': 8,
	'src/render/city/armouredRider.test.ts': 8,
	'tools/invid/swarm/playtest.test.ts': 8,
	'src/core/earth/storm.test.ts': 8,
	'src/core/earth/swarmOption.test.ts': 8,
	'src/render/city/biome.test.ts': 8,
	'src/core/players/stepWorld.test.ts': 8,
	'src/core/earth/flowerTend.test.ts': 8,
	'src/core/golden.test.ts': 8,
	'src/core/net/invidSwarm.test.ts': 8,
	'src/core/earth/leftStreets.test.ts': 8,
	'src/core/net/shotStages.test.ts': 8,
	'src/core/earth/homeMissiles.test.ts': 8,
	'src/core/net/mp/beaconHold.test.ts': 7,
	'src/core/earth/cyclone.test.ts': 7,
	'src/core/earth/royalTowns.test.ts': 7,
	'src/core/earth/carHouseHarm.test.ts': 7,
	'src/core/net/mp/heldThrow.test.ts': 7,
	'src/render/city/depot.test.ts': 7,
	'src/render/city/royal.test.ts': 7,
	'src/core/net/mp/carLeft.test.ts': 7,
	'tools/assets/kit.test.ts': 7,
	'src/core/players/felled.test.ts': 7,
	'src/core/city/skyBattle.test.ts': 7,
	'src/render/city/lobbies.test.ts': 7,
	'tools/invid/swarm/directed.test.ts': 7,
	'src/core/earth/houses.test.ts': 7,
	'src/render/lightOrder.test.ts': 7,
	'src/core/city/spacyHangar.test.ts': 7,
	'src/core/net/json.test.ts': 7,
	'src/render/city/land.test.ts': 7,
	'src/core/net/mp/worldSnaps.test.ts': 7,
	'src/core/guardian/nearGround.test.ts': 7,
	'src/core/city/medianTrees.test.ts': 7,
	'src/core/net/predictGolden.test.ts': 7,
	'src/core/earth/swarm.test.ts': 7,
	'src/core/earth/cycloneRam.test.ts': 6,
	'src/core/players/hunted.test.ts': 6,
	'src/render/city/build.test.ts': 6,
	'src/core/earth/enforcerRun.test.ts': 6,
	'src/core/earth/cells.test.ts': 6,
	'tools/invid/swarm/optimize.test.ts': 6,
	'tools/assets/bakedCollision.test.ts': 6,
	'src/core/drive/gasButton.test.ts': 6,
	'src/core/city/prefabs.test.ts': 6,
	'src/core/earth/trooperRun.test.ts': 6,
	'src/core/drive/leftBlast.test.ts': 6,
	'src/core/earth/feel.test.ts': 6,
	'src/core/run.test.ts': 6,
	'src/render/barrier.test.ts': 6,
	'src/core/earth/soldierMaps.same.test.ts': 6,
	'src/render/city/floorFights.test.ts': 6,
	'src/core/gear/liftoffRise.test.ts': 6,
	'src/render/city/armourLook.test.ts': 6,
	'src/render/transform.rest.test.ts': 6,
	'src/render/city/enforcerView.test.ts': 6,
	'src/render/city/spacyHangarShadows.test.ts': 6,
	'tools/invid/swarm/jams.runner.test.ts': 6,
	'src/core/net/mp/coopWaves.test.ts': 6,
	'src/core/earth/opening.test.ts': 6,
	'src/server/server.test.ts': 6,
	'src/core/guide/buildingSearch.test.ts': 6,
	'src/core/foes/footStomp.test.ts': 6,
	'src/core/guide/entry.test.ts': 6,
	'src/core/net/mp/worldBytes.test.ts': 6,
	'src/core/spaceStakes.run.test.ts': 6,
	'tools/invid/swarm/v2/colony.test.ts': 5,
	'src/core/city/windowDolls.test.ts': 5,
	'src/render/city/cycloneModel.test.ts': 5,
	'src/core/net/mp/sharedClient.test.ts': 5,
	'src/core/city/rooms.test.ts': 5,
	'src/core/earth/houseHarm.test.ts': 5,
	'src/core/city/prefabWalk.test.ts': 5,
	'src/core/net/mp/carHop.test.ts': 5,
	'src/core/city/openPrefabs.test.ts': 5,
	'src/core/drive/parkLawn.test.ts': 5,
	'src/core/net/mp/footStomp.test.ts': 5,
	'src/core/place/place.test.ts': 5,
	'src/core/net/mp/rideStall.test.ts': 5,
	'src/render/city/slantRoof.test.ts': 5,
	'src/core/cassette/three.test.ts': 5,
	'src/render/city/soldierView.test.ts': 5,
	'src/core/city/bunkerDress.test.ts': 5,
	'src/core/foes/calloutTalk.test.ts': 5,
	'src/core/world/placement.test.ts': 5,
	'src/render/city/hangarFloorTexture.test.ts': 5,
	'src/core/net/mp/coopHunt.test.ts': 5,
	'src/core/collision/rams.test.ts': 5,
	'src/core/earth/saddleGun.test.ts': 4,
	'src/core/city/spacyDress.test.ts': 4,
	'src/core/net/shieldRefill.test.ts': 4,
	'src/core/gear/deckLanding.test.ts': 4,
	'src/render/city/lamps.test.ts': 4,
	'src/core/depot/console.test.ts': 4,
	'src/core/earth/armour.test.ts': 4,
	'src/render/city/enforcer.test.ts': 4,
	'src/core/city/layout.test.ts': 4,
	'src/core/drive/boardLawn.test.ts': 4,
	'src/core/drive/runOver.test.ts': 4,
	'src/core/drive/cutFuse.test.ts': 4,
	'src/core/continue/continue.test.ts': 4,
	'src/core/city/spacyHangars.test.ts': 4,
	'src/core/city/lifts.test.ts': 4,
	'src/core/guide/glassRounds.test.ts': 4,
	'tools/assets/bakedWalk.test.ts': 4,
	'src/core/city/signedFronts.test.ts': 4
};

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
