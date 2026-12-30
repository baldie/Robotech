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
import type { Spot } from './openGround';
import { BELT } from './pickups';
import { scoutAt } from './scout';
import { soldierAt } from './soldier';

export const SWARM_SCENES = ['gap', 'escape', 'lure', 'soldier'] as const;
export type SwarmScene = (typeof SWARM_SCENES)[number];

export interface SwarmStage {
	readonly kind: 'swarm';
	readonly scene: SwarmScene;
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
		pilot: { x: -32.93, z: 55.01, yaw: WEST },
		scouts: [
			...([-56.9, -60.9, -64.9, -68.9] as const).flatMap((x) =>
				([55, 51, 47] as const).map((z) => [x, z] as const)
			),
			[-60.9, 59],
			[-64.9, 59],
			[-68.9, 59]
		]
	},
	escape: {
		pilot: { x: 171.6, z: 173.75, yaw: 0 },
		ride: true,
		scouts: [
			[107.6, 117.75],
			[115.6, 109.75],
			[227.6, 109.75],
			[235.6, 117.75],
			[155.6, 89.75],
			[187.6, 89.75],
			[119.6, 105.75],
			[223.6, 105.75],
			[239.6, 121.75],
			[95.6, 133.75],
			[131.6, 97.75],
			[211.6, 97.75],
			[247.6, 133.75],
			[91.6, 141.75],
			[139.6, 93.75]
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
		soldier: { x: -36, z: 0 },
		scouts: [
			...([
				[-44, 0],
				[-36, -8],
				[-36, 8],
				[-44, -4],
				[-44, 4],
				[-40, -8],
				[-40, 8],
				[-32, -8]
			] as const),
			...([
				[-32, 8],
				[-44, -8],
				[-44, 8],
				[-48, 0],
				[-36, -12],
				[-36, 12],
				[-48, -4]
			] as const)
		]
	}
};

const isScene = (x: unknown): x is SwarmScene => (SWARM_SCENES as readonly unknown[]).includes(x);
const isCount = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) > 0 && (n as number) <= SWARM_MOST;

export const isSwarmStage = (x: Record<string, unknown>): boolean =>
	isScene(x['scene']) && isCount(x['count']);

export function pickShotSwarm(search: string): SwarmStage | null {
	const said = new URLSearchParams(search).get('shotswarm')?.trim().toLowerCase();
	const [scene, many, ...rest] = said?.split(':') ?? [];
	const count = many === undefined ? USUAL : Number(many);
	return isScene(scene) && isCount(count) && !rest.length ? { kind: 'swarm', scene, count } : null;
}

/** `run` staged so; the same run where there are no Scouts. */
export function swarmPose(run: Run, rules: RunRules, { scene, count }: SwarmStage): Run {
	const kit = rules.scouts;
	if (!kit) return run;
	const { pilot, ride, soldier, scouts: spots } = SCENES[scene];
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
		...(run.cells && scene === 'lure' ? { cells: { ...run.cells, belt: BELT, whole: BELT } } : {})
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
