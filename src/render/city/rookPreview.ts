// Rook in her Cyclone armour for "Model preview" and the check sheet (#3249, ./modelPreviews).
import { riderPreview } from './armouredRiderPreview';
import { ROOK } from './armouredRiderMoves';
import { loadGallant } from './blasterModel';
import type { PreviewLoad } from './modelPreviews';
import { createRookModel, loadRook } from './rookModel';

const load: PreviewLoad = async (scene) => {
	const [file, gun] = await Promise.all([loadRook(scene), loadGallant(scene)]);
	return riderPreview(
		ROOK,
		() => createRookModel(scene, file, gun),
		() => file.dispose()
	);
};
export default load;
