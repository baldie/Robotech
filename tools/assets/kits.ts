// Macross City's prop kits (#318): David's downloaded glTF packs, each baked
// into one file of named items the city instances (src/render/city/props.ts).
//
// A kit is one source pack. Each item is a set of the pack's mesh nodes, cut
// out, stood on y = 0 at its own origin, turned to face +z, and scaled to the
// city's metres. Every item's colours are baked to vertex colours and its
// primitives joined per texture, so an item draws in one call per texture
// (one, for most). Restyled to the city's pastel look (#242): the pack's
// textures and colours are desaturated and lifted toward white here, and the
// game's cel shader adds the bands, the ink and the haze.
//
// **Licences.** The repo is public. A `private` kit is a Sketchfab Standard
// pack, whose licence allows its use in a game but not redistribution of the
// raw asset: its source lives in the git-ignored `assets/private/` and only the
// baked output is committed. Where that source is absent (CI, a fresh clone)
// the pipeline keeps the committed output as it is instead of failing; see
// `tools/assets/kit.ts` and `assets/private.md`. A kit that is not private must
// have its source, as every other asset must.
import type { KitId } from '../../src/core/city/kits';

/** What a source material becomes, by its name in the pack. */
export interface MaterialStyle {
	/** Replace its colour (and drop its texture): '#rrggbb', in display space. */
	readonly color?: string;
	/** Drawn unlit at full strength: a lamp, a screen, a lit signal. */
	readonly lit?: boolean;
	/** Leave it out of every item. */
	readonly drop?: boolean;
}

export interface KitItem {
	/** The name the game instances it by. */
	readonly id: string;
	/** The pack's mesh nodes that make it, by exact name. */
	readonly nodes: readonly string[];
	/**
	 * Its size in metres. `length`: its longest horizontal side; `height`: its
	 * height. Omitted, the kit's `scale` applies.
	 */
	readonly length?: number;
	readonly height?: number;
	/** Degrees about +y to turn it so its front faces +z (a car's bonnet, a bench's seat). */
	readonly yaw?: number;
	/**
	 * Its own triangle ceiling, over the kit's. Under 100 it is a far stand-in
	 * (an item named `<item>.far`, drawn past the item's reach) and is simplified
	 * with no error bound.
	 */
	readonly maxTriangles?: number;
}

export interface KitConfig {
	readonly id: KitId;
	/** The pack's glTF, relative to the repo root. */
	readonly source: string;
	/** Sketchfab Standard: source never committed (see the header). */
	readonly private: boolean;
	/** Metres per source unit for items with no length or height of their own. */
	readonly scale: number;
	readonly items: readonly KitItem[];
	/** Textures larger than this are halved down to it. */
	readonly maxTextureSize: number;
	/** Triangle ceiling per item; the simplifier works toward it. Null leaves items alone. */
	readonly maxItemTriangles: number | null;
	/** 0-1: how far colours are lifted toward white. */
	readonly pastel: number;
	/** Saturation multiplier before the lift. */
	readonly saturation: number;
	readonly materials?: Readonly<Record<string, MaterialStyle>>;
}

/** The pastel lift and saturation most packs take: the city's own palette is about this soft. */
const SOFT = { pastel: 0.22, saturation: 0.75 } as const;

const range = (prefix: string, ids: readonly (string | number)[], suffix: string) =>
	ids.map((i) => `${prefix}${i}${suffix}`);

export const KITS: readonly KitConfig[] = [
	// Traffic (#318): parked and moving cars. Real car lengths.
	{
		id: 'car1',
		source: 'assets/private/low_poly_car_1/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'truck',
				nodes: ['Transport1_TransportPack_0', 'Transport1_Transport_tr_0'],
				length: 5.5,
				yaw: -90
			}
		],
		maxTextureSize: 256,
		maxItemTriangles: 500,
		...SOFT,
		materials: { Collider: { drop: true } }
	},
	{
		id: 'car2',
		source: 'assets/private/low_poly_car_2/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'boxy',
				nodes: [
					'Cube_Material.001_0',
					'Cube.001_Materiais_0',
					'Cube.002_Materiais_0',
					'Cube.003_Materiais_0',
					'Cube.004_Materiais_0',
					'Cube.005_farois 3_0',
					'Cube.006_farois f_0',
					'Cube.007_Materiais_0'
				],
				length: 3.9
			}
		],
		maxTextureSize: 64,
		maxItemTriangles: 500,
		...SOFT
	},
	{
		id: 'car3',
		source: 'assets/source/props/low_poly_car_3/scene.gltf',
		private: false,
		scale: 1,
		items: [
			{
				id: 'puma',
				nodes: [
					'carroceria_vidros_0',
					'carroceria.001_Materiais.001_0',
					'carroceria.002_Materiais.001_0',
					'carroceria.003_carroceria_0'
				],
				length: 4.2
			}
		],
		maxTextureSize: 64,
		maxItemTriangles: 500,
		...SOFT
	},
	{
		id: 'car4',
		source: 'assets/private/low_poly_car_4/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'coupe',
				nodes: ['Transport4_TransportPack_0', 'Transport4_TransportPack_tr_0'],
				length: 4.3,
				yaw: -90
			}
		],
		maxTextureSize: 256,
		maxItemTriangles: 500,
		...SOFT,
		materials: { Collider: { drop: true } }
	},
	{
		id: 'suv',
		source: 'assets/private/low_poly_suv/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'suv',
				nodes: [
					...range(
						'car_Material',
						['.001', '', '.002', '.005', '.003', '.004', '.006', '.007'],
						'_0'
					),
					...['fl', 'fr', 'rl', 'rr'].flatMap((w) =>
						range(`${w}_Material`, ['.007', '.001', '.006'], '_0')
					)
				],
				length: 4.7
			}
		],
		maxTextureSize: 64,
		maxItemTriangles: 500,
		...SOFT
	},
	// Intersections: the corner signal and a crossing light, every one held on
	// red (Taste.md, #243: a city stopped in a rush), the amber and green dark.
	{
		id: 'lights',
		source: 'assets/private/3d_traffic_lights_low_poy/scene.gltf',
		private: true,
		// The pack's signal stands 10.25 units; the city's stood 6.5 m.
		scale: 6.5 / 10.25,
		items: [
			{
				id: 'signal',
				nodes: [
					'Black_Material.001_0',
					'Green_Material.003_0',
					'Red_Material.007_0',
					'Yellow_Material.002_0'
				]
			},
			{
				id: 'crossing',
				nodes: [
					'Black.001_Material.001_0',
					'Green.001_Material.001_0',
					'Red.001_Material.001_0',
					'green symbol_symmbol png_0',
					'red symbol_red-removebg-preview_0'
				]
			}
		],
		maxTextureSize: 128,
		maxItemTriangles: 400,
		pastel: 0,
		saturation: 1,
		materials: {
			'Material.001': { color: '#3e4a4c' },
			'Material.007': { color: '#ff4a3c', lit: true },
			'Material.002': { color: '#8a6a2a' },
			'Material.003': { color: '#2f5a44' },
			'red-removebg-preview': { lit: true }
		}
	},
	// Street furniture: benches, bins, a bus shelter, signs, and the clutter of
	// an evacuation (cones, barrels, barriers). Modelled at real size.
	{
		id: 'street',
		source: 'assets/private/free_lowpoly_city_props_pack__by_maha/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{ id: 'bench', nodes: ['Object_80'], yaw: 90 },
			{ id: 'bin', nodes: ['Object_12'] },
			{ id: 'basket', nodes: ['Object_16'] },
			{ id: 'shelter', nodes: ['Object_25'], yaw: 90 },
			{ id: 'aboard', nodes: ['Object_22'] },
			{ id: 'postbox', nodes: ['Object_74'], yaw: 90 },
			{ id: 'cone', nodes: ['Object_110'] },
			{ id: 'barrel', nodes: ['Object_106'] },
			{ id: 'jersey', nodes: ['Object_112'], yaw: 90 },
			{ id: 'fence', nodes: ['Object_114'], yaw: 90 },
			{ id: 'sawhorse', nodes: ['Object_118'], yaw: 90 },
			{ id: 'cafe', nodes: ['Object_70'] }
		],
		maxTextureSize: 256,
		maxItemTriangles: 400,
		...SOFT
	},
	{
		id: 'vending',
		source: 'assets/private/pixel_vendine_machine/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'vending',
				nodes: [
					'MiddleDetailedMesh_Base_0',
					'MiddleDetailedMesh_Glass_0',
					'MiddleDetailedMesh_Display_0'
				]
			}
		],
		maxTextureSize: 512,
		maxItemTriangles: 1200,
		...SOFT,
		materials: { Glass: { color: '#9fc4d6' }, Display: { lit: true } }
	},
	// Street trees and the parks' (PolyOne Studio, CC-BY): at the pack's size.
	{
		id: 'trees',
		source: 'assets/source/props/free_pack_-_tree/scene.gltf',
		private: false,
		scale: 1,
		items: [
			{ id: 'pine', nodes: ['SM_FreeTree_05_Free_Tree_M_0'] },
			{ id: 'fir', nodes: ['SM_FreeTree_06_Free_Tree_M_0'] },
			{ id: 'spruce', nodes: ['SM_FreeTree_02_Free_Tree_M_0'] },
			{ id: 'sapling', nodes: ['SM_FreeTree_03_Free_Tree_M_0'] },
			// Far stand-ins (#318): the parks and medians still read from the roofs.
			{ id: 'pine.far', nodes: ['SM_FreeTree_05_Free_Tree_M_0'], maxTriangles: 24 },
			{ id: 'fir.far', nodes: ['SM_FreeTree_06_Free_Tree_M_0'], maxTriangles: 24 },
			{ id: 'spruce.far', nodes: ['SM_FreeTree_02_Free_Tree_M_0'], maxTriangles: 24 },
			{ id: 'sapling.far', nodes: ['SM_FreeTree_03_Free_Tree_M_0'], maxTriangles: 24 }
		],
		maxTextureSize: 128,
		maxItemTriangles: 300,
		// Lighter than the rest: the pack's pines are a deep forest green, the city's
		// foliage a light spring one (#318 review: the first pass still read dark).
		pastel: 0.55,
		saturation: 1.2
	},
	// PolyOne Studio's packs are modelled at about 0.45 m to the unit: a three-
	// seat sofa 0.94 long. 2.23 puts it at 2.1 m, and the boxes beside it.
	{
		id: 'boxes',
		source: 'assets/source/props/free_pack_-_boxes/scene.gltf',
		private: false,
		scale: 2.23,
		items: [
			{ id: 'open', nodes: ['SM_Boxes_03_Boxesz_M_0'] },
			{ id: 'carton', nodes: ['SM_Boxes_09_Boxesz_M_0'] },
			{ id: 'crate', nodes: ['SM_Boxes_02_Boxesz_M_0'] },
			{ id: 'cube', nodes: ['SM_Boxes_08_Boxesz_M_0'] },
			{ id: 'tote', nodes: ['SM_Boxes_06_Boxesz_M_0'] }
		],
		maxTextureSize: 256,
		maxItemTriangles: 300,
		...SOFT
	},
	{
		id: 'furniture',
		source: 'assets/source/props/home_furniture/scene.gltf',
		private: false,
		scale: 2.23,
		items: [
			{ id: 'sofa', nodes: ['SM_Cozy_Sofa_v2_Cozy_Living_Room_M_0'] },
			{ id: 'armchair', nodes: ['SM_Cozy_Sofa_v1_Cozy_Living_Room_M_0'] },
			{ id: 'table', nodes: ['SM_Cozy_Table_Cozy_Living_Room_M_0'] },
			{ id: 'stool', nodes: ['SM_Cozy_Chair_v1_Cozy_Living_Room_M_0'] },
			{ id: 'cabinet', nodes: ['SM_Cozy_Cabinet_Cozy_Living_Room_M_0'] },
			{ id: 'sideboard', nodes: ['SM_Cozy_Shelf_Cozy_Living_Room_M_0'] },
			{
				id: 'tv',
				nodes: ['SM_Cozy_TV_Cozy_Living_Room_M_0', 'SM_Cozy_TV_Cozy_Living_Room_E_0']
			},
			{
				id: 'lamp',
				nodes: ['SM_Cozy_Lamp_v2_Cozy_Living_Room_M_0', 'SM_Cozy_Lamp_v2_Cozy_Living_Room_E_0']
			},
			{ id: 'plant', nodes: ['SM_Cozy_Plant_v2_Cozy_Living_Room_M_0'] },
			{ id: 'fern', nodes: ['SM_Cozy_Plant_v1_Cozy_Living_Room_M_0'] }
		],
		maxTextureSize: 256,
		maxItemTriangles: 800,
		...SOFT,
		materials: { Cozy_Living_Room_E: { lit: true } }
	}
];
