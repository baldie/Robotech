// The U.N. Spacy hangar has no two faces fighting (#1488): David saw z-fighting
// where the street meets the hangar and where the lift rests on the hall's
// floor. Every hangar face and the city's faces round it (the paving, the
// street plate, the depot), with the lift's door shut and open and its deck at
// the top, part way and at the bottom: no two facing the same way within the
// rule's FIGHT_GAP of each other over the same ground (render/city/coplanar,
// #486, #1531) unless the rule orders them, nor back to back (the hangar's
// material draws both sides).
import { describe, expect, it } from 'vitest';
import { cityLayout } from '../../core/city/simCity';
import type { SpacyHangar } from '../../core/city/spacyHangar';
import { depotsOf } from '../../core/depot/depots';
import { buildCity } from './build';
import { coplanarOverlaps } from './coplanar';
import { fittings } from './depotView';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { Vec3 } from '../../core/math';
import { createLift } from '../../core/spacy/lift';
import { CITY_LOOK } from './looks';
import { FIGHT_GAP, overlayLayer } from '../coplanar';
import { itemSize, type ItemRef } from '../../core/city/kits';
import {
	createSpacyHangarView,
	dropShadows,
	hallCasters,
	hallShown,
	hangarModels,
	hangarPose,
	SPACY_LOOK,
	type LiftPose
} from './spacyHangarView';
import { geometry, type Geometry } from './supplyView';

/** Triangles, and each one's layer in the coplanar rule (render/coplanar; 0: plain). */
type Soup = { positions: number[]; indices: number[]; layers: number[] };

/**
 * A box the caster's size in its own frame, its foot on y = 0 and its middle
 * over the origin: what each caster's shadow is dropped from here, where no
 * model loads. The shadow's height over the floor is the view's own
 * (`dropShadows`), whatever its outline.
 */
function standIn(item: ItemRef): { positions: number[]; indices: number[] } {
	const [w, hgt, d] = itemSize(item);
	const x = w / 2,
		z = d / 2;
	const positions: number[] = [];
	const indices: number[] = [];
	const quad = (...q: [number, number, number][]) => {
		const n = positions.length / 3;
		for (const v of q) positions.push(...v);
		indices.push(n, n + 1, n + 2, n, n + 2, n + 3);
	};
	quad([-x, hgt, -z], [-x, hgt, z], [x, hgt, z], [x, hgt, -z]);
	quad([-x, 0, z], [x, 0, z], [x, hgt, z], [-x, hgt, z]);
	quad([x, 0, -z], [-x, 0, -z], [-x, hgt, -z], [x, hgt, -z]);
	quad([x, 0, z], [x, 0, -z], [x, hgt, -z], [x, hgt, z]);
	quad([-x, 0, -z], [-x, 0, z], [-x, hgt, z], [-x, hgt, -z]);
	return { positions, indices };
}

/** The hall's shadows (#1489) as the view drops them, from stand-ins the casters' sizes. */
function shadowsOf(h: SpacyHangar): Geometry {
	const casters = hallCasters(h);
	const sources = new Map(casters.map((p) => [p.item, [standIn(p.item)]]));
	return dropShadows(sources, casters, h.floor);
}

/** Adds `g`'s triangles to the soup, moved by (dx, dy, dz); `flip` winds each the other way. */
function addTo(soup: Soup, g: Geometry, dx = 0, dy = 0, dz = 0, flip = false) {
	const p = g.positions;
	const base = soup.positions.length / 3;
	for (let i = 0; i < p.length; i += 3)
		soup.positions.push(p[i]! + dx, p[i + 1]! + dy, p[i + 2]! + dz);
	for (let t = 0; t < p.length / 3; t += 3) {
		soup.indices.push(base + t, base + t + (flip ? 2 : 1), base + t + (flip ? 1 : 2));
		soup.layers.push(0);
	}
}

/** The city's triangles round the hangar: over its hall and its shaft, a few metres wide, below its street's top. */
function cityRound(layout: ReturnType<typeof cityLayout>, h: SpacyHangar): Soup {
	const geo = buildCity({ ...layout, props: [], highway: null }, { lowPower: false });
	const soup: Soup = { positions: [], indices: [], layers: [] };
	const r = {
		x0: Math.min(h.hall.x0, h.pad.x0) - 3,
		x1: Math.max(h.hall.x1, h.pad.x1) + 3,
		z0: Math.min(h.hall.z0, h.pad.z0) - 3,
		z1: Math.max(h.hall.z1, h.pad.z1) + 3
	};
	for (const g of [...geo.tiles, geo.hold, geo.markings]) {
		// The lane paint is drawn as the rule's lanePaint, pulled in front of the road (render/city/index).
		const layer = g === geo.markings ? overlayLayer('lanePaint') : 0;
		const p = g.positions,
			idx = g.indices;
		for (let t = 0; t < idx.length; t += 3) {
			const v = [idx[t]!, idx[t + 1]!, idx[t + 2]!].map((i) => [
				p[i * 3]!,
				p[i * 3 + 1]!,
				p[i * 3 + 2]!
			]);
			const lo = [0, 1, 2].map((k) => Math.min(...v.map((q) => q[k]!)));
			const hi = [0, 1, 2].map((k) => Math.max(...v.map((q) => q[k]!)));
			if (hi[0]! < r.x0 || lo[0]! > r.x1 || hi[2]! < r.z0 || lo[2]! > r.z1) continue;
			if (lo[1]! > h.ground + 1) continue;
			soup.layers.push(layer);
			for (const q of v) {
				soup.indices.push(soup.positions.length / 3);
				soup.positions.push(q[0]!, q[1]!, q[2]!);
			}
		}
	}
	// The hangar's depot's fittings: its marks and its blast door.
	const depot = depotsOf(layout).find((d) => d.hangar);
	if (depot) {
		const g = geometry();
		fittings(g, depot, depot.ground + 1);
		addTo(soup, g);
	}
	return soup;
}

/**
 * The hangar's faces with the lift at `lift`, in the world, as the view places
 * them. Its material draws both sides (render/city/supplyView), so `flip` turns
 * each hangar face over to find one back to back with a city face as well.
 */
function hangarAt(h: SpacyHangar, lift: LiftPose, city: Soup, flip = false): Soup {
	const soup: Soup = {
		positions: [...city.positions],
		indices: [...city.indices],
		layers: [...city.layers]
	};
	const m = hangarModels(h);
	const pose = hangarPose(h, lift);
	const s = { x: h.out[1], z: -h.out[0] };
	addTo(soup, m.collar, h.at.x, h.ground, h.at.z, flip);
	addTo(soup, m.lamps, h.at.x, h.ground, h.at.z, flip);
	addTo(soup, m.leaves[0], h.at.x - s.x * pose.slide, h.ground, h.at.z - s.z * pose.slide, flip);
	addTo(soup, m.leaves[1], h.at.x + s.x * pose.slide, h.ground, h.at.z + s.z * pose.slide, flip);
	if (pose.deckShown) addTo(soup, m.deck, h.at.x, pose.deckY, h.at.z, flip);
	addTo(soup, m.shaft, 0, 0, 0, flip);
	addTo(soup, m.hall, 0, 0, 0, flip);
	// The shadows (#1489), drawn as the rule's hallShadow.
	const from = soup.layers.length;
	addTo(soup, shadowsOf(h), 0, 0, 0, flip);
	soup.layers.fill(overlayLayer('hallShadow'), from);
	return soup;
}

/** A city's layout, made once for every test here (#2713). */
const layouts = new Map<number, ReturnType<typeof cityLayout>>();
function layoutOf(seed: number) {
	const l = layouts.get(seed) ?? cityLayout('?unhangar=on', seed);
	layouts.set(seed, l);
	return l;
}

const LIFT: [string, LiftPose][] = [
	['shut, the deck at the top', { door: 0, deck: 0 }],
	['opening', { door: 0.5, deck: 0 }],
	['open, the deck at the top', { door: 1, deck: 0 }],
	['open, the deck just started down', { door: 1, deck: 0.001 }],
	['open, the deck halfway', { door: 1, deck: 0.5 }],
	['open, the deck at the bottom', { door: 1, deck: 1 }],
	['shut, the deck at the bottom', { door: 0, deck: 1 }]
];

describe('the U.N. Spacy hangar has no two faces fighting (#1488)', () => {
	// City 5 (the shots' city) and city 1 (its lift faces the other way, out of the depot's west side).
	for (const seed of [5, 1]) {
		const layout = layoutOf(seed);
		const h = layout.spacyHangars?.[0] as SpacyHangar;
		const city = cityRound(layout, h);
		it.each(LIFT)(`city ${seed}: the lift %s`, (_, lift) => {
			for (const flip of [false, true]) {
				const soup = hangarAt(h, lift, city, flip);
				const shadowFrom = soup.layers.length - shadowsOf(h).positions.length / 9;
				// Two faces in different layers of the rule are ordered by its offset, at any range.
				const found = coplanarOverlaps(soup.positions, soup.indices, { limit: 500 })
					.filter((o) => soup.layers[o.a] === soup.layers[o.b])
					// A shadow over a shadow (#1489) is one colour in one mesh: one silhouette.
					.filter((o) => !(o.a >= shadowFrom && o.b >= shadowFrom))
					.slice(0, 10);
				expect(
					found.map((o) => ({
						flip,
						at: o.at.map((v) => Math.round(v * 100) / 100),
						normal: o.normal.map((v) => Math.round(v)),
						area: Math.round(o.area * 100) / 100
					}))
				).toEqual([]);
			}
		});
	}
});

describe("the hall's shadows lie clear of its floor (#1489, the review of #1614)", () => {
	for (const seed of [5, 1])
		it(`city ${seed}: over the floor and the hazard strip by more than FIGHT_GAP, and ordered over them`, () => {
			const layout = layoutOf(seed);
			const h = layout.spacyHangars?.[0] as SpacyHangar;
			const g = shadowsOf(h);
			expect(g.positions.length).toBeGreaterThan(0);
			// Every hangar face, and the shadows, in one layer: what the lift alone holds apart.
			const soup = hangarAt(h, { door: 1, deck: 1 }, { positions: [], indices: [], layers: [] });
			const shadow = overlayLayer('hallShadow');
			const found = coplanarOverlaps(soup.positions, soup.indices, { limit: 2000 })
				// A shadow over a shadow is one colour, one mesh: the overlapping parts read as one silhouette.
				.filter((o) => (soup.layers[o.a] === shadow) !== (soup.layers[o.b] === shadow))
				.slice(0, 10)
				.map((o) => o.at.map((v) => Math.round(v * 100) / 100));
			expect(found, `within ${FIGHT_GAP.toFixed(4)} m`).toEqual([]);
			expect(shadow).toBeGreaterThan(0);
		});
});

describe('every hall surface draws from every eye in the hall and the shaft (#1516)', () => {
	for (const seed of [1, 5, 9])
		it(`city ${seed}: on, never culled on its bounds, both sides drawn`, () => {
			const h = layoutOf(seed).spacyHangars![0]!;
			const engine = new NullEngine();
			const scene = new Scene(engine);
			const view = createSpacyHangarView(scene, h, CITY_LOOK, { models: false });
			const named = (n: string) => scene.getMeshByName(n)!;
			const surfaces = [named('Hangar: hall'), named('Hangar: shaft')];
			const off: string[] = [];
			// A grid of eyes over the hall's air and up the shaft (looking any way: nothing is
			// culled on its bounds, and every face draws both sides), the lift down and up.
			const eyes: Vec3[] = [];
			const r = h.hall,
				p = h.pad;
			for (let y = h.floor + 0.5; y < h.ceiling; y += 5)
				for (let x = r.x0 + 0.5; x < r.x1; x += 7)
					for (let z = r.z0 + 0.5; z < r.z1; z += 7) eyes.push({ x, y, z });
			for (let y = h.ceiling; y < h.ground - SPACY_LOOK.below; y += 1)
				for (const [x, z] of [
					[p.x0 + 0.5, p.z0 + 0.5],
					[(p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2],
					[p.x1 - 0.5, p.z1 - 0.5]
				] as const)
					eyes.push({ x, y, z });
			for (const deck of [1, 0])
				for (const eye of eyes) {
					expect(hallShown(h, eye)).toBe(true);
					view.frame({ ...createLift(), door: deck, deck }, eye);
					for (const m of surfaces)
						if (
							!m.isEnabled() ||
							!m.alwaysSelectAsActiveMesh ||
							m.material?.backFaceCulling !== false
						)
							off.push(
								`${m.name} from ${eye.x.toFixed(1)}, ${eye.y.toFixed(1)}, ${eye.z.toFixed(1)}`
							);
				}
			expect(off.slice(0, 5), `${off.length} of ${eyes.length * 2} eyes`).toEqual([]);
			view.dispose();
			scene.dispose();
			engine.dispose();
		});
});
