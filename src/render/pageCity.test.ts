// Every U.N. Spacy site has its lift, however the page reached the city
// (#2265). David saw a hole through the hull at one site in multiplayer: the
// street is open over each hangar's shaft (core/city/ground, #1479) and only
// the lift's leaves close it, drawn by the hangars' view, which main.ts makes
// from the city the page is in (`pageCity`). A multiplayer world's city was
// never that city, so no site in it had its lift: every opening showed the
// sky under the hull. Here each way in (the boot's city, the arrival's, a
// joined world's) puts the page in its city, and every hangar site's opening
// in the street must be shut by its lift's leaves, every depot site without a
// hangar having no opening at all.
import { describe, expect, it } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { bunkersOf } from '../core/city/bunker';
import { streetPlateOf } from '../core/city/ground';
import type { CityLayout, Rect } from '../core/city/layout';
import { cityLayout } from '../core/city/simCity';
import { createLift } from '../core/spacy/lift';
import { CITY_LOOK } from './city/looks';
import { createSpacyHangarsView, type SpacyHangarView } from './city/spacyHangarView';
import { joinSearch, pageCity, type PageCities } from './pageCity';

/** A city as main.ts reads it here: its layout, and its hangars' view (render/city/biome `spacyKit`). */
interface TestCity {
	readonly layout: CityLayout;
	readonly spacy: { view(): SpacyHangarView } | null;
}

function cityOf(scene: Scene, layout: CityLayout): TestCity {
	const hangars = layout.spacyHangars ?? [];
	let view: SpacyHangarView | null = null;
	return {
		layout,
		spacy: hangars.length
			? { view: () => (view ??= createSpacyHangarsView(scene, hangars, CITY_LOOK, { layout })) }
			: null
	};
}

const WAYS = ['boot', 'arrival', 'joined'] as const;
type Way = (typeof WAYS)[number];
const cities = <C>(way: Way, c: C): PageCities<C> => ({
	boot: way === 'boot' ? c : null,
	arrival: way === 'arrival' ? c : null,
	joined: way === 'joined' ? c : null
});

const area = (rs: readonly Rect[]) => rs.reduce((a, r) => a + (r.x1 - r.x0) * (r.z1 - r.z0), 0);
const within = (p: { x: number; z: number }, r: Rect) =>
	p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1;

/** The leaves' plan, from the meshes as drawn: their bounds in the world. */
function planOf(meshes: readonly Mesh[]): Rect {
	let x0 = Infinity,
		x1 = -Infinity,
		z0 = Infinity,
		z1 = -Infinity;
	for (const m of meshes) {
		m.computeWorldMatrix(true);
		m.refreshBoundingInfo();
		const b = m.getBoundingInfo().boundingBox;
		x0 = Math.min(x0, b.minimumWorld.x);
		x1 = Math.max(x1, b.maximumWorld.x);
		z0 = Math.min(z0, b.minimumWorld.z);
		z1 = Math.max(z1, b.maximumWorld.z);
	}
	return { x0, x1, z0, z1 };
}

/** A shot seed, and a world's seed as the server rolls one (src/server/host: up to a million). */
const SEEDS = [5, 424_242] as const;

describe('every U.N. Spacy site has its lift, however the page reached the city (#2265)', () => {
	it('the page is in the city it reached: the boot’s, the arrival’s, a joined world’s; none in space', () => {
		const city = { name: 'city' };
		for (const way of WAYS) expect(pageCity(cities(way, city)), way).toBe(city);
		expect(pageCity({ boot: null, arrival: null, joined: null })).toBeNull();
		// Restart pass back in space (#3192): the arrival's hidden city is not the page's.
		expect(pageCity({ boot: null, arrival: city, joined: null, arrived: false })).toBeNull();
		expect(pageCity({ boot: null, arrival: city, joined: null, arrived: true })).toBe(city);
		// A world joined from a page that booted in a city plays in the world's city.
		const world = { name: 'world' };
		expect(pageCity({ boot: city, arrival: null, joined: world })).toBe(world);
	});

	it('a joined world’s city is built in the city, wavelessly, on the world’s seed', () => {
		const q = new URLSearchParams(joinSearch('?mpjoin=on&biome=space', 77));
		expect([q.get('mpjoin'), q.get('biome'), q.get('waves'), q.get('cityseed')]).toEqual([
			'on',
			'city',
			'off',
			'77'
		]);
		expect(new URLSearchParams(joinSearch('?cityseed=3', null)).get('cityseed')).toBe('3');
	});

	it(
		'every hangar site’s opening in the street is shut by its lift’s leaves, each way in',
		{ timeout: 120_000 },
		() => {
			for (const seed of SEEDS) {
				const layout = cityLayout(joinSearch('?mpjoin=on', seed), seed);
				const hangars = layout.spacyHangars ?? [];
				expect(hangars.length, `seed ${seed}: hangars`).toBeGreaterThan(0);
				// Every opening the hangars make in the street is a lift's shaft, one a hangar site, and
				// a depot site with no hangar makes none.
				const plate = streetPlateOf(layout);
				const shut = streetPlateOf({ ...layout, spacyHangars: [] });
				expect(area(shut) - area(plate), `seed ${seed}: open street`).toBeCloseTo(
					area(hangars.map((h) => h.pad)),
					3
				);
				const sites = bunkersOf(layout).map((d) => d.building);
				for (const h of hangars) expect(sites, `seed ${seed}`).toContain(h.building);
				for (const way of WAYS) {
					const engine = new NullEngine();
					const scene = new Scene(engine);
					const city = pageCity(cities(way, cityOf(scene, layout)));
					// main.ts: the hangars' view of the page's city, framed with the run's lift.
					const view = city?.spacy?.view() ?? null;
					view?.frame(createLift(), { x: hangars[0]!.at.x, y: 200, z: hangars[0]!.at.z });
					for (const [i, h] of hangars.entries()) {
						const where = `seed ${seed}, ${way}, site ${i} (building ${h.building})`;
						// The street is open over the shaft...
						expect(
							plate.some((r) => within(h.at, r)),
							`${where}: street over the shaft`
						).toBe(false);
						// ...and the lift's two leaves, shut, close it.
						const leaves = scene.meshes.filter(
							(m): m is Mesh =>
								/^Hangar: leaf [-+]$/.test(m.name) &&
								m.isEnabled() &&
								Math.hypot(m.position.x - h.at.x, m.position.z - h.at.z) < h.side / 2
						);
						expect(leaves.length, `${where}: its lift's leaves drawn`).toBe(2);
						const leafPlan = planOf(leaves);
						expect(leafPlan.x0, where).toBeLessThanOrEqual(h.pad.x0);
						expect(leafPlan.x1, where).toBeGreaterThanOrEqual(h.pad.x1);
						expect(leafPlan.z0, where).toBeLessThanOrEqual(h.pad.z0);
						expect(leafPlan.z1, where).toBeGreaterThanOrEqual(h.pad.z1);
					}
					view?.dispose();
					scene.dispose();
					engine.dispose();
				}
			}
		}
	);
});
