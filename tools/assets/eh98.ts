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

export type Eh98Pack = 'mega' | 'japanese' | 'river' | 'market' | 'utilities' | 'kitbash';

/** The git-ignored folder every EH98 file lives under. */
export const EH98_ROOT = 'assets/private/eh98/';

/** Each pack's folder of models, as David extracted it. */
export const EH98_PACKS: Readonly<Record<Eh98Pack, string>> = {
	mega: `${EH98_ROOT}LowPolyCityMegaKit_v1/LowPolyCityMegaKit/`,
	japanese: `${EH98_ROOT}LowPolyJapaneseStreet_FBX_GLB_OBJ/LowPolyJapaneseStreet/`,
	river: `${EH98_ROOT}RiverCity_Models_v1.1/RiverCity/`,
	market: `${EH98_ROOT}LowPolySupermarket_FBX_GLB_OBJ/LowPolySupermarket/`,
	utilities: `${EH98_ROOT}LowPolyUtilitiesGrimeKit_GLB_FBX_OBJ_BLEND/LowPolyUtilitiesGrimeKit/`,
	kitbash: `${EH98_ROOT}LowPolyKitbashKit_Blender_GLB_FBX_OBJ/LowPolyKitbashKit/GLB/`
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
	utilities: [{ match: /^UT_(Glass|Grime|RustStain|DampStain)$/, style: { drop: true } }],
	// Low Poly Hard-Surface Kitbash (#1214): five materials, KB_Base, KB_Dark,
	// KB_Accent, KB_Light (glowing: stays lit) and KB_Lens. All opaque; all their own.
	kitbash: []
};

/** What the pack's material `name` becomes, or nothing: its own colour, pastel-lifted. */
export function eh98Style(pack: Eh98Pack, name: string): MaterialStyle | undefined {
	return EH98_RULES[pack].find((r) => r.match.test(name))?.style;
}
