/**
 * `?shotcolony=<scene>[:<n>]` (#4070, capture and test only; `sim`): short playable starts for
 * comparing Earth's Directed C default against opt-in `?colony=reference` on the six colony cues
 * (`tools/invid/swarm/README.v2.md`).
 *
 * | Scene | What is there |
 * |---|---|
 * | `glass` | Concealed pilot aimed at a ground-floor window in view of the Scouts; fire breaks the pane without revealing the shooter |
 * | `impact` | Concealed pilot aimed at a solid wall beside the Scouts; fire lands a near-impact strike (`hand:strike`) |
 * | `blast` | Wide main street; a mine ahead blows at 1.2 s in view of the Scouts, with a second mine in hand to plant |
 * | `trail` | On the Cyclone on dry sand beside the Scouts; accelerate north and cut the engine (`E`) to leave a lingering dust trail |
 * | `soldier` | Reuses `swarmPose`'s Soldier loss street (`?bigger=waves`): four blaster shots fell the Soldier |
 * | `decoy` | Reuses `swarmPose`'s `lure` street: three Protoculture canisters on the belt to throw |
 *
 * The places are the town of `?cityseed=5`'s: in another they are only somewhere to stand.
 */
import type { Run, RunRules } from '../run';
import { BUNCH_MOST } from './bunchPose';
import { RINGS } from './land';
import { MINE } from './mines';
import type { Spot } from './openGround';
import { scoutAt } from './scout';

/** Short colony comparison play scenes (#4070). `soldier` and `decoy` alias `swarmPose`'s `soldier` and `lure`. */
export const COLONY_SCENES = ['glass', 'impact', 'blast', 'trail', 'soldier', 'decoy'] as const;
export type ColonyScene = (typeof COLONY_SCENES)[number];
/** The four colony-specific scenes not already in `SWARM_SCENES`. */
export type ColonyOnlyScene = Exclude<ColonyScene, 'soldier' | 'decoy'>;

export interface ColonyStage {
	readonly kind: 'swarm';
	readonly scene: ColonyScene;
	readonly count: number;
}

const MOST = BUNCH_MOST - 1;
const USUAL = 5;
const EAST = Math.PI / 2;
/** Dry sand ring east of town, where `dustGround === 1` (./land). */
const SAND_X = RINGS.spine + RINGS.sand[1] + 20;

interface Scene {
	readonly pilot: Spot & { readonly yaw: number; readonly pitch?: number };
	readonly ride?: true;
	/** What the Scouts face at start; omitted means facing `EAST`. */
	readonly lookAt?: Spot;
	/** Armed mine set on the street, timed to blow `goesAt` ms after start, with a spare mine in hand. */
	readonly mine?: Spot & { readonly goesAt: number };
	readonly scouts: readonly (readonly [number, number])[];
}

const SCENES: Readonly<Record<ColonyOnlyScene, Scene>> = {
	// Town 5 window 0.0.1.148.22 at (-266, 1.85, -17); pilot > 32 m away behind a block (> BLASTER.ping = 30 m).
	glass: {
		pilot: { x: -241.3, z: 7.7, yaw: -2.3762, pitch: -0.0023 },
		lookAt: { x: -266, z: -17 },
		scouts: [
			[-256, -22],
			[-256, -27],
			[-256, -32],
			[-256, -47],
			[-251.5, -37],
			[-251.5, -42],
			[-251.5, -47],
			[-247, -27],
			[-233.5, -32],
			[-233.5, -37],
			[-229, -37],
			[-224.5, -37],
			[-220, -37],
			[-215.5, -42],
			[-229, -32]
		]
	},
	// Town 5 solid wall of building 3 at (248, 1.8, 9.8), clear of glass; pilot > 34 m away behind cover.
	impact: {
		pilot: { x: 213.1, z: -13.3, yaw: 0.9694, pitch: -0.0031 },
		lookAt: { x: 248, z: 9.8 },
		scouts: [
			[248, -4.7],
			[252.5, -4.7],
			[257, -4.7],
			[261.5, -4.7],
			[266, -4.7],
			[270.5, -4.7],
			[248, -9.2],
			[252.5, -9.2],
			[257, -9.2],
			[261.5, -9.2],
			[266, -9.2],
			[270.5, -9.2],
			[266, -0.2],
			[270.5, -0.2],
			[248, -13.7]
		]
	},
	// Wide main street: pilot 92 m west (> 70 m Scout sight) with a front-row view and a spare mine in hand.
	blast: {
		pilot: { x: -240, z: 0, yaw: EAST },
		mine: { x: -118, z: 0, goesAt: 1200 },
		scouts: [
			[-148, 0],
			[-144, -4.5],
			[-144, 4.5],
			[-140, -4.5],
			[-140, 4.5],
			[-152, -4.5],
			[-152, 4.5],
			[-148, -9],
			[-148, 9],
			[-136, 0],
			[-136, -4.5],
			[-136, 4.5],
			[-132, -4.5],
			[-132, 4.5],
			[-132, 0]
		]
	},
	// Dry sand ring east of town: Cyclone faces north, Scouts face east across the dust strip.
	trail: {
		pilot: { x: SAND_X, z: 0, yaw: 0 },
		ride: true,
		scouts: [
			[SAND_X - 38, 45],
			[SAND_X - 42, 50],
			[SAND_X - 42, 40],
			[SAND_X - 46, 45],
			[SAND_X - 46, 55],
			[SAND_X - 46, 35],
			[SAND_X - 50, 50],
			[SAND_X - 50, 40],
			[SAND_X - 54, 45],
			[SAND_X - 54, 55],
			[SAND_X - 54, 35],
			[SAND_X - 38, 55],
			[SAND_X - 38, 35],
			[SAND_X - 50, 60],
			[SAND_X - 50, 30]
		]
	}
};

export const isColonyScene = (x: unknown): x is ColonyScene =>
	(COLONY_SCENES as readonly unknown[]).includes(x);
export const isColonyOnlyScene = (x: unknown): x is ColonyOnlyScene =>
	typeof x === 'string' && Object.hasOwn(SCENES, x);
const isCount = (n: unknown): n is number =>
	Number.isInteger(n) && (n as number) > 0 && (n as number) <= MOST;

/** `?shotcolony=<scene>[:<n>]` (#4070, capture and test only; `sim`). */
export function pickShotColony(search: string): ColonyStage | null {
	const said = new URLSearchParams(search).get('shotcolony')?.trim().toLowerCase();
	const [scene, many, ...rest] = said?.split(':') ?? [];
	const count = many === undefined ? USUAL : Number(many);
	return isColonyScene(scene) && isCount(count) && !rest.length
		? { kind: 'swarm', scene, count }
		: null;
}

/** `run` staged for one of the four colony-only scenes; the same run where there are no Scouts. */
export function colonyOnlyPose(
	run: Run,
	rules: RunRules,
	scene: ColonyOnlyScene,
	count: number,
	seat: (run: Run, rules: RunRules, pilot: Spot & { readonly yaw: number }, ride: boolean) => Run
): Run {
	const kit = rules.scouts;
	if (!kit) return run;
	const { pilot, ride, lookAt, mine, scouts: spots } = SCENES[scene];
	const headingOf = (at: Spot) => (lookAt ? Math.atan2(lookAt.x - at.x, lookAt.z - at.z) : EAST);
	const scouts = spots.slice(0, count).map(([x, z], k) => {
		const at = { x, z };
		return scoutAt(kit.world, at, headingOf(at), k + 1);
	});
	const base = seat(run, rules, pilot, !!ride);
	const foot =
		pilot.pitch !== undefined && base.foot ? { ...base.foot, pitch: pilot.pitch } : base.foot;
	const mines =
		mine && base.mines
			? {
					...base.mines,
					held: true,
					set: [
						...base.mines.set,
						{
							id: base.mines.next,
							at: { x: mine.x, y: 0, z: mine.z },
							yaw: 0,
							setAt: base.clock - MINE.armMs,
							goesAt: base.clock + mine.goesAt
						}
					],
					next: base.mines.next + 1
				}
			: base.mines;
	return {
		...base,
		...(foot ? { foot, footBefore: foot } : {}),
		scouts,
		...(mines ? { mines } : {})
	};
}
