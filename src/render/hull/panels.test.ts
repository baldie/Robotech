import { describe, expect, it } from 'vitest';
import { hullShader } from './index';
import { HULLS } from './looks';
import {
	DEFAULT_PANELS,
	PANELS,
	PANEL_FUNCTIONS,
	MOTIF_FUNCTIONS,
	panelCode,
	panelsForDevice,
	pickPanels,
	type PanelPart
} from './panels';
import { ROOT_OFFSET, childSeed, hashMix, rand, rootSeed } from './split';
import { SURFACES } from './surfaces';

const parts = (id: 'a' | 'b' | 'c'): PanelPart[] => {
	const s = PANELS[id];
	return [s.sides!, s.tower!, s.booms!];
};

describe('pickPanels (?panels=, #207)', () => {
	it('reads each look, case and space tolerant', () => {
		expect(pickPanels('?panels=old').id).toBe('old');
		expect(pickPanels('?panels=A').id).toBe('a');
		expect(pickPanels('?panels= b ').id).toBe('b');
		expect(pickPanels('?panels=c').id).toBe('c');
	});

	it('falls back to the shipped guess, which is not today’s plating', () => {
		for (const s of ['', '?panels=', '?panels=zz', '?panels=toString']) {
			expect(pickPanels(s).id).toBe(DEFAULT_PANELS);
		}
		// David's verdict on #209: B, trim-sheet panels.
		expect(DEFAULT_PANELS).toBe('b');
	});
});

describe('the looks', () => {
	it('old has no panels of its own: the #183 plating stays', () => {
		expect(PANELS.old.sides).toBeNull();
		expect(PANELS.old.tower).toBeNull();
		expect(PANELS.old.booms).toBeNull();
	});

	it('every candidate panels the sides, the tower and the booms', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			for (const p of parts(id)) expect(p).not.toBeNull();
		}
	});

	it('a is machined (channels, bolts, no tiles); b puts tiles in most strips; c is large sparse plates', () => {
		for (const p of parts('a')) {
			expect(p.frame).not.toBeNull();
			expect(p.bolts).not.toBeNull();
			expect(p.motifs).toBeNull();
		}
		for (const p of parts('b')) expect(p.motifs!.share).toBeGreaterThan(0.5);
		for (const p of parts('c')) {
			expect(p.frame).toBeNull();
			expect(p.motifs!.share).toBeLessThan(0.5);
			expect(p.split.minSize).toBeGreaterThan(PANELS.a.sides!.split.minSize);
		}
	});

	it('keeps every root cell off a 2:1 brick and every cut on its snap grid', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			for (const p of parts(id)) {
				const [x, y] = p.split.root;
				expect(Math.max(x, y) / Math.min(x, y)).not.toBe(2);
				expect(p.split.minSize % p.split.snap).toBe(0);
				expect(x % p.split.snap).toBe(0);
				expect(y % p.split.snap).toBe(0);
				expect(p.seams.length).toBeGreaterThan(0);
			}
		}
	});

	it('a and b run a vertical grain up the sides, the tower and the upright gun booms; c has none', () => {
		for (const p of [...parts('a'), ...parts('b')]) expect(p.split.upright).toBeGreaterThan(0.5);
		for (const p of parts('c')) expect(p.split.upright).toBeNull();
	});

	it('jitters no tone or sheen per piece, which reads as a checkerboard of bricks', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			const code = panelCode(PANELS[id].sides!);
			expect(code).toContain('hullCellFade = 0.0;');
			expect(code).toContain('hullTone = 0.0;');
		}
	});

	it('gives each part its own salt, so no two share a layout', () => {
		const salts = (['a', 'b', 'c'] as const).flatMap((id) => parts(id).map((p) => p.salt));
		expect(new Set(salts).size).toBe(salts.length);
	});
});

describe('panelsForDevice', () => {
	it('keeps the cuts on low power, at most three levels, and drops bolts and tiles', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			const cheap = panelsForDevice(PANELS[id], true);
			for (const p of [cheap.sides!, cheap.tower!, cheap.booms!]) {
				expect(p.split.levels).toBeLessThanOrEqual(3);
				expect(p.split.levels).toBeGreaterThan(0);
				expect(p.bolts).toBeNull();
				expect(p.motifs).toBeNull();
			}
			expect(panelsForDevice(PANELS[id], false)).toBe(PANELS[id]);
		}
		expect(panelsForDevice(PANELS.old, true).sides).toBeNull();
	});
});

describe('the panel shader', () => {
	it('cuts once per level, and draws channels, bolts and tiles only where the look has them', () => {
		const a = panelCode(PANELS.a.sides!);
		expect(a.split('hullCut(hp').length - 1).toBe(PANELS.a.sides!.split.levels);
		expect(a).toContain('hullChamfer(hq');
		expect(a).toContain('Isolated dots');
		expect(a).not.toContain('hullMotif(');
		const b = panelCode(PANELS.b.sides!);
		expect(b).toContain('hullMotif(');
		const c = panelCode(PANELS.c.sides!);
		expect(c).toContain('hullMotif(');
		expect(c).not.toContain('hullChamfer(hq');
		expect(c).not.toContain('Isolated dots');
		const cheap = panelCode(panelsForDevice(PANELS.b, true).sides!);
		expect(cheap).not.toContain('hullMotif(');
		expect(cheap).not.toContain('Isolated dots');
	});

	it('maps a drawn index to the look’s own tile kinds', () => {
		const c = panelCode(PANELS.c.sides!);
		// c draws from vent (0), hatch (2), louvre (4), perf (1), in that order.
		expect(c).toContain('int kind = (pi == 0 ? 0 : (pi == 1 ? 2 : (pi == 2 ? 4 : 1)))');
	});

	it('mirrors split.ts: the same hash constants and root offset', () => {
		for (const k of ['0x7feb352du', '0x846ca68bu', '0x9e3779b9u', '0x85ebca6bu']) {
			expect(PANEL_FUNCTIONS).toContain(k);
		}
		expect(PANEL_FUNCTIONS).toContain(`+ ${ROOT_OFFSET}`);
		expect(PANEL_FUNCTIONS).toContain('(0.2 + 0.6 * hullRand(seed, 3u))');
	});

	it('hashes exactly as split.ts: the GLSL itself, run as 32-bit integer JS', () => {
		// Translates the GLSL helpers' uint arithmetic line for line: each
		// \`x *= C\` wraps as Math.imul, each shift is unsigned.
		const glsl = PANEL_FUNCTIONS;
		const body = (name: string) => {
			const start = glsl.indexOf(name);
			const open = glsl.indexOf('{', start);
			let depth = 0,
				i = open;
			for (; i < glsl.length; i++) {
				if (glsl[i] === '{') depth++;
				if (glsl[i] === '}' && --depth === 0) break;
			}
			return glsl.slice(open + 1, i);
		};
		const js = (src: string) =>
			src
				.replace(/(\w+) \*= (0x[0-9a-f]+)u;/g, '$1 = Math.imul($1, $2) >>> 0;')
				.replace(/(\w+) \^= (\w+) >> (\d+)u;/g, '$1 = ($1 ^ ($2 >>> $3)) >>> 0;')
				.replace(/uint\(int\(([\w.]+)\) \+ (\d+)\)/g, '(($1 + $2) >>> 0)')
				.replace(/uint (\w+) = /g, 'const $1 = ')
				.replace(/(\w+) \* (0x[0-9a-f]+)u/g, 'Math.imul($1, $2)')
				.replace(/(\w+) \* 2u \+ \((\w+) \? 2u : 1u\)/g, '(Math.imul($1, 2) + ($2 ? 2 : 1))')
				.replace(/ >> (\d+)u\)/g, ' >>> $1)')
				.replace(/float\(/g, '(')
				.replace(/return hullMix\((.*)\);/g, 'return hullMix(($1) >>> 0);')
				.replace(/= hullMix\((.*)\);/g, '= hullMix(($1) >>> 0);');
		const hullMix = new Function('x', js(body('uint hullMix('))) as (x: number) => number;
		for (const n of [1, 2, 12345, 0xdeadbeef]) expect(hullMix(n) >>> 0).toBe(hashMix(n));
		const hullRand = new Function(
			'hullMix',
			'seed',
			'k',
			js(body('float hullRand(')).replace(/float\(/g, '(')
		) as (h: typeof hullMix, s: number, k: number) => number;
		expect(hullRand(hullMix, 12345, 3)).toBe(rand(12345, 3));
		const hullRootSeed = new Function(
			'hullMix',
			'cell',
			'salt',
			js(body('uint hullRootSeed(')).replace(/return (.*);/, 'return ($1) >>> 0;')
		) as (h: typeof hullMix, c: { x: number; y: number }, s: number) => number;
		expect(hullRootSeed(hullMix, { x: -3, y: 7 }, 4)).toBe(rootSeed(-3, 7, 4));
		expect(hullRootSeed(hullMix, { x: 0, y: 0 }, 1)).toBe(rootSeed(0, 0, 1));
		const child = /seed = (hullMix\(seed \* 2u \+ \(high \? 2u : 1u\)\));/.exec(glsl);
		expect(child).not.toBeNull();
		const step = new Function(
			'hullMix',
			'seed',
			'high',
			`return ${js(child![1]! + ';').replace(/;$/, '')};`
		) as (h: typeof hullMix, s: number, high: boolean) => number;
		expect(step(hullMix, 99, true)).toBe(childSeed(99, true));
		expect(step(hullMix, 99, false)).toBe(childSeed(99, false));
	});

	it('ships the tile helpers only when some part draws tiles', () => {
		expect(MOTIF_FUNCTIONS).toContain('vec2 hullMotif(');
		expect(PANEL_FUNCTIONS).not.toContain('hullMotif(');
		const has = (set: (typeof PANELS)[keyof typeof PANELS]) =>
			hullShader(HULLS.b, SURFACES.a, set).definitions.includes('vec2 hullMotif(');
		expect(has(PANELS.a)).toBe(false);
		expect(has(PANELS.b)).toBe(true);
		expect(has(PANELS.c)).toBe(true);
		const noTiles = {
			...PANELS.a,
			sides: { ...PANELS.a.sides!, motifs: null },
			tower: { ...PANELS.a.tower!, motifs: null },
			booms: { ...PANELS.a.booms!, motifs: null }
		};
		expect(has(noTiles)).toBe(false);
		for (const id of ['a', 'b', 'c'] as const)
			expect(has(panelsForDevice(PANELS[id], true))).toBe(false);
	});

	it('drops the grain on up- and down-facing faces, where vertical has no meaning', () => {
		const a = panelCode(PANELS.a.sides!);
		expect(a).toContain('float pGrain = sy > 0.5 ? -1.0 : 0.8;');
		expect(panelCode(PANELS.c.sides!)).toContain('float pGrain = -1.0;');
	});

	it('takes no derivative in the helpers, which run inside the part branches', () => {
		expect(PANEL_FUNCTIONS).not.toMatch(/fwidth|dFdx|dFdy/);
		for (const id of ['a', 'b', 'c'] as const) {
			expect(panelCode(PANELS[id].sides!)).not.toMatch(/fwidth|dFdx|dFdy/);
		}
	});

	it('writes every number as a GLSL float', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			for (const p of parts(id)) {
				const code = panelCode(p);
				expect(code).not.toMatch(/vec[23]\(-?\d+[,)]/);
				expect(code).not.toMatch(/[<>*,] -?\d+\)/);
				expect(code).not.toMatch(/NaN|Infinity/);
			}
		}
	});
});

describe('hullShader with panels (#207)', () => {
	it('panels the sides, tower and booms, and leaves the deck as it was', () => {
		const shader = hullShader(HULLS.b, SURFACES.a, PANELS.a);
		expect(shader.definitions).toContain('bool hullCut(');
		const body = shader.beforeLights;
		const tower = body.slice(
			body.indexOf('#elif HULLPART == 2'),
			body.indexOf('#elif HULLPART == 3')
		);
		expect(tower).toContain(`hullRootSeed(pCell, ${PANELS.a.tower!.salt}u)`);
		const start = body.indexOf('#elif HULLPART == 3');
		const booms = body.slice(start, body.indexOf('#else', start));
		expect(booms).toContain(`hullRootSeed(pCell, ${PANELS.a.booms!.salt}u)`);
		// The flight deck keeps its slabs, tie-downs and catapult (decision #188).
		expect(body).toContain('Tie-down');
		expect(body).toContain('vec2(30.0, 15.0)');
		// No more of #183's plating on the sides.
		expect(body).not.toContain('vec2(192.0, 96.0)');
	});

	it('old is today’s shader exactly', () => {
		expect(hullShader(HULLS.b, SURFACES.a, PANELS.old)).toEqual(hullShader(HULLS.b, SURFACES.a));
		expect(hullShader(HULLS.c, SURFACES.b, PANELS.old)).toEqual(hullShader(HULLS.c, SURFACES.b));
	});

	it('needs a surface: without one the panels do nothing', () => {
		expect(hullShader(HULLS.b, null, PANELS.a)).toEqual(hullShader(HULLS.b));
	});
});
