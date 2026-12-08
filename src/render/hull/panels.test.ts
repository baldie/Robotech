import { describe, expect, it } from 'vitest';
import { hullShader } from './index';
import { HULLS } from './looks';
import {
	DEFAULT_PANELS,
	PANELS,
	PANEL_FUNCTIONS,
	panelCode,
	panelsForDevice,
	pickPanels,
	type PanelPart
} from './panels';
import { ROOT_OFFSET } from './split';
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
		expect(DEFAULT_PANELS).not.toBe('old');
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

	it('a is machined (channels, bolts, no tiles); b adds tiles to most pieces; c is sparse', () => {
		for (const p of parts('a')) {
			expect(p.frame).not.toBeNull();
			expect(p.bolts).not.toBeNull();
			expect(p.motifs).toBeNull();
		}
		for (const p of parts('b')) expect(p.motifs!.share).toBeGreaterThan(0.5);
		for (const p of parts('c')) {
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

	it('gives each part its own salt, so no two share a layout', () => {
		const salts = (['a', 'b', 'c'] as const).flatMap((id) => parts(id).map((p) => p.salt));
		expect(new Set(salts).size).toBe(salts.length);
	});
});

describe('panelsForDevice', () => {
	it('keeps the cuts on low power, two levels fewer, and drops bolts and tiles', () => {
		for (const id of ['a', 'b', 'c'] as const) {
			const cheap = panelsForDevice(PANELS[id], true);
			for (const p of [cheap.sides!, cheap.tower!, cheap.booms!]) {
				expect(p.split.levels).toBeLessThanOrEqual(5);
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
		expect(c).not.toContain('hullChamfer(hq');
		expect(c).not.toContain('Isolated dots');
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
