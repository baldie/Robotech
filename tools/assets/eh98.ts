// The Low Poly Everything Bundle by EH98 (#1043; the city upgrade spec,
// docs/superpowers/specs/2026-12-12-city-upgrade-audit.md): what each of its
// packs' materials becomes in our kits.
//
// **Licence.** The packs may be used, modified and shipped inside the game, but
// never redistributed as source files (.blend, .fbx, .obj, .glb) in any form.
// The repo is public, so they live only in the git-ignored
// `assets/private/eh98/`, every kit cut from them is `private: true`, and only
// the baked kits are committed (assets/private.md). `tools/assets/kit.test.ts`
// fails if any file under these folders, or any pack model by name, is tracked.
//
// The packs name their materials by role (`WallSlate`, `GlassTower`,
// `JS_ClothRed`, `RC_frame_dark`, `CitySedan_Paint`), so this is one table of
// name patterns per pack, not work per model. A material no rule matches keeps
// its own colour, lifted to the city's pastels by its kit as every kit is
// (#242), and a glowing one stays lit (kit.ts). The rules give:
//  - a tint slot (src/core/city/slots) to walls, trim, glass, car bodies and
//    accents (awnings, curtains, shutters), for a per-instance tint;
//  - unlit to the packs' night-mode glass and neon: the hold is lit as day
//    (the spec, B4), so only lamps and screens glow;
//  - drop to the River City people: the city is evacuated (Canon.md, #331).
// Colours stay the packs' until a slice's kit sets its own: a materials call.
import type { MaterialRule, MaterialStyle } from './kits';

export type Eh98Pack =
	| 'mega'
	| 'japanese'
	| 'river'
	| 'market'
	| 'utilities'
	| 'kitbash'
	| 'checkpoint'
	| 'destructible'
	| 'tactical'
	| 'station'
	| 'suburb'
	| 'ruins'
	| 'homes'
	| 'wornRuins'
	| 'nature'
	| 'earthNature'
	| 'salvage';

/** The git-ignored folder every EH98 file lives under. */
export const EH98_ROOT = 'assets/private/eh98/';

/** Each pack's folder of models, as David extracted it. */
export const EH98_PACKS: Readonly<Record<Eh98Pack, string>> = {
	mega: `${EH98_ROOT}LowPolyCityMegaKit_v1/LowPolyCityMegaKit/`,
	japanese: `${EH98_ROOT}LowPolyJapaneseStreet_FBX_GLB_OBJ/LowPolyJapaneseStreet/`,
	river: `${EH98_ROOT}RiverCity_Models_v1.1/RiverCity/`,
	market: `${EH98_ROOT}LowPolySupermarket_FBX_GLB_OBJ/LowPolySupermarket/`,
	utilities: `${EH98_ROOT}LowPolyUtilitiesGrimeKit_GLB_FBX_OBJ_BLEND/LowPolyUtilitiesGrimeKit/`,
	kitbash: `${EH98_ROOT}LowPolyKitbashKit_Blender_GLB_FBX_OBJ/LowPolyKitbashKit/GLB/`,
	// Only its `checkpoint/` folder is ever cut: nothing from `zombies/` ships (#1179, section G).
	checkpoint: `${EH98_ROOT}LowPolyZombiesCheckpoint_FBX_GLB_OBJ/LowPolyZombiesCheckpoint/`,
	destructible: `${EH98_ROOT}LowPolyDestructibleProps_GLB_FBX_OBJ_BLEND/LowPolyDestructibleProps/`,
	// Its `street/` props, `interior/` shop pieces (#1218) and, since David asked for them
	// (#1295), its whole `buildings/` as sealed prefab lots (core/city/prefabs).
	tactical: `${EH98_ROOT}LowPolyTacticalCity_Models_FBX_GLB_OBJ/LowPolyTacticalCity/`,
	// Low Poly Sci-Fi Station (#2176): its `props/console` only, the depots' store console.
	station: `${EH98_ROOT}LowPolySciFiStation_FBX_GLB_OBJ/LowPolySciFiStation/`,
	// Low Poly Suburb and Low Poly Post-Apocalyptic City (#2912): the first's houses, yards and
	// fences, the second's `ruin_house` alone.
	suburb: `${EH98_ROOT}LowPolySuburb_FBX_GLB_OBJ/LowPolySuburb/`,
	ruins: `${EH98_ROOT}LowPolyPostApocalypticCity_FBX_GLB_OBJ/LowPolyPostApocalypticCity/`,
	// Not a pack: those houses worn down (tools/assets/homes), the `homes` kit's source.
	homes: `${EH98_ROOT}WornHomes/`,
	// Not a pack: the standing ruins prepared (tools/assets/ruins), the `ruins` kit's source (#3405).
	wornRuins: `${EH98_ROOT}WornRuins/`,
	// Low Poly Nature Biomes (#3407): the Earth town's trees, bushes, ferns, flowers, rocks and desert plants.
	nature: `${EH98_ROOT}LowPolyNatureBiomes_FBX_GLB_OBJ/LowPolyNatureBiomes/`,
	// Not a pack: those nature models harmonized to Earth's palette (tools/assets/nature), the `nature` kit's source (#3407).
	earthNature: `${EH98_ROOT}EarthNature/`,
	// Not a pack: the Earth town's salvage props and removable parts (tools/assets/salvage, #3444).
	salvage: `${EH98_ROOT}SalvageProps/`
};

/** Night-mode glass and neon, never lit here (the hold is day). */
const UNLIT: MaterialStyle = { lit: false };

export const EH98_RULES: Readonly<Record<Eh98Pack, readonly MaterialRule[]>> = {
	// Low Poly City Mega Kit: CamelCase names, one palette across its 151 models.
	mega: [
		{ match: /^Wall/, style: { slot: 'wall' } },
		{ match: /^(Trim|TrimWhite|Skirting|FasciaRed)$/, style: { slot: 'trim' } },
		{ match: /Glass/, style: { slot: 'glass' } },
		{ match: /^Body$/, style: { slot: 'body' } },
		{ match: /^(Accent|Awning)/, style: { slot: 'accent' } }
	],
	// Low Poly Japanese Street: every name prefixed JS_.
	japanese: [
		{ match: /^JS_(Siding|Plaster|TileWall)/, style: { slot: 'wall' } },
		{ match: /^JS_Aluminium$/, style: { slot: 'trim' } },
		// The shop and window glass glow in the pack, as at dusk.
		{ match: /^JS_(Glass|ShopGlass|WindowLit)$/, style: { slot: 'glass' } },
		{ match: /^JS_Car/, style: { slot: 'body' } },
		{ match: /^JS_Cloth/, style: { slot: 'accent' } }
	],
	// River City: RC_ for the town, <Model>_<part> for its vehicles, char_ for people.
	river: [
		{ match: /^char_/, style: { drop: true } },
		{ match: /_Paint$/, style: { slot: 'body' } },
		{ match: /_Accent$/, style: { slot: 'accent' } },
		{ match: /^(CarGlass|FlyerGlass)$/, style: { slot: 'glass' } },
		{ match: /^RC_(wall_|f_)/, style: { slot: 'wall' } },
		{ match: /^RC_(trim|trim_c|frame_dark|wainscot)$/, style: { slot: 'trim' } },
		{ match: /^RC_(win|win_lit|clear|rail_glass|tg[a-z]?\d(_lit)?)$/, style: { slot: 'glass' } },
		{ match: /^RC_(awn|shutter|door)_/, style: { slot: 'accent' } },
		{ match: /^RC_(led|neon_r|neon_t)$/, style: UNLIT },
		{ match: /_(Neon|ThrusterGlow)$/, style: UNLIT }
	],
	// Low Poly Supermarket (#1061): every name prefixed MK_. Its shelves and goods
	// keep their own colours, pastel-lifted by their kit; nothing glows.
	market: [],
	// Low Poly Utilities & Grime (#1214): every name prefixed UT_. Its four
	// alpha-blended materials are dropped, since our bake draws every material
	// opaque (the spec, A13 and G1): the meter's glass (its dial shows), and the
	// grime, rust and damp stains that would cover our painted walls (G3). Its
	// lamps and the beacon glow in the pack and stay lit (kit.ts); every other
	// colour is its own, pastel-lifted.
	// The rooftop plant's ducts, vents, cabinets and pipes (#1215) and the alleys' clutter
	// (#1216) take the same rules.
	utilities: [{ match: /^UT_(Glass|Grime|RustStain|DampStain)$/, style: { drop: true } }],
	// Low Poly Hard-Surface Kitbash (#1214): five materials, KB_Base, KB_Dark,
	// KB_Accent, KB_Light (glowing: stays lit) and KB_Lens. All opaque; all their own.
	kitbash: [],
	// Zombies & Military Checkpoint (#1213): every name prefixed CK_. Olive, steel and
	// wood keep their colours, pastel-lifted by their kit; its lamps glow (kit.ts).
	checkpoint: [],
	// Low Poly Destructible Props (#1210): every name prefixed DP_. Each prop's
	// pieces have their cut faces in a material of their own (`DP_WoodInner`),
	// lighter than the outside in the pack: here a darker shade of the outside
	// (0.7 of its display colour), so a broken heap reads as broken from a
	// cockpit and not as new pale wood. Everything else keeps its own colour.
	destructible: [
		{ match: /^DP_WoodInner$/, style: { color: '#897156' } },
		{ match: /^DP_MetalInner$/, style: { color: '#66686b' } },
		{ match: /^DP_CardboardInner$/, style: { color: '#98866d' } },
		{ match: /^DP_ConcreteInner$/, style: { color: '#8a8987' } }
	],
	// Low Poly Tactical City (#1216): every name prefixed TC_. Its street props
	// keep their own colours, pastel-lifted by their kit.
	tactical: [],
	// Low Poly Sci-Fi Station (#2176): every name prefixed SF_. Its screens and buttons
	// glow in the pack and stay lit (kit.ts); its greys keep their colours, pastel-lifted.
	station: [],
	// The Earth town's homes and yards (#2912): worn by tools/assets/homes, or recoloured by the kit.
	suburb: [],
	ruins: [],
	homes: [],
	wornRuins: [],
	nature: [],
	earthNature: [],
	salvage: []
};

/**
 * The evacuation checkpoints' own recolour (#1211), for that kit alone: the
 * depots' stores (#1213) keep the pack's colours. Their olive is the UN Spacy
 * depots' (#446: `#626b3f`, dark `#474d2e`), so a checkpoint and a depot are one
 * army's; the booth's glass, blended in the pack, an opaque grey-blue pane. The
 * lamps (`CK_Lamp`, `CK_LampRed`) keep their glow.
 */
export const CHECKPOST_RULES: readonly MaterialRule[] = [
	{ match: /^CK_Olive$/, style: { color: '#626b3f' } },
	{ match: /^CK_OliveDark$/, style: { color: '#474d2e' } },
	{ match: /^CK_Glass$/, style: { color: '#6d8796' } }
];

/** What the pack's material `name` becomes, or nothing: its own colour, pastel-lifted. */
export function eh98Style(pack: Eh98Pack, name: string): MaterialStyle | undefined {
	return EH98_RULES[pack].find((r) => r.match.test(name))?.style;
}
