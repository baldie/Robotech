// The Invid Shock Trooper, or with no guns the plain Trooper, for "Model preview" and
// the check sheet (#3246, ./modelPreviews). The Shock Trooper's firing move lets
// go real discs (#3296, ./discShow).
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { DISCS } from '../../core/earth/invidDiscs';
import { barrelsOf } from './barrels';
import { createDiscShow, type ShownGun } from './discShow';
import type { PreviewLoad } from './modelPreviews';
import { createTrooperLegs } from './shockTrooperLegs';
import { createTrooperModel, loadShockTrooper, type TrooperModel } from './shockTrooperModel';
import { ACTS, actsOf, poseAt, strike, TROOPER_ACTS, type TrooperAct } from './shockTrooperMoves';

const POSES: readonly (readonly [string, TrooperAct, number])[] = [
	['Stands, looking about', 'stand', 0.25],
	['Notices', 'notice', 0.5],
	['Walks', 'walk', 0.45],
	['Turns', 'turn', 0.5],
	['Runs', 'run', 0.45],
	['Claw up: the warning', 'claw', 0.42],
	['Claw down', 'claw', 0.64],
	['Guns level', 'fire', 0.45],
	['Fires', 'fire', 0.53],
	['Hit', 'hit', 0.1],
	['Badly hurt', 'hurt', 0.6],
	['Going down', 'down', 0.75],
	['Wrecked', 'wreck', 0.5]
];

/** How far into its firing move the first pair goes, of the whole: as the move's first kick does. */
export const FIRST_PAIR = 0.52;
/** Ms into that move that its gun is pulled: the ball is whole just as it kicks. */
const PULLED = FIRST_PAIR * ACTS.fire * 1000 - DISCS.warnMs;
/** What it fires at, from where it stands: the chest of someone at the start (m). */
const AT = new Vector3(0, 1.2, 16);

/** Ms since the firing move began, `k` through `act`: the moves after it go on from it, below 0 those before. */
function sinceFiring(act: TrooperAct, k: number): number {
	const from = TROOPER_ACTS.indexOf('fire');
	const now = TROOPER_ACTS.indexOf(act);
	if (now < from) return -1e9;
	const over = TROOPER_ACTS.slice(from, now).reduce((sum, a) => sum + ACTS[a], 0);
	return (over + k * ACTS[act]) * 1000;
}

/** Its two guns for the show: posed as they were for any moment, and put back. */
export function gunOf(
	model: TrooperModel,
	now: () => { readonly act: TrooperAct; readonly k: number },
	pose: (act: TrooperAct, k: number) => void
): ShownGun {
	const barrels = barrelsOf(model, 'muzzles', ['Gun.L', 'Gun.R']);
	return {
		now: () => sinceFiring(now().act, now().k) - PULLED,
		barrels,
		barrelsAt(ms) {
			pose('fire', Math.min(1, (ms + PULLED) / (ACTS.fire * 1000)));
			const were = barrels();
			pose(now().act, now().k);
			return were;
		},
		target: () => Vector3.TransformCoordinates(AT, model.root.computeWorldMatrix(true))
	};
}

export default (guns: boolean): PreviewLoad =>
	async (scene) => {
		const file = await loadShockTrooper(scene);
		const acts = actsOf(guns);
		// Its shots, built before it is seen, so the first of them builds no shader.
		const show = guns ? createDiscShow(scene) : null;
		await show?.view.ready;
		return {
			acts: Object.fromEntries(acts.map((act) => [act, ACTS[act]])),
			poses: POSES.filter(([, act]) => acts.includes(act)),
			make() {
				const model = createTrooperModel(scene, file, guns);
				const legs = createTrooperLegs(model);
				const now: { act: TrooperAct; k: number } = { act: 'stand', k: 0 };
				const hold = (act: TrooperAct, k: number) => {
					const pose = poseAt(act, k);
					strike(model, pose, legs);
					return pose;
				};
				const disarm = show?.add(gunOf(model, () => now, hold));
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						now.act = act as TrooperAct;
						now.k = k;
						return hold(now.act, k);
					},
					dispose() {
						disarm?.();
						model.dispose();
					}
				};
			},
			dispose() {
				show?.dispose();
				file.dispose();
			}
		};
	};
