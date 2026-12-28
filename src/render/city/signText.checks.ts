// What signText.test.ts (a few cities) and signText.sweep.test.ts (thirty) share (#995, #3001).
import { expect } from 'vitest';
import { missMacross } from '../../core/city/billboard';
import { cityLayout, type CityLayout } from '../../core/city/layout';
import { shopBoards } from '../../core/cassette/boards';
import { storeSigns } from '../../core/cassette/signs';
import { cassetteSites } from '../../core/cassette/sites';
import { billboardQuads } from './billboardView';
import { storeSignQuads } from './cassetteView';
import { citySignQuads } from './index';
import { BOARD_ART_H, BOARD_ART, boardCell, drawBoard, shopBoardQuads } from './shopBoards';
import { stretchOf, type LetteredQuad } from './signText';

/** How far a glyph's aspect may drift from its font's own. */
export const TOLERANCE = 0.03;

const layouts = new Map<number, CityLayout>();
/** The city of `seed`, laid out once. */
function layoutOf(seed: number): CityLayout {
	let layout = layouts.get(seed);
	if (!layout) layouts.set(seed, (layout = cityLayout(seed)));
	return layout;
}

export function quadsOf(seed: number): LetteredQuad[] {
	const layout = layoutOf(seed);
	const sites = cassetteSites(layout);
	return [
		...citySignQuads(layout.signs),
		...(sites ? storeSignQuads(storeSigns(layout, sites.stores[0]!)) : []),
		...(sites ? shopBoardQuads(shopBoards(layout, sites)) : []),
		...billboardQuads(missMacross(layout))
	];
}

/** A canvas that records what is drawn: text is measured 0.6 em a letter. */
export function recorder() {
	const calls: { name: string; args: unknown[] }[] = [];
	let font = '10px sans-serif';
	const target: Record<string, unknown> = {
		measureText: (t: string) => {
			const px = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
			return { width: t.length * px * 0.6 } as TextMetrics;
		},
		createRadialGradient: () => ({ addColorStop: () => {} }),
		createLinearGradient: () => ({ addColorStop: () => {} })
	};
	const ctx = new Proxy(target, {
		get(t, key: string) {
			if (key in t) return t[key];
			if (key === 'font') return font;
			return (...args: unknown[]) => calls.push({ name: key, args });
		},
		set(t, key: string, value) {
			if (key === 'font') font = value as string;
			else t[key] = value;
			return true;
		}
	}) as unknown as CanvasRenderingContext2D;
	return { ctx, calls };
}

/**
 * Each shop board of the cities of `seeds`, of any shop and shape, is drawn edge to edge
 * in the cell its mesh shows (#3001): the shops and shapes there were.
 */
export function checkBoards(seeds: readonly number[]): Set<string> {
	const seen = new Set<string>();
	for (const seed of seeds) {
		const layout = layoutOf(seed);
		const sites = cassetteSites(layout);
		if (!sites) continue;
		for (const b of shopBoards(layout, sites)) {
			const aspect = b.width / b.height;
			const [x, y, w, h] = boardCell(aspect);
			seen.add(`${b.shop} ${aspect.toFixed(1)}`);
			// The cell lies inside its texture and has the board's shape.
			expect(x + w, `${seed} ${b.shop}`).toBeLessThanOrEqual(BOARD_ART);
			expect(y + h, `${seed} ${b.shop}`).toBeLessThanOrEqual(BOARD_ART_H);
			expect(w / h / aspect, `${seed} ${b.shop} shape`).toBeCloseTo(1, 1);
			// The art's own frame (its last four bars) runs to the cell's far edges.
			const { ctx, calls } = recorder();
			drawBoard(ctx, b.shop, aspect);
			const bars = calls.filter((c) => c.name === 'fillRect').map((c) => c.args as number[]);
			const right = Math.max(...bars.map(([bx, , bw]) => bx! + bw!));
			const bottom = Math.max(...bars.map(([, by, , bh]) => by! + bh!));
			expect(right, `${seed} ${b.shop} right edge`).toBe(x + w);
			expect(bottom, `${seed} ${b.shop} bottom edge`).toBe(y + h);
			// And the bottom row of bulbs is inside the cell, on the frame.
			const bulbs = calls.filter((c) => c.name === 'arc').map((c) => c.args as number[]);
			const lowest = Math.max(...bulbs.map(([, by]) => by!));
			expect(lowest, `${seed} ${b.shop} bulbs`).toBeLessThan(y + h);
			expect(lowest, `${seed} ${b.shop} bulbs`).toBeGreaterThan(y + h - 12);
		}
	}
	return seen;
}

/** No sign of any design is stretched in the cities of `seeds` (#3001). */
export function checkArt(seeds: readonly number[]): void {
	for (const seed of seeds)
		for (const q of quadsOf(seed))
			expect(
				Math.abs(stretchOf(q.w, q.h, q.cellW, q.cellH) - 1),
				`seed ${seed} ${q.kind} ${q.label}`
			).toBeLessThanOrEqual(TOLERANCE);
}
