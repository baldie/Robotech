import { describe, expect, it } from 'vitest';
import { LINE, worstFrame } from '../../../tools/assets/budgetSweep';
import { acCity } from './acUnits.checks';
import { GATHER_SLACK, trianglesFrom } from './budget';
import { reliefCity, reliefFrame } from './relief.checks';
import {
	ALL_RELIEF_CAP,
	expectTowers,
	expectTowerVariety,
	towerCity,
	towerCoverage,
	towerFrame,
	TOWER_CAP,
	worstTowers
} from './towerRelief.checks';
import { TOWER_DRESSES } from './towerRelief';

// The exhaustive case behind towerRelief.test.ts (#1052, #472): every piece of
// every seed's city against every building's street doors, and across the
// sweep every dress, every kind of piece and every glazed facade wears some.
// Not in ci:fast; `npm test`, `npm run ci` and CI's `ci` job run it.
describe('the towers’ relief on every city (#1052)', () => {
	const seen = { walls: new Set<string>(), kinds: new Set<string>(), dresses: new Set<string>() };
	for (let seed = 0; seed < 12; seed++)
		it(`seed ${seed}`, () => {
			const city = towerCity(seed);
			expectTowers(city, 'all');
			expectTowerVariety(city);
			towerCoverage(city, seen);
		}, 300_000);
	it('wears every dress, every piece and every glazed facade, somewhere in the sweep', () => {
		for (const d of TOWER_DRESSES) expect(seen.dresses.has(d), d).toBe(true);
		expect([...seen.kinds].sort()).toEqual(['band', 'canopy', 'crown', 'fin']);
		const walls = [...seen.walls];
		for (const facade of ['grid', 'ribbon', 'banded', 'panel', 'curtain', 'fins'])
			expect(
				walls.some((w) => w.includes(`/${facade}`)),
				facade
			).toBe(true);
		expect(
			walls.some((w) => w.includes('/shops')),
			'with shops'
		).toBe(true);
		expect(
			walls.some((w) => w.includes('/lobby')),
			'with a tall lobby'
		).toBe(true);
		expect(
			walls.some((w) => w.startsWith('chamfer/')),
			'a chamfered part'
		).toBe(true);
	});
	it('stays inside its caps, with the low rise inside theirs together, and the frame under the lines, on the heaviest seeds, both tiers', () => {
		for (const seed of [29, 27, 11, 3])
			for (const lowPower of [false, true]) {
				const { pieces } = towerCity(seed);
				const low = reliefCity(seed).pieces;
				const cap = lowPower ? TOWER_CAP.lowPower : TOWER_CAP.desktop;
				const all = lowPower ? ALL_RELIEF_CAP.lowPower : ALL_RELIEF_CAP.desktop;
				// From the street, and from a fighter over the roofs (the crowns are seen across the city).
				const worst = worstTowers(pieces, lowPower, 40, [2, 150]);
				const tag = `seed ${seed} ${lowPower ? 'low power' : 'desktop'}`;
				expect(worst.triangles, `${tag} at ${worst.at.join(', ')}`).toBeLessThanOrEqual(
					cap.triangles
				);
				expect(worst.items, tag).toBeLessThanOrEqual(cap.items);
				const both = worstTowers([...low, ...pieces], lowPower);
				expect(both.triangles, `${tag} both at ${both.at.join(', ')}`).toBeLessThanOrEqual(
					all.triangles
				);
				// The whole frame there, and at the kits' pinned worst eyes (tools/assets/kit.test.ts):
				// shell, kits, evacuation signs, the air conditioners and both reliefs, under the line.
				const ac = acCity(seed);
				const units = (lowPower ? ac.lowPower : ac.desktop).map((u) => u.placement);
				const eyes: [number, number][] = [
					[worst.at[0], worst.at[2]],
					[both.at[0], both.at[2]],
					...(lowPower
						? [[-480, 380] as [number, number]]
						: [[240, 80] as [number, number], [-540, 140] as [number, number]])
				];
				for (const eye of eyes) {
					const e: [number, number, number] = [eye[0], 2, eye[1]];
					const frame =
						worstFrame(seed, lowPower, [eye], 60, true).triangles +
						trianglesFrom(units, e, lowPower, GATHER_SLACK) +
						reliefFrame(low, e, lowPower).triangles +
						towerFrame(pieces, e, lowPower).triangles;
					expect(frame, `${tag} at ${eye.join(', ')}`).toBeLessThan(
						lowPower ? LINE.lowPower : LINE.desktop
					);
				}
			}
	}, 900_000);
});
