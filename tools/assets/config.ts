export type VariantName = 'slice' | 'rig';

export type MapKind = 'baseColor' | 'normal' | 'metallicRoughness' | 'emissive' | 'occlusion';

export interface VariantConfig {
	/** Triangle budget for simplification; null leaves the mesh alone. */
	targetTriangles: number | null;
	maxTextureSize: number;
	keepMaps: MapKind[];
	/** Merge primitives that share a material. */
	join: boolean;
	/** Bake the skeleton's rest pose into the mesh and drop the skin. */
	bakePose: boolean;
	compress: 'draco' | 'meshopt' | 'none';
	/** WebP needs no runtime decoder; KTX2 (etc1s/uastc) is an opt-in rung. */
	textureCompress: 'etc1s' | 'uastc' | 'webp' | 'none';
}

export interface ModelConfig {
	id: string;
	/** Path to the source glTF, relative to the repo root. */
	source: string;
	/** Real-world length in metres, for scale normalisation. Null until Task 5. */
	realWorldLength: number | null;
	variants: Partial<Record<VariantName, VariantConfig>>;
}

// Starting values; Task 7 replaces them with David's answers.
export const MODELS: ModelConfig[] = [
	{
		id: 'vermillion',
		source: 'assets/source/vermillion/scene.gltf',
		realWorldLength: null,
		variants: {
			slice: {
				targetTriangles: 90_000,
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: true,
				bakePose: true,
				compress: 'draco',
				textureCompress: 'webp'
			},
			rig: {
				targetTriangles: null,
				maxTextureSize: 1024,
				keepMaps: ['baseColor', 'normal'],
				join: false,
				bakePose: false,
				compress: 'meshopt',
				textureCompress: 'webp'
			}
		}
	},
	{
		id: 'sdf1',
		source: 'assets/source/sdf1/scene.gltf',
		realWorldLength: null,
		variants: {
			slice: {
				targetTriangles: null,
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: false,
				bakePose: false,
				compress: 'none',
				textureCompress: 'webp'
			}
		}
	},
	{
		id: 'meltrandi',
		source: 'assets/source/meltrandi/scene.gltf',
		realWorldLength: null,
		variants: {
			slice: {
				targetTriangles: 40_000,
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: false,
				bakePose: false,
				compress: 'none',
				textureCompress: 'webp'
			}
		}
	},
	{
		id: 'veritech',
		source: 'assets/source/veritech/scene.gltf',
		realWorldLength: null,
		variants: {
			slice: {
				targetTriangles: null,
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: false,
				bakePose: false,
				compress: 'none',
				textureCompress: 'webp'
			}
		}
	}
];
