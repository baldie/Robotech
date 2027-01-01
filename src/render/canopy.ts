// The fighter's canopy refracts (#164). The VF-1's glass ('Window.008') uses
// KHR_materials_transmission, and for it the glTF loader sets up a
// TransmissionHelper: a 1024 px, 4x MSAA, half-float, mipmapped render target
// that redraws every opaque mesh in the scene each frame, Earth and SDF-1
// included, for the canopy to sample. That second pass was the "scene renders
// twice" of #164.
//
// The looks below trade what the glass could show for what the pass costs
// (`?canopy=`). Refraction through a canopy is soft, so a small target that
// refreshes every other frame keeps the whole scene behind the glass for about
// what the fighter-only pass costs. Most of the old cost was the target's fill
// (1024 px, 4x MSAA, a mip chain), not its draws. On the deck and in flight
// over the Earth, the three looks match today's frame within 3/255 (#165).
//
// The target is reached the public way, through the glass material, and
// re-tuned whenever the helper builds a new one (it does on a size change, or
// when a later load finds its target disposed).
import { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial';
import { RenderTargetTexture } from '@babylonjs/core/Materials/Textures/renderTargetTexture';
import type { AbstractMesh } from '@babylonjs/core/Meshes/abstractMesh';
import type { Scene } from '@babylonjs/core/scene';
import { craftStandIns, shadowOnly } from './casters';

export interface CanopyLook {
	readonly id: CanopyId;
	readonly name: string;
	/** Every opaque mesh behind the glass, or only the fighter's own. */
	readonly everything: boolean;
	/** Target size in pixels, its MSAA samples, and frames per refresh. */
	readonly size: number;
	readonly samples: number;
	readonly refreshRate: number;
}

export type CanopyId = 'scene' | 'soft' | 'fighter';

export const CANOPY_LOOKS: Readonly<Record<CanopyId, CanopyLook>> = {
	scene: {
		id: 'scene',
		name: "The loader's pass: whole scene, 1024 px, 4x MSAA, every frame",
		everything: true,
		size: 1024,
		samples: 4,
		refreshRate: 1
	},
	soft: {
		id: 'soft',
		name: 'Whole scene, 256 px, no MSAA, every other frame',
		everything: true,
		size: 256,
		samples: 1,
		refreshRate: 2
	},
	fighter: {
		id: 'fighter',
		name: 'The fighter only, 256 px, no MSAA, every other frame',
		everything: false,
		size: 256,
		samples: 1,
		refreshRate: 2
	}
};

export const DEFAULT_CANOPY: CanopyId = 'soft';
export const LOW_POWER_CANOPY: CanopyId = 'fighter';
/**
 * The city's (#1240). `soft` was tuned on the deck and over the Earth (#165),
 * where the whole scene is a few dozen draws. In the city it is the whole
 * city: every other frame drew it a second time (about 140 more draws and
 * 0.7 M more triangles at the street pose), the frames `perf:city` read as
 * double. Behind the glass the city is a few pixels of a 256 px target.
 * David kept fighter only (#1385). `?canopy=` stays a `view` debug pick of any look.
 */
export const CITY_CANOPY: CanopyId = 'fighter';

export function pickCanopy(search: string, lowPower: boolean, city = false): CanopyLook {
	const id = new URLSearchParams(search).get('canopy');
	if (id && id in CANOPY_LOOKS) return CANOPY_LOOKS[id as CanopyId];
	return CANOPY_LOOKS[lowPower ? LOW_POWER_CANOPY : city ? CITY_CANOPY : DEFAULT_CANOPY];
}

function refracts(mesh: AbstractMesh): boolean {
	const material = mesh.material;
	return material instanceof PBRMaterial && material.subSurface.isRefractionEnabled;
}

/**
 * Holds the canopy's background pass to `look`. `fighter` is the player's
 * craft, glass included. Checked before every frame, so it holds whenever the
 * helper sorts its meshes (a tick after the load) or rebuilds its target.
 * `warm` are the meshes that stand for the craft's hidden parts (#4325): `fighter` draws them
 * too while the loading card warms the scene (culling off), as this pass has shaders of its own.
 * Returns the way to stop, for a craft swapped out (#302).
 */
export function tuneCanopy(
	scene: Scene,
	fighter: readonly AbstractMesh[],
	look: CanopyLook,
	skip: readonly AbstractMesh[] = [],
	warm: () => readonly AbstractMesh[] = () => []
): () => void {
	const glass = fighter
		.filter(refracts)
		.map((mesh) => mesh.material as PBRMaterial)
		.filter((material, i, all) => all.indexOf(material) === i);
	if (glass.length === 0) return () => {};
	const parts = fighter.filter((mesh) => !refracts(mesh));
	// The fighter's own meshes, and the snapshot drawn for them while it holds a
	// pose (#795): the target minds the layer mask, so it sees what the camera does.
	let own = parts;
	let standIns: AbstractMesh[] = [];
	let warming = false;
	const observer = scene.onBeforeRenderObservable.add(() => {
		const now = craftStandIns(scene);
		if (
			warming ||
			scene.skipFrustumClipping ||
			now.size !== standIns.length ||
			standIns.some((mesh) => !now.has(mesh))
		) {
			warming = scene.skipFrustumClipping;
			standIns = [...now];
			own = [...parts, ...standIns, ...(warming ? warm() : [])];
		}
		for (const material of glass) {
			const target = material.subSurface.refractionTexture;
			if (!(target instanceof RenderTargetTexture)) continue;
			if (!look.everything && target.renderList !== own) target.renderList = own;
			// Meshes that only draw right through a stencil (the breach's city, #195):
			// the target has none, so they would cover the view. The helper adds every
			// new mesh to its list, so they are taken out each frame.
			const list = target.renderList;
			if (list && list !== own) {
				for (const mesh of skip) {
					const i = list.indexOf(mesh);
					if (i >= 0) list.splice(i, 1);
				}
				// Meshes only a shadow pass draws (#795): the background never had them.
				for (const mesh of shadowOnly(scene)) {
					const i = list.indexOf(mesh);
					if (i >= 0) list.splice(i, 1);
				}
			}
			if (target.getRenderSize() !== look.size) target.resize(look.size);
			if (target.samples !== look.samples) target.samples = look.samples;
			if (target.refreshRate !== look.refreshRate) target.refreshRate = look.refreshRate;
		}
	});
	return () => scene.onBeforeRenderObservable.remove(observer);
}
