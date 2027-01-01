/**
 * `?shotswarm=<scene>:<n>` (#3511, capture and test only; `sim`): one start to play each
 * setting of the Invid swarm (./swarmOption) from. The pilot is on foot, and `n` Scouts
 * (5 unless said) stand where they always do, facing them.
 *
 * | Scene | What is there |
 * |---|---|
 * | `gap` | An opening between two houses that one Scout fits through, the pilot at one end and the Scouts beyond the other |
 * | `escape` | Behind a house on the running Cyclone; dismount to cut the engine and slip away behind the next block |
 * | `lure` | A long street, Scouts on both sides of it, and three canisters on the belt to throw |
 * | `soldier` | The main street, a Soldier down it with the Scouts round it. With `?bigger=waves`, or there is no Soldier |
 *
 * The places are the town of `?cityseed=5`'s: in another they are only somewhere to stand.
 */
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { BUNCH_MOST } from './bunchPose';
import { colonyOnlyPose, isColonyOnlyScene, isColonyScene, type ColonyScene } from './colonyPose';
import type { Spot } from './openGround';
import { BELT } from './pickups';
import { scoutAt } from './scout';
import { soldierAt } from './soldier';

export const SWARM_SCENES = ['gap', 'escape', 'lure', 'soldier'] as const;
export type SwarmScene = (typeof SWARM_SCENES)[number];

export interface SwarmStage {
	readonly kind: 'swarm';
	readonly scene: SwarmScene | ColonyScene;
	readonly count: number;
}

/** As many Scouts as leave room for the Soldier in the biggest wave there is. */
export const SWARM_MOST = BUNCH_MOST - 1;
const USUAL = 5;

const WEST = -Math.PI / 2;
interface Scene {
	readonly pilot: Spot & { readonly yaw: number };
	readonly ride?: true;
	readonly soldier?: Spot;
	/** x and z of each Scout, the first asked for first. */
	readonly scouts: readonly (readonly [number, number])[];
}
const SCENES: Readonly<Record<SwarmScene, Scene>> = {
	gap: {
		pilot: { x: 91.5, z: 39, yaw: WEST },
		scouts: [
			[68.5, 39],
			[68.5, 43],
			[68.5, 47],
			[68.5, 51],
			[64.5, 39],
			[64.5, 35],
			[64.5, 43],
			[68.5, 55],
			[64.5, 31],
			[64.5, 47],
			[60.5, 39],
			[60.5, 35],
			[60.5, 43],
			[64.5, 55],
			[60.5, 47]
		]
	},
	escape: {
		pilot: { x: 255, z: 225, yaw: 0 },
		ride: true,
		scouts: [
			[205, 155],
			[213, 155],
			[221, 155],
			[229, 155],
			[237, 155],
			[245, 155],
			[253, 155],
			[261, 155],
			[269, 155],
			[277, 155],
			[285, 155],
			[293, 155],
			[213, 147],
			[229, 147],
			[245, 147]
		]
	},
	lure: {
		pilot: { x: -108, z: -86, yaw: -WEST },
		scouts: [
			...([
				[-124, -122],
				[-124, -50],
				[-92, -122],
				[-92, -50],
				[-80, -114],
				[-108, -126],
				[-108, -46],
				[-84, -118]
			] as const),
			...([
				[-84, -54],
				[-76, -110],
				[-112, -126],
				[-112, -46],
				[-104, -126],
				[-104, -46],
				[-116, -126]
			] as const)
		]
	},
	soldier: {
		pilot: { x: 0, z: 0, yaw: WEST },
		soldier: { x: -24, z: 0 },
		scouts: [
			[-30, -2.4],
			[-30, 2.4],
			[-35, -2.4],
			[-35, 2.4],
			[-40, -2.4],
			[-40, 2.4],
			[-45, -2.4],
			[-45, 2.4],
			[-50, -2.4],
			[-50, 2.4],
			[-55, -2.4],
			[-55, 2.4],
			[-60, -2.4],
			[-60, 2.4],
			[-65, 0]
		]
	}
};

const isScene = (x: unknown): x is SwarmScene => (SWARM_SCENES as readonly unknown[]).includes(x);
const isCount = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) > 0 && (n as number) <= SWARM_MOST;

export const isSwarmStage = (x: Record<string, unknown>): boolean =>
	(isScene(x['scene']) || isColonyScene(x['scene'])) && isCount(x['count']);

export function pickShotSwarm(
	search: string
): { readonly kind: 'swarm'; readonly scene: SwarmScene; readonly count: number } | null {
	const said = new URLSearchParams(search).get('shotswarm')?.trim().toLowerCase();
	const [scene, many, ...rest] = said?.split(':') ?? [];
	const count = many === undefined ? USUAL : Number(many);
	return isScene(scene) && isCount(count) && !rest.length ? { kind: 'swarm', scene, count } : null;
}

/** `run` staged so; the same run where there are no Scouts. */
export function swarmPose(run: Run, rules: RunRules, { scene, count }: SwarmStage): Run {
	if (isColonyOnlyScene(scene)) return colonyOnlyPose(run, rules, scene, count, seated);
	const resolved: SwarmScene = scene === 'decoy' ? 'lure' : scene;
	const kit = rules.scouts;
	if (!kit) return run;
	const { pilot, ride, soldier, scouts: spots } = SCENES[resolved];
	const facing = ({ x, z }: Spot) => Math.atan2(pilot.x - x, pilot.z - z);
	const scouts = spots.slice(0, count).map(([x, z], k) => {
		const at = { x, z };
		return scoutAt(kit.world, at, facing(at), k + 1);
	});
	const chief =
		soldier && kit.soldiers ? [soldierAt(kit.world, soldier, facing(soldier), count + 1)] : [];
	const base = seated(run, rules, pilot, !!ride);
	return {
		...base,
		scouts: [...scouts, ...chief],
		...(run.cells && resolved === 'lure'
			? { cells: { ...run.cells, belt: BELT, whole: BELT } }
			: {})
	};
}

function seated(run: Run, rules: RunRules, pilot: Scene['pilot'], ride: boolean): Run {
	const placed = placePilot(run, rules, { x: pilot.x, y: 0, z: pilot.z }, pilot.yaw);
	if (!ride) return placed;
	const driveKit = rules.drive;
	const car = driveKit?.cars.find((c) => c.id === driveKit.standing?.[0]?.id);
	if (!driveKit || !car || !placed.foot || !rules.foot) return placed;
	const boarded = driveKit.code.boardCar({ car, runs: true }, placed.cars, driveKit.tuning);
	const drive = { ...boarded, x: pilot.x, y: 0, z: pilot.z, heading: pilot.yaw };
	const foot = driveKit.code.seatedPilot(
		{ ...placed.foot, yaw: pilot.yaw, facing: pilot.yaw },
		drive,
		driveKit.code.STILL,
		rules.foot.tuning
	);
	const tank = placed.tank && { ...placed.tank, level: placed.tank.max };
	return { ...placed, foot, footBefore: foot, drive, ...(tank ? { tank } : {}) };
}
