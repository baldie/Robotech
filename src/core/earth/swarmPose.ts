/**
 * `?shotswarm=<scene>:<n>` (#3511, capture and test only; `sim`): one start to play each
 * setting of the Invid swarm (./swarmOption) from. The pilot is on foot, and `n` Scouts
 * (5 unless said) stand where they always do, facing them.
 *
 * | Scene | What is there |
 * |---|---|
 * | `gap` | An opening between two houses that one Scout fits through, the pilot at one end and the Scouts beyond the other |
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

export const SWARM_SCENES = ['gap', 'lure', 'soldier'] as const;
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
	const { pilot, soldier, scouts: spots } = SCENES[scene];
	const facing = ({ x, z }: Spot) => Math.atan2(pilot.x - x, pilot.z - z);
	const scouts = spots.slice(0, count).map(([x, z], k) => {
		const at = { x, z };
		return scoutAt(kit.world, at, facing(at), k + 1);
	});
	const chief =
		soldier && kit.soldiers ? [soldierAt(kit.world, soldier, facing(soldier), count + 1)] : [];
	return {
		...placePilot(run, rules, { x: pilot.x, y: 0, z: pilot.z }, pilot.yaw),
		scouts: [...scouts, ...chief],
		...(run.cells && scene === 'lure' ? { cells: { ...run.cells, belt: BELT, whole: BELT } } : {})
	};
}
