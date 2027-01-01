/**
 * `?shothangar=<state>` (#4362, capture and test only; `sim`): the pilot at the
 * hangar with the Alpha Fighter in it, with 40 scrap on them. `street`: out on the
 * street before it; `door`: in its doorway; `cloth`: at the jet, covered; `reveal`:
 * the cloth just coming off; `bare`, `mend1`, `mend2`, `ready`: uncovered, each
 * stage of the repair done; `short`: uncovered, with no scrap on them, the Cyclone
 * parked beside them and a canister for it on their belt (#4437); `lying`: at the jet,
 * covered, the Cyclone beside them and a repair kit lying at their feet (#4468); `beta`: before the bigger shape behind it.
 */
import { drop } from '../hand/hand';
import { placePilot } from '../onfoot/placePilot';
import type { Run, RunRules } from '../run';
import { ALPHA_HANGAR } from './alphaHangar';
import { CELLS } from './cells';
import { spotFrom } from './garage';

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
	'beta'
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
	short: 0
};
const LONG_AGO = 60_000;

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
	const stage = DONE[state];
	const { clock } = run;
	const ago = state === 'reveal' ? clock : clock - LONG_AGO;
	const alphaHangar =
		stage === undefined
			? run.alphaHangar
			: { stage, paid: 0, uncoveredAt: ago, ...(stage ? { stageAt: ago } : {}) };
	const posed: Run = {
		...run,
		alphaHangar,
		...(run.scrap ? { scrap: { ...run.scrap, have: state === 'short' ? 0 : 40 } } : {}),
		...(state === 'short' || state === 'lying' ? bikeBy(run, rules) : {}),
		...(state === 'lying' ? kitBy(run, rules) : {})
	};
	const spot =
		state === 'street'
			? { right: 0, out: deep / 2 + 16 }
			: state === 'door'
				? { right: 0, out: deep / 2 + 1 }
				: state === 'beta'
					? { right: 5.9, out: beta }
					: { right: 0, out: alpha + 5.13 + 0.9 };
	const { x, z } = spotFrom(kit.at, spot.right, spot.out);
	const yaw = kit.at.yaw + (state === 'beta' ? -Math.PI / 2 : Math.PI);
	return placePilot(posed, rules, { x, y: 0, z }, yaw);
}
