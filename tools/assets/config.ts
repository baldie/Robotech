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
	/** WebP needs no runtime decoder. KTX2 is cut; see CutList.md. */
	textureCompress: 'webp' | 'none';
}

export interface ModelConfig {
	id: string;
	/** Path to the source glTF, relative to the repo root. */
	source: string;
	/**
	 * The model's largest real-world dimension in metres, which scale
	 * normalisation fits the model's longest axis to. The name says "length" but
	 * the axis differs by model: the SDF-1 (1210) and the VF-1 (14.23) are nose
	 * to tail, the Female Power Armor (16.75) is standing height. In each case
	 * the cited figure is the largest dimension. Sources and confidence are in
	 * Canon.md, Mecha -> Dimensions. The meltrandi figure is the least certain of
	 * the four: 17.1 m and 18.8 m are also cited, and no Robotech-specific source
	 * could be reached.
	 */
	realWorldLength: number;
	variants: Partial<Record<VariantName, VariantConfig>>;
}

// Starting values; Task 7 replaces them with David's answers.
export const MODELS: ModelConfig[] = [
	{
		id: 'vermillion',
		source: 'assets/source/vermillion/scene.gltf',
		realWorldLength: 14.23,
		variants: {
			slice: {
				// 90_000 was tried and is unreachable: sweeping the simplifier's error
				// from 0.01 to 100 only moved 152,814 -> 149,809, and the floor (target
				// 1,000) is 132,574. Hard-edged geometry with split normals leaves
				// 1.50 verts/triangle after welding. 150_000 sits above that floor and
				// just above the ~147k produced today, so the +/-10% check is a real
				// guard. Whether to push lower is a quality call for David (Task 7).
				targetTriangles: 150_000,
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
		realWorldLength: 1210,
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
		realWorldLength: 16.75,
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
		realWorldLength: 14.23,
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
