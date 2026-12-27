// What fxBudget.test.ts and fxBudget.sweep.test.ts share (#2713).
import { seeded } from '../breach/random';
import { createCarFires } from '../smoke/carFire';
import { COLUMN_CAP, FIRE_CAP } from '../smoke/column';
import { SMOKE_RANGE } from './evacuation';
import { type FxPool } from './fxBudget';
import { TreeFires } from './treeFire';
import { ruinCede, ruinSmokeCapacity } from '../smoke/ruinSmoke';
import { HOLE_CAP, HOLE_CAP_LOW_POWER } from '../gun/holes';
import { lootBeamTriangles } from '../onfoot/loot';
import { WRECK_SCORCH_CAP, WRECK_SCORCH_CAP_LOW_POWER } from '../combat/wreckScorch';
import { CRACK_CAP, CRACK_CAP_LOW_POWER } from '../guardian/hopCracks';
import { ceilingDustCapacity } from '../onfoot/ceilingDust';
import { createCarExhaust } from '../smoke/carExhaust';
import { createCarSmoke } from '../smoke/carSmoke';
import { stageSmokeCapacity } from '../smoke/stageSmoke';
import { insideSmokeCapacity } from '../smoke/insideSmoke';
import { sootStreakCap } from './sootStreaks';
import { airRushStreaks } from '../waves/airRush';
import { DISC_POOL } from '../earth/invidDiscs';
import { dustTrailPuffs } from '../smoke/dustTrails';

/** Each pool as it is built in play, its most triangles at once: two a puff. */
export const built: Record<FxPool, (lowPower: boolean) => number> = {
	evacuationSmoke: (lowPower) => {
		// The most columns an evacuation lays, every one at its cap.
		const tier = lowPower ? 'lowPower' : 'desktop';
		return 2 * SMOKE_RANGE[tier][1] * (COLUMN_CAP[tier] + FIRE_CAP[tier]);
	},
	carFires: (lowPower) => 2 * createCarFires({ lowPower, rnd: seeded(1) }).capacity,
	treeFires: (lowPower) => 2 * new TreeFires(lowPower, seeded(1)).capacity,
	bulletHoles: (lowPower) => 2 * (lowPower ? HOLE_CAP_LOW_POWER : HOLE_CAP),
	// What the slice holds of the ruins' pool: the rest is ceded broken glass (#454).
	buildingRuins: (lowPower) => 2 * (ruinSmokeCapacity(lowPower) - ruinCede(lowPower)),
	lootBeams: () => lootBeamTriangles(),
	wreckScorch: (lowPower) => 2 * (lowPower ? WRECK_SCORCH_CAP_LOW_POWER : WRECK_SCORCH_CAP),
	hopCracks: (lowPower) => 2 * (lowPower ? CRACK_CAP_LOW_POWER : CRACK_CAP),
	ceilingDust: (lowPower) => 2 * ceilingDustCapacity(lowPower),
	buildingStages: (lowPower) => 2 * stageSmokeCapacity(lowPower),
	insideSmoke: (lowPower) => 2 * insideSmokeCapacity(lowPower),
	sootStreaks: (lowPower) => 2 * sootStreakCap(lowPower),
	airRush: (lowPower) => 2 * airRushStreaks(lowPower),
	dustTrails: (lowPower) => 2 * dustTrailPuffs(lowPower),
	invidDiscs: (lowPower) => 2 * (lowPower ? DISC_POOL.lowPower : DISC_POOL.desktop),
	carExhaust: (lowPower) => 2 * createCarExhaust({ lowPower, rnd: seeded(1) }).capacity,
	carSmoke: (lowPower) => 2 * createCarSmoke({ lowPower, rnd: seeded(1) }).capacity
};
