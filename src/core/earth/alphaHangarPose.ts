/**
 * `?shothangar=<state>` (#4362, capture and test only; `sim`): the pilot at the
 * hangar with the Alpha Fighter in it, with 40 scrap on them. `street`: out on the
 * street before it; `door`: in its doorway; `cloth`: at the jet, covered; `reveal`:
 * the cloth just coming off; `bare`, `mend1`, `mend2`, `ready`: uncovered, each
 * stage of the repair done; `short`: uncovered, with no scrap on them, the Cyclone
 * parked beside them and a canister for it on their belt (#4437); `lying`: at the jet,
 * covered, the Cyclone beside them and a repair kit lying at their feet (#4468);  `beta`: before the bigger shape behind it.
 * With Protoculture brought home (#4368): `pile`, in the doorway, 14 canisters on the bench; `bench`, at it; `guns`, `missiles`,
 * `shields`: at that part of the repaired jet, enough there for its first level; `poor`: at its guns, too little; `half` and `full`:
 * at the jet with each part at its first level, and its big one; `fullflown`: that one, flown.
 * In the Alpha (#4473), the Cyclone left where it is: `apron`, out before the doorway on its wheels; `flown`, low over the
 * ruins on its way home, a landing offered; `over`, above the roofs looking across the town at the hangar; `high`, as
 * high as the climb goes; `far`, too far out, told to come back.
 * `apron` is the Dev section's Start with Alpha Fighter too (#4509, core/startAlpha): the one of these that is played.
 */
import { drop } from '../hand/hand';
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { multiply } from '../math';
import { levelAt, TAKEOFF } from '../spare/takeoff';
import { ALPHA_FLIGHT } from './alphaFlight';
import { ALPHA_HANGAR, HANGAR_BENCH } from './alphaHangar';
import { CELLS } from './cells';
import { spotFrom } from './garage';
import { doorBefore, HANGAR_RAID, hangarDoorAt } from './hangarRaid';
import { scoutAt, type Scout } from './scout';

const STATES = [
	'street',
	'door',
	'cloth',
	'reveal',
	'bare',
	'mend1',
	'mend2',
	'ready',
	'short',
	'lying',
	'beta',
	'pile',
	'bench',
	'guns',
	'missiles',
	'shields',
	'poor',
	'half',
	'full',
	'fullflown',
	'apron',
	'flown',
	'over',
	'high',
	'far',
	'raidwarn',
	'raidbreach',
	'raidthief'
] as const;
export type HangarState = (typeof STATES)[number];
export interface HangarStage {
	readonly kind: 'hangar';
	readonly state: HangarState;
}

export const isHangarState = (x: unknown): x is HangarState => STATES.some((s) => s === x);

export function pickShotHangar(search: string): HangarStage | null {
	const state = new URLSearchParams(search).get('shothangar');
	return isHangarState(state) ? { kind: 'hangar', state } : null;
}

/** How many stages are done in each, where the cloth is off; and how long ago it came off (ms). */
const DONE: Partial<Record<HangarState, number>> = {
	reveal: 0,
	bare: 0,
	mend1: 1,
	mend2: 2,
	ready: 3,
	short: 0,
	pile: 0,
	bench: 3,
	guns: 3,
	missiles: 3,
	shields: 3,
	poor: 3,
	half: 3,
	full: 3,
	raidwarn: 3,
	raidbreach: 3,
	raidthief: 3
};
/** How many canisters are on the bench in each, and how good all of the jet is. */
const STORED: Partial<Record<HangarState, number>> = {
	pile: 14,
	bench: 7,
	guns: 7,
	missiles: 7,
	shields: 7,
	poor: 2,
	half: 3,
	full: 40,
	raidwarn: 6,
	raidbreach: 5,
	raidthief: 5
};
const LEVEL: Partial<Record<HangarState, number>> = { half: 1, full: 2, fullflown: 2 };
const levelled = (state: HangarState) => {
	const n = LEVEL[state];
	return n ? { levels: { guns: n, missiles: n, shields: n } } : {};
};
const LONG_AGO = 60_000;

/** In the Alpha (#4473): how far out from the hangar, toward the middle of town, and how high (m), nose down by this (degrees), and how fast. */
const FLOWN: Partial<Record<HangarState, readonly [number, number, number, number]>> = {
	apron: [0, 0, 0, 0],
	flown: [230, 60, 4, 60],
	over: [430, 150, 14, 90],
	fullflown: [430, 150, 0, 90],
	high: [640, 560, 32, 120],
	far: [2950, 220, 2, 90]
};
function flownPose(run: Run, rules: RunRules, state: HangarState): Run {
	const [out, up, down, speed] = FLOWN[state]!;
	const { at, flight } = rules.alphaHangar!;
	const h = {
		...run.alphaHangar!,
		...levelled(state),
		stage: 3,
		paid: 0,
		uncoveredAt: run.clock - LONG_AGO,
		stageAt: run.clock - LONG_AGO
	};
	const before = spotFrom(at, 0, ALPHA_HANGAR.deep / 2 + ALPHA_FLIGHT.stands);
	// Off the Cyclone, if the run opened riding.
	const { drive: _d, ...walks } = run;
	void _d;
	const { run: aboard } = flight.boarded({ ...walks, alphaHangar: h }, rules, 1);
	const far = Math.hypot(before.x, before.z) || 1;
	const [tx, tz] = [-before.x / far, -before.z / far];
	const yaw = out ? Math.atan2(-tx, -tz) : at.yaw;
	const craft = {
		position: {
			x: before.x + tx * out,
			y: out ? up : TAKEOFF.rideHeight,
			z: before.z + tz * out
		},
		orientation: multiply(levelAt(yaw), levelDown((down * Math.PI) / 180)),
		speed: speed
	};
	const { home: _, ...jet } = aboard.alphaHangar!.jet!;
	void _;
	return {
		...aboard,
		clock: run.clock,
		craft,
		craftBefore: craft,
		// On its wheels too: its first step takes the throttle as it finds it, and opened past that it goes (#4509).
		wheels: null,
		...(out ? { gear: { down: false, extension: 0 } } : {}),
		alphaFlight: { phase: out ? 'fly' : 'wheels' },
		alphaHangar: {
			...aboard.alphaHangar!,
			jet: { ...jet, position: craft.position, orientation: craft.orientation }
		}
	};
}
/** A nose `by` radians down. */
const levelDown = (by: number) => ({ x: Math.sin(by / 2), y: 0, z: 0, w: Math.cos(by / 2) });

/** The Cyclone parked by the jet's nose, half a tank in it, and a canister on the pilot. */
function bikeBy(run: Run, rules: RunRules): Partial<Run> {
	const drive = rules.drive;
	const bike = drive?.cars.find((c) => drive.tuning.classes[c.cls].bike);
	const at = rules.alphaHangar?.at;
	if (!drive || !bike || !at || !run.tank || !run.cells) return {};
	const { x, z } = spotFrom(at, 1.3, ALPHA_HANGAR.alpha + 5.5);
	const { health } = drive.tuning.classes[bike.cls];
	const stood = { id: bike.id, x, y: 0, z, heading: at.yaw, health, dead: false };
	return {
		cars: [...(run.cars ?? []).filter((c) => c.id !== bike.id), stood],
		tank: { ...run.tank, level: run.tank.max / 2 },
		cells: { ...run.cells, belt: CELLS.cell, whole: CELLS.cell }
	};
}

/** A repair kit lying between the pilot and the jet's nose. */
function kitBy(run: Run, rules: RunRules): Partial<Run> {
	const at = rules.alphaHangar?.at;
	if (!at || !run.hand) return {};
	const { x, z } = spotFrom(at, -0.3, ALPHA_HANGAR.alpha + 5.6);
	return { hand: drop(run.hand, { kind: 'kit', heldMs: 0 }, { x, y: 0, z }, 0) };
}

export function hangarPose(run: Run, rules: RunRules, { state }: HangarStage): Run {
	const kit = rules.alphaHangar;
	if (!kit || !run.alphaHangar) return run;
	const { deep, alpha, beta } = ALPHA_HANGAR;
	if (state in FLOWN) return flownPose(run, rules, state);
	const stage = DONE[state];
	const { clock } = run;
	const ago = state === 'reveal' ? clock : clock - LONG_AGO;
	const raid =
		state === 'raidwarn'
			? {
					raid: {
						wave: 1,
						phase: 'warn' as const,
						startedAt: clock - 8000,
						breachAt: clock + 22_000,
						stolen: 0,
						banked: 0
					},
					raidedWave: 1
				}
			: state === 'raidbreach' || state === 'raidthief'
				? {
						raid: {
							wave: 1,
							phase: 'breach' as const,
							startedAt: clock - 34_000,
							breachAt: clock - 4000,
							stolen: 1,
							banked: 0
						},
						raidedWave: 1,
						doorSmashedAt: clock - 4000
					}
				: {};
	const alphaHangar =
		stage === undefined
			? run.alphaHangar
			: {
					stage,
					paid: 0,
					uncoveredAt: ago,
					...(stage ? { stageAt: ago } : {}),
					...(STORED[state] ? { pile: STORED[state] * CELLS.cell } : {}),
					...levelled(state),
					...raid
				};
	const raidScouts = (): Scout[] => {
		if (!rules.scouts) return [];
		const world = rules.scouts.world;
		const door = hangarDoorAt(kit.at);
		if (state === 'raidwarn') {
			return [-2.4, 0, 2.4].map((side, k): Scout => {
				const p = doorBefore(kit.at, 3.6 + (k === 1 ? 0 : 0.8), side);
				const h = Math.atan2(door.x - p.x, door.z - p.z);
				return {
					...scoutAt(world, p, h, 900 + k),
					guest: true,
					claw: k === 1 ? { phase: 'raise', ms: 320 } : null,
					thief: { phase: 'approach' }
				};
			});
		}
		if (state === 'raidbreach' || state === 'raidthief') {
			const p = doorBefore(
				kit.at,
				state === 'raidthief' ? 11 : 6.5,
				state === 'raidthief' ? -1.5 : 0.6
			);
			const h = kit.at.yaw + (state === 'raidthief' ? 0.45 : 0.15);
			return [
				{
					...scoutAt(world, p, h, 901),
					guest: true,
					speed: HANGAR_RAID.fleeSpeed,
					thief: { phase: 'flee', carries: true }
				}
			];
		}
		return [];
	};
	const posed: Run = {
		...run,
		alphaHangar,
		...(state === 'raidwarn' || state === 'raidbreach' || state === 'raidthief'
			? { scouts: raidScouts() }
			: {}),
		...(run.scrap ? { scrap: { ...run.scrap, have: state === 'short' ? 0 : 40 } } : {}),
		...(state === 'short' || state === 'lying' ? bikeBy(run, rules) : {}),
		...(state === 'lying' ? kitBy(run, rules) : {})
	};
	const spot =
		state === 'street' || state === 'raidwarn' || state === 'raidbreach'
			? { right: 0, out: deep / 2 + 18 }
			: state === 'raidthief'
				? { right: 4.5, out: deep / 2 + 19 }
				: state === 'door' || state === 'pile'
					? { right: 0, out: deep / 2 + 1 }
					: state === 'beta'
						? { right: 5.9, out: beta }
						: state === 'bench'
							? { right: -6.35, out: HANGAR_BENCH.out[1] + 0.7 }
							: state === 'missiles' || state === 'shields'
								? { right: 3.2, out: alpha + (state === 'shields' ? 1.8 : 0.2) }
								: { right: 0, out: alpha + 5.13 + 0.9 };
	const { x, z } = spotFrom(kit.at, spot.right, spot.out);
	const side = state === 'beta' || state === 'missiles' || state === 'shields';
	const yaw =
		state === 'raidthief'
			? Math.atan2(doorBefore(kit.at, 12, 0.4).x - x, doorBefore(kit.at, 12, 0.4).z - z)
			: kit.at.yaw + (side ? -Math.PI / 2 : Math.PI);
	return placePilot(posed, rules, { x, y: 0, z }, yaw);
}
