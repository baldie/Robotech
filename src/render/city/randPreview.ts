// The pale Cyclone armour for "Model preview" and the check sheet (#3250, #3392, #3408, ./modelPreviews):
// shown as armour, never as Rand (Decision 0023).
import { riderPreview } from './armouredRiderPreview';
import { RAND } from './armouredRiderMoves';
import type { PreviewLoad } from './modelPreviews';
import { createRandModel, loadRand } from './randModel';

const load: PreviewLoad = async (scene) => {
	const file = await loadRand(scene);
	return riderPreview(
		RAND,
		() => createRandModel(scene, file),
		() => file.dispose()
	);
};
export default load;
