// The white and red Veritechs standing still, for captures and the check sheet (#4281,
// ./modelPreviews). The fighter hangs a few metres up: it has no wheels.
import type { PreviewLoad } from './modelPreviews';
import { createVf1jModel, loadVf1j, type Vf1jShape } from './vf1jModel';

const UP = { fighter: 4.5, battloid: 0 } as const;

export default (shape: Vf1jShape, colour: string | null): PreviewLoad =>
	async (scene) => {
		const file = await loadVf1j(scene, shape);
		return {
			acts: { stand: 6 },
			poses: [['Standing', 'stand', 0]],
			ahead: 26,
			make() {
				const model = createVf1jModel(scene, file, shape, colour);
				model.shift(0, UP[shape], 0);
				return {
					root: model.root,
					meshes: model.meshes,
					pose: () => ({ ahead: 0, turned: 0 }),
					dispose: () => model.dispose()
				};
			},
			dispose: () => file.dispose()
		};
	};
