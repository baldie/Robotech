// The Earth homes' windows against the models they are drawn with (#3496): what
// the plans call boarded (core/earth/homePlans `windowFate`) is closed in the
// shipped `homes` kit and what they call broken is open, near and from far off.
import { describe, expect, it } from 'vitest';
import { createInteriors } from '../../src/core/city/interior';
import { citySim } from '../../src/core/city/simCity';
import { glazingOf, intoWindow } from '../../src/core/city/windowSight';
import { homesOf } from '../../src/core/earth/homes.checks';
import {
	HOME_IDS,
	HOME_MID_IDS,
	HOME_PLANS,
	kindOf,
	type HomeHole,
	type HomeId
} from '../../src/core/earth/homePlans';
import { cityRulesData } from '../../src/core/net';
import { hit, inModel, openShare, paintAt, type Opening } from './homeOpenings.checks';
import { drawnModel } from './prefabFrame.checks';
import { kitTriangles } from './towerSolid';

const SEARCH = '?biome=earth&cityseed=5';
const { graze } = cityRulesData(SEARCH, { seed: 5, lowPower: false, arrival: false });
const { layout } = citySim(SEARCH, 5, { lowPower: false, graze });
// Any town has every home, once.
const homes = homesOf(layout.buildings);
const interiors = createInteriors(layout, homes.length);
const glazed = glazingOf(layout);

/** An opening counts as one from this share of it clear: the boarded ones are 0, the broken ones 0.22 and up. */
const OPEN = 0.1;

const windowsOf = (id: HomeId): HomeHole[] =>
	HOME_PLANS[kindOf(id)].storeys.flatMap((s) => [...s.windows]);

describe('the Earth homes’ windows, as their models are drawn (#3496)', () => {
	it('let an Invid see in where they are open, and nowhere they are boarded', async () => {
		const bad: string[] = [];
		const seen = { open: 0, shut: 0 };
		for (const h of homes) {
			const tris = await drawnModel(h.b);
			const walls = glazed[h.building]!.at(-1)!;
			for (const floor of interiors.interiorFor(h.building).floors)
				for (const wall of floor.perimeter)
					for (const s of wall.holes) {
						if (wall.doors.includes(s)) continue;
						const o: Opening = { ...wall, ...s };
						const share = openShare(tris, o);
						// Straight in at its middle: from three metres out to 1.4 in.
						const [e, t] = [hit(o, 0.5, 3), hit(o, 0.5, -1.4)];
						const y = (s.y0 + s.y1) / 2;
						const sees = intoWindow(walls, e[0], y, e[1], t[0], y, t[1]);
						seen[share > OPEN ? 'open' : 'shut']++;
						if (sees !== share > OPEN)
							bad.push(
								`${h.id}, storey ${floor.level}, at (${hit(o, 0.5, 0).map((v) => v.toFixed(1))}): ` +
									`${Math.round(share * 100)}% open, ${sees ? 'seen' : 'not seen'} through`
							);
					}
		}
		expect(bad).toEqual([]);
		// Every window of every home was held to its model.
		expect(seen.open + seen.shut).toBe(HOME_IDS.flatMap(windowsOf).length);
		expect(Math.min(seen.open, seen.shut)).toBeGreaterThan(40);
	});

	it('are painted from far off as they are near: boards where shut, dark where open', async () => {
		const bad: string[] = [];
		const near = await kitTriangles('homes');
		for (const id of HOME_IDS)
			for (const w of windowsOf(id)) {
				const paint = await paintAt(id, w);
				const want = openShare(near.get(id)!, inModel(id, w)) > OPEN ? 'dark' : 'boards';
				if (paint !== want) bad.push(`${id} ${w.join(':')}: ${paint}, not ${want}`);
			}
		expect(bad).toEqual([]);
	});

	it('are shut from the middle distance, boards or dark, so no home shows hollow there (#4504)', async () => {
		const models = await kitTriangles('homes', '.mid');
		const open = HOME_MID_IDS.flatMap((id) =>
			windowsOf(id)
				.filter((w) => openShare(models.get(`${id}.mid`)!, inModel(id, w)) > 0)
				.map((w) => `${id} ${w.join(':')}`)
		);
		expect(open).toEqual([]);
	});
});
