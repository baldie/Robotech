// Buildings that come down (#454, standard since #619, `?buildings=off`
// the kill switch), put together: the run's damage (core/city/ruin), the shell's
// swap to rubble (index.ts CityRuins), the glass that goes all at once, the
// collision brought down to the pile, the insides closed, and the smoke, dust
// and fire on one cel smoke pool (core/smoke/ruinSmoke, render/celPuff), one draw call.
import type { CollapseClock } from '../../core/city/collapseShake';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { Box } from '../../core/collision/proxy';
import type { CityLayout } from '../../core/city/layout';
import {
	burstSpots,
	heightOf,
	partBoxes,
	restoreBoxes,
	rubbleShape,
	RUIN,
	Ruins,
	saveBoxes,
	sinkBoxes,
	sinkPose,
	terraceBoxes,
	wallSpots,
	type RubbleShape,
	type RuinCause,
	type RuinEvent,
	type RuinHealth,
	type RuinOptions,
	type SavedBox
} from '../../core/city/ruin';
import type { InteriorStream } from '../../core/city/stream';
import type { Vec3 } from '../../core/math';
import { createRuinSmoke, ruinCede } from '../../core/smoke/ruinSmoke';
import { ruinPickups, scatterPickups } from '../../core/city/ruinContents';
import { ceilingSpots } from '../../core/city/wreck';
import { ReliefDamage, type ReliefRuinState } from '../../core/city/reliefRuin';
import type { ReliefPiece } from '../../core/city/relief';
import type { Protoculture } from '../../core/onfoot/protoculture';
import { claimFx } from '../../core/city/fxBudget';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { CITY_SMOKE_LOOK, createSmokeView, type SmokeLook } from '../smokeView';
import type { AcUnitView } from './acUnitView';
import type { GlassKit } from './glassView';
import type { CityRuins, SinkingBuilding } from './index';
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
	hit(
		cause: string,
		at: Vec3,
		strength?: number,
		delayMs?: number,
		weight?: number,
		/** A building it never harms (#927). */
		spare?: number
	): void;
	/**
	 * Every fixed step (#813), `dtMs` of game time (0 once MIA freezes): what
	 * changed. A building that falls takes its glass, its collision and its
	 * inside with it; `pilot` is the pilot's feet on foot, else null: someone
	 * inside it drops through its floors onto the pile.
	 */
	step(dtMs: number, pilot?: Vec3 | null): readonly RuinEvent[];
	/**
	 * Every frame: the smoke and dust moved on by the steps' clock. `pilot`
	 * as for `step`: inside a badly hurt building, smoke pools under the
	 * ceiling round them (#531).
	 */
	frame(pilot?: Vec3 | null): void;
	/** #193's read: a building's toughness left and its stage. */
	health(id: number): RuinHealth;
	/** Where a building's rubble burns and how tall it is: for the collapse's flash and the pilot's death. */
	centre(id: number): Vec3;
	/** Where a building is in its fall on the steps' clock, for the collapse shake (#1869). */
	collapse(id: number): CollapseClock;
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
		doors,
		protoculture,
		acUnits,
		relief,
		stores,
		roofPlant,
		prefabs,
		options,
		haze: hazeOn = true
	}: {
		lowPower: boolean;
		/**
		 * #531's smoke under the ceiling round the pilot at the last leg. Off
		 * when core/smoke/insideSmoke (#1709, render/city/ruinInsideView) draws
		 * the inside instead; on with `?insidesmoke=off`.
		 */
		haze?: boolean;
		/** How the run's buildings take damage (#1632): its floor (sim) and the rubble's long smoke (view). */
		options?: RuinOptions;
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
		/** Every building's street doors from afar (#923): a fallen building's go with it. */
		doors?: { fell(id: number): void; stand(): void } | null;
		/** The protoculture on foot (#361), null with on foot off: some of a fallen building's is thrown onto its rubble (#531). */
		protoculture?: () => Protoculture | null;
		/** The air conditioners on the walls (#1060): a badly hurt building's come loose, a fallen one's go with it. */
		acUnits?: AcUnitView | null;
		/**
		 * The facade relief (#1051): a fallen building's goes with it. With
		 * damage on (#1291) it chars, hangs, rattles and sinks by the stage,
		 * its shopfronts tear, and a few pieces lie on the heap.
		 */
		relief?: {
			fell(id: number): void;
			reset(): void;
			readonly damage?: boolean;
			pieces?(): readonly ReliefPiece[];
			wound?(id: number): void;
			rumble?(id: number): void;
			settle?(id: number, room?: number): void;
			tore?(pieces: readonly ReliefPiece[]): void;
			frame?(state: (id: number) => ReliefRuinState | null): void;
		} | null;
		/** The stores on the depots' aprons (#1213): a fallen depot's go with it. */
		stores?: { fell(id: number): void; reset(): void } | null;
		/** The rooftop plant (#1215): a fallen building's goes with it. */
		roofPlant?: { fell(id: number): void; reset(): void } | null;
		/** The pre-built buildings' models (#1295): one goes as its building starts down, its stand-in sinking. */
		prefabs?: { fell(id: number): void; reset(): void } | null;
	}
): RuinKit {
	const ruins = new Ruins(layout, options);
	// The run's torn shopfronts (#1291): core state, stepped with the ruins.
	const tears = relief?.damage ? new ReliefDamage() : null;
	let tearsReady = false;
	/** Each building's ruin seed and height, for the relief's sink (#1291): read once. */
	const ruinOf = new Map<number, { seed: number; tall: number }>();
	const reliefState = (id: number): ReliefRuinState | null => {
		const stage = ruins.stage(id);
		if (stage === 'standing') return null;
		let r = ruinOf.get(id);
		if (!r) {
			r = { seed: rubbleShape(layout, id).seed, tall: heightOf(layout.buildings[id]!) };
			ruinOf.set(id, r);
		}
		return {
			stage,
			rumbleT: ruins.rumbling(id, seconds),
			sinkT: ruins.sinking(id, seconds),
			tall: r.tall,
			seed: r.seed
		};
	};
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
	const moved: SavedBox[] = [];
	/** The buildings sinking now (#581): their rubble's shape, height, and mesh. */
	const sinking = new Map<
		number,
		{ shape: RubbleShape; tall: number; mesh: SinkingBuilding | null }
	>();
	let seconds = 0;
	/** The steps' clock when last drawn: a frame moves the smoke on by the time stepped since. */
	let drawn = 0;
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
		// Its window doll (#1619) among them, first: always thrown onto the pile.
		// With the Endless economy (#1822) every one, so a fall never burns the money supply.
		found.scatter(scatterPickups(layout, id, shape, ruinPickups(layout, id, found), found.economy));
	}

	/** The pilot's feet inside building `id`, under its roof: not on it. */
	function inside(id: number, p: Vec3 | null | undefined): boolean {
		if (!p) return false;
		return layout.buildings[id]!.parts.some(
			(q) =>
				p.x >= q.x0 &&
				p.x <= q.x1 &&
				p.z >= q.z0 &&
				p.z <= q.z1 &&
				p.y >= q.y0 - 0.3 &&
				p.y < q.y1 - 0.3
		);
	}

	/**
	 * It starts to come down (#581): out of the tiles onto its own mesh,
	 * which shudders and sinks; its glass, its inside and its shadow go now,
	 * and its collision comes down with it as it goes (sink). The pilot's
	 * terraces up its pile are there from the start: someone inside (with
	 * Death off; on, they die, main.ts) drops through its floors onto them,
	 * someone on its roof rides it down.
	 */
	function fall(id: number, pilot: Vec3 | null | undefined) {
		const shape = rubbleShape(layout, id);
		const mesh = city.sink(id);
		if (!mesh) city.fell(id);
		shadows?.fell(id);
		doors?.fell(id);
		glass?.fell(id);
		for (const list of boxes) moved.push(...saveBoxes(layout, list, id));
		terraces.set(id, terraceBoxes(shape));
		if (inside(id, pilot)) for (const b of partBoxes(layout, footBoxes, id)) shells.add(b);
		stream()?.close(id);
		smoke.fall(id, burstSpots(shape, lowPower ? 10 : 24), [], seconds, RUIN.sinkS);
		if (hazed === id) {
			hazed = -1;
			hazeAt = null;
		}
		sinking.set(id, { shape, tall: heightOf(layout.buildings[id]!), mesh });
	}

	/** Each sinking building where it is now, and its collision with it. */
	function sink() {
		for (const [id, s] of sinking) {
			const t = ruins.sinking(id, seconds);
			if (t === null) continue;
			const pose = sinkPose(t, s.tall, s.shape.seed);
			s.mesh?.move(pose.dx, -pose.drop, pose.dz);
			for (const list of boxes) sinkBoxes(layout, list, id, s.shape, pose.drop);
		}
	}

	/** Sunk: swapped for its rubble, which burns, and some of its protoculture thrown onto it. */
	function settle(id: number) {
		const s = sinking.get(id);
		sinking.delete(id);
		const shape = s?.shape ?? rubbleShape(layout, id);
		city.fell(id);
		for (const list of boxes) sinkBoxes(layout, list, id, shape, Infinity);
		for (const b of partBoxes(layout, footBoxes, id)) shells.add(b);
		smoke.burn(id, shape.fires, seconds);
		scatter(id, shape);
	}

	return {
		ruins,
		meshes: [view.mesh],
		puffs: smoke.capacity,
		hit(cause, at, strength = 1, delayMs = 0, weight = 1, spare = -1) {
			if (!CAUSES.has(cause)) return;
			ruins.hit(cause as RuinCause, at, seconds, strength, delayMs / 1000, weight, spare);
			tears?.hit(cause, at, seconds + delayMs / 1000);
		},
		step(dtMs, pilot) {
			seconds += dtMs / 1000;
			const events = ruins.step(seconds);
			if (tears) {
				if (!tearsReady) {
					const pieces = relief?.pieces?.() ?? [];
					if (pieces.length) {
						tears.setPieces(pieces);
						tearsReady = true;
					}
				}
				const torn = tears.step(seconds);
				if (torn.length) relief?.tore?.(torn);
			}
			for (const e of events) {
				if (e.kind === 'wounded') {
					glass?.shatter(e.building, most);
					// Its offices wrecked from now on (#531).
					stream()?.wreck(e.building);
					smoke.wound(e.building, wallSpots(layout, e.building, 14, 0.15, 0.95, 0.6), seconds);
					// Its air conditioners come loose off the wall the hit landed on (#1060).
					acUnits?.wound(e.building, ruins.hits(e.building).at(-1) ?? null, seconds);
					relief?.wound?.(e.building);
				} else if (e.kind === 'rumble') {
					smoke.rumble(e.building, wallSpots(layout, e.building, 18, 0.45, 1, 1.2, 1), seconds);
					relief?.rumble?.(e.building);
				} else if (e.kind === 'fall') {
					fall(e.building, pilot);
					acUnits?.fell(e.building);
					relief?.fell(e.building);
					stores?.fell(e.building);
					prefabs?.fell(e.building);
					roofPlant?.fell(e.building);
				} else if (e.kind === 'settle') {
					settle(e.building);
					relief?.settle?.(e.building, city.debrisRoom?.(e.building) ?? 0);
				}
			}
			if (sinking.size) sink();
			return events;
		},
		frame(pilot) {
			const dt = seconds - drawn;
			drawn = seconds;
			if (hazeOn) haze(pilot);
			acUnits?.frame(seconds);
			relief?.frame?.(reliefState);
			if (smoke.busy || view.drawn) {
				smoke.step(seconds, dt, (id) => ruins.phase(id, seconds));
				view.frame(smoke.system, seconds, budget);
			}
		},
		health: (id) => ruins.health(id),
		collapse(id) {
			return ruins.collapseClock(id, seconds);
		},
		centre(id) {
			const s = rubbleShape(layout, id);
			return { x: s.crest.x, y: s.ground + s.height, z: s.crest.z };
		},
		reset() {
			ruins.reset();
			city.reset();
			shadows?.stand();
			doors?.stand();
			restoreBoxes(moved);
			moved.length = 0;
			sinking.clear();
			shells.clear();
			terraces.clear();
			stream()?.reopen();
			smoke.reset();
			acUnits?.reset();
			tears?.reset();
			relief?.reset();
			stores?.reset();
			prefabs?.reset();
			roofPlant?.reset();
			hazed = -1;
			hazeAt = null;
			drawn = seconds;
			view.frame(smoke.system, seconds, budget);
		}
	};
}

/** Panes the broken glass gives up for the pool on this device (#519). */
export const ruinPuffs = (lowPower: boolean): number => ruinCede(lowPower);
