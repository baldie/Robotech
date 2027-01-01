// The Alpha Fighter in all three forms and each of its three paints (#4361), for "Model
// preview" and the check sheet (./modelPreviews): up off its wheels, every change between
// its forms both ways, and how the Guardian and the Battloid move.
import type { PreviewLoad } from './modelPreviews';
import { createAlphaChange } from './alphaChange';
import type { AlphaPaint } from './alphaModel';
import { ACTS, alphaPose, type AlphaVeritechAct } from './alphaMoves';
import { createAlphaVeritechModel, loadAlphaVeritech } from './alphaVeritechModel';

export default (paint: AlphaPaint): PreviewLoad =>
	async (scene) => {
		const file = await loadAlphaVeritech(scene, paint);
		return {
			acts: ACTS,
			poses: [
				['Parked', 'parked', 0.5],
				['In flight', 'fly', 0.5],
				['To Guardian, 1/4', 'to-guardian', 0.32],
				['halfway', 'to-guardian', 0.5],
				['3/4', 'to-guardian', 0.68],
				['Guardian in the air', 'hover', 0.5],
				['Guardian', 'guardian-stand', 0],
				['To Battloid, 1/4', 'to-battloid', 0.32],
				['halfway', 'to-battloid', 0.5],
				['3/4', 'to-battloid', 0.68],
				['Battloid', 'battloid-stand', 0],
				['Guardian walks', 'guardian-walk', 0.43, 2],
				['leans into a turn', 'guardian-turn', 0.5, 5],
				['aims', 'guardian-aim', 0.35],
				['crouches', 'guardian-crouch', 0.5],
				['hops', 'guardian-hop', 0.45],
				['is hit', 'guardian-stagger', 0.18],
				['Battloid walks', 'battloid-walk', 0.43, 2.4],
				['leans into a turn', 'battloid-turn', 0.5, 6],
				['aims', 'battloid-aim', 0.35],
				['crouches', 'battloid-crouch', 0.5],
				['hops', 'battloid-hop', 0.45],
				['lands', 'battloid-hop', 0.78],
				['is hit', 'battloid-stagger', 0.18]
			],
			make() {
				const model = createAlphaVeritechModel(scene, file, paint);
				const hold = createAlphaChange(model);
				return {
					root: model.root,
					meshes: model.meshes,
					pose(act, k) {
						const pose = alphaPose(act as AlphaVeritechAct, k);
						hold(pose);
						model.glow('engines', pose.burn);
						return { ahead: pose.ahead, turned: pose.turned, up: pose.up };
					},
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
