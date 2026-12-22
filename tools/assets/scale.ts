import type { Document, Node, Scene } from '@gltf-transform/core';
import { getBounds } from '@gltf-transform/functions';

/** Names the node this module wraps a scene's roots in, so it is made once. */
const WRAPPER_NAME = 'AssetRoot';

function sceneOf(doc: Document): Scene {
	const scene = doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0];
	if (!scene) throw new Error('scale: document has no scene');
	return scene;
}

/**
 * One node that carries the whole scene's scale and offset. Scaling vertex data
 * instead would be wrong for a skinned model (its joints would stay put), and
 * transforming each root separately would leave every later stage to cope with
 * it. A single wrapper leaves vertex data untouched, so a 1210 m model and a
 * 14 m one lose no float precision to the 85:1 ratio between them.
 */
function rootWrapper(doc: Document, scene: Scene): Node {
	const roots = scene.listChildren();
	const existing = roots.find((n) => n.getName() === WRAPPER_NAME);
	if (existing) return existing;
	const wrapper = doc.createNode(WRAPPER_NAME);
	for (const root of roots) {
		scene.removeChild(root);
		wrapper.addChild(root);
	}
	scene.addChild(wrapper);
	return wrapper;
}

/** Length of the scene's largest world-space bounding-box dimension. */
export function measureLongestAxis(doc: Document): number {
	const { min, max } = getBounds(sceneOf(doc));
	return Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
}

/**
 * Scales the scene so its largest dimension is `realWorldLength` metres, and
 * returns the factor applied. Compounds with any scale already on the wrapper.
 */
export async function normaliseScale(doc: Document, realWorldLength: number): Promise<number> {
	const current = measureLongestAxis(doc);
	if (!(current > 0)) throw new Error('normaliseScale: model has no extent to scale');
	const factor = realWorldLength / current;
	const wrapper = rootWrapper(doc, sceneOf(doc));
	const [sx, sy, sz] = wrapper.getScale();
	const [tx, ty, tz] = wrapper.getTranslation();
	wrapper.setScale([sx * factor, sy * factor, sz * factor]);
	wrapper.setTranslation([tx * factor, ty * factor, tz * factor]);
	return factor;
}

/**
 * Moves the pivot so the model sits on the origin: 'centre' puts the bounding
 * box centre there, 'base' centres it horizontally and rests its lowest point
 * on y = 0. Run after `normaliseScale`; it only translates.
 */
export async function centrePivot(doc: Document, mode: 'centre' | 'base'): Promise<void> {
	const scene = sceneOf(doc);
	const { min, max } = getBounds(scene);
	const shift = [
		-(min[0] + max[0]) / 2,
		mode === 'base' ? -min[1] : -(min[1] + max[1]) / 2,
		-(min[2] + max[2]) / 2
	];
	const wrapper = rootWrapper(doc, scene);
	const [tx, ty, tz] = wrapper.getTranslation();
	wrapper.setTranslation([tx + shift[0]!, ty + shift[1]!, tz + shift[2]!]);
}
