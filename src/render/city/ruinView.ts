// Buildings that come down (#454, Options > Experimental > Building
// destruction), put together: the run's damage (core/city/ruin), the shell's
// swap to rubble (index.ts CityRuins), the glass that goes all at once, the
// collision brought down to the pile, the insides closed, and the smoke, dust
// and fire on one soft-smoke pool (core/smoke/ruinSmoke), one draw call.
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { Box } from '../../core/collision/proxy';
import type { CityLayout } from '../../core/city/layout';
import {
	burstSpots,
	collapseBoxes,
	partBoxes,
	restoreBoxes,
	rubbleShape,
	Ruins,
	terraceBoxes,
	wallSpots,
	type RuinCause,
	type RuinEvent,
	type RuinHealth
} from '../../core/city/ruin';
import type { InteriorStream } from '../../core/city/stream';
import type { Vec3 } from '../../core/math';
import { createRuinSmoke, ruinCede } from '../../core/smoke/ruinSmoke';
import { pickupGuess } from '../../core/city/protoculture';
import { scatterPickups } from '../../core/city/ruinContents';
import { ceilingSpots } from '../../core/city/wreck';
import type { Protoculture } from '../../core/onfoot/protoculture';
import { claimFx } from '../../core/city/fxBudget';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { CITY_SMOKE_LOOK, createSmokeView, type SmokeLook } from '../smokeView';
import type { GlassKit } from './glassView';
import type { CityRuins } from './index';
import type { CityLook } from './looks';

/**
 * Dust and the smoke of a building on fire: the evacuation's pastel smoke,
 * warmed toward plaster for the dust at tone 0 and sooty at tone 1. Taste call
 * (colour-lighting): a guess, not yet seen by David.
 */
export const RUIN_SMOKE_LOOK: Omit<SmokeLook, 'key' | 'haze' | 'hazeRange'> = {
	...CITY_SMOKE_LOOK,
	lit: [0.96, 0.93, 0.88],
	mid: [0.86, 0.82, 0.78],
	shade: [0.7, 0.66, 0.7],
	dark: [0.36, 0.34, 0.37]
};

/** Panes at most that go at once when a building is badly hurt: under the run's glass cap. */
export const SHATTER_MOST = { desktop: 260, lowPower: 90 } as const;

export interface RuinKit {
	readonly ruins: Ruins;
	/** The smoke pool's mesh: hidden while nothing smokes. */
	readonly meshes: readonly Mesh[];
	/** Puffs at most: two triangles each, taken from the glass's cap (`cede`). */
	readonly puffs: number;
	/** A hit in the city: harms the building it lands on, or those a blast reaches. */
	hit(cause: string, at: Vec3, strength?: number, delayMs?: number): void;
	/**
	 * Every frame, `dtMs` of game time (0 while paused): what changed. `pilot`
	 * is the pilot's feet on foot, else null: inside a badly hurt building,
	 * smoke pools under the ceiling round them (#531).
	 */
	frame(dtMs: number, pilot?: Vec3 | null): readonly RuinEvent[];
	/** #193's read: a building's toughness left and its stage. */
	health(id: number): RuinHealth;
	/** Where a building's rubble burns and how tall it is: for the collapse's flash and the pilot's death. */
	centre(id: number): Vec3;
	/** A new run: the city stands again. */
	reset(): void;
}

const CAUSES = new Set<string>(['round', 'missile', 'dumbfire', 'slam']);

export function createRuinKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		city,
		glass,
		boxes,
		stream,
		terraces,
		shells,
		footBoxes,
		shadows,
		protoculture
	}: {
		lowPower: boolean;
		city: CityRuins;
		glass: GlassKit | null;
		/** Every `cityProxies` list the craft, the missiles and the pilot collide with. */
		boxes: readonly (readonly Box[])[];
		/** The insides (#410), closed as they fall; null with on foot off. */
		stream: () => InteriorStream | null;
		/** Filled as buildings fall: the pilot's terraces, and the shell boxes they stand in for. */
		terraces: Map<number, readonly Box[]>;
		shells: Set<Box>;
		/** The list the foot world was built from (its parts first). */
		footBoxes: readonly Box[];
		/** The city's cast shadows (#334): a fallen building's hull casts no more. */
		shadows?: { fell(id: number): void; stand(): void } | null;
		/** The protoculture on foot (#361), null with on foot off: some of a fallen building's is thrown onto its rubble (#531). */
		protoculture?: () => Protoculture | null;
	}
): RuinKit {
	const ruins = new Ruins(layout);
	const smoke = createRuinSmoke({ lowPower, rnd: seeded(454) });
	// Counted (#519): its share of the effects' slice, the rest ceded by the glass.
	claimFx('buildingRuins', lowPower, 2 * (smoke.capacity - ruinCede(lowPower)));
	const view = createSmokeView(scene, 'Building ruins', smoke.capacity, {
		...RUIN_SMOKE_LOOK,
		key: look.key,
		haze: look.haze,
		hazeRange: look.hazeRange
	});
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	const most = lowPower ? SHATTER_MOST.lowPower : SHATTER_MOST.desktop;
	const moved: ReturnType<typeof collapseBoxes> = [];
	let seconds = 0;
	// The smoke under the ceiling round the pilot (#531): which building, and where it was laid.
	const hazeRnd = seeded(531);
	let hazed = -1;
	let hazeAt: Vec3 | null = null;
	function haze(pilot: Vec3 | null | undefined) {
		const id = pilot ? hurtAround(pilot) : -1;
		if (id !== hazed && hazed >= 0) smoke.haze(hazed, [], seconds);
		hazed = id;
		if (id < 0 || !pilot) {
			hazeAt = null;
			return;
		}
		// Laid again once the pilot has moved off a little, or changed floor.
		if (
			hazeAt &&
			Math.hypot(pilot.x - hazeAt.x, pilot.z - hazeAt.z) < 1.5 &&
			Math.abs(pilot.y - hazeAt.y) < 1
		)
			return;
		hazeAt = { ...pilot };
		smoke.haze(id, ceilingSpots(layout, id, pilot, hazeRnd), seconds);
	}
	/** The badly hurt (or rumbling) building the pilot's feet are inside, or -1. */
	function hurtAround(p: Vec3): number {
		for (const { id, d } of ruins.near(p, 0.5)) {
			if (d > 0) break;
			const stage = ruins.stage(id);
			if (stage === 'wounded' || stage === 'rumbling') return id;
		}
		return -1;
	}
	/** Some of its protoculture thrown onto the pile, the rest buried (#531). */
	function scatter(id: number, shape: ReturnType<typeof rubbleShape>) {
		const found = protoculture?.();
		if (!found) return;
		const own =
			found.known(id) ??
			pickupGuess(layout, id).map((f) => ({
				id: `${id}.${f.floor}`,
				kind: 'crystal' as const,
				floor: f.floor
			}));
		found.scatter(
			scatterPickups(
				layout,
				id,
				shape,
				own.filter((p) => !found.collected.has(p.id))
			)
		);
	}

	function fall(id: number) {
		const shape = rubbleShape(layout, id);
		city.fell(id);
		shadows?.fell(id);
		glass?.fell(id);
		for (const list of boxes) moved.push(...collapseBoxes(layout, list, id, shape));
		for (const b of partBoxes(layout, footBoxes, id)) shells.add(b);
		terraces.set(id, terraceBoxes(shape));
		stream()?.close(id);
		smoke.fall(id, burstSpots(shape, lowPower ? 10 : 24), shape.fires, seconds);
		if (hazed === id) {
			hazed = -1;
			hazeAt = null;
		}
		scatter(id, shape);
	}

	return {
		ruins,
		meshes: [view.mesh],
		puffs: smoke.capacity,
		hit(cause, at, strength = 1, delayMs = 0) {
			if (!CAUSES.has(cause)) return;
			ruins.hit(cause as RuinCause, at, seconds, strength, delayMs / 1000);
		},
		frame(dtMs, pilot) {
			const dt = dtMs / 1000;
			seconds += dt;
			const events = ruins.step(seconds);
			for (const e of events) {
				if (e.kind === 'wounded') {
					glass?.shatter(e.building, most);
					// Its offices wrecked from now on (#531).
					stream()?.wreck(e.building);
					smoke.wound(e.building, wallSpots(layout, e.building, 14, 0.15, 0.95, 0.6), seconds);
				} else if (e.kind === 'rumble') {
					smoke.rumble(e.building, wallSpots(layout, e.building, 18, 0.45, 1, 1.2, 1), seconds);
				} else fall(e.building);
			}
			haze(pilot);
			if (smoke.busy || view.drawn) {
				smoke.step(seconds, dt, (id) => ruins.phase(id, seconds));
				view.frame(smoke.system, seconds, budget);
			}
			return events;
		},
		health: (id) => ruins.health(id),
		centre(id) {
			const s = rubbleShape(layout, id);
			return { x: s.crest.x, y: s.ground + s.height, z: s.crest.z };
		},
		reset() {
			ruins.reset();
			city.reset();
			shadows?.stand();
			restoreBoxes(moved);
			moved.length = 0;
			shells.clear();
			terraces.clear();
			stream()?.reopen();
			smoke.reset();
			hazed = -1;
			hazeAt = null;
			view.frame(smoke.system, seconds, budget);
		}
	};
}

/** Panes the broken glass gives up for the pool on this device (#519). */
export const ruinPuffs = (lowPower: boolean): number => ruinCede(lowPower);
