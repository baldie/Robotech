import { createHash } from 'node:crypto';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import { createLift } from '../../core/spacy/lift';
import { DECK_LOOK, deckTexels, deckTone } from './deckTexture';
import { CITY_LOOK } from './looks';
import { createSpacyHangarView } from './spacyHangarView';

describe("the hangar lift deck's tread plate (#2419)", () => {
	const half = 6.6;

	it('leaves the yellow rim stripes and the margin outside them exactly as drawn', () => {
		// deckModel's stripes: 0.15 to 0.65 m in from the edge, both ways.
		for (let k = 0; k <= 40; k++) {
			const along = -half + (2 * half * k) / 40;
			for (const inset of [0.02, 0.15, 0.4, 0.65, DECK_LOOK.rim - 0.01]) {
				expect(deckTone(half - inset, along, half)).toBe(1);
				expect(deckTone(along, -half + inset, half)).toBe(1);
			}
		}
	});

	it('gives the floor inside them visible texture: plate, raised lozenges and dark seams', () => {
		const tones = new Set<number>();
		let seams = 0,
			lozenges = 0;
		for (let i = 0; i < 200; i++)
			for (let j = 0; j < 200; j++) {
				const t = deckTone(-4 + (8 * i) / 200, -4 + (8 * j) / 200, half);
				tones.add(Math.round(t * 50));
				if (t < 0.5) seams++;
				if (t > 0.9) lozenges++;
			}
		expect(tones.size).toBeGreaterThan(10);
		expect(seams).toBeGreaterThan(0);
		expect(lozenges).toBeGreaterThan(200);
	});

	it('bakes one grey texture a size, mipmappable, and reuses it', () => {
		const t = deckTexels(half, true);
		expect(t.size & (t.size - 1)).toBe(0);
		expect(t.data.length).toBe(t.size * t.size * 4);
		expect(t.side).toBeCloseTo(2 * half);
		expect(deckTexels(half, true)).toBe(t);
		// The corner texel is the rim: white.
		expect([t.data[0], t.data[1], t.data[2], t.data[3]]).toEqual([255, 255, 255, 255]);
	});
});

// #2698: the whole texture was painted in the frame the doors first parted, seconds of it.
describe('the deck never freezes the frame its doors part (#2698)', () => {
	const { hypot, atan2 } = Math;
	afterEach(() => {
		Math.hypot = hypot;
		Math.atan2 = atan2;
	});
	/** How many of the bake's two dearest calls `f` makes: the work, on any machine. */
	const cost = (f: () => void) => {
		let n = 0;
		Math.hypot = (...a: number[]) => (n++, hypot(...a));
		Math.atan2 = (y, x) => (n++, atan2(y, x));
		f();
		Math.hypot = hypot;
		Math.atan2 = atan2;
		return n;
	};

	it('spreads the paint over the approach and the doors opening', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const h = cityLayout('?unhangar=on', 5).spacyHangars![0]!;
		const view = createSpacyHangarView(scene, h, CITY_LOOK, { models: false });
		const deck = scene.getMeshByName('Hangar: deck')!;
		const painted = () => deck.material!.name === 'U.N. Spacy hangar: deck';
		const costs: number[] = [];
		const frame = (door: number, off: number) =>
			costs.push(
				cost(() =>
					view.frame({ ...createLift(), door }, { x: h.at.x + off, y: h.ground + 30, z: h.at.z })
				)
			);
		// Far off, nothing is painted; then in from 300 m at 100 m/s, and the doors part at 45 m.
		for (let k = 0; k < 60; k++) frame(0, 400);
		frame(0.02, 290);
		expect(painted(), 'not in the frame the doors part').toBe(false);
		for (let k = 1; k <= 150; k++) frame(0, 295 - (k * 100) / 60);
		for (let k = 1; k <= 84; k++) frame(k / 84, 40);
		expect(painted(), 'by the time they are open').toBe(true);
		// One sample a texel of the whole texture: no frame may do that much.
		expect(Math.max(...costs)).toBeLessThan(1024 * 1024);
		view.dispose();
		scene.dispose();
		engine.dispose();
	});

	it('has the whole deck at once for a run that starts with its doors open', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const h = cityLayout('?unhangar=on', 5).spacyHangars![0]!;
		const view = createSpacyHangarView(scene, h, CITY_LOOK, { models: false, lowPower: true });
		view.frame({ ...createLift(), door: 1 }, { x: h.at.x + 40, y: h.ground + 30, z: h.at.z });
		expect(scene.getMeshByName('Hangar: deck')!.material!.name).toBe('U.N. Spacy hangar: deck');
		view.dispose();
		scene.dispose();
		engine.dispose();
	});

	it('paints the texels it always did', () => {
		const sum = (low: boolean) =>
			createHash('sha1').update(deckTexels(half66, low).data).digest('hex');
		expect(sum(true)).toBe('3a60d1187268b35867c6847c22e0f0c4d8a233af');
		expect(sum(false)).toBe('5873b8eb0ff6086bfe65cef72b4c805b99a8cebc');
	});
	const half66 = 6.6;
});
