/**
 * The other players' Veritech (#3010), fetched as a join starts and drawn once
 * behind its card. It used to be fetched after the wait for the city, so it
 * landed with the player already flying, and the first other player drawn
 * compiled its twenty shaders in the air: the game froze, for seconds on a
 * desktop. One copy, dressed exactly as another player's is, stands in the
 * scene for the card's warm frames (render/biomeReady), then is put out of
 * sight. It is kept, never disposed: a shader goes with the last mesh using it.
 */
import { LoadAssetContainerAsync } from '@babylonjs/core/Loading/sceneLoader';
import type { AssetContainer } from '@babylonjs/core/assetContainer';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import '../gltf';
import { CRAFTS, PLAYER_CRAFT } from '../../core/craft';
import { SEAT_COLOURS } from '../../core/net/mp/colour';
import { NEW_VERITECH_MODEL, transformVariant, variantRoot } from '../gameAssets';
import { pickNewVeritech } from '../newVeritech';
import { castingCopy, dressedCopy, type CraftCopy } from './remoteCraft';
import { veritechCopy } from './veritechCopy';

export interface RemoteCraftModel {
	/** The model every copy is made from; rejects if it will not load. */
	readonly container: Promise<AssetContainer>;
	/** Settles once a copy stands in the scene to be drawn, or the model failed. Never rejects. */
	readonly warmed: Promise<void>;
	/** The warm frames are over: the copy goes out of sight, and stays there. */
	rest(): void;
}

type Shade = (meshes: readonly AbstractMesh[]) => void;
type StandIn = (meshes: readonly AbstractMesh[], root: TransformNode) => () => void;

/** The low-power Veritech every other player is drawn as: the new one (#4282, #4342), or the old by this page's own link. */
export function fetchRemoteCraft(scene: Scene): Promise<AssetContainer> {
	const isNew = pickNewVeritech(globalThis.location?.search ?? '');
	const model = isNew ? NEW_VERITECH_MODEL : CRAFTS[PLAYER_CRAFT].model;
	return LoadAssetContainerAsync(variantRoot(model, transformVariant(true)) + 'scene.gltf', scene);
}

/** One more Veritech from `container`: it casts as the player's own does (#1645). */
export function remoteCraftCopy(
	scene: Scene,
	container: AssetContainer,
	shade?: Shade,
	standIn?: StandIn
): CraftCopy {
	const { alignment } = CRAFTS[PLAYER_CRAFT];
	return castingCopy(scene, veritechCopy(scene, container, alignment), shade, standIn);
}

/** Fetches the model at once, for a join: `shade` and `standIn` as startMpTabs takes them. */
export function loadRemoteCraft(scene: Scene, shade?: Shade, standIn?: StandIn): RemoteCraftModel {
	const container = fetchRemoteCraft(scene);
	let copy: CraftCopy | null = null;
	let resting = false;
	const warmed = container
		.then((loaded) => {
			copy = dressedCopy(
				() => remoteCraftCopy(scene, loaded, shade, standIn),
				SEAT_COLOURS[0]!.hex
			);
			if (resting) copy.root.setEnabled(false);
		})
		// Said to the player by whoever draws the seats (startMpTabs), who reads `container` too.
		.catch((error: unknown) => console.warn("The other players' craft did not warm", error));
	return {
		container,
		warmed,
		rest() {
			resting = true;
			copy?.root.setEnabled(false);
		}
	};
}
