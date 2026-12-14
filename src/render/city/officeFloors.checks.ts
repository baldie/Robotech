// The floors the office view asks for (#1380), shared by officeFloors.test (a
// sample: one building of each kind) and officeFloors.sweep.test (every
// building of a few cities, #472). The view (officeView) picks the eye's floor
// with `floorAt`, furnishes it and plans its neighbours ahead, then draws them
// with `visiblePlacements`: every floor number it can reach must be one the
// inside has, intact and wrecked, on every kind of building, the sealed prefabs
// and landmark towers (no floors at all) among them.
import { expect } from 'vitest';
import { createInteriors, hasFloors, type Interior } from '../../core/city/interior';
import type { CityLayout } from '../../core/city/layout';
import { prefabKit } from '../../core/city/prefabs';
import { officeFloor } from '../../core/city/wreck';
import type { Placement } from '../../core/city/dressing';
import { floorAt, visiblePlacements } from './officeView';

/** A building's kind, for the sample: its prefab's or its archetype, depots and bunkers apart. */
export function kindOf(layout: CityLayout, id: number): string {
	const b = layout.buildings[id]!;
	if (b.prefab) return `${prefabKit(b.prefab.id)}:${b.prefab.id}`;
	if (b.bunker) return 'bunker';
	if (b.depot) return 'depot';
	return `${b.archetype}${b.tallLobby ? '+tallLobby' : ''}`;
}

/** One building of each kind in a city, the lowest id of each. */
export function oneOfEachKind(layout: CityLayout): number[] {
	const seen = new Map<string, number>();
	layout.buildings.forEach((_, id) => {
		const k = kindOf(layout, id);
		if (!seen.has(k)) seen.set(k, id);
	});
	return [...seen.values()];
}

/**
 * Every floor number the view would ask for, the eye anywhere from under the
 * street to over the roof: the eye's floor and the ones it plans ahead.
 */
export function floorsAsked(inside: Interior): Set<number> {
	const out = new Set<number>();
	const ys = inside.floors.map((f) => f.y);
	const lo = Math.min(0, ...ys) - 5;
	const hi = Math.max(0, ...ys) + 10;
	for (let y = lo; y <= hi; y += 0.5) {
		const k = floorAt(inside, y);
		out.add(k);
		for (const j of [k + 1, k - 1, k + 2, k - 2])
			if (j >= 0 && j < inside.floors.length) out.add(j);
	}
	return out;
}

/** Checks the floors the view asks for in buildings `ids` of `layout`, intact and wrecked. */
export function checkOfficeFloors(layout: CityLayout, ids: readonly number[]): number {
	const interiors = createInteriors(layout, 64);
	const bad: string[] = [];
	let asked = 0;
	for (const id of ids) {
		const inside = interiors.interiorFor(id);
		const at = `building ${id} (${kindOf(layout, id)})`;
		// A sealed building's office view draws nothing (officeView, insideViews): it asks for no floor.
		if (!hasFloors(inside)) {
			if (layout.buildings[id]!.prefab === undefined) bad.push(`${at}: no floors, not sealed`);
			// And asked anyway, a floor it lacks is empty, not a throw.
			for (const wreck of [false, true])
				if (officeFloor(inside, 0, wreck).length) bad.push(`${at}: furniture on no floor`);
			continue;
		}
		for (const wreck of [false, true]) {
			const floors = new Map<number, readonly Placement[]>();
			for (const k of floorsAsked(inside)) {
				asked++;
				if (!inside.floors[k]) {
					bad.push(`${at}: asks for floor ${k} of ${inside.floors.length}`);
					continue;
				}
				try {
					floors.set(k, officeFloor(inside, k, wreck));
				} catch (error) {
					bad.push(`${at} floor ${k}${wreck ? ' wrecked' : ''}: ${String(error)}`);
				}
			}
			for (const k of floors.keys())
				try {
					visiblePlacements(inside, k, (j) => floors.get(j));
				} catch (error) {
					bad.push(`${at} floor ${k} drawn${wreck ? ' wrecked' : ''}: ${String(error)}`);
				}
		}
	}
	expect(bad).toEqual([]);
	return asked;
}
