import { PIPE_TAIL, SLIM_PIPES } from '../../src/render/city/cyclonePipes';
import { BATTLOID_CLIP, BATTLOID_MARKS } from '../../src/render/transformMarks';
import type { BackPack, Repaint } from './backPack';
import type { Graft } from './graft';
import type { Pipes, Under } from './pipes';
import type { TransformClip } from './transform';

/**
 * `slice` is what the game loads; `rig` keeps the hero's skeleton for later
 * work; `lite` is a model's low-power form (#212), which a low-power device
 * loads instead of its slice, never as well. `guardian` (#218) is the hero's
 * slice with its Fighter-to-Guardian transformation kept; the game loads it
 * instead of the slice only in the city. `battloid` (#219) keeps the whole
 * transform. `guardian-lite` and `battloid-lite` (#258) are those two with
 * their flat colours folded into one material, which a low-power device loads
 * instead.
 */
export type VariantName =
	| 'slice'
	| 'rig'
	| 'lite'
	| 'guardian'
	| 'battloid'
	| 'guardian-lite'
	| 'battloid-lite'
	/** Loaded only by a player who picks it (#3246), so outside the first load's budget. */
	| 'picked'
	/** Loaded in the Earth biome alone (#3428): outside the first load's budget, inside Earth's own. */
	| 'earth';

export type MapKind = 'baseColor' | 'normal' | 'metallicRoughness' | 'emissive' | 'occlusion';

export interface VariantConfig {
	/** Triangle budget for simplification; null leaves the mesh alone. */
	targetTriangles: number | null;
	/**
	 * Ceiling the pipeline warns above. Distinct from the target: the simplifier
	 * overshoots a target by a margin that depends on the model, so a guard has to
	 * compare against a ceiling, not the request. Null skips the check.
	 */
	maxTriangles: number | null;
	/**
	 * Where the model's origin sits. 'centre' for anything that flies freely;
	 * 'base' rests it on y = 0, for a model standing on a surface; 'source'
	 * leaves it where the source has it, for models made to share one frame.
	 */
	pivot: 'centre' | 'base' | 'source';
	maxTextureSize: number;
	keepMaps: MapKind[];
	/**
	 * Materials, by name, to draw opaque whatever their alphaMode (#169): for
	 * alpha that is decoration rather than a cut-out. Only the named ones, so a
	 * real cut-out elsewhere in the model keeps its alpha; a name the model does
	 * not have fails the run. Omitted keeps every material as the source has it.
	 */
	opaque?: string[];
	/**
	 * Materials, by name, to alpha-test at the given cutoff instead of blending
	 * (#177): for alpha that is a real cut-out, such as a decal. A masked mesh
	 * writes depth, so it cannot draw its own far faces over its near ones the
	 * way a blended one can (#169). A name the model does not have fails the run.
	 */
	mask?: Record<string, number>;
	/**
	 * Materials, by name, whose metallic factor is set to the given value (#212):
	 * for a model that leaves it at glTF's default of 1 with no map under it, which
	 * draws a painted hull as a black mirror of empty space. A name the model does
	 * not have fails the run.
	 */
	metallic?: Record<string, number>;
	/**
	 * Fold materials that differ only in their base colour into one, the colour
	 * moving onto the vertices (#258, stages.ts mergeByVertexColour), so the join
	 * leaves fewer draws. `roughness` is how far apart two materials' roughness
	 * may be and still merge (0: exact matches only). Needs join. Omitted keeps
	 * every material.
	 */
	vertexColours?: { roughness: number };
	/** Merge primitives that share a material. */
	join: boolean;
	/** Bake the skeleton's rest pose into the mesh and drop the skin. */
	bakePose: boolean;
	/**
	 * Parts kept movable through the bake (#229): part name -> the source node
	 * (a bone) whose subtree it is. Each becomes a node of that name at the
	 * bone's position, its meshes baked in place under it, so the game can turn
	 * it. Needs bakePose. A bone the model does not have fails the run.
	 */
	articulate?: Record<string, string>;
	/**
	 * A transformation clip sampled from the source and kept on its own pivots
	 * (#218, tools/assets/transform.ts). Needs bakePose.
	 */
	transform?: TransformClip;
	/** What it carries on its back, put on a joint of its own (#3428, ./backPack). */
	backPack?: BackPack;
	/** The pipes on that, each on a joint of its own (#4276, ./pipes). */
	pipes?: Pipes;
	/** What hangs under one of its parts, put on a joint of its own (#4276). */
	under?: Under;
	/** Another model's parts on this one's pivots (#4282, ./graft). */
	graft?: Graft;
	/** One joint's faces painted over (#3428). */
	repaint?: Repaint;
	compress: 'draco' | 'meshopt' | 'none';
	/**
	 * Position quantization bits for `compress`; omitted means the library's 14.
	 * The error is a fraction of each part's own size, so a very large model, or
	 * one that may be scaled up later, wants more. Ignored when compress is none.
	 */
	positionBits?: number;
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
	/**
	 * The axis `realWorldLength` is expected to land on, measured on the asset as
	 * it ships. Canon gives a figure and names which dimension it is, but nothing
	 * guarantees the model was built with that dimension along the same axis — so
	 * this is pinned per model and checked, not inferred. Getting it wrong scales
	 * the whole model by the ratio between two of its dimensions: a VF-1 with
	 * fully extended wings has a 14.78 m wingspan against a 14.23 m length, so a
	 * model swap could be mis-scaled by 4% in silence. See `checkOutput`.
	 */
	longestAxis: 'x' | 'y' | 'z';
	variants: Partial<Record<VariantName, VariantConfig>>;
}

/**
 * The VF-1's landing gear and its doors (#229), named as src/core/gear/gear.ts
 * GEAR_PARTS. The source rig's bones; the source has no clip that moves them.
 * As authored the gear is down and the doors are shut.
 */
const VF1_GEAR: Record<string, string> = {
	'Gear.Nose': 'Bone.gearFRONT_202',
	'Gear.Main': 'Bone.gearRear_3',
	'GearDoor.NoseFront': 'Bone.gearDOOR.FRONT_184',
	'GearDoor.NoseL': 'Bone.gearDOOR.L_192',
	'GearDoor.NoseR': 'Bone.gearDOOR.R_194',
	'GearDoor.MainL': 'Bone.GearDOORrear.L_135',
	'GearDoor.MainR': 'Bone.GearDOORrear.R_13'
};

/** The VF-1's insignia decals and their alpha cutoff (#177); see the slice below. */
const DECAL_MASK: Record<string, number> = {
	'housing2.004_5': 0.5,
	'housing2.004_7': 0.5,
	'housing2.004_10': 0.5,
	'housing2.004_14': 0.5
};

/**
 * The Fighter-to-Guardian half of the source rig's transformation clip (#218).
 * `__ActionLegGERWALKgunner` runs 16.8 s: the gear stows by 3.6 s, the legs
 * swing down from 6.4 s, the arms bring the gun pod round into the right hand
 * by 10.4 s, it holds Guardian to 12.4 s, and Battloid follows. The window
 * stops in the hold. (GERWALK is the Macross word; Canon.md, Guardian.)
 */
const VF1_GUARDIAN: TransformClip = {
	clip: '__ActionLegGERWALKgunner',
	from: 6.3,
	to: 10.8,
	step: 0.1,
	lead: 0.4,
	name: 'Guardian',
	// The main gear doors hang off the lower legs.
	carry: ['GearDoor.MainL', 'GearDoor.MainR']
};

/**
 * The whole of the same clip, Fighter to Guardian to Battloid (#219): the
 * Guardian half above, the hold, then the machine standing up, done by 15.9 s.
 * One clip, so one set of pivots serves both transforms; the game reads where
 * Guardian ends and Battloid starts from `BATTLOID_MARKS` (output seconds,
 * render/transform.ts), and tools/assets/battloid-pose.test.ts checks them.
 */
const VF1_BATTLOID: TransformClip = {
	...VF1_GUARDIAN,
	to: VF1_GUARDIAN.from + BATTLOID_MARKS.battloid - VF1_GUARDIAN.lead,
	name: BATTLOID_CLIP
};

/** The Cyclone's two models (#3068) are baked alike: the skin and the clip are the point, so nothing is joined or posed. */
const CYCLONE_SETTINGS = (maxTriangles: number): VariantConfig => ({
	targetTriangles: null,
	maxTriangles,
	pivot: 'source',
	maxTextureSize: 2048,
	keepMaps: ['baseColor'],
	join: false,
	bakePose: false,
	compress: 'draco',
	textureCompress: 'webp'
});

/** What Rand's armour has on its back (#3428), by the colours rand_cyclone.py paints it. */
const RAND_PACK: BackPack = {
	from: 'chest',
	to: 'pack',
	machine: [
		[28, 31, 52],
		[187, 195, 228],
		[74, 78, 94],
		[215, 192, 169],
		[234, 238, 252],
		[217, 232, 239],
		[40, 42, 60],
		[22, 22, 28]
	],
	plates: [
		[110, 124, 184],
		[174, 197, 241],
		[179, 202, 222],
		[242, 226, 84],
		[174, 66, 49]
	],
	wheel: { at: [0.28, 1.69, -0.24], reach: 0.3, half: 0.12 }
};

/** The exhaust pipes on it (#4276): its light grey, told from the dark body between them. */
const RAND_PIPES: Pipes = {
	from: 'pack',
	paint: [
		[187, 195, 228],
		[234, 238, 252],
		[217, 232, 239]
	],
	others: [
		[28, 31, 52],
		[74, 78, 94],
		[40, 42, 60],
		[22, 22, 28]
	]
};

/**
 * His helmet in the colours of the Earth rider's (#3428), so the helmet locking on last does
 * not change its colour, and the visor dark: Scout's pick, not seen by David (Taste.md).
 */
const RAND_HELMET: Repaint = {
	joint: 'head',
	paints: [
		[
			[234, 238, 252],
			[208, 52, 48]
		],
		[
			[82, 113, 83],
			[30, 30, 34]
		]
	],
	keeps: [
		[40, 42, 60],
		[22, 22, 28]
	]
};

/**
 * The New Veritech (#4282): the two painted models of #4281 on today's pivots. What stays of
 * today's is what David asked for: its gear and doors, its cockpit, pilot and glass, and the
 * missiles under its wings. Its gun was too, until he sent SianavaIV's GU-11 for it (#4386).
 */
const NEW_VERITECH: Graft = {
	parts: [
		{ file: 'assets/source/vf1j-veritech/parts.glb', credit: 'license-parts.txt' },
		{ file: 'assets/source/gu11/gun.glb', credit: 'license-gun.txt' }
	],
	maxTextureSize: 2048,
	keep: [
		{ pivot: /^Gear/ },
		{
			pivot: /Bone\.Wing\./,
			only: [
				...['housing2.004_2', 'housing2.004_3', 'housing2.004_4', 'housing2.004_6'],
				...['housing2.004_7', 'housing2.004_8', 'Black_.002', 'Yellow.001', 'Red.004'],
				...['Gray', 'Rubber_Black', 'Skin.002']
			]
		},
		{
			pivot: /CockPit-Nose/,
			only: [
				...['Aircraft_BASE_Pilot', 'Pilot_COLOR.006', 'Black_.002', 'DarkGray.002'],
				...['Window.008', 'housing2.004_1', 'housing2.004_13']
			]
		}
	],
	// Smaller and further forward: the new canopy is.
	cockpit: {
		pivot: /CockPit-Nose/,
		part: 'nose',
		size: 0.87,
		from: [0, 0, -2.74],
		to: [0, -0.07, -3.14],
		gather: {
			material: 'GrayGears.003',
			into: 'DarkGray.002',
			min: [-0.6, 0, -3.6],
			max: [0.6, 1, -2.9]
		}
	},
	// Off the wing as the arm comes round to it (#4386). Then the fist closed round the grip, as a Guardian and as
	// a Battloid, and the body clear of the forearm.
	grip: {
		gun: /GUN_Bone/,
		hand: /Wrist_STATIC\.R_/,
		// A fifth bigger than the old gun, which looked undersized on this craft (#4479).
		size: 1.2,
		stow: [0, -0.05, 0.482],
		taken: [3.4, 3.9],
		dip: 0.55,
		rises: [6.6, 8.7],
		at: [0.098, 1.543, 0.753],
		caught: { at: [0.06, 1.551, 0.633], settles: [4.2, 4.6] }
	}
};

// David's picks: hero #42 (A), Queadluun-Rau #46 (B), SDF-1 #47 (C). Decisions/0008.
export const MODELS: ModelConfig[] = [
	{
		id: 'vermillion',
		source: 'assets/source/vermillion/scene.gltf',
		realWorldLength: 14.23,
		longestAxis: 'z',
		variants: {
			slice: {
				// On this model the simplifier overshoots its target by a margin that
				// shrinks as the target rises, so a higher target means a HEAVIER
				// model. Target -> reached: 1,000 -> 132,574 (the floor); 90,000 ->
				// 147,118; 110,000 -> 155,447; 150,000 -> 175,803; 175,000 -> 190,527.
				// The limiter is attribute seams inside hard-edged parts. 90,000 is
				// kept as the leanest setting that is not pathologically aggressive;
				// maxTriangles is the guard, since the target cannot be one.
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				// #177: the insignia decals (UN Spacy roundel, the Skull Squadron
				// emblems) come BLEND, and their alpha is a real cut-out: opaque, they
				// show square backgrounds. Masked at the glTF default of 0.5 they keep
				// their shapes and write depth; only their edges lose their soft pixel.
				// Window.008, the canopy, stays BLEND: it is transmissive by design.
				mask: DECAL_MASK,
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				compress: 'draco',
				textureCompress: 'webp'
			},
			// The slice, transformable (#218): every part the Guardian clip moves
			// is kept as a pivot, so it joins less and draws more. Loaded only
			// in the city, instead of the slice.
			guardian: {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_GUARDIAN,
				compress: 'draco',
				textureCompress: 'webp'
			},
			// The slice with the whole transform, Battloid too (#219): what the city
			// loads since Battloid became standard (David, 2026-12-09).
			battloid: {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_BATTLOID,
				compress: 'draco',
				textureCompress: 'webp'
			},
			// The low-power forms of the two above (#258): the same pivots and clip,
			// with every material that differs only in its colour (and in roughness
			// by 0.15 at most: 0.43 and 0.6 read as the 0.5 they join) folded into
			// one, the colour carried on the vertices. guardian 151 draws -> 83,
			// battloid 177 -> 95. A low-power device (devices/phone.ts) loads
			// battloid-lite instead.
			'guardian-lite': {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				vertexColours: { roughness: 0.15 },
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_GUARDIAN,
				compress: 'draco',
				textureCompress: 'webp'
			},
			'battloid-lite': {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				vertexColours: { roughness: 0.15 },
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_BATTLOID,
				compress: 'draco',
				textureCompress: 'webp'
			},
			rig: {
				targetTriangles: null,
				maxTriangles: null,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor', 'normal'],
				mask: DECAL_MASK,
				join: false,
				bakePose: false,
				compress: 'meshopt',
				textureCompress: 'webp'
			}
		}
	},
	// The hero again, in the parts of two other models (#4282): what everyone flies (#4342).
	// One model for space and the city alike. What it keeps of the old one is as sharp as the
	// old one has it; its own paint is twice that, and in the lite one the same.
	{
		id: 'new-veritech',
		source: 'assets/source/vermillion/scene.gltf',
		realWorldLength: 14.23,
		longestAxis: 'z',
		variants: {
			battloid: {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				graft: NEW_VERITECH,
				vertexColours: { roughness: 0.15 },
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_BATTLOID,
				compress: 'draco',
				textureCompress: 'webp'
			},
			'battloid-lite': {
				targetTriangles: 90_000,
				maxTriangles: 160_000,
				pivot: 'centre',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				mask: DECAL_MASK,
				graft: { ...NEW_VERITECH, maxTextureSize: 1024 },
				vertexColours: { roughness: 0.15 },
				join: true,
				bakePose: true,
				articulate: VF1_GEAR,
				transform: VF1_BATTLOID,
				compress: 'draco',
				textureCompress: 'webp'
			}
		}
	},
	{
		id: 'sdf1',
		source: 'assets/source/sdf1/scene.gltf',
		realWorldLength: 1210,
		longestAxis: 'y',
		variants: {
			slice: {
				targetTriangles: null,
				maxTriangles: null,
				pivot: 'centre',
				maxTextureSize: 1024,
				// Emissive (#144): 1007, 1008 and 1016 carry an emissive factor of 1,
				// and their maps are black but for the cyan bridge and sensor windows.
				// Without the maps the factor lights the whole part.
				keepMaps: ['baseColor', 'emissive'],
				// #169: 1016, the bridge tower, is BLEND for the glass strip in its
				// albedo's alpha. Blended, it writes no depth, its inner faces draw
				// over its outer walls and the tower reads as hollow. Opaque, the
				// glass is a lit window (the emissive map above).
				opaque: ['1016'],
				join: false,
				bakePose: false,
				// #17: geometry was 82% of this file uncompressed. Draco, not meshopt:
				// measured on this model, Draco geometry is 157,796 bytes against
				// meshopt's 266,945 (uncompressed: 841,192), and the hero slice already
				// makes the Draco decoder mandatory, while meshopt would add its own.
				// 16-bit positions cost 3,816 bytes over the default 14 and put the
				// largest part (~750 m) on a 1.1 cm grid instead of 4.6 cm - margin
				// for #79, which scales the ship 5x (#96) at runtime, not here: the
				// asset stays at canon size (src/core/sdf1.ts, Decisions/0014). In
				// the game the grid is about 5.5 cm.
				compress: 'draco',
				positionBits: 16,
				textureCompress: 'webp'
			}
		}
	},
	{
		id: 'meltrandi',
		source: 'assets/source/meltrandi/scene.gltf',
		realWorldLength: 16.75,
		longestAxis: 'y',
		variants: {
			slice: {
				targetTriangles: 40_000,
				maxTriangles: 45_000,
				pivot: 'centre',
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
		// The battle backdrop's Zentraedi flagship (#155): an original model,
		// generated by tools/flagship/generate.ts, at the flagship's 4,024 m
		// (Canon.md, Zentraedi warships). Two levels of detail in one file, so
		// never join: that would merge them into one mesh.
		id: 'flagship',
		source: 'assets/source/flagship/scene.gltf',
		realWorldLength: 4024,
		longestAxis: 'x',
		variants: {
			slice: {
				targetTriangles: null,
				// Both levels together: about 81k + 7.5k.
				maxTriangles: 95_000,
				pivot: 'centre',
				maxTextureSize: 2048,
				keepMaps: ['baseColor', 'normal', 'emissive'],
				join: false,
				bakePose: false,
				// 16 bits put the 4 km hull on a 6 cm grid; 14 would be 25 cm.
				compress: 'draco',
				positionBits: 16,
				textureCompress: 'webp'
			}
		}
	},
	{
		// The battle's large Zentraedi warships (#212): David's download, "Nupetitet
		// Vergnitz" by cardo2014, CC-BY-NC-SA-4.0 (CREDITS.md). The heroes use it
		// at the flagship's 4,024 m (Canon.md, Zentraedi warships); the generated
		// flagship above stays for the smaller ships. Bow -Z in the source, the
		// open jaws; src/render/battle/hulls.ts turns it to the fleet's bow +X.
		id: 'nupetiet',
		source: 'assets/source/Nupetitet/scene.gltf',
		realWorldLength: 4024,
		longestAxis: 'z',
		variants: {
			slice: {
				// About 79k triangles over five meshes and one material. Kept whole:
				// it is the hero, the nearest hull in the sky.
				targetTriangles: null,
				maxTriangles: 85_000,
				pivot: 'centre',
				// The one map is 512 x 256 already.
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				// The material sets a roughness and no metallic, so glTF's default of
				// 1 made it a mirror of the black sky: the hull drew near black.
				metallic: { neptunian: 0 },
				join: false,
				bakePose: false,
				// 16 bits: the 4 km hull on a 6 cm grid, as for the flagship.
				compress: 'draco',
				positionBits: 16,
				textureCompress: 'webp'
			},
			lite: {
				// The low-power form: what a phone loads instead of the slice.
				targetTriangles: 12_000,
				maxTriangles: 20_000,
				pivot: 'centre',
				maxTextureSize: 256,
				keepMaps: ['baseColor'],
				metallic: { neptunian: 0 },
				join: false,
				bakePose: false,
				compress: 'draco',
				positionBits: 16,
				textureCompress: 'webp'
			}
		}
	},
	{
		// The pilot on foot (#421): David's helmeted pilot, an original generic
		// UN Spacy-style model generated by assets/source/pilot/build_pilot.py.
		// Skinned, 23 joints, no clips: src/render/city/pilotView.ts drives the
		// joints from the run cycle. In T-pose its longest side is the arm span,
		// 1.858 m; fitted to that it keeps its own metres (1.78 m to the top of
		// the helmet). Never joined or baked: the skin is the point, and the game
		// keeps `accent` and `squadron` as their own materials so a player's
		// colours can go on them (#421).
		id: 'pilot',
		source: 'assets/source/pilot/pilot.glb',
		realWorldLength: 1.858,
		longestAxis: 'x',
		variants: {
			slice: {
				targetTriangles: null,
				maxTriangles: 8_000,
				// Standing on its soles, as the source is.
				pivot: 'base',
				maxTextureSize: 256,
				keepMaps: [],
				join: false,
				bakePose: false,
				compress: 'draco',
				textureCompress: 'none'
			}
		}
	},
	{
		// The pilot on foot (#649): David's own model, made with TRELLIS, rigged
		// by tools/pilot/rig.ts to the same 23 joints as the pilot above, which it
		// replaces (`?pilot=old` brings that one back). Bound standing, arms down,
		// so its longest side is its height, 1.797 m, kept as made. One material
		// on a 1024 atlas; never joined or baked, the skin is the point.
		id: 'pilot-trellis',
		source: 'assets/source/pilot-trellis/pilot.glb',
		realWorldLength: 1.797,
		longestAxis: 'y',
		variants: {
			slice: {
				targetTriangles: null,
				maxTriangles: 15_000,
				// Standing on its soles, as the source is.
				pivot: 'base',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: false,
				bakePose: false,
				compress: 'draco',
				textureCompress: 'webp'
			}
		}
	},
	{
		// The pilot on Earth (#3401): EricBlend's print of the CVR-3 suit, 392,752
		// triangles, painted and cut down by tools/assets/blender/earth_pilot.py and
		// fitted by tools/pilot/suit.ts to the on-foot pilot's 23 joints. Bound with
		// its arms down, so its longest side is its height, kept as made. The cap is
		// David's word, not to skimp, and Mach's estimate of what Earth has room for.
		id: 'earth-pilot',
		source: 'assets/source/earth-pilot/pilot.glb',
		realWorldLength: 1.745,
		longestAxis: 'y',
		variants: {
			slice: {
				targetTriangles: null,
				maxTriangles: 30_000,
				// Standing on its soles, as the source is.
				pivot: 'base',
				maxTextureSize: 1024,
				keepMaps: ['baseColor'],
				join: false,
				bakePose: false,
				compress: 'draco',
				// Half a millimetre on a body this size, and 21 KB the pair.
				positionBits: 12,
				textureCompress: 'webp'
			}
		}
	},
	{
		// The Cyclone (#3068): danyelon's, cut down from 289,644 triangles, 64
		// materials and 21 morph sets by tools/assets/blender/cyclone.py. One
		// skinned mesh, each rigid part on a joint of its own, so one draw a pass
		// in every form; its clip, `Change`, is the bike standing up as a Battloid.
		// Its origin is the road under the bike's middle, and the rider's clip is
		// in the same frame: neither pivot may move.
		id: 'cyclone',
		source: 'assets/source/cyclone/cyclone.glb',
		realWorldLength: 2.4,
		longestAxis: 'z',
		variants: {
			// Its slim pipes on a joint of their own (#4276): the game draws the armour's there.
			slice: {
				...CYCLONE_SETTINGS(32_000),
				under: { from: PIPE_TAIL, to: SLIM_PIPES, height: 0.9 }
			}
		}
	},
	{
		// Its rider (#3401): the same body as the pilot on foot, fitted by
		// tools/pilot/suit.ts to the 22 joints and the clip `Change` that came with the
		// Cyclone (assets/source/cyclone-rider, #3068), in the saddle and the armour.
		id: 'earth-rider',
		source: 'assets/source/earth-rider/rider.glb',
		// On its soles, to the top of the helmet: the size that fits the bike.
		realWorldLength: 1.9,
		longestAxis: 'y',
		variants: {
			slice: { ...CYCLONE_SETTINGS(30_000), maxTextureSize: 1024, positionBits: 12 }
		}
	},
	{
		// The Invid Scout (#3119): jaimezegpi's, a 3D printer's plate of 1,456,333
		// triangles put together, closed, painted and slimmed by
		// tools/assets/blender/invid_scout.py. The shell and its eye are a draw
		// each, on one skeleton of 16 joints. 2.5 m high; its width is its longest
		// side. Its origin is the ground under its middle, so its pivot stays.
		id: 'invid-scout',
		source: 'assets/source/invid-scout/scout.glb',
		realWorldLength: 3.464,
		longestAxis: 'x',
		variants: {
			slice: CYCLONE_SETTINGS(10_500)
		}
	},
	{
		// The Invid Shock Trooper (#4289): IronBob's, a 3D printer's model of about 460,000
		// triangles, with the shoulder guns of BrunoJavierLorenzaLE3's (#3246), put together,
		// painted, slimmed and jointed by tools/assets/blender/shock_trooper.py. Its shell,
		// eye, guns, and the light in the guns' mouths are a mesh each, on one skeleton of 22
		// joints. 6.4 m high with its guns; the game draws it to `TROOPER_TALL`
		// (src/core/earth/scout.ts). Its origin is the ground under its hips, so its pivot stays.
		id: 'invid-shock-trooper',
		source: 'assets/source/invid-shock-trooper/trooper.glb',
		realWorldLength: 6.4,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(16_500)
		}
	},
	{
		// The Invid Enforcer (#3247): BrunoJavierLorenzaLE3's, a 3D printer's kit of about
		// 3.9 million triangles put together, painted, slimmed and jointed by
		// tools/assets/blender/enforcer.py. Its shell, its eye, the guns under its chin and
		// the three rounds in its big guns' mouths are a mesh each, on one skeleton of 22
		// joints. 9.7 m high. Its origin is the ground under its hips, so its pivot stays.
		id: 'invid-enforcer',
		source: 'assets/source/invid-enforcer/enforcer.glb',
		realWorldLength: 9.7,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(26_500)
		}
	},
	{
		// The Royal Command Battloid (#3427): ComunidadMacrossRT's statue of 2,164 triangles,
		// used with the maker's permission, rounded, cut at its joints, painted from its own
		// picture and jointed by tools/assets/blender/royal_command_battloid.py. Its shell, its
		// eye, the light in its cannon, the missiles in its pods and the balls of thrust under
		// them are a mesh each, on one skeleton of 22 joints, with a sheet for each of its two
		// paints (#3429). 8.75 m high. Its origin is the
		// ground under its hips, so its pivot stays.
		id: 'royal-command-battloid',
		source: 'assets/source/royal-command-battloid/battloid.glb',
		realWorldLength: 8.75,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(22_000)
		}
	},
	{
		// The Invid Soldier (#3255): BrunoJavierLorenzaLE3's print of 1,781,842 triangles in one
		// skin, taken apart at its joints, painted, slimmed and jointed by
		// tools/assets/blender/invid_soldier.py. Its shell, its eye and the light at the end of
		// each arm are a mesh each, on one skeleton of 13 joints. 2.3 m high. Its origin is the
		// ground between its feet, so its pivot stays.
		id: 'invid-soldier',
		source: 'assets/source/invid-soldier/soldier.glb',
		realWorldLength: 2.3,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(9_700)
		}
	},
	{
		// The rider in Cyclone armour who isn't you (#3248): DREAMTOYS', a 3D printer's figure
		// of 499,035 triangles in one skin, taken apart along its plates, painted, slimmed and
		// jointed by tools/assets/blender/armoured_rider.py. Its armour and the light in its
		// launchers' mouths are a mesh each, on one skeleton of 19 joints. As tall as the
		// player's armour stands in the game, not canon's 2.5 m (#3125). Its origin is the
		// ground between its feet, so its pivot stays.
		id: 'armoured-rider',
		source: 'assets/source/armoured-rider/rider.glb',
		realWorldLength: 2.065,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(32_500)
		}
	},
	{
		// Rook's Cyclone armour (#3249): DREAMTOYS' print of the VR-038, 499,988 triangles in
		// one skin, taken apart, painted, slimmed and jointed by
		// tools/assets/blender/rook_cyclone.py as the armoured rider is. The gun she holds is
		// the Gallant's own file. As much shorter than the player's armour as canon has it.
		id: 'rook-cyclone',
		source: 'assets/source/rook-cyclone/rook.glb',
		realWorldLength: 1.717,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(32_500)
		}
	},
	{
		// Rand's Cyclone armour (#3250): DREAMTOYS' print, 498,874 triangles in one skin, taken
		// apart, painted, slimmed and jointed by tools/assets/blender/rand_cyclone.py as the
		// other two riders are. As tall as the player's armour stands in the game.
		id: 'rand-cyclone',
		source: 'assets/source/rand-cyclone/rand.glb',
		realWorldLength: 2.063,
		longestAxis: 'y',
		variants: {
			// The player's own on Earth since #3428, and in "Model preview".
			earth: {
				...CYCLONE_SETTINGS(32_700),
				backPack: RAND_PACK,
				pipes: RAND_PIPES,
				repaint: RAND_HELMET
			}
		}
	},
	{
		// The Alpha Fighter (#3251): Nico_3D's three prints of about 88,000 triangles each,
		// which are one aircraft with three heads, slimmed, painted red, blue and green and
		// stood on landing legs by tools/assets/blender/alpha_fighter.py. The body, each head
		// and the engines' light are a mesh each, a sheet for each paint. Its origin is the
		// ground under its middle, so its pivot stays.
		id: 'alpha-fighter',
		source: 'assets/source/alpha-fighter/alpha.glb',
		realWorldLength: 10.25,
		longestAxis: 'z',
		variants: {
			picked: CYCLONE_SETTINGS(18_500)
		}
	},
	{
		// The Alpha Fighter in all three forms (#4361): David's fighter above and his Battloid,
		// VertexNebula's print of 111,358 triangles, cut at their joints and put on one skeleton
		// by tools/assets/blender/alpha_veritech.py. It stands as the Battloid, 8.75 m to the top
		// of its shoulders and 9.44 to the tip of its fin, which is what the height here is.
		id: 'alpha-veritech',
		source: 'assets/source/alpha-veritech/alpha.glb',
		realWorldLength: 9.442,
		longestAxis: 'y',
		variants: {
			picked: { ...CYCLONE_SETTINGS(52_000), maxTextureSize: 1024 }
		}
	},
	{
		// The Beta Fighter (#3252): BrunoJavierLorenzaLE3's print of 93,782 triangles, stood
		// level on its own wheels, slimmed and painted by tools/assets/blender/beta_fighter.py.
		// The body, a sheet for each paint and the engines' light. As wide as the official
		// one; its origin is the ground under its middle, so its pivot stays.
		id: 'beta-fighter',
		source: 'assets/source/beta-fighter/beta.glb',
		realWorldLength: 19.5,
		longestAxis: 'x',
		variants: {
			picked: CYCLONE_SETTINGS(18_500)
		}
	},
	{
		// The Veritech in Rick Hunter's paint, as a Battloid (#4281): CANDYBARS' remix of
		// Southern Mountain's print, sized and painted white and red by
		// tools/assets/blender/vf1j.py. 14 m from its soles to its head lasers; the
		// boosters on its back stand higher. Its origin is the ground under it, so its
		// pivot stays. Putting it in the game is #4282.
		id: 'vf1j-battloid',
		source: 'assets/source/vf1j-battloid/battloid.glb',
		realWorldLength: 16.24,
		longestAxis: 'y',
		variants: {
			picked: CYCLONE_SETTINGS(45_000)
		}
	},
	{
		// The same machine as a fighter (#4281): Crusty Bread's Veritech, painted by the
		// same script. Its origin is its own middle, so its pivot stays.
		id: 'vf1j-fighter',
		source: 'assets/source/vf1j-fighter/fighter.glb',
		realWorldLength: 14.23,
		longestAxis: 'z',
		variants: {
			picked: CYCLONE_SETTINGS(20_000)
		}
	},
	{
		// Lunk's truck, the Earth town's shop (#3151): RGriffin65's ATT-30, a solid
		// for a 3D printer of 656,732 triangles, slimmed, painted, its tailgate cut
		// free and its bed loaded by tools/assets/blender/lunk_truck.py. No skeleton:
		// the tailgate is a node on its own hinge. Its origin is the ground under its
		// middle, its tail +z, so its pivot stays.
		id: 'lunk-truck',
		source: 'assets/source/lunk-truck/truck.glb',
		realWorldLength: 4.377,
		longestAxis: 'z',
		variants: {
			slice: { ...CYCLONE_SETTINGS(15_000), maxTextureSize: 1024 }
		}
	},
	{
		// The Gallant H-90 (#3245), the pilot's hand blaster on Earth:
		// BrunoJavierLorenzaLE3's, a solid for a 3D printer of 40,834 triangles, its
		// name filled in, set level, painted and slimmed by
		// tools/assets/blender/gallant.py. 28 cm long. Its origin is the middle of what
		// the hand closes round, its barrel +z, so its pivot stays.
		id: 'gallant',
		source: 'assets/source/gallant/gallant.glb',
		realWorldLength: 0.28,
		longestAxis: 'z',
		variants: {
			slice: { ...CYCLONE_SETTINGS(2_700), maxTextureSize: 256 }
		}
	},
	{
		// The protoculture canister on Earth (#3244): BrunoJavierLorenzaLE3's, one drum
		// cut out of a four-canister 3D-printing pack (~299k triangles), its hidden sides
		// rebuilt and closed all the way round, slimmed and painted by
		// tools/assets/canister.ts. 15.5 cm high (CELL_SIZE.tall). Its origin is its foot
		// at y = 0, so its pivot stays.
		id: 'canister',
		source: 'assets/source/canister/canister.glb',
		realWorldLength: 0.155,
		longestAxis: 'y',
		variants: {
			slice: { ...CYCLONE_SETTINGS(1_000), maxTextureSize: 256 }
		}
	},
	{
		// The proximity mine on Earth (#4482): David's pick, Oim's bomb from MOSPEADA,
		// a print file slimmed, painted on one sheet and rid of the countdown on its
		// display by tools/assets/blender/mine.py. 30 cm long (MINE.across). Its origin is the ground
		// under it, so its pivot stays.
		id: 'mine',
		source: 'assets/source/mine/mine.glb',
		realWorldLength: 0.3,
		longestAxis: 'x',
		variants: {
			slice: { ...CYCLONE_SETTINGS(1_500), maxTextureSize: 512 }
		}
	},
	{
		id: 'veritech',
		source: 'assets/source/veritech/scene.gltf',
		realWorldLength: 14.23,
		longestAxis: 'z',
		variants: {
			slice: {
				targetTriangles: null,
				maxTriangles: null,
				pivot: 'centre',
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
