/**
 * `?shotcolony=<scene>[:<n>]` (#4070, capture and test only; `sim`): short playable starts for
 * comparing Earth's Directed C default against opt-in `?colony=reference` on the six colony cues
 * (`tools/invid/swarm/README.v2.md`).
 *
 * | Scene | What is there |
 * |---|---|
 * | `glass` | Concealed pilot aimed at a ground-floor window the Scouts stand looking about before; fire breaks the pane without revealing the shooter |
 * | `impact` | Concealed pilot aimed at a bare wall the Scouts stand looking about before; fire lands a near-impact strike (`hand:strike`) |
 * | `blast` | Wide main street; a mine ahead blows at 1.2 s in view of the Scouts, with a second mine in hand to plant |
 * | `trail` | On the Cyclone on dry sand, its tank dry, rolling north at speed; Scouts come in off the sand to the dust it leaves |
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
import { SCOUT, scoutAt, type Scout } from './scout';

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
	/** On the Cyclone, its tank dry, rolling the way it faces at so many m/s. */
	readonly rolls?: number;
	/** What the Scouts face at start; omitted means facing `EAST`. */
	readonly lookAt?: Spot;
	/** The Scouts stand there looking about them, and not off on their rounds, till `STANDS` is up or something comes. */
	readonly stand?: true;
	/** Armed mine set on the street, timed to blow `goesAt` ms after start, with a spare mine in hand. */
	readonly mine?: Spot & { readonly goesAt: number };
	readonly scouts: readonly (readonly [number, number])[];
}

const SCENES: Readonly<Record<ColonyOnlyScene, Scene>> = {
	// Town 5's window 0.0.1.148.22 at (-266, 1.85, -17). Nobody has a sight of the pilot, or feels the shot (BLASTER.ping).
	glass: {
		stand: true,
		pilot: { x: -241.3, z: 7.7, yaw: -2.3762, pitch: -0.0023 },
		lookAt: { x: -266, z: -17 },
		scouts: [
			[-262, -26],
			[-256, -22],
			[-261, -33],
			[-256, -28],
			[-264, -36],
			[-235, -33],
			[-264, -46],
			[-232, -37],
			[-260, -40],
			[-264, -30],
			[-265, -51],
			[-265, -56],
			[-258, -36],
			[-230, -33],
			[-265, -41]
		]
	},
	// Town 5's building 3, bare wall at (-249, 1.8, 14.9), the pilot down the far side of the block from them.
	impact: {
		stand: true,
		pilot: { x: -269.8, z: -37.1, yaw: 0.368, pitch: -0.0023 },
		lookAt: { x: -249, z: 14.9 },
		scouts: [
			[-255, 25],
			[-258, 9],
			[-259, 22],
			[-261, 14],
			[-253, 21],
			[-266, 8],
			[-260, -1],
			[-257, 16],
			[-254, 30],
			[-265, 23],
			[-262, 32],
			[-261, 27],
			[-266, 16],
			[-250, 32],
			[-257, 35]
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
	// Dry sand ring east of town. A running engine is felt for 260 m (FEEL.engine) and answered before any dust, so this one
	// has run dry and rolls. The Scouts come in off the sand past their sight of it (70 m), to where it has been.
	trail: {
		pilot: { x: SAND_X, z: 0, yaw: 0 },
		rolls: 45,
		lookAt: { x: SAND_X, z: 0 },
		scouts: [
			[SAND_X + 74, 2],
			[SAND_X + 78, 7],
			[SAND_X + 78, -3],
			[SAND_X + 82, 2],
			[SAND_X + 82, 11],
			[SAND_X + 82, -7],
			[SAND_X + 86, 6],
			[SAND_X + 86, -3],
			[SAND_X + 86, 15],
			[SAND_X + 90, 2],
			[SAND_X + 90, 11],
			[SAND_X + 90, -7],
			[SAND_X + 94, 6],
			[SAND_X + 94, -3],
			[SAND_X + 94, 15]
		]
	}
};

/** Ms they stand so: time to load, look round and aim. */
export const STANDS = 60_000;

/**
 * `s` stood looking about where it is for `STANDS`, as it does at the end of each of its rounds: with
 * no next one yet, and that long short of done here. It looks round either side of the way it faces
 * (`fled`, which is what it goes by with no place to look at), so that is never out of its eyes.
 */
function standing(s: Scout): Scout {
	const dwellMs = SCOUT.dwellMs.rounds - STANDS;
	const fled = { x: Math.sin(s.heading), z: Math.cos(s.heading) };
	return { ...s, mind: { ...s.mind, next: -1, dwellMs, fled } };
}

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
	const { pilot, rolls, lookAt, stand, mine, scouts: spots } = SCENES[scene];
	const headingOf = (at: Spot) => (lookAt ? Math.atan2(lookAt.x - at.x, lookAt.z - at.z) : EAST);
	const scouts = spots.slice(0, count).map(([x, z], k) => {
		const at = { x, z };
		const s = scoutAt(kit.world, at, headingOf(at), k + 1);
		return stand ? standing(s) : s;
	});
	const base = seat(run, rules, pilot, rolls !== undefined);
	const foot =
		pilot.pitch !== undefined && base.foot ? { ...base.foot, pitch: pilot.pitch } : base.foot;
	const drive = rolls !== undefined &&
		base.drive && {
			...base.drive,
			vx: Math.sin(pilot.yaw) * rolls,
			vz: Math.cos(pilot.yaw) * rolls
		};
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
		// A shot sends up the birds near it, and the Scouts would look at those.
		...(stand && base.birds ? { birds: [] } : {}),
		scouts,
		...(drive ? { drive, ...(base.tank ? { tank: { ...base.tank, level: 0 } } : {}) } : {}),
		...(mines ? { mines } : {})
	};
}
