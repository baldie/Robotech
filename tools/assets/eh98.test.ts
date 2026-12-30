// The EH98 material table (#1043): every role the packs name maps to its slot,
// and, where the packs are on this machine, every rule still matches something.
import { closeSync, existsSync, openSync, readdirSync, readSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SLOTS, type Slot } from '../../src/core/city/slots';
import { CHECKPOST_RULES, EH98_PACKS, EH98_RULES, eh98Style, type Eh98Pack } from './eh98';
import { isSlotted, styleOf } from './kit';

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), '../../..');

/** Names read off the packs (their glb JSON), a few per role and pack. */
const EXPECTED: Readonly<
	Record<Eh98Pack, Readonly<Record<string, Slot | 'lit' | 'unlit' | 'drop' | 'colour' | null>>>
> = {
	mega: {
		WallSlate: 'wall',
		WallInterior: 'wall',
		TrimWhite: 'trim',
		Skirting: 'trim',
		GlassTower: 'glass',
		WindowGlass: 'glass',
		'GlassClear.001': 'glass',
		Body: 'body',
		AwningRed: 'accent',
		AccentGreen: 'accent',
		Concrete: null,
		LampGlow: null,
		Headlight: null
	},
	japanese: {
		JS_SidingBeige: 'wall',
		JS_Plaster: 'wall',
		JS_Aluminium: 'trim',
		JS_ShopGlass: 'glass',
		JS_WindowLit: 'glass',
		JS_CarBlue: 'body',
		JS_ClothRed: 'accent',
		JS_Lamp: null,
		JS_Wood: null
	},
	river: {
		CitySedan_Paint: 'body',
		CityTaxi_Accent: 'accent',
		FlyerGlass: 'glass',
		RC_f_mint: 'wall',
		RC_wall_white: 'wall',
		RC_frame_dark: 'trim',
		RC_win_lit: 'glass',
		RC_tgb2_lit: 'glass',
		RC_awn_r: 'accent',
		RC_led: 'unlit',
		RC_neon_r: 'unlit',
		'char_skin.elder': 'drop',
		Headlight: null,
		RC_lamp_w: null,
		RC_concrete: null
	},
	// The Supermarket pack (#1061): no rules, every colour its own.
	market: {
		MK_ShelfMetal: null,
		MK_ProdRed: null
	},
	// Utilities & Grime (#1214): the alpha-blended four dropped, the rest their own.
	utilities: {
		UT_Glass: 'drop',
		UT_Grime: 'drop',
		UT_RustStain: 'drop',
		UT_DampStain: 'drop',
		UT_Pipe: null,
		UT_Oil: null,
		UT_LampWarm: null,
		// The rooftop plant's (#1215).
		UT_Galvanized: null,
		UT_CabinetGreen: null
	},
	// Kitbash (#1214): five opaque materials, every one its own.
	kitbash: {
		KB_Base: null,
		KB_Light: null
	},
	// The Checkpoint pack (#1213): no rules, every colour its own.
	checkpoint: {
		CK_Olive: null,
		CK_ContainerBlue: null
	},
	// The Destructible Props pack (#1210): the cut faces take a darker colour, the rest their own.
	destructible: {
		DP_WoodInner: 'colour',
		DP_MetalInner: 'colour',
		DP_CardboardInner: 'colour',
		DP_ConcreteInner: 'colour',
		DP_Wood: null,
		DP_OliveDrab: null,
		DP_StripeYellow: null
	},
	// The Tactical City pack (#1216): no rules, every colour its own.
	tactical: {
		TC_PaintG: null,
		TC_Rubber: null
	},
	// The Sci-Fi Station pack (#2176): no rules, the console's screens lit as the pack glows them.
	station: {
		SF_Panel: null,
		SF_Screen: null,
		SF_ScreenBlue: null
	},
	// The Suburb and Post-Apocalyptic City packs (#2912): no rules; the `homes` and `yards` kits recolour them.
	suburb: {
		SB_TrailerWhite: null,
		SB_WindowGlass: null
	},
	ruins: {
		Brick: null,
		WoodOld: null
	},
	// Those houses worn down: every colour is already the worn one, named by its hex.
	homes: {
		Home_cfc6ae: null
	},
	// Standing ruins prepared for the outer Earth town (#3405): every colour is already set.
	wornRuins: {
		Ruin_b67658: null
	},
	// Low Poly Nature Biomes (#3407): no rules; tools/assets/nature harmonizes its palette.
	nature: {
		NB_Bark: null,
		NB_Leaf: null,
		NB_SandstoneOrange: null
	},
	// Nature Biomes models prepared for the Earth town (#3407): every colour is already set.
	earthNature: {
		Nature_6a9942: null
	},
	// Earth salvage props and wrecked Alpha (#3444): every colour is already set.
	salvage: {
		Salvage_b56c3b: null
	}
};

/** Materials each pack names at least: Kitbash's whole palette is five (#1214), the Station's console alone six (#2176). */
const LEAST_MATERIALS: Partial<Record<Eh98Pack, number>> = {
	kitbash: 5,
	utilities: 45,
	station: 6,
	wornRuins: 10,
	earthNature: 20,
	salvage: 10
};

const roleOf = (pack: Eh98Pack, name: string) => {
	const s = eh98Style(pack, name);
	if (!s) return null;
	if (s.drop) return 'drop';
	if (s.slot) return s.slot;
	if (s.color) return 'colour';
	return s.lit === false ? 'unlit' : 'lit';
};

/** Every material name and whether it glows, from each glb's JSON chunk. Never copies a file. */
function packMaterials(dir: string): Map<string, boolean> {
	const out = new Map<string, boolean>();
	const walk = (d: string): string[] =>
		readdirSync(d, { withFileTypes: true }).flatMap((e) =>
			e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.glb') ? [join(d, e.name)] : []
		);
	for (const file of walk(dir)) {
		const fd = openSync(file, 'r');
		try {
			const head = Buffer.alloc(20);
			readSync(fd, head, 0, 20, 0);
			const json = Buffer.alloc(head.readUInt32LE(12));
			readSync(fd, json, 0, json.length, 20);
			const doc = JSON.parse(json.toString('utf8')) as {
				materials?: { name: string; emissiveFactor?: number[] }[];
			};
			for (const m of doc.materials ?? [])
				out.set(m.name, (out.get(m.name) ?? false) || !!m.emissiveFactor?.some((v) => v > 0));
		} finally {
			closeSync(fd);
		}
	}
	return out;
}

describe('the EH98 material table (#1043)', () => {
	it('gives each role its slot, keeps lamps lit, unlights night mode and drops the people', () => {
		for (const [pack, names] of Object.entries(EXPECTED) as [Eh98Pack, typeof EXPECTED.mega][])
			for (const [name, want] of Object.entries(names))
				expect(roleOf(pack, name), `${pack} ${name}`).toBe(want);
	});

	it('uses every slot, and a kit cut by its rules is baked with slots', () => {
		const used = new Set(
			Object.values(EH98_RULES).flatMap((rules) => rules.map((r) => r.style.slot))
		);
		for (const slot of SLOTS) expect(used.has(slot), slot).toBe(true);
		// The Supermarket (#1061) and Checkpoint (#1213) packs have no rules: their colours are their own, untinted.
		// The Destructible Props pack (#1210) only recolours its cut faces: no slot either.
		// Utilities & Grime (#1214) only drops its see-through materials: no slot either.
		for (const rules of Object.values(EH98_RULES).filter((r) => r.some((x) => x.style.slot))) {
			expect(isSlotted({ rules })).toBe(true);
			// A kit's own entry outranks a rule.
			expect(styleOf({ rules, materials: { X: { color: '#ffffff' } } }, 'X')).toEqual({
				color: '#ffffff'
			});
		}
	});

	it('recolours only the checkpoints (#1211), with set colours: olive, dark olive and glass; lamps left lit', () => {
		const style = (name: string) => CHECKPOST_RULES.find((r) => r.match.test(name))?.style;
		expect(style('CK_Olive')).toEqual({ color: '#626b3f' });
		expect(style('CK_OliveDark')).toEqual({ color: '#474d2e' });
		expect(style('CK_Glass')).toEqual({ color: '#6d8796' });
		for (const name of ['CK_Lamp', 'CK_LampRed', 'CK_Concrete', 'CK_ContainerBlue'])
			expect(style(name), name).toBeUndefined();
		expect(EH98_RULES.checkpoint).toEqual([]);
	});

	const present = (Object.keys(EH98_PACKS) as Eh98Pack[]).filter((p) =>
		existsSync(join(REPO_ROOT, EH98_PACKS[p]))
	);
	it.skipIf(present.length === 0)(
		'matches something in its pack with every rule, and unlights no lamp by a slot (packs on this machine only)',
		() => {
			for (const pack of present) {
				const materials = packMaterials(join(REPO_ROOT, EH98_PACKS[pack]));
				// The Destructible Props pack (#1210) has 39; the Checkpoint pack's half (#1211) 47; Kitbash (#1214) 5.
				expect(materials.size, pack).toBeGreaterThanOrEqual(LEAST_MATERIALS[pack] ?? 31);
				for (const rule of EH98_RULES[pack])
					expect(
						[...materials.keys()].some((n) => rule.match.test(n)),
						`${pack} ${rule.match}`
					).toBe(true);
				for (const [name, glows] of materials) {
					const role = roleOf(pack, name);
					// A glowing material loses its glow only on purpose: night-mode glass and neon, or dropped.
					if (glows && role !== null)
						expect(['glass', 'unlit', 'drop'], `${pack} ${name}`).toContain(role);
				}
			}
		}
	);
});

describe('the Destructible Props cut faces (#1210)', () => {
	const luma = (hex: string) => {
		const n = parseInt(hex.slice(1), 16);
		return 0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
	};
	// The pack's outer colours (its glb base colours, linear), in display space.
	const OUTER: Readonly<Record<string, readonly number[]>> = {
		DP_WoodInner: [0.55, 0.36, 0.2],
		DP_MetalInner: [0.28, 0.29, 0.31],
		DP_CardboardInner: [0.7, 0.53, 0.33],
		DP_ConcreteInner: [0.56, 0.55, 0.53]
	};
	const display = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
	it('are each a darker shade of the outside they were cut from', () => {
		for (const [name, outer] of Object.entries(OUTER)) {
			const colour = eh98Style('destructible', name)?.color;
			expect(colour, name).toMatch(/^#[0-9a-f]{6}$/);
			const outside =
				0.299 * display(outer[0]!) + 0.587 * display(outer[1]!) + 0.114 * display(outer[2]!);
			expect(luma(colour!) / 255, name).toBeLessThan(outside);
		}
	});
});
