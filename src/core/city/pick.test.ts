import { describe, expect, it } from 'vitest';
import { defaultMissionTuning } from '../mission/sequencer';
import { box } from '../collision/proxy';
import type { FloorIndex } from '../collision/floor';
import { hullProxies } from '../collision/sdf1b';
import { PROMETHEUS_DECK } from '../intro/launch';
import { spaceHull } from '../deckGear';
import { heightAbove } from '../gear/gear';
import {
	gearRules,
	missionRules,
	pickCityShadows,
	pickFoot,
	pickAllInteriors,
	pickInteriors,
	pickLifts,
	pickShutters,
	pickOffices,
	pickTunnel,
	wantsChase,
	wantsSong,
	wantsInterior
} from './pick';
import { defaultGravity } from '../flight/gravity';

describe('missionRules', () => {
	it('passes the space run its debug starts', () => {
		const rules = missionRules('space', '?mission=entry&autopilot=on');
		expect(rules.missionStart).toBe('entry');
		expect(rules.autopilot).not.toBeNull();
		expect(rules.mission).toEqual(defaultMissionTuning);
	});

	it('gives space no gravity, and goes on into the city with the autopilot (#215)', () => {
		expect(missionRules('space', '?autopilot=on').gravity).toBeNull();
		expect(missionRules('space', '?autopilot=on').arrives).toBe(true);
		expect(missionRules('space', '?autopilot=on&arrival=off').arrives).toBe(false);
		// The arrival is how the game plays now (#302): a fresh load goes on into the city.
		expect(missionRules('space', '').arrives).toBe(true);
		expect(missionRules('space', '').autopilot).not.toBeNull();
		expect(missionRules('space', '?autopilot=off').arrives).toBe(false);
	});

	it('gives the city gravity, unless ?gravity=off (#215)', () => {
		expect(missionRules('city', '').gravity).toEqual(defaultGravity);
		expect(missionRules('city', '?gravity=off').gravity).toBeNull();
		expect(missionRules('city', '?autopilot=on').arrives).toBe(false);
	});

	it('keeps the city in free flight forever, whatever the URL asks', () => {
		const rules = missionRules('city', '?mission=entry&autopilot=on');
		expect(rules.missionStart).toBe('free-flight');
		expect(rules.autopilot).toBeNull();
		expect(rules.mission.freeFlightSeconds).toBe(Infinity);
	});
});

describe('gearRules', () => {
	const ground = [box({ x: 0, y: -1, z: 0 }, { x: 500, y: 1, z: 500 })];

	it('measures the space run over the SDF-1 (#589)', () => {
		const rules = gearRules('?', null)!;
		// The ship's boxes, then the Prometheus's deck hardware (#2457): what the run collides with.
		expect(rules.ground).toBe(spaceHull());
		const ship = hullProxies();
		expect(rules.ground.sealed.slice(0, ship.sealed.length)).toEqual(ship.sealed);
		expect(rules.ground.open.slice(0, ship.open.length)).toEqual(ship.open);
	});

	it('measures the city over its own boxes, so the gear drops over streets and roofs', () => {
		const rules = gearRules('?', ground)!;
		expect(rules.ground.sealed).toBe(ground);
		expect(rules.ground.open).toBe(ground);
		expect(rules.index).toBeDefined();
		expect(heightAbove(rules.ground.sealed, { x: 10, y: 20, z: 10 })).toBeCloseTo(20, 6);
		expect(heightAbove(rules.index as FloorIndex, { x: 10, y: 20, z: 10 })).toBeCloseTo(20, 6);
	});

	it('measures space off a grid, as over every plate, near enough to land (#2878)', () => {
		const { ground: hull, index } = gearRules('?', null)!;
		const { sealed, open } = index as { sealed: FloorIndex; open: FloorIndex };
		const D = PROMETHEUS_DECK;
		for (const [x, up] of [
			[D.deckEndX - 50, 12],
			[D.deckEndX - 400, 45],
			[D.deckEndX - 700, 100]
		] as const) {
			const p = { x, y: D.top + up, z: D.z };
			const height = heightAbove(hull.sealed, p);
			expect(Math.abs(height - up)).toBeLessThan(3);
			expect(heightAbove(sealed, p)).toBe(height);
			expect(heightAbove(open, p)).toBe(height);
		}
		// Out in the open there is no floor.
		expect(heightAbove(sealed, { x: D.bowX + 500, y: D.top, z: D.z })).toBe(Infinity);
	});

	it('is off with ?gear=off, either way', () => {
		expect(gearRules('?gear=off', ground)).toBeNull();
		expect(gearRules('?gear=off', null)).toBeNull();
	});
});

describe('wantsChase (#392)', () => {
	it('is asked for by ?at=chase only', () => {
		expect(wantsChase('?at=chase')).toBe(true);
		expect(wantsChase('?at=%20CHASE')).toBe(true);
		expect(wantsChase('?at=inside')).toBe(false);
		expect(wantsChase('')).toBe(false);
	});
});

describe('wantsSong (#786)', () => {
	it('is asked for by ?at=song only: capture and debug', () => {
		expect(wantsSong('?biome=city&at=song')).toBe(true);
		expect(wantsSong('?at=chase')).toBe(false);
		expect(wantsSong('')).toBe(false);
	});
});

describe('wantsInterior', () => {
	it('is asked for by ?interior= or ?at=inside, and by nothing else (#217)', () => {
		expect(wantsInterior('?biome=city&interior=4')).toBe(true);
		expect(wantsInterior('?biome=city&at=inside')).toBe(true);
		expect(wantsInterior('?biome=city&at=bunkerstair')).toBe(true);
		expect(wantsInterior('?biome=city&at=street')).toBe(false);
		expect(wantsInterior('?biome=city&interior=')).toBe(false);
		expect(wantsInterior('')).toBe(false);
	});
});

describe('pickCityShadows (#334)', () => {
	it('is on unless the debug kill switch says off (kept by David, 2026-12-09)', () => {
		expect(pickCityShadows('')).toBe(true);
		expect(pickCityShadows('?cityshadows=on')).toBe(true);
		expect(pickCityShadows('?cityshadows=off')).toBe(false);
		expect(pickCityShadows('?biome=city&cityshadows=0')).toBe(false);
	});
});

describe('pickFoot, pickOffices, pickInteriors, pickShutters, pickLifts and pickTunnel (David, 2026-12-09 to 2026-12-12)', () => {
	it('are on unless the debug kill switch says off', () => {
		for (const [pick, param] of [
			[pickFoot, 'foot'],
			[pickOffices, 'office'],
			[pickInteriors, 'interiors'],
			[pickShutters, 'shutters'],
			[pickLifts, 'elevators'],
			[pickTunnel, 'tunnel']
		] as const) {
			expect(pick('')).toBe(true);
			expect(pick(`?${param}=on`)).toBe(true);
			expect(pick(`?${param}=off`)).toBe(false);
			expect(pick(`?biome=city&${param}=0`)).toBe(false);
			expect(pick(`?${param}=false`)).toBe(false);
		}
	});
});

describe('pickAllInteriors (#629)', () => {
	it('is off unless the link or the Experimental switch says all', () => {
		// Standard since #919: on by default, off with the kill switch.
		expect(pickAllInteriors('')).toBe(true);
		expect(pickAllInteriors('?interiors=on')).toBe(true);
		expect(pickAllInteriors('?biome=city&interiors=all')).toBe(true);
		expect(pickAllInteriors('?interiors=ALL')).toBe(true);
		expect(pickAllInteriors('?interiors=off')).toBe(false);
		expect(pickAllInteriors('?interiors=0')).toBe(false);
		// #410's stream round the pilot alone, without the far insides.
		expect(pickAllInteriors('?interiors=near')).toBe(false);
		expect(pickInteriors('?interiors=near')).toBe(true);
	});

	it('streams the insides as ever when all', () => {
		expect(pickInteriors('?interiors=all')).toBe(true);
	});
});
