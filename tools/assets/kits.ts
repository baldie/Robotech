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
// baked output is committed (so too the pickups' CC-BY packs, #539, too heavy
// for git). Where that source is absent (CI, a fresh clone)
// the pipeline keeps the committed output as it is instead of failing; see
// `tools/assets/kit.ts` and `assets/private.md`. A kit that is not private must
// have its source, as every other asset must.
import {
	GROVE_TREES,
	JS_PLAIN_SHOPFRONTS,
	JS_SHOPFRONTS,
	JS_TREES,
	LAMP_HEIGHT,
	RC_LANDMARKS,
	DEPOT_STORES,
	RELIEF_SHOP_TRIANGLES,
	SHOP_GOODS,
	BUNKER_DRESS,
	DECK_GEAR_ITEMS,
	HOLD_JOIN_ITEMS,
	BREAK_PROPS,
	heapBudgetOf,
	ROOF_PLANT_ITEMS,
	SHOP_FIXTURES,
	ROOM_PIECES,
	ROOM_SHELL,
	VENUE_PIECES,
	type VenuePiece,
	type RoomPiece,
	type RoomShellPiece,
	OPEN_PREFAB_IDS,
	type OpenPrefabId,
	PREFAB_IDS,
	TOWER_FAR_TRIANGLES,
	TOWER_IDS,
	type PrefabId,
	type ShopFixture,
	type RoofPlantItem,
	type KitId
} from '../../src/core/city/kits';
import { HOME_IDS, HOME_MID_IDS, YARD_IDS } from '../../src/core/earth/homePlans';
import { NATURE_COPY_IDS, NATURE_IDS } from '../../src/core/earth/naturePlans';
import { RUIN_IDS, RUIN_MID_IDS } from '../../src/core/earth/ruinPlans';
import { SALVAGE_ITEMS } from '../../src/core/earth/salvageKit';
import type { Slot } from '../../src/core/city/slots';
import { repaintTape } from './tape';
import { CHECKPOST_RULES, EH98_PACKS, EH98_ROOT, EH98_RULES } from './eh98';

/** What a source material becomes, by its name in the pack. */
export interface MaterialStyle {
	/** Replace its colour (and drop its texture): '#rrggbb', in display space. */
	readonly color?: string;
	/** Drawn unlit at full strength: a lamp, a screen, a lit signal. */
	readonly lit?: boolean;
	/** Leave it out of every item. */
	readonly drop?: boolean;
	/**
	 * Its role, for a per-instance tint (#1043, src/core/city/slots): baked per
	 * vertex into the second UV set. A kit none of whose materials has one is
	 * baked with no second UV set, as before.
	 */
	readonly slot?: Slot;
}

/**
 * A style for every source material whose name matches (#1043): a pack that
 * names its materials by role (tools/assets/eh98.ts) needs one rule per role,
 * not one entry per material. The first match wins; `materials` outranks it.
 */
export interface MaterialRule {
	readonly match: RegExp;
	readonly style: MaterialStyle;
}

export interface KitItem {
	/** The name the game instances it by. */
	readonly id: string;
	/**
	 * The pack's mesh nodes that make it, by exact name. In a pack of one file
	 * per prop (`file`), the file's own node names; left out, every mesh in it.
	 */
	readonly nodes?: readonly string[];
	/** For a pack of one file per prop (a `source` ending in '/'): its file, under the source. */
	readonly file?: string;
	/**
	 * Where its origin goes. 'centre' (the default): the middle of its footprint,
	 * on the floor. 'pack': where the pack put it, so parts cut from one prop (a
	 * drawer and its pedestal) and the pack's own layouts keep their offsets.
	 */
	readonly origin?: 'centre' | 'pack';
	/**
	 * Its size in metres. `length`: its longest horizontal side; `height`: its
	 * height. Omitted, the kit's `scale` applies.
	 */
	readonly length?: number;
	readonly height?: number;
	/**
	 * Its upper part raised (#1313): after the size, every corner higher than
	 * `from` metres moves up by the same amount, so its top reaches `to` metres
	 * and nothing under `from` changes. A kit wall panel run up to the city's
	 * storey with its skirting, and any door in it, kept as they are.
	 */
	readonly raiseAbove?: { readonly from: number; readonly to: number };
	/** Degrees about +y to turn it so its front faces +z (a car's bonnet, a bench's seat). */
	readonly yaw?: number;
	/**
	 * Only for a stand-in: an item named `<item>.mid` or `<item>.far`, cut from
	 * the same nodes, that the city draws past the item's reach (budget.ts). It
	 * is simplified toward this many triangles: part by part, or whole under 100.
	 * Every other item is the pack's own, every triangle of it (#330: the
	 * simplifier crushed the cars' wheels and folded away their lights), but
	 * for a cut slice of a building that is itself the simplified bake (#1051:
	 * a shopfront's 3D lettering, a thousand triangles of it, drawn by the dozen).
	 */
	readonly maxTriangles?: number;
	/**
	 * Only for a car's stand-in: drawn as a few boxes in the car's own colours
	 * (`carHull` in kit.ts), as a simplified car loses its wheels (#330).
	 */
	readonly hull?: boolean;
	/**
	 * Centred and scaled by these nodes' bounds rather than its own, so a part
	 * cut from a prop (the boombox's display, #539) keeps its place on the prop
	 * cut from the same nodes. Same names as `nodes`.
	 */
	readonly frame?: readonly string[];
	/**
	 * Cut from every mesh under these nodes of the pack, by exact name (a
	 * model's leg group, #927): for a model of a hundred meshes, not one name each.
	 */
	readonly under?: readonly string[];
	/** Cut from every mesh no other item of the kit takes (the rest of a model whose limbs are their own items). */
	readonly rest?: true;
	/**
	 * With `rest`: leaves out every mesh under these nodes too, by exact name
	 * (#1289: the missile clusters sealed inside Miriya's shoulder pods, never seen).
	 */
	readonly except?: readonly string[];
	/**
	 * Centred and scaled by the whole pack's bounds (#927): the parts of one
	 * model cut into items (its body and legs) keep their places on it.
	 */
	readonly frameAll?: true;
	/**
	 * Simplified whole, not part by part: a dense prop of hundreds of UV
	 * islands (the pickups' crates, #539), where every island's floor of
	 * triangles alone overruns `maxTriangles`.
	 */
	readonly whole?: boolean;
	/** Source materials this item leaves out, by name: a car shut, its interior (#1044). */
	readonly skip?: RegExp;
	/**
	 * Styles for this item alone, by source material name, outranking the kit's
	 * (#1213): a flag's cloth retinted where the same material elsewhere in the
	 * pack keeps its colour.
	 */
	readonly materials?: Readonly<Record<string, MaterialStyle>>;
	/**
	 * Only the parts of its nodes that lie wholly inside this box (the pack's
	 * metres, the file's own frame, before `yaw`): a slice of a whole building
	 * (#1051: a shop's awning and sign, an apartment's balcony), each part a run
	 * of triangles sharing corners. A part that crosses the box (the wall it
	 * hangs on, a frame running the building's height) is left out whole.
	 */
	readonly crop?: {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	};
	/**
	 * A whole building sealed shut (#1295, core/city/prefabs): the parts of its
	 * nodes that lie wholly inside this box (the pack's metres, the file's own
	 * frame) are left out: its rooms, inner walls and furniture, which no one
	 * sees through its opaque glass. Its outer walls, floors' edges and roof
	 * cross the box and stay whole. The inverse of `crop`.
	 */
	readonly hollow?: {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	};
	/**
	 * Inside `hollow`, what stays all the same (#1381): the parts wholly inside
	 * one of these boxes. A walk-in building's back door's inner frame, which
	 * the cut would take.
	 */
	readonly hollowKeep?: readonly {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	}[];
	/**
	 * Openings cut through it (#1381): every triangle a box crosses is clipped to
	 * what lies outside it (kit.ts cutPrimitive), so a wall modelled as one skin
	 * round its windows still gets a clean opening: a walk-in building's doorway
	 * widened to our street door's. In the file's frame, as `hollow`.
	 */
	readonly cuts?: readonly {
		readonly min: readonly [number, number, number];
		readonly max: readonly [number, number, number];
	}[];
	/**
	 * Wheels rebuilt, not simplified (#1044; #330 found a simplified car lost
	 * its wheels): each of these nodes is drawn as a `WHEEL_SIDES`-sided tyre
	 * and a flat rim on its outer face (`wheelMesh` in kit.ts), as big as the
	 * node's tyre, in the colours of the source's `tyre` and `rim` materials.
	 */
	readonly wheels?: {
		readonly nodes: readonly string[];
		readonly tyre: RegExp;
		readonly rim: RegExp;
	};
	/** A node turned about its own pivot (+y, degrees outward from the body): a door left open (#1044). */
	readonly swing?: { readonly node: string; readonly degrees: number };
	/**
	 * Nodes whose pivots (their origins, in the item's baked frame) are written
	 * to kits.json, as `pivots`: a car's doors and wheels, for a later
	 * drivable car with no re-bake (#1044). Not read by the game yet.
	 */
	readonly pivots?: readonly string[];
	/**
	 * A pre-fractured prop's pieces laid out as one static heap (#1210,
	 * tools/assets/scatter.ts): each mesh node of its file one piece, pushed out
	 * from the prop's middle by `spread` of its half-diagonal (drawn from 0.4 to
	 * 1 of that), laid on its broadest face on the ground and spun, all by a
	 * draw from `seed`; the faces the pieces lie on are left out. Damage is
	 * drawn, not simulated (#804): a hit swaps the whole prop for this.
	 */
	readonly scatter?: { readonly seed: number; readonly spread: number };
}

export interface KitConfig {
	readonly id: KitId;
	/**
	 * The pack's glTF, relative to the repo root; or, ending in '/', its folder of
	 * one glb per prop (each item names its `file`).
	 */
	readonly source: string;
	/**
	 * Its source is never committed (see the header): its licence forbids
	 * redistributing it (Sketchfab Standard, an Asset Store EULA), or it is a
	 * CC-BY download too heavy to keep in git (the pickups, #539).
	 */
	readonly private: boolean;
	/**
	 * Repaints its base colour texture at full size, before it is shrunk and
	 * restyled (the tape's IDOL label, #539). Takes and returns a PNG.
	 */
	readonly repaint?: (png: Uint8Array) => Promise<Uint8Array>;
	/**
	 * The credit shipped beside the kit as license.txt, for a pack that has no
	 * licence file of its own (an Asset Store pack). Without it the source's own
	 * license.txt is copied verbatim.
	 */
	readonly licence?: string;
	/**
	 * Sealed, not served as a glb (#632): its licence forbids making it available
	 * in any form a player could extract (Lux Art Studios' agreement, section 2),
	 * so its bake is encrypted as the SDF-1 is (tools/assets/sealed.ts,
	 * src/core/sealed.ts) into public/assets/sealed/<id>/model.bin. Only the blob
	 * and the kit's credit are committed.
	 */
	readonly sealed?: { readonly title: string };
	/** Every texture stored losslessly, not just palettes (a palette sheet with painted decals). */
	readonly lossless?: boolean;
	/** The default `origin` of its items. */
	readonly origin?: 'centre' | 'pack';
	/** Metres per source unit for items with no length or height of their own. */
	readonly scale: number;
	readonly items: readonly KitItem[];
	/** Textures larger than this are halved down to it. */
	readonly maxTextureSize: number;
	/**
	 * Its texture is a sheet of hundreds of small colour swatches, too small to
	 * survive shrinking to maxTextureSize: averaged, the furniture's oranges and
	 * creams went grey (#330). Each vertex takes its colour from the full-size
	 * sheet instead, and the item draws with no texture.
	 */
	readonly atlas?: boolean;
	/** 0-1: how far colours are lifted toward white. */
	readonly pastel: number;
	/** Saturation multiplier before the lift. */
	readonly saturation: number;
	readonly materials?: Readonly<Record<string, MaterialStyle>>;
	/** Styles by name pattern, for materials `materials` does not name. */
	readonly rules?: readonly MaterialRule[];
}

/**
 * The grove's credit (#632), shipped beside its sealed blob. The pack's own
 * licence names no listing; the Fab one here was found by search and is not
 * confirmed (#662).
 */
export const GROVE_CREDIT = `Model Information:
* title:	Vegetation Stylized Kit (the ten trees, cut down and recoloured for the game)
* source:	https://www.fab.com/listings/52498d47-a865-4e7e-a7ec-6a3fcbe9e5f3 (found by search, unconfirmed)
* author:	LUX ART STUDIOS

Model License:
* license type:	LUX ART STUDIOS - ASSET LICENSE AGREEMENT (bundled with the pack)
* requirements:	Visible credit to "LUX ART STUDIOS". No redistribution, and no form a third party
  could extract or download separately from the game: the trees ship only sealed
  (encrypted, public/assets/sealed/grove/model.bin), never as a readable model.

Trees by LUX ART STUDIOS.
`;

/** The repair kit's credit (#756), shipped beside its kit: the Fab download has no licence file. */
const REPAIRKIT_CREDIT = `Model Information:
* title:	Toolbox Photoscan LOWPOLY
* source:	https://www.fab.com/listings/7d2a83fa-17c9-4be1-bc3f-578d0c4549c8
* author:	sixonetwo

Model License:
* license type:	CC-BY-4.0 (https://creativecommons.org/licenses/by/4.0/), per David (#758); the public listing shows none
* requirements:	Author must be credited.

Changes: rescaled to the game's repair kit, textures shrunk to 256 and restyled to the city's pastels.

This work is based on "Toolbox Photoscan LOWPOLY" (https://www.fab.com/listings/7d2a83fa-17c9-4be1-bc3f-578d0c4549c8) by sixonetwo licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
`;

/** The Destroid Monster's canon height (m, #927, Canon.md), and the turn that faces the model +z. */
const DESTROID_HEIGHT = 22.5;
/**
 * Miriya's Queadluun-Rau (#1289), metres to her crest: the taller of her
 * canon 16.75 m and the Regult's 18.67 m (Canon.md). David, 2026-12-14: at
 * least a battle pod's height, her proportions kept.
 */
export const MIRIYA_HEIGHT = Math.max(16.75, 18.67);
/**
 * Miriya's licence (#1289): her glb carries it only in its `asset.extras`
 * (title, author, licence, source), written out as Sketchfab's own license.txt is.
 */
const MIRIYA_CREDIT = `Model Information:
* title:\tSD Macross Queadluun-Rau Miriya
* source:\thttps://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b
* author:\ttipatat (https://sketchfab.com/tipatat)

Model License:
* license type:\tCC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
* requirements:\tAuthor must be credited. Commercial use is allowed.

If you use this 3D model in your project be sure to copy paste this credit wherever you share it:
This work is based on "SD Macross Queadluun-Rau Miriya" (https://sketchfab.com/3d-models/sd-macross-queadluun-rau-miriya-c45e5442673140cc828e38f1fed5ba2b) by tipatat (https://sketchfab.com/tipatat) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)`;

/**
 * The Torrak siege walker (#1836), metres to the tips of its antennae: an
 * invented heavy walker, the Regult's 18.67 m (Canon.md) and far broader, so
 * too tall for the road tunnel's 16 m like every foe (#1037). Taste call
 * (silhouettes): a guess, not yet seen by David.
 */
export const TORRAK_HEIGHT = 18.67;
/**
 * Its credit (#1836, card #1833 A): Real2Render's Fab listing names no licence
 * ("-"), so the credit CC BY would ask for is written out here, and the source
 * is kept private as a Fab Standard asset would need.
 */
const TORRAK_CREDIT = `Model Information:
* title:\tOrange Mecha
* source:\thttps://www.fab.com/listings/9f29b536-1518-4128-bf3d-a198233254b9
* author:\tReal2Render (https://www.fab.com/sellers/Real2Render)
* note:\tthe listing marks it generated with AI and states no licence

Used in the game as an invented Zentraedi heavy walker, decimated and with its
base colour map shrunk; the source files are not redistributed.`;

const DESTROID_YAW = -136.6;

/** The parked VF-1's length (#1602, Canon.md: 14.23 m), its turn to face +z, its triangle cap, and its trim. */
const PARKED_VF1_LENGTH = 14.23;
const PARKED_VF1_YAW = 0;
export const PARKED_VF1_TRIANGLES = 9000;
const PARKED_VF1_TRIM = '#7d8288';

/** The hangar's parked VF-1 (#1602): the download is one glb, with no licence file of its own. */
const PARKED_VF1_CREDIT = `Model Information:
* title:\tMacross/Robotech VF-1S Batt-Roid Fighter/Mech (the fighter without its armour, cut down and recoloured for the game)
* source:\thttps://sketchfab.com/3d-models/macrossrobotech-vf-1s-batt-roid-fightermech-2dcd665e09e847218ef3b71a3e89f350
* author:\tcho3dman (https://sketchfab.com/cho3dman)

Model License:
* license type:\tCC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)
* requirements:\tAuthor must be credited. Commercial use is allowed.

Changes: posed in Fighter as the file rests, its pilot and decals left out, simplified, its blue trim repainted grey, textures shrunk to 64 and restyled to the city's look.

This work is based on "Macross/Robotech VF-1S Batt-Roid Fighter/Mech" (https://sketchfab.com/3d-models/macrossrobotech-vf-1s-batt-roid-fightermech-2dcd665e09e847218ef3b71a3e89f350) by cho3dman (https://sketchfab.com/cho3dman) licensed under CC-BY-4.0 (http://creativecommons.org/licenses/by/4.0/)`;

/**
 * The Japanese Street pack's credit (#1060), shipped beside each kit cut from
 * it: the pack's folders carry no licence file of their own.
 */
const EH98_JAPANESE_CREDIT = `Model Information:
* title:	Low Poly Japanese Street (part of the Low Poly Everything Bundle)
* source:	https://eh98.itch.io
* author:	EH98

Model License:
* license type:	the bundle's own licence (bought by David)
* requirements:	Use and modify inside a product; no attribution required. The source files
  (.blend, .fbx, .obj, .glb) are never redistributed: only this baked, recoloured cut ships.

Changes: cut to single props, scaled to the game's metres, recoloured toward the city's pastels,
Draco-compressed and drawn in the game's inked cel shader.
`;

/** The pastel lift and saturation most packs take: the city's own palette is about this soft. */
const SOFT = { pastel: 0.1, saturation: 0.92 } as const;

/**
 * Each item, then its coarser copies for the city to draw past its reach
 * (core/city/budget.ts STAND_INS): `<item>.mid`, `<item>.far`, at most this
 * many triangles each, or a car's box hull.
 */
const withStandIns = (
	items: readonly KitItem[],
	lods: Readonly<Partial<Record<'.mid' | '.far', number | 'hull'>>>
): KitItem[] =>
	items.flatMap((item) => [
		item,
		...Object.entries(lods).map(([suffix, lod]) => ({
			...item,
			id: `${item.id}${suffix}`,
			...(lod === 'hull' ? { hull: true } : { maxTriangles: lod })
		}))
	]);

/** Office items, one prop file each: id to its file's name under Prop/. */
const officeProps = (props: Readonly<Record<string, string>>): KitItem[] =>
	Object.entries(props).map(([id, name]) => ({
		id,
		file: `Prop/${name}.glb`,
		...(OFFICE_LIGHT[id] ? { maxTriangles: OFFICE_LIGHT[id] } : {})
	}));

/**
 * The office props that cost most in a full floor (#364): chairs, and the small
 * things on every desk, simplified to this many triangles. The floor's sections
 * are many, and each repeats them; at a room's distance the pack's detail on a
 * mouse or a phone is not seen.
 */
const OFFICE_LIGHT: Readonly<Record<string, number>> = {
	chair: 160,
	'chair-blue': 120,
	'chair-red': 120,
	'chair-plain': 100,
	'chair-stack': 120,
	plant: 300,
	copier: 300,
	coffee: 250,
	counter: 250,
	microwave: 120,
	mouse: 40,
	cup: 40,
	mug: 40,
	takeaway: 50,
	phone: 60,
	laptop: 70,
	files: 120,
	'desk-stand': 70,
	speaker: 50
};

/** The storey's floor to ceiling in the city (core/city/interior: 4 m less the slab). */
export const OFFICE_WALL_HEIGHT = 3.7;

/** Wall panel families: `<family>-1`, `-2` and `-4`, a quarter, half and whole panel wide. */
const officeWalls = (families: Readonly<Record<string, readonly [string, string, string]>>) =>
	Object.entries(families).flatMap(([id, [whole, half, quarter]]) =>
		(
			[
				[whole, 4],
				[half, 2],
				[quarter, 1]
			] as const
		).map(([name, n]) => ({
			id: `${id}-${n}`,
			file: `Wall/${name}.glb`,
			height: OFFICE_WALL_HEIGHT,
			origin: 'centre' as const
		}))
	);

/**
 * The office pack ships no licence file: this is its credit, shipped beside the
 * kit. The Standard Unity Asset Store EULA allows the assets in a built product
 * but not redistributing them as assets, so the raw files are never committed
 * (assets/private.md). Committing the baked kit is David's call (2026-12-09, #317: option A).
 */
const OFFICE_LICENCE = `Model Information:
* title:	3D Props - Office Interiors
* source:	https://assetstore.unity.com/packages/3d/props/interior/3d-props-office-interiors-99853
* author:	LAYERLAB

Model License:
* license type:	Standard Unity Asset Store EULA (https://unity.com/legal/as-terms)
* requirements:	Use in a built product; the raw asset files are not redistributed. This is a modified, game-ready derivative.
`;

/** River City's city cars (#1044): our item, its folder and file, its body node and its door nodes. */
const FOUR_DOORS = ['Door_L_swing', 'Door_R_swing', 'Door_L2_swing', 'Door_R2_swing'];
const RIVER_CARS: readonly (readonly [string, string, string, readonly string[]])[] = [
	['hatch', 'city_hatch', 'CityHatch', FOUR_DOORS],
	['ev', 'city_ev', 'CityEV', FOUR_DOORS],
	['classic', 'old_town_classic', 'OldTownClassic', ['Door_L_swing', 'Door_R_swing']],
	['sedan', 'city_sedan', 'CitySedan', FOUR_DOORS],
	['taxi', 'city_taxi', 'CityTaxi', FOUR_DOORS],
	['van', 'city_van', 'CityVan', ['Door_L_swing', 'Door_R_swing', 'Door_L2_slide', 'Door_R2_slide']]
];
const RIVER_WHEELS = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'] as const;
/** What the far hull leaves out: everything seen only through the glass. */
const RIVER_INTERIOR = /^(Interior|.*_Seat|DashScreen|DashGlow)$/;

/** The UN blue of the depots' band and roundel (#446, render/city/supplyView SUPPLY_LOOK.blue). */
const UN_BLUE = '#3f6fae';

/** The depot stores' files (#1213), under EH98_ROOT, and what each leaves out. */
const CHECKPOINT = `${EH98_PACKS.checkpoint.slice(EH98_ROOT.length)}checkpoint/`;
const DEPOT_STORE_FILES: Readonly<Record<(typeof DEPOT_STORES)[number], Partial<KitItem>>> = {
	office: { file: `${CHECKPOINT}structures/container_office.glb`, skip: /^CK_White$/ },
	container: { file: `${CHECKPOINT}structures/container_blue.glb`, skip: /^CK_White$/ },
	generator: { file: `${CHECKPOINT}structures/generator.glb`, skip: /^CK_Yellow$/ },
	mast: { file: `${CHECKPOINT}structures/radio_mast.glb` },
	floodlight: { file: `${CHECKPOINT}structures/floodlight_tower.glb` },
	flag: {
		file: `${CHECKPOINT}props/flag_pole.glb`,
		skip: /^CK_Yellow$/,
		materials: { CK_Olive: { color: UN_BLUE }, CK_Tan: { color: UN_BLUE } }
	},
	crate: { file: `${CHECKPOINT}props/supply_crate.glb`, skip: /^CK_Black$/ },
	pallet: { file: `${CHECKPOINT}props/supply_pallet.glb` },
	ammo: { file: `${CHECKPOINT}props/ammo_crate.glb`, skip: /^CK_Yellow$/ },
	drum: { file: `${CHECKPOINT}props/fuel_drum.glb`, skip: /^CK_Yellow$/ },
	can: { file: `${CHECKPOINT}props/jerry_can.glb` },
	truck: { file: `${CHECKPOINT}vehicles/military_truck.glb`, skip: /^CK_White$/ },
	boxes: {
		file: `${EH98_PACKS.market.slice(EH98_ROOT.length)}props/pallet_boxes.glb`
	}
};

/**
 * The alleys' props (#1216, the city upgrade's N7): each item's file, under the
 * bundle's folder. The Utilities pack's bags, cartons, litter, meters and floor
 * stains, and Tactical City's dumpster. One of each kind of stain: every item
 * is a draw call wherever one is in reach, so near copies (the second oil
 * stain, the other cracks and puddles, the grey bag) stay out (cut variety, not
 * volume). Never the wall grime: rust streaks, damp, grime patches, wall cracks.
 */
export const ALLEY_PROP_FILES: Readonly<Record<string, string>> = {
	dumpster: `${EH98_PACKS.tactical.slice(EH98_ROOT.length)}street/dumpster.glb`,
	bags: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/trash_bags_pile.glb`,
	bag: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/trash_bag_black.glb`,
	baggreen: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/trash_bag_green.glb`,
	cardboard: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/cardboard_flat_stack.glb`,
	box: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/cardboard_box_open.glb`,
	litter: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}clutter/paper_litter.glb`,
	meter: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}electrical/meter_box.glb`,
	junction: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}electrical/junction_box.glb`,
	oil: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}decals/oil_stain_large.glb`,
	crack: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}decals/crack_floor_b.glb`,
	puddle: `${EH98_PACKS.utilities.slice(EH98_ROOT.length)}decals/puddle_medium.glb`
};

/** An EH98 kit's credit, shipped beside it: the bundle has no licence file of its own. */
const EH98_LICENCE = (pack: string, what: string) => `Model Information:
* title:	${pack}, from the Low Poly Everything Bundle (${what})
* source:	https://eh98.itch.io (bought by David)
* author:	EH98

Model License:
* license type:	The bundle's own licence
* requirements:	Use and modify inside a product; no attribution required; the source files
  are never redistributed. This is a modified, game-ready derivative.
`;

/**
 * The venue pieces (#1313, core/city/kits VENUE_PIECES): each cut from one
 * River City venue (one mesh, its furniture merged into its walls) by a box in
 * the file's frame (KitItem.crop, the pack's metres, its root's offset
 * applied), so only the parts wholly inside it come. Measured off the parts'
 * bounds. The hotel's sofa faces -z in the pack, so it is turned. The cafe
 * table's glass vase and its flowers are left out: our bake draws glass opaque.
 */
const VENUE_DIR = 'venues_with_interiors';
const box = (
	min: readonly [number, number, number],
	max: readonly [number, number, number]
): NonNullable<KitItem['crop']> => ({ min, max });
const VENUE_ITEMS: Readonly<Record<VenuePiece, Omit<KitItem, 'id'>>> = {
	planter: {
		file: `${VENUE_DIR}/tower_lobby/tower_lobby.glb`,
		crop: box([-20.85, -0.01, -9.9], [-19.15, 3.1, -8.2])
	},
	'potted-tree': {
		file: `${VENUE_DIR}/grand_hotel/grand_hotel.glb`,
		crop: box([-14.7, -0.01, -6.2], [-13.2, 2.6, -4.65])
	},
	sofa: {
		file: `${VENUE_DIR}/grand_hotel/grand_hotel.glb`,
		crop: box([-13.05, -0.01, 2.65], [-9.55, 0.9, 3.6]),
		yaw: 180
	},
	'coffee-table': {
		file: `${VENUE_DIR}/grand_hotel/grand_hotel.glb`,
		crop: box([-10.62, -0.01, 0.75], [-8.98, 0.45, 1.6])
	},
	'bistro-set': {
		file: `${VENUE_DIR}/cafe_rosa/cafe_rosa.glb`,
		crop: box([-3.32, -0.01, 2.4], [-2.48, 1.2, 4.15]),
		skip: /^RC_(clear|fl_|leaf)/
	},
	'dining-set': {
		file: `${VENUE_DIR}/restaurant_la_riva/restaurant_la_riva.glb`,
		crop: box([-5.95, -0.01, 2.2], [-4.85, 1.0, 4.15])
	},
	// The long pieces (#1313, part 3): wider than a lobby section or a 6 m shop.
	// The tower lobby's curved oak desk, its open side (the receptionist's) on -z;
	// the screen floating in front of it is left out.
	'desk-curved': {
		file: `${VENUE_DIR}/tower_lobby/tower_lobby.glb`,
		crop: box([-3.8, -0.01, 2.0], [3.8, 1.2, 4.95])
	},
	// The Grand Hotel's front desk: wainscot, a marble top and a brass rail.
	'desk-long': {
		file: `${VENUE_DIR}/grand_hotel/grand_hotel.glb`,
		crop: box([-4.06, -0.01, -4.17], [4.06, 1.12, -3.27])
	},
	// Cafe Rosa's counter with its cups, coffee machine and pastry case: the
	// case's glass left out (drawn opaque it would hide the pastries).
	'cafe-counter': {
		file: `${VENUE_DIR}/cafe_rosa/cafe_rosa.glb`,
		crop: box([-5.56, -0.01, -3.97], [2.16, 1.62, -3.06]),
		skip: /^RC_clear$/
	},
	// Its cup shelf on the wall behind, three boards of cups from 1.6 m: the
	// syrup bottles left out (3,000 triangles for a row of bottles).
	'cup-shelf': {
		file: `${VENUE_DIR}/cafe_rosa/cafe_rosa.glb`,
		crop: box([-5.56, 1.55, -6.2], [2.16, 3.2, -5.7]),
		skip: /^RC_bottle/
	},
	// La Riva's bar with its four velvet stools in front.
	bar: {
		file: `${VENUE_DIR}/restaurant_la_riva/restaurant_la_riva.glb`,
		crop: box([1.44, -0.01, -4.36], [7.26, 1.12, -2.8])
	},
	// The bakery's display counter: its pastries under a glass case (the glass
	// left out) and the till at its end.
	'bakery-display': {
		file: `${VENUE_DIR}/bakery/bakery.glb`,
		crop: box([-3.06, -0.01, -1.67], [4.66, 1.62, -0.77]),
		skip: /^RC_clear$/
	}
};

/**
 * Each pre-built building's rooms (#1295, KitItem.hollow): the box inside its
 * outer walls' inner faces, from its floor to under its roof slab, in the
 * pack's metres. Whatever lies wholly in it is cut away.
 */
export const PREFAB_HOLLOW: Readonly<Partial<Record<PrefabId, NonNullable<KitItem['hollow']>>>> = {
	// Walls 0.3 m thick round a 20 x 14 m plan; the roof slab from 7.98 m.
	bank: { min: [-9.7, -0.01, -6.7], max: [9.7, 7.98, 6.7] },
	// Its floor's marble to the walls' inner faces, 39.4 x 11.4 m; the roof slab from 9.5 m.
	city_hall: { min: [-19.7, -0.01, -5.7], max: [19.7, 9.48, 5.7] },
	// The shop floors' tiles, 54.4 x 11.4 m; the upper storey's ceiling at 7.9 m.
	shops_row: { min: [-27.2, -0.01, -5.7], max: [27.2, 7.88, 5.7] },
	// The flats' floors, 35.4 x 13.4 m; the top storey's ceiling at 13.8 m.
	apartments: { min: [-17.7, -0.01, -6.7], max: [17.7, 13.78, 6.7] },
	// The shed's slab, 33.4 x 25.4 m; the roof from 8 m, its lamps hung under it kept.
	warehouse: { min: [-16.7, -0.01, -12.7], max: [16.7, 7.98, 12.7] },
	// The pavilion's floor, 14 x 10 m, under its roof at 4 m; its terrace stays.
	cafe_pavilion: { min: [-7, -0.01, -5], max: [7, 3.98, 5] }
	// The parking garage has no rooms: it is open-sided, its decks seen through.
};

/**
 * What a walk-in pre-built building keeps of its rooms (#1381, KitItem.hollowKeep):
 * the inner frames of the doors the city gives it none of, round the leaf its
 * stand-in shuts them with (core/city/prefabs OPEN_PREFABS). The
 * bank's back door (on its -z wall) and side door (on its +x wall), in the pack's metres.
 */
const OPEN_HOLLOW_KEEP: Readonly<Partial<Record<PrefabId, NonNullable<KitItem['hollowKeep']>>>> = {
	bank: [
		{ min: [-6.3, -0.01, -6.71], max: [-4.9, 2.4, -6.65] },
		{ min: [9.65, -0.01, 3.3], max: [9.71, 2.4, 4.7] }
	]
};

/**
 * A walk-in pre-built building's rooms (#1381): inside its outer walls' inner
 * faces, from its floor to its top ceiling's underside, in the pack's metres,
 * measured off the model (the shops row, city hall and the flats have walls of
 * two 15 cm skins, so their inner faces lie 15 cm inside `PREFAB_HOLLOW`'s).
 * The model's own inside walls stand in it, run 1 to 3 cm into its outer walls
 * or its slab, so the hollow, which drops only what lies wholly inside, leaves
 * them; core gives them no collision (its floors, rooms and stair are the
 * city's, core/city/interior). So whatever of the model is still in its rooms is
 * cut away ({@link roomsCut}), clipped to their faces: the party walls, the
 * stair cores, the corridor walls, a lamp's rod. Its frames kept
 * (`OPEN_HOLLOW_KEEP`) are spared. tools/assets/openRooms.test.ts reads the
 * committed model and holds every one of them to it.
 */
export const OPEN_ROOMS: Readonly<
	Record<OpenPrefabId, { x0: number; x1: number; z0: number; z1: number; ceiling: number }>
> = {
	// Walls 0.3 m thick round its 20 x 14 m plan; its roof's ceiling at 7.7 m.
	bank: { x0: -9.7, x1: 9.7, z0: -6.7, z1: 6.7, ceiling: 7.7 },
	// Its glazing's frames' inner faces, 6.925 and 4.925 m out; its roof's underside at 4 m.
	cafe_pavilion: { x0: -6.925, x1: 6.925, z0: -4.925, z1: 4.925, ceiling: 4 },
	// Two skins, the inner from 5.85 and 27.35 m out; its top ceiling at 7.6 m.
	shops_row: { x0: -27.35, x1: 27.35, z0: -5.85, z1: 5.85, ceiling: 7.599 },
	// Two skins, the inner from 6.85 and 17.85 m out; its top ceiling at 13.5 m.
	apartments: { x0: -17.85, x1: 17.85, z0: -6.85, z1: 6.85, ceiling: 13.5 },
	// Two skins, the inner from 5.85 and 19.85 m out; its upper hall's ceiling at 9.2 m.
	city_hall: { x0: -19.85, x1: 19.85, z0: -5.85, z1: 5.85, ceiling: 9.2 }
};

/**
 * The cut that clears a walk-in model's rooms (#1381, OPEN_ROOMS): 1 cm inside
 * its walls' faces and under its ceiling, from just over its floor's tiles
 * (0.11 m, under our ground floor's top: core/city/interior GROUND). What it
 * leaves of a wall it cuts is a stub 1 to 3 cm long, inside the wall's skin
 * or our floor or ceiling.
 */
export function roomsCut(id: OpenPrefabId): NonNullable<KitItem['cuts']>[number] {
	const r = OPEN_ROOMS[id],
		e = 0.01;
	return {
		min: [r.x0 + e, 0.11, r.z0 + e],
		max: [r.x1 - e, Math.round((r.ceiling - e) * 1e4) / 1e4, r.z1 - e]
	};
}

/** A doorway cut (#1381, KitItem.cuts) round `u` on a front wall: `half` wide each side, from `sill` to `head`, through the wall from `z0` to `z1`. */
const doorway = (u: number, half: number, sill: number, head: number, z0: number, z1: number) => ({
	min: [Math.round((u - half) * 1e4) / 1e4, sill, z0] as const,
	max: [Math.round((u + half) * 1e4) / 1e4, head, z1] as const
});

/**
 * The openings cut through a walk-in pre-built building's walls (#1381,
 * KitItem.cuts), in the pack's metres: first its street doorways, one per
 * street door (core/city/prefabs OPEN_PREFABS `enter.doors`, in order), each
 * cut to our door's opening at the model's scale (core/city/openPrefabs.checks
 * DOORWAYS), from just over its floor's tiles (0.11 m) to 3.0 m over its
 * ground at that scale, through the front wall's skins, its old frame inside
 * the cut; then anything else its rooms' cut would leave standing in them.
 *  - The shops row: its five shop doors (1.6 x 2.5 m) made 2.5 x 3.0 m round
 *    their middles, the second from the end moved 10 cm clear of the next
 *    window's sill and the last 5 cm clear of the end wall and its menu board.
 *  - The flats (at 1.152): the front door (1.4 x 2.5 m) made 2.5 x 3.0 m; and the
 *    stair core behind it, its walls and posts up through the floors, which
 *    the hollow leaves (they join the headhouse over the roof).
 *  - City hall: its front door (2.4 x 2.8 m) made 2.6 x 3.0 m, as the bank's.
 */
const OPEN_CUTS: Readonly<Partial<Record<PrefabId, NonNullable<KitItem['cuts']>>>> = {
	shops_row: [-20.75, -7.25, 6.25, 18.85, 25.9].map((u) => doorway(u, 1.25, 0.11, 3, 5.75, 6.2)),
	apartments: [
		doorway(0, 1.25 / 1.152, 0.11, Math.round((3 / 1.152) * 1e4) / 1e4, 6.78, 7.22),
		{ min: [-1.55, -0.01, 1.15], max: [1.55, 13.81, 6.8] }
	],
	city_hall: [doorway(0, 1.3, 0.11, 3, 5.75, 6.25)]
};

/**
 * The walk-in buildings' coarse copies (#1381, `<id>.far`), simplified toward
 * this many triangles: about a quarter of the model's, so the three big ones
 * cost the kit less than their whole selves twice over. The bank and the cafe
 * keep every triangle, as their first slice baked them.
 */
const OPEN_FAR: Readonly<Partial<Record<PrefabId, number>>> = {
	shops_row: 6000,
	apartments: 5000,
	city_hall: 2500
};

/**
 * What each pre-built building leaves out by source material (KitItem.skip).
 * The parking garage's seven parked cars (#1295, David: "just remove any cars"):
 * their bodies, glass, lights, tyres, wheels and trim. In this model no other
 * part wears these (measured from the source: every one of them lies inside
 * the parking bays, x -6.4 to -0.6 m).
 */
const PREFAB_SKIP: Readonly<Partial<Record<PrefabId, RegExp>>> = {
	parking_garage: /^(TC_Car\w+|TC_GlassDark|Headlight|Taillight|TC_Black|TC_Rubber|TC_Steel)$/
};

/** The shop fixtures' files (#1218), by our name: each under its pack's folder. */
const SHOP_FIXTURE_FILES: Readonly<Record<ShopFixture, string>> = (() => {
	const mk = (file: string) => `${EH98_PACKS.market.slice(EH98_ROOT.length)}fixtures/${file}.glb`;
	const tc = (file: string) => `${EH98_PACKS.tactical.slice(EH98_ROOT.length)}interior/${file}.glb`;
	return {
		checkout: mk('checkout_counter'),
		gondola: mk('shelf_gondola'),
		endcap: mk('shelf_end_cap'),
		bakery: mk('bakery_case'),
		deli: mk('deli_counter'),
		freezer: mk('freezer_chest'),
		baskets: mk('basket_stack'),
		coffeebar: tc('coffee_bar'),
		cafetable: tc('cafe_table'),
		barberchair: tc('barber_chair'),
		counter: tc('shop_counter')
	};
})();

/**
 * The homes' furniture's files (#1290), by our name, under the Mega Kit's
 * `interiors/`, and the turn that faces each front to +z: the pack draws its
 * sofas, armchairs, beds and TV toward +z but its cabinets, shelves, chairs and
 * kitchen pieces toward -z (their handles, the oven's window and the chair's
 * back say so: measured off the raw files).
 */
const ROOM_PIECE_FILES: Readonly<Record<RoomPiece, { file: string; yaw?: number }>> = (() => {
	const mk = (name: string, yaw?: number) => ({
		file: `interiors/${name}/${name}.glb`,
		...(yaw !== undefined ? { yaw } : {})
	});
	return {
		sofa: mk('sofa'),
		armchair: mk('armchair'),
		'coffee-table': mk('coffee_table'),
		'tv-unit': mk('tv_unit'),
		rug: mk('rug'),
		'floor-lamp': mk('floor_lamp'),
		bookshelf: mk('bookshelf', 180),
		plant: mk('potted_plant'),
		'wall-art': mk('wall_art'),
		'dining-table': mk('dining_table'),
		'dining-chair': mk('dining_chair', 180),
		counter: mk('kitchen_counter', 180),
		sink: mk('kitchen_sink', 180),
		stove: mk('kitchen_stove', 180),
		fridge: mk('fridge', 180),
		'wall-cabinet': mk('wall_cabinet', 180),
		bed: mk('bed_double'),
		nightstand: mk('nightstand', 180),
		wardrobe: mk('wardrobe', 180),
		dresser: mk('dresser', 180)
	};
})();

/**
 * The flats' finish (#1313): the Mega Kit's wall panel, floors and window sill,
 * each where the pack put it ('pack' origin), so a wall's body stays centred on
 * its line and a floor tile's top on the floor. Turned so the panel's skirting
 * faces +z. The pack draws its doorway (`wall_door`) and window (`wall_window`)
 * shut, a plate across the opening, so only the window's sill is cut from them.
 */
/** The flats' walls and trim in the pack's own warm cream and oak, not the facades' tint slots. */
const PACK_COLOURS: Readonly<Record<string, MaterialStyle>> = { WallWarm: {}, Skirting: {} };
const ROOM_SHELL_ITEMS: Readonly<Record<RoomShellPiece, KitItem>> = {
	wall: {
		id: 'wall',
		file: 'interiors/wall/wall.glb',
		origin: 'pack',
		yaw: 180,
		// The pack's 2.8 m wall to our 3.7 m storey, the skirting kept as it is.
		raiseAbove: { from: 2.2, to: 3.7 },
		materials: PACK_COLOURS
	},
	skirting: {
		id: 'skirting',
		file: 'interiors/wall/wall.glb',
		origin: 'pack',
		yaw: 180,
		skip: /^WallWarm$/,
		materials: PACK_COLOURS
	},
	'floor-wood': { id: 'floor-wood', file: 'interiors/floor_wood/floor_wood.glb', origin: 'pack' },
	'floor-tiles': {
		id: 'floor-tiles',
		file: 'interiors/floor_tiles/floor_tiles.glb',
		origin: 'pack'
	},
	sill: {
		id: 'sill',
		file: 'interiors/wall_window/wall_window.glb',
		// The sill alone: the wall, the plate behind the glass and the mullion left out.
		crop: { min: [-0.85, 0.88, -0.17], max: [0.85, 0.96, 0.17] },
		materials: PACK_COLOURS
	}
};

/** The bunker dressing's files (#1214), by our name: each under its pack's folder. */
const BUNKER_DRESS_FILES: Readonly<Record<(typeof BUNKER_DRESS)[number], string>> = (() => {
	const under = (pack: keyof typeof EH98_PACKS, file: string) =>
		`${EH98_PACKS[pack].slice(EH98_ROOT.length)}${file}.glb`;
	const ut = (file: string) => under('utilities', file);
	const kb = (file: string) => under('kitbash', file);
	return {
		'pipe-m-050': ut('pipes/pipe_m_050'),
		'pipe-m-100': ut('pipes/pipe_m_100'),
		'pipe-m-200': ut('pipes/pipe_m_200'),
		'pipe-m-elbow': ut('pipes/pipe_m_elbow'),
		'pipe-m-tee': ut('pipes/pipe_m_tee'),
		'pipe-m-clamp': ut('pipes/pipe_m_clamp'),
		'pipe-m-hanger': ut('pipes/pipe_m_hanger'),
		'valve-m-gate': ut('pipes/valve_m_gate'),
		'pipe-l-200': ut('pipes/pipe_l_200'),
		'pipe-l-elbow': ut('pipes/pipe_l_elbow'),
		'pipe-l-tee': ut('pipes/pipe_l_tee'),
		'pipe-l-clamp': ut('pipes/pipe_l_clamp'),
		tray: ut('electrical/cable_tray_200'),
		'tray-cables': ut('electrical/tray_cables_200'),
		'tray-hanger': ut('electrical/tray_hanger'),
		'breaker-panel': ut('electrical/breaker_panel'),
		cabinet: ut('electrical/electrical_cabinet'),
		'meter-box': ut('electrical/meter_box'),
		'wall-lamp': ut('electrical/wall_lamp'),
		beacon: ut('electrical/warning_beacon'),
		'panel-access': kb('Panels/kb_panel_access'),
		'panel-vented': kb('Panels/kb_panel_vented'),
		'panel-hatch': kb('Panels/kb_panel_hatch_round'),
		'ladder-rungs': kb('Trims/kb_ladder_rungs'),
		'kick-plate': kb('Trims/kb_kick_plate'),
		'pallet-rack': under('market', 'props/pallet_rack'),
		'pallet-boxes': under('market', 'props/pallet_boxes'),
		'oil-stain': ut('decals/oil_stain_large'),
		crack: ut('decals/crack_floor_a')
	};
})();

/** The hold join's files (#1217), by our name: each under its pack's folder. */
/** The Kitbash part each piece of the Prometheus's deck hardware is (#2457). */
const DECK_GEAR_FILES: Readonly<Record<(typeof DECK_GEAR_ITEMS)[number], string>> = {
	plate: 'Panels/kb_panel_armor_a',
	vented: 'Panels/kb_panel_vented',
	tank: 'Hydraulics/kb_tank_horizontal',
	canister: 'Hydraulics/kb_gas_canister',
	mushroom: 'Vents_Exhausts/kb_vent_mushroom',
	scoop: 'Vents_Exhausts/kb_intake_scoop',
	fan: 'Vents_Exhausts/kb_fan_square',
	heatsink: 'Vents_Exhausts/kb_heat_sink',
	dish: 'Antennas_Sensors/kb_dish_large',
	mast: 'Antennas_Sensors/kb_mast',
	radar: 'Antennas_Sensors/kb_radar_panel',
	greeble: 'Greebles/kb_greeble_boxes_a',
	stack: 'Greebles/kb_greeble_stack',
	pipes: 'Greebles/kb_tube_bank',
	light: 'Antennas_Sensors/kb_light_bar'
};

const HOLD_JOIN_FILES: Readonly<Record<(typeof HOLD_JOIN_ITEMS)[number], string>> = (() => {
	const under = (pack: keyof typeof EH98_PACKS, file: string) =>
		`${EH98_PACKS[pack].slice(EH98_ROOT.length)}${file}.glb`;
	const kb = (file: string) => under('kitbash', file);
	return {
		plate: kb('Panels/kb_panel_armor_a'),
		'plate-b': kb('Panels/kb_panel_armor_b'),
		'plate-vented': kb('Panels/kb_panel_vented'),
		louvre: kb('Vents_Exhausts/kb_vent_louvre'),
		radiator: kb('Vents_Exhausts/kb_radiator'),
		greeble: kb('Greebles/kb_greeble_boxes_a'),
		piston: kb('Hydraulics/kb_piston_long'),
		pipe: under('utilities', 'pipes/pipe_l_200')
	};
})();

/** The Destructible Props pack's files (#1210), by our name: each whole, and `<file>_fractured` its pieces. */
const BREAK_PROP_FILES: Readonly<Record<(typeof BREAK_PROPS)[number], string>> = {
	crate: 'wood/crate_small',
	'crate-large': 'wood/crate_large',
	'crate-long': 'wood/crate_long',
	carton: 'misc/cardboard_box',
	pallet: 'wood/pallet',
	barrier: 'stone/concrete_barrier'
};

/** The rooftop plant's files (#1215), by our name, under the Utilities & Grime pack. */
const ROOF_PLANT_FILES: Readonly<Record<RoofPlantItem, string>> = {
	'duct-2': 'ducts/duct_200',
	'duct-up': 'ducts/duct_elbow_up',
	'duct-end': 'ducts/duct_grille_end',
	louvre: 'ducts/vent_louvre_large',
	ventilator: 'ducts/roof_ventilator',
	transformer: 'electrical/transformer_cabinet',
	cabinet: 'electrical/electrical_cabinet',
	'pipe-2': 'pipes/pipe_l_200',
	'pipe-elbow': 'pipes/pipe_l_elbow',
	'pipe-stand': 'pipes/pipe_l_stand',
	'pipe-cap': 'pipes/pipe_l_cap'
};

/**
 * What stands inside a cabinet behind its shut doors (#1215): the breakers,
 * labels and cable ends no one sees, left out. Each material named only inside.
 */
const ROOF_PLANT_INSIDES: Partial<Record<RoofPlantItem, RegExp>> = {
	transformer: /^UT_(BoxDark|White)$/,
	cabinet: /^UT_(BoxDark|White|Cable|CableRed|CableOrange)$/
};

/** The products' files (#1061), by our name. */
const SHOP_GOOD_FILES: Readonly<Record<(typeof SHOP_GOODS)[number], string>> = {
	can: 'canned_food',
	soda: 'soda_can',
	cereal: 'cereal_box',
	juice: 'juice_bottle',
	milk: 'milk_carton',
	pasta: 'pasta_box',
	chips: 'chips_bag',
	jam: 'jam_jar'
};

/** The accent trees' files (#1045), by our name. */
const JS_TREE_FILES: Readonly<Record<(typeof JS_TREES)[number], string>> = {
	sakura: 'sakura_tree',
	maple: 'maple_tree',
	niwaki: 'pine_niwaki'
};
/** The landmarks' folders (#1045), by our name. */
const RC_LANDMARK_FILES: Readonly<Record<(typeof RC_LANDMARKS)[number], string>> = {
	bandstand: 'bandstand',
	rotunda: 'rotunda',
	statue: 'statue',
	ring: 'ring_sculpture'
};

export const KITS: readonly KitConfig[] = [
	// River City's six cars (#1044, David's answer 7 on the city upgrade: every car
	// is one of these). Real size, as the pack made them. Each is cut three ways:
	//  - `<car>`: doors shut, its wheels rebuilt as tyres and flat rims (not
	//    simplified: #330);
	//  - `<car>.open`: the driver's door swung 60 degrees on its hinge (#336's
	//    "door left open");
	//  - `<car>.far`: the box hull past the car's reach, as every car has: no
	//    interior, its glass an opaque colour of the box.
	// Both near cuts keep the pack's interior (seats, dash, wheel) behind
	// see-through light-blue glass (#1081, David's B on #1078).
	// The pack's fronts are at -z (its README says +z): turned half round.
	// Driver's seat on the pack's -x, kept: left-hand drive, as EH98 drew them.
	{
		id: 'rivercars',
		source: `${EH98_PACKS.river}models/vehicles_city/`,
		private: true,
		scale: 1,
		licence: EH98_LICENCE(
			'River City',
			'the six city cars, cut into a closed car, a car with its door open and a box hull'
		),
		items: RIVER_CARS.flatMap(([id, file, body, doors]) => {
			const car: KitItem = {
				id,
				file: `${file}/${file}.glb`,
				yaw: 180,
				wheels: { nodes: RIVER_WHEELS, tyre: /^Tire$/, rim: /_Rim/ }
			};
			return [
				{ ...car, pivots: [...doors, ...RIVER_WHEELS] },
				// Framed by the car shut, so its body stands where the shut car's does.
				{
					...car,
					id: `${id}.open`,
					swing: { node: 'Door_L_swing', degrees: 60 },
					frame: [body, ...doors, ...RIVER_WHEELS]
				},
				{ ...car, id: `${id}.far`, skip: RIVER_INTERIOR, hull: true }
			];
		}),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.river,
		materials: {
			// Light blue, the old cars' (#1081): see-through on the near cars (its own
			// primitive, drawn blended), an opaque colour of the far hull's box.
			FlyerGlass: { color: '#9ccce3', slot: 'glass' },
			// Lit for the hazards (#807): head, tail and the taxi's roof sign.
			Headlight: { lit: true },
			Taillight: { lit: true },
			// The dash, seen through the glass: not a lamp.
			DashScreen: { lit: false },
			DashGlow: { lit: false }
		}
	},
	// Intersections: the corner signal and a crossing light, every one held on
	// red (Taste.md, #243: a city stopped in a rush), the amber and green dark.
	{
		id: 'lights',
		source: 'assets/private/3d_traffic_lights_low_poy/scene.gltf',
		private: true,
		// The pack's signal stands 10.25 units; the city's stood 6.5 m.
		scale: 6.5 / 10.25,
		items: withStandIns(
			[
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
			// Past 90 m (budget.ts): a lit red dot on a post.
			{ '.far': 120 }
		),
		maxTextureSize: 128,
		pastel: 0,
		saturation: 1,
		materials: {
			'Material.001': { color: '#3e4a4c' },
			'Material.007': { color: '#ff4a3c', lit: true },
			'Material.002': { color: '#8a6a2a' },
			'Material.003': { color: '#2f5a44' },
			'red-removebg-preview': { lit: true },
			// The walk symbol glows green in the pack: held dark, as the amber and green are.
			symmbol_png: { lit: false }
		}
	},
	// Street furniture: benches, bins, a bus shelter, signs, and the clutter of
	// an evacuation (cones, barrels, barriers). Modelled at real size.
	{
		id: 'street',
		source: 'assets/private/free_lowpoly_city_props_pack__by_maha/scene.gltf',
		private: true,
		scale: 1,
		// Past 60 m (budget.ts), each at most 120 triangles: a few pixels high.
		items: withStandIns(
			[
				{ id: 'bench', nodes: ['Object_80'], yaw: 90 }, // Faces -z as baked: turned at placement (#1155, core/city/kits ITEM_FRONTS).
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
			{ '.far': 120 }
		),
		maxTextureSize: 256,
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
				nodes: ['FullDetailedMesh_Base_0', 'FullDetailedMesh_Glass_0', 'FullDetailedMesh_Display_0']
			}
		],
		maxTextureSize: 512,
		...SOFT,
		materials: { Glass: { color: '#9fc4d6' }, Display: { lit: true } }
	},
	// Street trees and the parks' (PolyOne Studio, CC-BY): at the pack's size.
	{
		id: 'trees',
		source: 'assets/source/props/free_pack_-_tree/scene.gltf',
		private: false,
		scale: 1,
		// Past 70 m (budget.ts) a tree is a 160-triangle one; past 220 a 24-triangle
		// outline, so the parks and medians still read from the roofs.
		items: withStandIns(
			[
				{ id: 'pine', nodes: ['SM_FreeTree_05_Free_Tree_M_0'] },
				{ id: 'fir', nodes: ['SM_FreeTree_06_Free_Tree_M_0'] },
				{ id: 'spruce', nodes: ['SM_FreeTree_02_Free_Tree_M_0'] },
				{ id: 'sapling', nodes: ['SM_FreeTree_03_Free_Tree_M_0'] }
			],
			{ '.mid': 160, '.far': 24 }
		),
		maxTextureSize: 128,
		// The pack's own greens (#330). #318 lifted them 55% because they read a
		// deep forest green, but that was the game reading the texture as linear
		// (kitView.ts); read as stored, they are the pack's light spring green.
		...SOFT
	},
	// The grove (#632): Lux Art Studios' ten stylized trees, sealed (their licence
	// forbids any extractable form). tools/assets/blender/grove.py cuts each from
	// Trees.blend to the lightest old tree's cost at every reach (near, .mid,
	// .far), stands it on its trunk's foot and brings it to the city's heights.
	{
		id: 'grove',
		source: 'assets/private/lux_vegetation/grove.glb',
		private: true,
		sealed: { title: 'Vegetation Stylized Kit, ten trees (Lux Art Studios)' },
		origin: 'pack',
		scale: 1,
		items: GROVE_TREES.flatMap((id) =>
			['', '.mid', '.far'].map((lod) => ({ id: `${id}${lod}`, nodes: [`${id}${lod}`] }))
		),
		maxTextureSize: 256,
		pastel: 0,
		saturation: 1,
		licence: GROVE_CREDIT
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
		// The same swatch sheet as the furniture: shrunk, the box's peach blended
		// with its neighbours to a dull brown (#330).
		atlas: true,
		maxTextureSize: 256,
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
		atlas: true,
		...SOFT,
		materials: { Cozy_Living_Room_E: { lit: true } }
	},
	// The offices inside Macross City's buildings (#317): LAYERLAB's "3D Props -
	// Office Interiors", one glb per prop as David exported them from Unity.
	// Modelled in metres at a person's scale (a desk top at 0.76 m), so no
	// rescale. Every item keeps the pack's pivot, so a desk's pedestal and its
	// open drawer, and the offsets read off the pack's Group layouts
	// (core/city/office.ts), line up. All one palette sheet with painted decals
	// (keyboards, papers, charts): kept at full size and lossless, the drawing's
	// colours as the pack has them, with the city's light pastel nudge.
	{
		id: 'office',
		source: 'assets/private/office_interiors/',
		private: true,
		licence: OFFICE_LICENCE,
		scale: 1,
		origin: 'pack',
		items: [
			...officeProps({
				desk: 'desk2',
				'desk-wide': 'desk5 (6)',
				// The Group layouts' own desks (#356): a back-to-back pair under one
				// partition, an L-shaped corner desk, and the shelf over a desk.
				'desk-booth': 'desk3',
				'desk-corner': 'desk1',
				shelf: 'shelf2',
				reception: 'information desk',
				chair: 'chair1',
				'chair-blue': 'chair2',
				'chair-red': 'chair3',
				'chair-plain': 'chair4',
				'chair-stack': 'chair5',
				'cabinet-low': 'cabinet1',
				'cabinet-mid': 'cabinet2',
				'cabinet-tall': 'cabinet3',
				bookshelf: 'bookshelf',
				copier: 'photocopier',
				cooler: 'water purifier',
				plant: 'flower3',
				flower: 'flower1',
				whiteboard: 'whiteboard',
				board: 'board2',
				canvas: 'canvas',
				frame: 'frame',
				clock: 'clock',
				armchair: 'sofa1',
				'armchair-wide': 'sofa2',
				'armchair-blue': 'sofa3',
				'armchair-green': 'sofa4',
				'table-low': 'table1',
				'table-high': 'table2',
				'table-square': 'table3',
				'table-long': 'table4',
				counter: 'sink',
				coffee: 'coffee machine',
				microwave: 'microwave range',
				bin: 'trashcan',
				carton: 'box1',
				'carton-small': 'box2',
				rug: 'rug1',
				'rug-wide': 'rug2',
				monitor: 'monitor',
				keyboard: 'keyboard',
				mouse: 'mouse',
				cup: 'cup1',
				mug: 'cup2',
				takeaway: 'takeout coffee ',
				paper: 'paper',
				laptop: 'notebook',
				notebook: 'notebook1',
				books: 'books',
				'books-stack': 'books2',
				files: 'file books',
				file: 'file book1',
				phone: 'telephone',
				calculator: 'calculator',
				pad: 'desk pad',
				'desk-stand': 'desk stand',
				speaker: 'speaker',
				crumple: 'trash'
			}),
			// The pedestal under a desk, and its top drawer on its own to pull open.
			{ id: 'pedestal', file: 'Prop/drawer.glb', nodes: ['drawer 1', 'drawer02'] },
			{ id: 'pedestal-drawer', file: 'Prop/drawer.glb', nodes: ['drawer01'] },
			// Wall finishes (#317): the pack's plain panels, three widths a family,
			// cut to the city's storey (3.7 m floor to ceiling, the pack's 4.32).
			...officeWalls({
				'wall-a': ['04_wall', '03_wall', '00_wall'],
				'wall-b': ['12_wall', '11_wall', '18_wall'],
				'wall-c': ['22_wall', '24_wall', '26_wall']
			})
		],
		maxTextureSize: 1024,
		lossless: true,
		...SOFT
	},
	// Four Zentraedi from tipatat's "SD Macross Collection" (#436, #2047,
	// CC-BY-4.0, CREDITS.md): the battle pods' figures (core/foes/pods), and
	// the debug viewer (`?kit=sd_macross`, render/city/kitViewer.ts) loads them.
	//
	// Provenance. David's download (sd_macross_collection.zip, Sketchfab, 2018)
	// is one glTF of 21 super-deformed figures standing on a display, its 21
	// top-level groups unnamed (`group_<n>` under RootNode). Three were picked
	// from a rendered contact sheet (#436) and each cut out as its own glb in
	// assets/source/sd_macross/: the group's world transforms baked in, turned
	// so its front faces +z, its feet on y = 0 with the origin between them,
	// scaled to the machine's full-size height (SD proportions kept), and its
	// primitives joined by material (6 to 8 flat colours, no textures):
	//   regult  group_1451506519, front seen from azimuth 180: the Regult, the
	//           Tactical Battle Pod, in a missile-carrier fit (two launchers on
	//           its back); 18.67 m, the Compendium's light missile carrier.
	//   glaug   group_1100134371, front at azimuth 135: the Glaug, the Officer's
	//           Pod; 16.55 m (Compendium). Its cannon reaches 12 m ahead.
	//   miriya  group_440105627, front at azimuth 180: Miriya's Female Power
	//           Armor (Queadluun-Rau) in her red; 16.75 m, Canon.md's figure.
	//           group_1801285983 is the same armour in blue, a squad machine:
	//           not cut (#2047), it would read as the endless boss, Miriya's
	//           armour in the Quadrono's blue (#1831).
	//   battlesuit group_1424213326, front at azimuth 180, cut the same way
	//           (#2047): the Male Power Armor (Canon.md, the Nousjadeul-Ger),
	//           green, a gun in its left hand; 16.40 m (Compendium).
	// The rest of the collection is not committed.
	{
		id: 'sd_macross',
		source: 'assets/source/sd_macross/',
		private: false,
		scale: 1,
		origin: 'pack',
		items: [
			{ id: 'regult', file: 'regult.glb' },
			{ id: 'glaug', file: 'glaug.glb' },
			{ id: 'miriya', file: 'miriya.glb' },
			{ id: 'battlesuit', file: 'battlesuit.glb' }
		],
		maxTextureSize: 64,
		// The figures' own flat colours, unlifted: they are not the city's props.
		pastel: 0,
		saturation: 1
	},
	// The city's pickups (#539): David's five CC-BY-4.0 downloads from Sketchfab
	// (CREDITS.md), each replacing a stand-in once made in code, and each at that
	// stand-in's size. Their sources sit in the git-ignored assets/private/, as
	// the Standard packs' do: their textures alone run to 50 MB. Each is cut to
	// a few hundred triangles at most, one texture, one draw call; fetched only
	// when a run lays its pickups out (PICKUP_KITS).
	//
	// Minmei's tape (#450): "Holotape" by C.U.V, re-lettered IDOL and tinted
	// (tools/assets/tape.ts), half again a real tape's size.
	{
		id: 'doll',
		source: 'assets/private/doll/doll.glb',
		private: true,
		scale: 1,
		items: [{ id: 'doll', nodes: ['geometry_0'], height: 0.45, maxTriangles: 980, whole: true }],
		maxTextureSize: 256,
		licence:
			"Doll: David's own model, generated with Gemini.\nSource: assets/models/Powerups/doll.glb\nSupplied and authorised by David for use in Robotech.\n",
		...SOFT
	},
	{
		id: 'tape',
		source: 'assets/private/minmei_disc/scene.gltf',
		private: true,
		scale: 1,
		items: [{ id: 'tape', nodes: ['Holotape_Holotape_0'], length: 0.15, maxTriangles: 160 }],
		repaint: repaintTape,
		maxTextureSize: 256,
		...SOFT
	},
	// The stereo the tape plays on (#450): "Boombox" by vaedskalw, as wide as
	// the deck and speakers it replaces. Its green display (the pack's text,
	// lit) is its own item, drawn only while the tape plays.
	{
		id: 'boombox',
		source: 'assets/private/boombox/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{ id: 'boombox', nodes: ['Object_4'], length: 1.4, yaw: -90, maxTriangles: 400 },
			{ id: 'display', nodes: ['Object_6'], frame: ['Object_4'], length: 1.4, yaw: -90 }
		],
		maxTextureSize: 256,
		...SOFT,
		// The pack's black outline shell: the city inks its own.
		materials: { OutLine: { drop: true } }
	},
	// The depots' repair kit (#756, replacing #446's code box): "Toolbox
	// Photoscan LOWPOLY" by sixonetwo on Fab, CC BY 4.0 per David (#758; the
	// public listing shows no licence). 440 triangles as supplied, so it is only
	// scaled to the old kit's length; its 2048 textures are shrunk.
	{
		id: 'repairkit',
		source: 'assets/private/repair_kit/repair_kit.glb',
		private: true,
		scale: 1,
		items: [{ id: 'repairkit', nodes: ['Object_2'], length: 0.56, maxTriangles: 220, whole: true }],
		maxTextureSize: 256,
		licence: REPAIRKIT_CREDIT,
		...SOFT
	},
	// The targeting beacon (#927): "Antenna SciFi" by Luciano O. Mollo
	// (CC-BY-4.0, CREDITS.md), a dish on a squat base, cut to a few hundred
	// triangles and its 2048 texture shrunk; sized to be carried in one hand.
	{
		id: 'beacon',
		source: 'assets/private/beacon/scene.gltf',
		private: true,
		scale: 1,
		items: [{ id: 'beacon', nodes: ['Object_2'], height: 0.5, maxTriangles: 900, whole: true }],
		maxTextureSize: 256,
		...SOFT
	},
	// The Destroid of the targeting beacon's strike (#927): David's download of
	// "Sd Macross Monster Destroid" by tipatat (CC-BY-4.0, CREDITS.md), the same
	// artist's SD style as the battle pods. About 7,000 triangles in 141 meshes,
	// six flat colours, no rig. Cut into its body and its two legs, each framed
	// by the whole model so they keep their places on it, for the game's
	// procedural stride (render/city/destroidView). Scaled to the Monster's
	// canon 22.5 m (Canon.md), turned to face +z.
	{
		id: 'destroid',
		source: 'assets/private/destroid/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'legA',
				under: ['group_710544676'],
				height: DESTROID_HEIGHT,
				frameAll: true,
				yaw: DESTROID_YAW
			},
			{
				id: 'legB',
				under: ['group_855618026'],
				height: DESTROID_HEIGHT,
				frameAll: true,
				yaw: DESTROID_YAW
			},
			{ id: 'body', rest: true, height: DESTROID_HEIGHT, frameAll: true, yaw: DESTROID_YAW }
		],
		maxTextureSize: 64,
		// Its own flat colours, unlifted, as the SD pods keep theirs.
		pastel: 0,
		saturation: 1
	},
	// The final boss (#1289): David's download of "SD Macross Queadluun-Rau
	// Miriya" by tipatat (CC-BY-4.0, CREDITS.md), the same artist's SD style as
	// the battle pods and the Destroid. About 17,400 triangles in 361 meshes,
	// six flat colours, no rig, no animation; she stands crouched, arms forward,
	// facing -z. Its two densest groups (5,548 triangles each) are the missile
	// clusters inside her shoulder pods, sealed under their covers: left out.
	// One item, the whole figure, for render/podRig to cut into body and legs
	// at load (core/foes/pods MIRIYA_RIG), as it does the pods. David, #1289
	// (2026-12-14): never shorter than a battle pod, her proportions kept, so
	// she is the Regult's 18.67 m (Canon.md) where her canon 16.75 m is less.
	{
		id: 'queadluun',
		source: 'assets/private/queadluun_miriya/queadluun-rau_miriya.glb',
		private: true,
		scale: 1,
		items: [
			{
				id: 'miriya',
				rest: true,
				except: ['group_1242718839', 'group_547597674'],
				height: MIRIYA_HEIGHT,
				yaw: 180
			}
		],
		maxTextureSize: 64,
		licence: MIRIYA_CREDIT,
		// Her own flat colours, unlifted, as the SD pods keep theirs.
		pastel: 0,
		saturation: 1
	},
	// The Torrak siege walker (#1836): David's download of "Orange Mecha" by
	// Real2Render (Fab, CREDITS.md), one AI-generated mesh of about 500k
	// triangles with no rig, decimated in Blender to about 8,000 with only its
	// base colour map kept (tools/assets/blender/torrak.py writes the glb this
	// reads). One item, the whole figure, for render/podRig to cut into body
	// and legs at load (core/foes/podGait TORRAK_RIG). Its own orange, unlifted.
	{
		id: 'torrak',
		source: 'assets/private/orange_mecha/torrak.glb',
		private: true,
		scale: 1,
		items: [{ id: 'torrak', nodes: ['torrak'], height: TORRAK_HEIGHT }],
		maxTextureSize: 512,
		licence: TORRAK_CREDIT,
		pastel: 0,
		saturation: 1
	},
	// The U.N. Spacy hangar's two parked fighters (#1602, David 2026-12-15): his
	// download of "Macross/Robotech VF-1S Batt-Roid Fighter/Mech" by cho3dman
	// (CC-BY-4.0, CREDITS.md), the version without its armour. 147k triangles in
	// 136 rigid meshes, each parented to a bone of an 86-joint rig; its rest pose
	// is Fighter, wings out and gear down, which is what the bake reads (its one
	// clip, a GERWALK pose, is not played). The pilot under the canopy (39k
	// triangles, never seen through the baked-opaque glass) and the blended UN
	// Spacy decals are left out; the rest simplified part by part. Its blue trim
	// (the file's Pilot_COLOR) is repainted a grunt's grey (#1489: the parked
	// fighters never wear the player's colours). At the VF-1's canon 14.23 m.
	{
		id: 'parkedvf1',
		source: 'assets/source/vf1_noarmor/veritech_no_armor.glb',
		private: false,
		scale: 1,
		items: [
			{
				id: 'fighter',
				rest: true,
				except: ['00_milia_pilot_180', '00_milia_pilot_visor_181'],
				length: PARKED_VF1_LENGTH,
				yaw: PARKED_VF1_YAW,
				maxTriangles: PARKED_VF1_TRIANGLES
			}
		],
		maxTextureSize: 64,
		licence: PARKED_VF1_CREDIT,
		...SOFT,
		materials: {
			'Pilot_COLOR.001': { color: PARKED_VF1_TRIM },
			'Pilot_COLOR.002': { color: PARKED_VF1_TRIM },
			'Pilot_COLOR.004': { color: PARKED_VF1_TRIM },
			'UN_Spacy_Logo-00': { drop: true }
		}
	},
	// The guided salvo's crate (#443): "Ammo Box" by danbanana, the stand-in crate's length.
	{
		id: 'missiles',
		source: 'assets/private/missile_box_small/scene.gltf',
		private: true,
		scale: 1,
		items: [{ id: 'missiles', nodes: ['pCube1_lambert2_0'], length: 2.8 }],
		maxTextureSize: 256,
		...SOFT,
		// Its emissive map is black: not a lamp.
		materials: { lambert2: { lit: false } }
	},
	// The rare dumbfire's crate (#445): "Sci-Fi Ammo Box AMW-019" by BlackMike,
	// the stand-in round's length.
	{
		id: 'dumbfire',
		source: 'assets/private/missile_box_large/scene.gltf',
		private: true,
		scale: 1,
		items: [
			{
				id: 'dumbfire',
				nodes: [
					'back-box_low.001_UVTex.001_0',
					'front-box_low.001_UVTex.001_0',
					'side-box_low.001_UVTex.001_0',
					'hand-back_low.001_UVTex.001_0',
					'front-panel_low.001_UVTex.001_0',
					'hand-front_low.001_UVTex.001_0',
					'tap_low.001_UVTex.001_0',
					'hand-side_low.001_UVTex.001_0',
					'piepes_low.001_UVTex.001_0',
					'chekers_low.001_UVTex.001_0'
				],
				length: 3.6,
				maxTriangles: 1000,
				whole: true
			}
		],
		maxTextureSize: 512,
		...SOFT
	},
	// Air conditioners on the apartment walls (#1060): the Japanese Street pack's
	// ac_unit (EH98, private), 72 triangles of white plastic and steel, its fan
	// grille facing +z. Baked at 4/3 of its 0.9 m, as the facade relief is
	// (the city's 4 m storey to the kits' 3 m; the spec, B2), so it reads from a
	// Veritech's height. Under fire it comes loose and falls (core/city/acUnits).
	{
		id: 'acunit',
		source: `${EH98_PACKS.japanese}props/`,
		private: true,
		licence: EH98_JAPANESE_CREDIT,
		// Sealed, as the grove is (#632): the bundle's licence forbids passing its
		// models on, so the game ships no readable glb of it, only the blob.
		sealed: { title: 'Air conditioner, from Low Poly Japanese Street (EH98)' },
		scale: 1,
		items: [{ id: 'unit', file: 'ac_unit.glb', length: 1.2 }],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.japanese
	},
	// Slice 2 of the city upgrade (#1045): the street's props from the three EH98
	// packs, one kit each, picked by the street's character (core/city/streets).
	// Sealed, as the air conditioners are: the bundle's licence forbids passing
	// its models on. Lamps keep the pack's pivot (the pole's foot) and turn their
	// arm to +z, over the road, as the city's own T-lamp does; each is baked to
	// that lamp's 7.5 m. Everything else is the pack's own size.
	{
		id: 'megaprops',
		source: EH98_PACKS.mega,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly City Mega Kit',
			'street lamp, traffic light, bench, bin and bus stop, cut and recoloured'
		),
		sealed: { title: 'Street props, from Low Poly City Mega Kit (EH98)' },
		scale: 1,
		items: [
			// Past its reach a lamp is the city's own T-lamp, then its lit head (core/city/budget).
			{ id: 'lamp', file: megaProp('street_lamp'), height: LAMP_HEIGHT, origin: 'pack', yaw: 180 },
			...withStandIns(
				[
					// The corner signal at the old one's 6.5 m (its lamps face the pack's -z), and the
					// crossing light at the old crossing's 3.8 m.
					{ id: 'signal', file: megaProp('traffic_light'), height: 6.5, yaw: 180 },
					{ id: 'crossing', file: megaProp('traffic_light'), height: 3.83, yaw: 180 }
				].map((i) => ({ ...i, whole: true })),
				// A post and its lit red head: simplified part by part, its many small parts' floors overran this.
				{ '.far': 24 }
			),
			// Small and light: no coarser copy, each drawn whole a little farther (core/city/budget).
			{ id: 'bench', file: megaProp('bench'), yaw: 180 }, // Faces -z as baked: turned at placement (#1155, core/city/kits ITEM_FRONTS).
			{ id: 'bin', file: megaProp('trash_bin') },
			// The bus stop too: its back wall is on +z as baked (#1155, core/city/kits ITEM_FRONTS).
			...withStandIns([{ id: 'shelter', file: megaProp('bus_stop'), yaw: 180 }], { '.far': 40 })
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.mega,
		materials: {
			LampGlow: { lit: true },
			// Held on red, as the old signals were (Taste.md, #243): the amber and green dark.
			LightRed: { lit: true },
			LightYellow: { lit: false, color: '#5a4a24' },
			LightGreen: { lit: false, color: '#24493a' }
		}
	},
	{
		id: 'jsprops',
		source: EH98_PACKS.japanese,
		private: true,
		licence: EH98_JAPANESE_CREDIT,
		sealed: { title: 'Street props and trees, from Low Poly Japanese Street (EH98)' },
		scale: 1,
		items: [
			{
				id: 'light',
				file: 'structures/street_light.glb',
				height: LAMP_HEIGHT,
				origin: 'pack',
				yaw: 180
			},
			...withStandIns(
				[
					// The utility pole, without wires (the spec, E7): low-rise side streets only.
					{ id: 'pole', file: 'structures/utility_pole.glb', origin: 'pack', yaw: 180 },
					{ id: 'phone', file: 'props/phone_booth.glb' }
				],
				{ '.far': 60 }
			),
			// Simplified part by part, its front panel folded away: whole, as the pickups' crates (#539).
			...withStandIns([{ id: 'vending', file: 'props/vending_machine.glb', whole: true }], {
				'.far': 80
			}),
			// Small and light: no coarser copy, each drawn whole a little farther (core/city/budget).
			// The paper lantern, its red shade lit, hung under the shotengai's awnings
			// and swung by every shake that reaches the street (#1056): simplified from
			// 728 triangles toward 200, as a hundred hang in a city.
			{ id: 'lantern', file: 'props/lantern_paper.glb', maxTriangles: 200 },
			{ id: 'bench', file: 'props/bench.glb', yaw: 180 }, // Faces -z as baked: turned at placement (#1155, core/city/kits ITEM_FRONTS).
			{ id: 'mailbox', file: 'props/mailbox.glb' },
			{ id: 'bicycle', file: 'props/bicycle.glb', yaw: 90 },
			{ id: 'plants', file: 'props/potted_plants.glb' },
			// The accent trees (the spec, E5: the grove stays the street tree): each one's
			// `.far` no heavier than a grove tree's, from the grove's near reach.
			...withStandIns(
				JS_TREES.map((id) => ({ id, file: `nature/${JS_TREE_FILES[id]}.glb` })),
				{ '.far': 20 }
			)
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.japanese,
		materials: {
			JS_Lamp: { lit: true },
			// The machines' and the booth's light panels, lit as the old vending machine's display.
			JS_SignLight: { lit: true },
			// The paper lantern's shade, lit (its own glow is too faint to read as a light).
			JS_LanternRed: { lit: true }
		}
	},
	{
		id: 'rcprops',
		source: `${EH98_PACKS.river}models/`,
		private: true,
		licence: EH98_LICENCE(
			'River City',
			'the future lamp and bench, and four landmarks for the plazas, parks and the square'
		),
		sealed: { title: 'Street props and landmarks, from River City (EH98)' },
		scale: 1,
		items: [
			// One arm, not two (#1155): baked, its head hangs over -z and its post stands 1.1 m
			// out on +z, so it is turned at placement (core/city/kits ITEM_FRONTS).
			{
				id: 'lamp',
				file: 'street_props/lamp_future/lamp_future.glb',
				height: LAMP_HEIGHT,
				origin: 'pack',
				yaw: 90
			},
			// 40 triangles: no lighter copy past its reach.
			{ id: 'bench', file: 'street_props/bench_future/bench_future.glb', yaw: 180 }, // Faces -z as baked: turned at placement (#1155, core/city/kits ITEM_FRONTS).
			// One landmark each in the plazas, the parks and the square (core/city/landmarks).
			// The statue is 158 triangles, drawn whole as far as the others' stand-ins.
			...RC_LANDMARKS.flatMap((id) => {
				const item = {
					id,
					file: `landmarks/${RC_LANDMARK_FILES[id]}/${RC_LANDMARK_FILES[id]}.glb`
				};
				return id === 'statue' ? [item] : withStandIns([item], { '.far': 120 });
			})
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.river,
		materials: {
			// The lamp's LEDs, lit as a lamp (EH98_RULES.river holds RC_led unlit for the towers' night glow).
			RC_led: { lit: true }
		}
	},
	// Slice 4 of the city upgrade (#1051, David's A on #1041): kit relief on the
	// low-rise streets' painted walls, cut from the Japanese Street pack's
	// buildings. Our walls, glass and rooms stay; these stand on them
	// (core/city/relief). Sealed, as the bundle's other kits.
	//  - `shop-<kind>`: a shop's street storey above its glass (awning, fascia,
	//    signs, lanterns), its walls, glass and the storey over it left out. The
	//    pack's lettering is a thousand triangles a shop, and the street draws
	//    them by the dozen (the E1 mockup's 230,000 near the eye): simplified.
	//  - `plain-<kind>`: the same under its fascia (#1292), the awning alone.
	//  - `balcony`: the apartment's slab and rail, turned to face +z.
	{
		id: 'relief',
		source: EH98_PACKS.japanese,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Japanese Street',
			'shopfront awnings and signs, and a balcony, cut from its buildings and recoloured'
		),
		sealed: { title: 'Shopfronts and balconies, from Low Poly Japanese Street (EH98)' },
		scale: 1,
		items: [
			...JS_SHOPFRONTS.map((kind): KitItem => ({
				id: `shop-${kind}`,
				file: `buildings/shop_${kind}.glb`,
				// The front 1.6 m of the shop, from its glass's head to under the storey above.
				crop: { min: [-3.05, 2.15, 3.9], max: [3.05, 3.78, 5.6] },
				maxTriangles: RELIEF_SHOP_TRIANGLES
			})),
			// The same cut under the fascia (#1292): the awning alone, for a shop whose
			// English sign has no Japanese partner. The fascia starts at 3.04 m.
			...JS_PLAIN_SHOPFRONTS.map((kind): KitItem => ({
				id: `plain-${kind}`,
				file: `buildings/shop_${kind}.glb`,
				crop: { min: [-3.05, 2.15, 3.9], max: [3.05, 3.0, 5.6] },
				maxTriangles: RELIEF_SHOP_TRIANGLES
			})),
			{
				id: 'balcony',
				file: 'buildings/apartment.glb',
				// Its west bay's first-floor balcony; the air conditioner on it left out.
				crop: { min: [-4.5, 0.15, -4.95], max: [-2.45, 1.2, -3.95] },
				skip: /^JS_(Glass|PlasticWhite|Steel|SteelDark)$/,
				yaw: 180
			}
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.japanese,
		materials: {
			JS_SignLight: { lit: true },
			JS_LanternRed: { lit: true }
		}
	},
	// Shelves that shake (#1061): the Supermarket pack's empty wall shelf and
	// eight of its products, stocked on the shop units' walls and knocked off by
	// every shake that reaches the shop (core/onfoot/shelfGoods). Sealed, as the
	// other EH98 cuts are. The pack's own sizes and pivots: the shelf's boards
	// stand where core/onfoot/shelfGoods SHELF.boards says.
	{
		id: 'shopgoods',
		source: EH98_PACKS.market,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Supermarket',
			'the empty wall shelf and eight products, recoloured'
		),
		sealed: { title: 'Shop shelf and goods, from Low Poly Supermarket (EH98)' },
		scale: 1,
		origin: 'pack',
		items: [
			{ id: 'shelf', file: 'fixtures/shelf_wall.glb' },
			...SHOP_GOODS.map((id) => ({ id, file: `products/${SHOP_GOOD_FILES[id]}.glb` }))
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.market
	},
	// The depot bunker's room as a room inside a warship (#1214, the city
	// upgrade's slice N5): pipes, cable trays, power gear and lamps from
	// Utilities & Grime, plating, rungs and a kick plate from Kitbash, and the
	// Supermarket's pallet rack and boxes, placed by core/city/bunkerDress. One
	// kit across three of the bundle's packs, so its source is the bundle's
	// folder and each file is under its pack's. The packs' own sizes and pivots,
	// so the pipes snap on their 0.25 m grid. The boxes' stretch wrap is
	// see-through in the pack, and our bake draws everything opaque: dropped.
	// Sealed, as the bundle's other kits are.
	{
		id: 'bunkerdress',
		source: EH98_ROOT,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Utilities & Grime, Low Poly Hard-Surface Kitbash and Low Poly Supermarket',
			'pipes, cable trays, power gear, lamps, wall plating and a pallet rack for the depot bunker, recoloured'
		),
		sealed: { title: 'Bunker pipes, power gear and plating, from three EH98 packs' },
		scale: 1,
		origin: 'pack',
		items: BUNKER_DRESS.map((id) => ({ id, file: BUNKER_DRESS_FILES[id] })),
		maxTextureSize: 64,
		...SOFT,
		rules: [...EH98_RULES.utilities, ...EH98_RULES.kitbash, ...EH98_RULES.market],
		materials: { MK_StretchWrap: { drop: true } }
	},
	// The depots' store console (#2176): the two-screen console David outlined, from
	// EH98's Low Poly Sci-Fi Station, one in each depot's room and one in its hangar
	// (core/depot/console). The pack's own size and pivot, its front on +z, every
	// triangle. Sealed: the pack may be used and modified in a game, never redistributed.
	{
		id: 'storeconsole',
		source: EH98_PACKS.station,
		private: true,
		licence: `Model Information:
* title:	Low Poly Sci-Fi Station (its console, recoloured)
* source:	https://eh98.itch.io (downloaded by David)
* author:	EH98

Model License:
* license type:	The pack's own licence
* requirements:	Royalty-free in commercial and non-commercial projects, modifiable; the models
  are never resold or redistributed, as-is or repacked. This is a modified, game-ready derivative.
`,
		sealed: { title: "The depots' store console, from Low Poly Sci-Fi Station (EH98)" },
		scale: 1,
		origin: 'pack',
		items: [{ id: 'console', file: 'props/console.glb' }],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.station
	},
	// The hold's wall base and end doors in plated, vented, piped detail (#1217,
	// the city upgrade's slice N8): Kitbash's armour plates, vented panel,
	// louvre, radiator, greeble block and long piston, and Utilities & Grime's
	// flanged 0.4 m pipe, placed 3 to 8 times over by core/city/holdJoin. One kit
	// across two of the bundle's packs, so its source is the bundle's folder.
	// The packs' own sizes and pivots. The plating's grey (KB_Base) is the
	// hold's own housing grey (render/city/holdDress), so the plates read as the
	// hull's: a colour-lighting guess. Sealed, as the bundle's other kits are.
	{
		id: 'holdjoin',
		source: EH98_ROOT,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Hard-Surface Kitbash and Low Poly Utilities & Grime',
			"armour plates, vents, a radiator, greebles, pistons and a flanged pipe for the hold's walls and end doors, recoloured"
		),
		sealed: { title: "The hold's wall plating, vents and pistons, from two EH98 packs" },
		scale: 1,
		origin: 'pack',
		items: HOLD_JOIN_ITEMS.map((id) => ({ id, file: HOLD_JOIN_FILES[id] })),
		maxTextureSize: 64,
		...SOFT,
		rules: [...EH98_RULES.kitbash, ...EH98_RULES.utilities],
		materials: { KB_Base: { color: '#7c8b8c' } }
	},
	// The hardware on the Prometheus's flight deck (#2457, core/deckGear): Kitbash's
	// plating, vents, tanks, pipes, greebles, dish, radar and mast, stood 14 to 50
	// times over as carrier deck machinery (David's pick on #2440). The pack's own
	// sizes, each centred on its footprint, so its box is its bounds. The plating is
	// the hold join's hull grey, a shade darker against the deck: a colour-lighting guess.
	{
		id: 'deckgear',
		source: EH98_PACKS.kitbash,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Hard-Surface Kitbash',
			"plating, vents, tanks, pipes, greebles, a dish, a radar and a mast for the Prometheus's deck, recoloured"
		),
		sealed: { title: "The Prometheus's deck hardware, from Low Poly Hard-Surface Kitbash (EH98)" },
		scale: 1,
		items: DECK_GEAR_ITEMS.map((id) => ({ id, file: `${DECK_GEAR_FILES[id]}.glb` })),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.kitbash,
		materials: { KB_Base: { color: '#667274' } }
	},
	// What a shopping street left in the evacuation (#1212, the city upgrade's
	// slice N3, core/city/evacuationGoods): the Supermarket pack's cart, basket,
	// hand truck and two cardboard boxes, on the pavements outside the shops.
	// The pack's own sizes and pivots, every triangle (180 to 684 each), no
	// stand-ins: they are drawn only near the eye. Sealed, as the other EH98 cuts.
	{
		id: 'marketprops',
		source: `${EH98_PACKS.market}props/`,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Supermarket',
			'a shopping cart, a basket, a hand truck and two cardboard boxes, recoloured'
		),
		sealed: { title: 'Carts, baskets and boxes, from Low Poly Supermarket (EH98)' },
		scale: 1,
		origin: 'pack',
		items: [
			{ id: 'cart', file: 'shopping_cart.glb' },
			{ id: 'basket', file: 'shopping_basket.glb' },
			{ id: 'handtruck', file: 'hand_truck.glb' },
			{ id: 'box', file: 'cardboard_box.glb' },
			{ id: 'boxopen', file: 'box_open.glb' }
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.market
	},
	// Evacuation checkpoints (#1211): the Military Checkpoint pack's checkpoint
	// half, never its zombies, its quarantine, warning or decontamination
	// pieces, its barbed wire, hedgehogs, spike strips, sandbag bunker,
	// watchtower or APC. The UN Spacy closed the city's road exits as it
	// emptied (core/city/checkpoints). Sealed, as every EH98 cut is. The pack's
	// own sizes; each faces +z as baked (the booth's window, the sign's words,
	// the floodlight's lamps), its length along x. The boom gate's arm is down
	// and the gate's two leaves shut, as the pack draws them; their hinges are
	// written to kits.json for a later opening, not read yet. The sign reads
	// CHECKPOINT, STOP and SHOW ID - ENGINE OFF, the booth CHECKPOINT, a T-wall
	// ZONE B: plain words, kept (the spec, G2).
	{
		id: 'checkposts',
		source: `${EH98_PACKS.checkpoint}checkpoint/`,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Zombies & Military Checkpoint',
			'eleven of its checkpoint pieces, recoloured; none of its zombies'
		),
		sealed: { title: 'Checkpoint pieces, from Low Poly Military Checkpoint (EH98)' },
		scale: 1,
		items: [
			{ id: 'jersey', file: 'barriers/jersey_barrier.glb' },
			{ id: 'water', file: 'barriers/water_barrier.glb' },
			{ id: 'block', file: 'barriers/concrete_block.glb' },
			{ id: 'barrel', file: 'barriers/traffic_barrel.glb' },
			{ id: 'cone', file: 'barriers/traffic_cone.glb' },
			{ id: 'boom', file: 'barriers/boom_gate.glb', pivots: ['boom_gate_arm'] },
			{ id: 'twall', file: 'barriers/t_wall.glb' },
			// The heavy four, each with a coarse copy for past their reach (core/city/budget):
			// the sign's words and the gate's mesh are lost on it, its shape kept.
			...withStandIns(
				[
					{ id: 'booth', file: 'structures/guard_booth.glb' },
					{ id: 'floodlight', file: 'structures/floodlight_tower.glb' },
					{
						id: 'gate',
						file: 'fences/chainlink_gate.glb',
						pivots: ['chainlink_gate_leaf_left', 'chainlink_gate_leaf_right']
					},
					{ id: 'sign', file: 'props/sign_checkpoint.glb' }
				],
				{ '.far': 160 }
			)
		],
		maxTextureSize: 64,
		...SOFT,
		rules: CHECKPOST_RULES
	},
	// UN Spacy stores round each depot's blockhouse (#1213, the city upgrade's N4):
	// the Military Checkpoint pack's containers, generator, mast, flag, floodlight,
	// a parked truck and small stores, and the Supermarket pack's boxed pallet,
	// laid on the apron by core/city/depotStores. Sealed, as the bundle's other
	// cuts are. Nothing from the pack's zombies, quarantine, decon or barbed wire.
	// The pack's own sizes, each centred on its footprint, its front on +z as the
	// pack drew it. Its 3D stencils and lettering (the white on the containers and
	// the truck's plate, the yellow on the generator, ammo box and drum, the black
	// on the crate) are left out: unreadable at a street's range, and most of each
	// item's triangles. The flag's cloth is UN blue, its emblem left out.
	{
		id: 'depotstores',
		source: EH98_ROOT,
		private: true,
		licence: EH98_LICENCE(
			'Zombies & Military Checkpoint and Low Poly Supermarket',
			'containers, a generator, a radio mast, a flag pole, a floodlight, a truck and stores, recoloured; nothing zombie'
		),
		sealed: {
			title: 'UN Spacy depot stores, from Military Checkpoint and Low Poly Supermarket (EH98)'
		},
		scale: 1,
		items: DEPOT_STORES.map((id): KitItem => ({ id, ...DEPOT_STORE_FILES[id] })),
		maxTextureSize: 64,
		...SOFT,
		rules: [...EH98_RULES.checkpoint, ...EH98_RULES.market],
		materials: {
			// Blended in the pack: an opaque dark pane, as every bake draws glass (the spec, A13).
			CK_Glass: { color: '#4d5c66' },
			// The pallet's film, see-through in the pack: left off, its boxes bare.
			MK_StretchWrap: { drop: true }
		}
	},
	// Props that break into a drawn heap (#1210, the city upgrade's slice N1): the
	// Destructible Props pack's crates, carton, pallet and concrete barrier, each
	// whole (`<prop>`) and as its pre-fractured pieces laid out on the ground at
	// design time (`<prop>.broken`, KitItem.scatter): one static item a hit swaps
	// in, as a blown car swaps for its rubble (#1044). The pack's own sizes, and
	// its pivots, so a heap lies where its prop stood. Sealed, as the bundle's
	// other kits are.
	{
		id: 'breakprops',
		source: EH98_PACKS.destructible,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Destructible Props',
			'three crates, a carton, a pallet and a concrete barrier, whole and broken, recoloured'
		),
		sealed: { title: 'Breakable crates and barrier, from Low Poly Destructible Props (EH98)' },
		scale: 1,
		origin: 'pack',
		items: BREAK_PROPS.flatMap((id, i): KitItem[] => [
			{ id, file: `${BREAK_PROP_FILES[id]}.glb` },
			{
				id: `${id}.broken`,
				file: `${BREAK_PROP_FILES[id]}_fractured.glb`,
				scatter: { seed: 1210 * 10 + i, spread: 0.5 },
				// The slice's budget (core/city/kits heapBudgetOf): BROKEN_PER_WHOLE times its prop whole.
				maxTriangles: heapBudgetOf(`breakprops/${id}`)
			}
		]),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.destructible
	},
	// The rooftop plant (#1215, the city upgrade's slice N6, core/city/roofPlant):
	// the Utilities & Grime pack's ducts, turbine vent, cabinets and L pipes, each
	// at the pack's own size and origin (its run starts at the origin and goes
	// along +x, every open end on a 0.25 m grid), so a duct run is a list of
	// snapped placements. Moving parts (the vent's head, the cabinets' doors) baked
	// still, shut. Past their reach the long and tall pieces are boxes the game
	// builds (core/city/roofPlant PLANT_BOXES): the simplifier crushed a cabinet to
	// a sliver. Sealed, as the bundle's other kits are.
	{
		id: 'roofplant',
		source: EH98_PACKS.utilities,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Utilities & Grime Kit',
			'duct pieces, a turbine vent, a louvre, two cabinets and pipe pieces, recoloured'
		),
		sealed: { title: 'Rooftop plant, from Low Poly Utilities & Grime Kit (EH98)' },
		scale: 1,
		origin: 'pack',
		items: ROOF_PLANT_ITEMS.map((id) => ({
			id,
			file: `${ROOF_PLANT_FILES[id]}.glb`,
			...(ROOF_PLANT_INSIDES[id] ? { skip: ROOF_PLANT_INSIDES[id] } : {})
		})),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.utilities
	},
	// Alleys and building backs (#1216, the city upgrade's slice N7,
	// core/city/alleys): bin bags, a dumpster, cartons, litter, meter and
	// junction boxes on the walls, and flat floor stains, from the Utilities &
	// Grime and Tactical City packs. The pack's own sizes, every triangle (40 to
	// 960 each), no stand-ins: drawn only near the eye. The stains are opaque,
	// as the pack draws them, a shade lifted off black so they read as wet or
	// worn ground and not as holes (a colour-lighting guess, Taste.md). Sealed,
	// as the bundle's other kits are.
	{
		id: 'alleyprops',
		source: EH98_ROOT,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Utilities & Grime and Low Poly Tactical City',
			'bin bags, cartons, litter, meter and junction boxes, floor stains and a dumpster, recoloured'
		),
		sealed: {
			title: 'Alley clutter, from Low Poly Utilities & Grime and Low Poly Tactical City (EH98)'
		},
		scale: 1,
		items: Object.entries(ALLEY_PROP_FILES).map(([id, file]): KitItem => ({ id, file })),
		maxTextureSize: 64,
		...SOFT,
		rules: [...EH98_RULES.utilities, ...EH98_RULES.tactical],
		materials: {
			UT_Oil: { color: '#4b4741' },
			UT_Crack: { color: '#57524d' },
			UT_Puddle: { color: '#5f6b76' }
		}
	},
	// Shop floor fixtures by shop kind (#1218, the city upgrade's slice N9,
	// core/city/shopFit): the Supermarket pack's checkout, empty gondola, end cap,
	// bakery case, deli counter, freezer chest and basket stack, and Tactical
	// City's coffee bar, cafe table, barber chair and shop counter. Each centred
	// on its footprint, its front on +z as the pack drew it, every triangle (48
	// to 1,428 each). The cases' and lids' glass is see-through in the packs and
	// our bake draws everything opaque: dropped, so the bread, cheese and ice
	// cream show. Sealed, as the bundle's other cuts are.
	{
		id: 'shopfit',
		source: EH98_ROOT,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Supermarket and Low Poly Tactical City',
			'shop counters, cases, a checkout, shelving, a coffee bar, tables and a barber chair, recoloured'
		),
		sealed: { title: 'Shop fixtures, from Low Poly Supermarket and Low Poly Tactical City (EH98)' },
		scale: 1,
		items: SHOP_FIXTURES.map((id) => ({ id, file: SHOP_FIXTURE_FILES[id] })),
		maxTextureSize: 64,
		...SOFT,
		rules: [...EH98_RULES.market, ...EH98_RULES.tactical],
		materials: {
			MK_ClearGlass: { drop: true },
			MK_WindowGlass: { drop: true },
			TC_Glass: { drop: true }
		}
	},
	// The homes' furniture (#1290, the city upgrade's slice 7, core/city/rooms):
	// the Mega Kit's living-room, kitchen and bedroom pieces, each its pack size,
	// every triangle (24 to 768 each), centred on its footprint and turned to
	// face +z. The pack's own oak, cream, olive and rust, pastel-lifted (a
	// materials guess for David, #1290's PR). The lamps' shades glow; the
	// screens stay dark; the sink's clear basin cover is left out (our bake draws
	// everything opaque). Sealed, as the bundle's other cuts are.
	{
		id: 'rooms',
		source: EH98_PACKS.mega,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly City Mega Kit',
			'living-room, kitchen and bedroom furniture, recoloured'
		),
		sealed: { title: 'Home furniture, from Low Poly City Mega Kit (EH98)' },
		scale: 1,
		items: [
			...ROOM_PIECES.map((id): KitItem => ({ id, ...ROOM_PIECE_FILES[id] })),
			...ROOM_SHELL.map((id): KitItem => ROOM_SHELL_ITEMS[id])
		],
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.mega,
		materials: {
			LampGlow: { lit: true },
			'GlassClear.001': { drop: true },
			// A plant pot, not a wall: no wall tint.
			WallTerracotta: {}
		}
	},
	// Shops' and lobbies' furniture (#1313, slice 7 part 2, core/city/kits
	// VENUE_PIECES): cut from River City's venues with interiors, each venue one
	// mesh with its furniture merged in, so every piece is a crop. The pack's
	// own size and colours, pastel-lifted; the wainscot and the cafe chairs'
	// wood keep their colour rather than take a building's tint slot. Sealed, as
	// the bundle's other cuts are.
	{
		id: 'venue',
		source: `${EH98_PACKS.river}models/`,
		private: true,
		licence: EH98_LICENCE(
			'River City',
			'a planter, a potted tree, a sofa, a coffee table, two table sets, two front desks, two counters, a cup shelf and a bar from its venues, recoloured'
		),
		sealed: { title: 'Shop and lobby furniture, from River City (EH98)' },
		scale: 1,
		items: VENUE_PIECES.map((id): KitItem => ({ id, ...VENUE_ITEMS[id] })),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.river,
		materials: {
			RC_wainscot: {},
			RC_door_w: {}
		}
	},
	// Pre-built buildings (#1295, core/city/prefabs): Low Poly Tactical City's whole
	// buildings, dropped onto a lot of their size in place of a generated one.
	// Sealed: a whole building is the nearest thing to a reusable building
	// library the bundle holds (the audit's E9). Exterior only for now: the
	// rooms, inner walls and furniture inside the outer walls are cut away
	// (`hollow`), the glass baked an opaque pane of the city's own glass colour
	// (render/city/build `C.glass`), and the plants left out (David: "just remove
	// any cars or trees"). The pack's own frame and size: its 4 m storeys are ours.
	{
		id: 'prefabs',
		source: EH98_PACKS.tactical,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Tactical City',
			'whole buildings, their rooms, cars and trees cut away, recoloured'
		),
		sealed: { title: 'Pre-built buildings, from Low Poly Tactical City (EH98)' },
		scale: 1,
		origin: 'pack',
		items: PREFAB_IDS.map((id): KitItem => {
			const hollow = PREFAB_HOLLOW[id],
				skip = PREFAB_SKIP[id];
			return {
				id,
				file: `buildings/${id}.glb`,
				...(hollow ? { hollow } : {}),
				...(skip ? { skip } : {})
			};
		}),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.tactical,
		materials: {
			TC_Glass: { color: '#5d7896' },
			TC_Leaf: { drop: true },
			TC_LeafDark: { drop: true }
		}
	},
	// Pre-built buildings you can walk into (#1381, core/city/prefabs OPEN_PREFABS), with
	// Options > Experimental > Pre-built doors on Enterable: the same models cut as the
	// sealed kit's (their rooms away, `hollow`), but their glass see-through (#1081's
	// slot, drawn blended), so the city's own inside (core/city/interior) shows behind
	// it and the model's walls are its walls. Past the model's reach (180 m, where the
	// insides stop being drawn) a copy with the glass opaque (`<id>.far`), so a hollow
	// shell is never seen from afar. A kit of its own, so the sealed one is unchanged.
	{
		id: 'openprefabs',
		source: EH98_PACKS.tactical,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Tactical City',
			'whole buildings to walk into, their rooms cut away, their glass see-through, recoloured'
		),
		sealed: { title: 'Pre-built buildings to walk into, from Low Poly Tactical City (EH98)' },
		scale: 1,
		origin: 'pack',
		items: OPEN_PREFAB_IDS.flatMap((id): KitItem[] => {
			const keep = OPEN_HOLLOW_KEEP[id];
			const item: KitItem = {
				id,
				file: `buildings/${id}.glb`,
				hollow: PREFAB_HOLLOW[id]!,
				...(keep ? { hollowKeep: keep } : {}),
				// Its doorways, then its rooms cleared of whatever the hollow left in them.
				cuts: [...(OPEN_CUTS[id] ?? []), roomsCut(id)]
			};
			// The coarse copy, its glass the sealed kit's opaque pane: every triangle of the
			// bank and the cafe, the big three simplified (seen from 180 m on, OPEN_FAR).
			const far = OPEN_FAR[id];
			return [
				item,
				{
					...item,
					id: `${id}.far`,
					materials: { TC_Glass: { color: '#5d7896' } },
					...(far ? { maxTriangles: far } : {})
				}
			];
		}),
		maxTextureSize: 64,
		...SOFT,
		rules: EH98_RULES.tactical,
		materials: {
			// See-through, a step lighter than the sealed pane, as the city's own windows read.
			TC_Glass: { color: '#8fb0c8', slot: 'glass' },
			TC_Leaf: { drop: true },
			TC_LeafDark: { drop: true }
		}
	},
	// The Earth town's homes (#2912, core/earth/homePrefabs): the Low Poly Suburb's houses and the
	// Post-Apocalyptic City's ruin, worn, boarded, overgrown and holed by tools/assets/homes
	// (run it first: it writes the source here), their rooms out so the game's own inside
	// shows through their broken windows. Every one a model of its own, stood once in a
	// town, with a coarse copy (`<id>.far`) past its reach, and a middle one (`<id>.mid`) before it for
	// those that lost the most to it (#4504).
	{
		id: 'homes',
		source: EH98_PACKS.homes,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Suburb and Low Poly Post-Apocalyptic City',
			'houses worn down: rooms cut away, windows boarded or broken, roofs opened, ivy added, recoloured'
		),
		sealed: {
			title: 'Worn suburban homes, from Low Poly Suburb and Low Poly Post-Apocalyptic City (EH98)'
		},
		scale: 1,
		origin: 'pack',
		items: HOME_IDS.flatMap((id): KitItem[] => [
			{ id, file: `${id}.glb` },
			...(HOME_MID_IDS.includes(id) ? [{ id: `${id}.mid`, file: `${id}.mid.glb` }] : []),
			{ id: `${id}.far`, file: `${id}.far.glb` }
		]),
		maxTextureSize: 64,
		// The script's own colours, as they are.
		pastel: 0,
		saturation: 1,
		rules: EH98_RULES.homes
	},
	// What those homes' yards hold (#2912), worn by the same script, at our size.
	{
		id: 'yards',
		source: EH98_PACKS.homes,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Suburb',
			'fences broken and fallen, a mailbox, a bike, a swing set and a trampoline in long grass, recoloured'
		),
		sealed: { title: 'What was left in the yards, from Low Poly Suburb (EH98)' },
		scale: 1,
		origin: 'pack',
		items: YARD_IDS.map((id): KitItem => ({ id, file: `yard-${id}.glb` })),
		maxTextureSize: 64,
		// The script's own colours, as they are.
		pastel: 0,
		saturation: 1,
		rules: EH98_RULES.homes
	},
	// Standing ruins further out in the Earth town (#3405, core/earth/ruinPlans): five models from
	// Low Poly Post-Apocalyptic City prepared by tools/assets/ruins (run it first: it writes the
	// source here), with walk-through gaps opened and warm cel colours applied, plus a coarse copy
	// (`<id>.far`) past each ruin's reach.
	{
		id: 'ruins',
		source: EH98_PACKS.wornRuins,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Post-Apocalyptic City',
			'five standing ruins (shop, shell, warehouse, gas station, water tower), opened for walking and recoloured'
		),
		sealed: {
			title: 'Standing ruins for the Earth town, from Low Poly Post-Apocalyptic City (EH98)'
		},
		scale: 1,
		origin: 'pack',
		items: RUIN_IDS.flatMap((id): KitItem[] => [
			{ id, file: `${id}.glb` },
			...(RUIN_MID_IDS.includes(id) ? [{ id: `${id}.mid`, file: `${id}.mid.glb` }] : []),
			{ id: `${id}.far`, file: `${id}.far.glb` }
		]),
		maxTextureSize: 64,
		// The script's own colours, as they are.
		pastel: 0,
		saturation: 1,
		rules: EH98_RULES.wornRuins
	},
	// The Earth town's plants and rocks (#3407, core/earth/naturePlans): 38 models from Low Poly
	// Nature Biomes by EH98 prepared by tools/assets/nature (run it first: it writes the source
	// here), harmonized to Earth's sunlit cel palette across all three rings (green middle, ruins,
	// desert). No winter, mushrooms, autumn maples, tumbleweed or red/pink flowers.
	{
		id: 'nature',
		source: EH98_PACKS.earthNature,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Nature Biomes',
			'trees, bushes, ferns, grass tufts, wildflowers, logs, stumps, rocks, boulders, hanging vines, mesa rock, sandstone rocks, rock arch, cacti and desert scrub, harmonized to Earth colours'
		),
		sealed: {
			title: 'Earth town plants and rocks, from Low Poly Nature Biomes (EH98)'
		},
		scale: 1,
		origin: 'pack',
		items: [...NATURE_IDS, ...NATURE_COPY_IDS].map((id): KitItem => ({ id, file: `${id}.glb` })),
		maxTextureSize: 64,
		// The script's own colours, as they are.
		pastel: 0,
		saturation: 1,
		rules: EH98_RULES.earthNature
	},
	// Earth town salvage props and removable parts (#3444, core/earth/salvageKit): prepared by
	// tools/assets/salvage (run it first) from David's EH98 packs and the game's Alpha Fighter.
	{
		id: 'salvage',
		source: EH98_PACKS.salvage,
		private: true,
		licence: EH98_LICENCE(
			'Low Poly Hard-Surface Kitbash, Low Poly Sci-Fi Station, Low Poly City Mega Kit, Low Poly Utilities & Grime, Low Poly Post-Apocalyptic City, Low Poly Suburb, Low Poly Zombies & Military Checkpoint and Low Poly Japanese Street (plus the Alpha Fighter by Nico_3D, MIT)',
			'Earth salvage props, open housings and removable parts, recoloured and simplified'
		),
		sealed: {
			title: 'Earth salvage props and parts, from EH98 packs and Alpha Fighter (Nico_3D)'
		},
		scale: 1,
		origin: 'pack',
		items: SALVAGE_ITEMS.map((id): KitItem => ({ id, file: `${id}.glb` })),
		maxTextureSize: 64,
		pastel: 0,
		saturation: 1,
		rules: EH98_RULES.salvage
	},
	// River City's landmark towers (#1294, core/city/prefabs): the twist, the sail,
	// the diagrid and the town hall, whole, each on a downtown lot in place of a
	// generated tower (David's A on #1310). Sealed and exterior only, as the
	// prefabs: they have no rooms to cut (the towers' lobbies are a glass box,
	// the town hall a shell). The pack's own frame and size. No slots: their
	// glass is baked opaque in shades of the city's own (render/city/build
	// `C.glass`), never see-through (#1081), so no stand-in shows through it, and
	// their windows' night glow is left off (the `_lit` panes the same as the
	// rest). The roofs' see-through rails are dropped; the helipads' lamps glow.
	// Past the model's reach a coarse copy (`.far`) holds the silhouette over the
	// city, then the shell's stand-in (core/city/budget STAND_INS).
	{
		id: 'towers',
		source: `${EH98_PACKS.river}models/`,
		private: true,
		licence: EH98_LICENCE(
			'River City',
			'four landmark buildings whole (the twist, sail and diagrid towers, the town hall), recoloured'
		),
		sealed: { title: 'Landmark towers, from River City (EH98)' },
		scale: 1,
		origin: 'pack',
		items: withStandIns(
			TOWER_IDS.map((id): KitItem => ({
				id,
				file:
					id === 'town_hall'
						? 'buildings_old_town/town_hall/town_hall.glb'
						: `skyscrapers/tower_${id}/tower_${id}.glb`
			})),
			{ '.far': TOWER_FAR_TRIANGLES }
		),
		maxTextureSize: 64,
		...SOFT,
		rules: [],
		materials: {
			// The twist's pale teal, the sail's grey-blue, the diagrid's smoked glass: each
			// toward the city's glass (#5d7896), its two tones kept a step apart.
			RC_tga1: { color: '#6f8ea6' },
			RC_tga1_lit: { color: '#6f8ea6' },
			RC_tga2: { color: '#5d7896' },
			RC_tga2_lit: { color: '#5d7896' },
			RC_tgs1: { color: '#7a8fa6' },
			RC_tgs1_lit: { color: '#7a8fa6' },
			RC_tgs2: { color: '#687e96' },
			RC_tgs2_lit: { color: '#687e96' },
			RC_tgk1: { color: '#4f6680' },
			RC_tgk1_lit: { color: '#4f6680' },
			RC_tgk2: { color: '#455a72' },
			RC_tgk2_lit: { color: '#455a72' },
			// The lobbies' shopfronts and the town hall's windows.
			RC_shop: { color: '#4f6784' },
			RC_win: { color: '#4a6078' },
			RC_win_lit: { color: '#4a6078' },
			RC_rail_glass: { drop: true }
		}
	}
];

/** A Mega Kit street prop's file, under the pack. */
function megaProp(name: string): string {
	return `street_props/${name}/${name}.glb`;
}
