// Buildings that come down (#454, standard since #619, `?buildings=off`
// the kill switch), drawn from the run (#2425, core/city/ruinSim `Run.ruins`):
// the shell's swap to rubble (index.ts CityRuins), the glass that goes all at
// once, and the smoke, dust and fire on one cel smoke pool
// (core/smoke/ruinSmoke, render/celPuff), one draw call. What is hit, what
// falls, and what a body or a ray meets of it are core's: this only reads.
import type { CollapseClock } from '../../core/city/collapseShake';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { seeded } from '../../core/breach/random';
import type { CityLayout } from '../../core/city/layout';
import {
	ALL_STAND,
	burstSpots,
	heightOf,
	rubbleShape,
	RUIN,
	Ruins,
	sinkPose,
	wallSpots,
	type RubbleShape,
	type RuinHealth,
	type RuinOptions
} from '../../core/city/ruin';
import type { Vec3 } from '../../core/math';
import { createRuinSmoke, ruinCede } from '../../core/smoke/ruinSmoke';
import { ceilingSpots } from '../../core/city/wreck';
import type { ReliefRuinState } from '../../core/city/reliefRuin';
import type { Ruined, RuinStep } from '../../core/city/ruinSim';
import { claimFx } from '../../core/city/fxBudget';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { CITY_SMOKE_LOOK, createSmokeView, type SmokeLook } from '../smokeView';
import type { AcUnitView } from './acUnitView';
import type { GlassKit } from './glassView';
import type { CityRuins, SinkingBuilding } from './index';
import type { CityLook } from './looks';
import { RuinNews, type Missed } from './ruinNews';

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

const NO_IDS: readonly number[] = [];

export interface RuinKit {
	/** The run's buildings as last stepped (`step`), to read. */
	readonly ruins: Ruins;
	/** The smoke pool's mesh: hidden while nothing smokes. */
	readonly meshes: readonly Mesh[];
	/** Puffs at most: two triangles each, taken from the glass's cap (`cede`). */
	readonly puffs: number;
	/**
	 * Every fixed step the screen shows: the run's buildings (`Run.ruins`), what
	 * the step said of them, and the run's clock (ms). A building that falls
	 * takes its glass and what stands on it. What the run has and no step said, a
	 * page that joined late or was hidden is shown quietly (#3986): returns the
	 * buildings it so found down, for the marks on their walls.
	 */
	step(ruined: Ruined | undefined, said: RuinStep | undefined, clock: number): readonly number[];
	/**
	 * Every frame: the smoke and dust moved on by the steps' clock. `pilot`,
	 * the pilot's feet on foot, else null: inside a badly hurt building, smoke
	 * pools under the ceiling round them (#531).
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

export function createRuinKit(
	scene: Scene,
	layout: CityLayout,
	look: CityLook,
	{
		lowPower,
		city,
		glass,
		shadows,
		doors,
		acUnits,
		relief,
		stores,
		roofPlant,
		prefabs,
		hung,
		props,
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
		/** The city's cast shadows (#334): a fallen building's hull casts no more. */
		shadows?: { fell(id: number): void; stand(): void } | null;
		/** Every building's street doors from afar (#923): a fallen building's go with it. */
		doors?: { fell(id: number): void; stand(): void } | null;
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
			wound?(id: number): void;
			rumble?(id: number): void;
			settle?(id: number, room?: number): void;
			tore?(shops: readonly number[]): void;
			frame?(state: (id: number) => ReliefRuinState | null): void;
		} | null;
		/** The stores on the depots' aprons (#1213): a fallen depot's go with it. */
		stores?: { fell(id: number): void; reset(): void } | null;
		/** The rooftop plant (#1215): a fallen building's goes with it. */
		roofPlant?: { fell(id: number): void; reset(): void } | null;
		/** Props owned by a building (the alleys' pipes, boxes and clutter, #3775): a fallen building's go with it. */
		props?: { fell?(id: number): void; stand?(): void } | null;
		/**
		 * The pre-built buildings' models (#1295): one goes as its building starts
		 * down, its stand-in sinking, or sinks itself where it has none (#3547).
		 */
		prefabs?: {
			fell(id: number): void;
			move(id: number, dx: number, dy: number, dz: number): void;
			settle(id: number): void;
			reset(): void;
		} | null;
		/** What hangs on a building's walls among the street's props (#3407, a ruin's vines): it sinks and goes with it. */
		hung?: {
			fell(id: number): void;
			move(id: number, dx: number, dy: number, dz: number): void;
			settle(id: number): void;
			reset(): void;
		} | null;
	}
): RuinKit {
	const ruins = new Ruins(layout, options);
	const news = new RuinNews();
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
	/** Its glass, its shadow and all that stands or hangs on it go with it. */
	function strip(id: number) {
		shadows?.fell(id);
		doors?.fell(id);
		glass?.fell(id);
		acUnits?.fell(id);
		relief?.fell(id);
		stores?.fell(id);
		prefabs?.fell(id);
		hung?.fell(id);
		roofPlant?.fell(id);
		props?.fell?.(id);
		if (hazed === id) {
			hazed = -1;
			hazeAt = null;
		}
	}
	/**
	 * It starts to come down (#581): out of the tiles onto its own mesh,
	 * which shudders and sinks; its glass and its shadow go now.
	 */
	function fall(id: number) {
		const shape = rubbleShape(layout, id);
		const mesh = city.sink(id);
		if (!mesh) city.fell(id);
		smoke.fall(id, burstSpots(shape, lowPower ? 10 : 24), [], seconds, RUIN.sinkS);
		sinking.set(id, { shape, tall: heightOf(layout.buildings[id]!), mesh });
		strip(id);
	}

	/** Each sinking building where it is now. */
	function sink() {
		for (const [id, s] of sinking) {
			const t = ruins.sinking(id, seconds);
			if (t === null) continue;
			const pose = sinkPose(t, s.tall, s.shape.seed);
			s.mesh?.move(pose.dx, -pose.drop, pose.dz);
			prefabs?.move(id, pose.dx, -pose.drop, pose.dz);
			hung?.move(id, pose.dx, -pose.drop, pose.dz);
		}
	}

	/** Sunk, at `since`: swapped for its rubble, which burns until it is quiet. */
	function settle(id: number, since: number) {
		const s = sinking.get(id);
		sinking.delete(id);
		const shape = s?.shape ?? rubbleShape(layout, id);
		city.fell(id);
		if (ruins.phase(id, seconds) !== 'quiet') smoke.burn(id, shape.fires, since);
		prefabs?.settle(id);
		hung?.settle(id);
		relief?.settle?.(id, city.debrisRoom?.(id) ?? 0);
	}

	/** Badly hurt at `since`: smoke from its windows, and what hangs on it chars and hangs loose. */
	function wound(id: number, where: Vec3 | null, since: number) {
		smoke.wound(id, wallSpots(layout, id, 14, 0.15, 0.95, 0.6), since);
		// Its air conditioners come loose off the wall the wounding hit landed on (#1060, #2386).
		acUnits?.wound(id, where, since, seconds);
		relief?.wound?.(id);
	}

	function rumble(id: number, since: number) {
		smoke.rumble(id, wallSpots(layout, id, 18, 0.45, 1, 1.2, 1), since);
		relief?.rumble?.(id);
	}

	/** Shown as the run has it, its events never heard (#3986). True if it was found down. */
	function catchUp({ id, hurt, was, since }: Missed): boolean {
		if (hurt.fallAt !== undefined) {
			if (!was.fall && !hurt.settled) fall(id);
			else if (!was.fall) {
				// Down for a while: no burst, and none of what it smoked before.
				smoke.fall(id, [], [], seconds);
				strip(id);
			}
			if (hurt.settled) settle(id, since);
			return !was.fall;
		}
		// Its last hit kept is the nearest the record has to the one that did it.
		if (hurt.wound && !was.wound) wound(id, hurt.hits.at(-1) ?? null, hurt.lastLegAt ?? since);
		if (hurt.rumbleAt !== undefined && !was.rumble) rumble(id, since);
		return false;
	}

	return {
		ruins,
		meshes: [view.mesh],
		puffs: smoke.capacity,
		step(ruined, said, clock) {
			seconds = clock / 1000;
			ruins.state = ruined?.buildings ?? ALL_STAND;
			news.at(seconds);
			if (said?.torn) relief?.tore?.(news.hearTorn(said.torn));
			for (const e of said?.events ?? []) {
				const id = e.building;
				const { fall: down } = news.of(id);
				if (!news.hear(e)) continue;
				if (e.kind === 'wounded') wound(id, e.where ?? null, seconds);
				else if (e.kind === 'rumble') rumble(id, seconds);
				else if (e.kind === 'fall') fall(id);
				else if (e.kind === 'settle') {
					if (!down) strip(id);
					settle(id, seconds);
				}
			}
			const torn = news.missedTorn(ruined?.tears.torn ?? NO_IDS);
			if (torn.length) relief?.tore?.(torn);
			const down = news
				.missed(ruins.state)
				.filter(catchUp)
				.map((m) => m.id);
			if (sinking.size) sink();
			return down;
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
			news.reset();
			city.reset();
			shadows?.stand();
			doors?.stand();
			sinking.clear();
			smoke.reset();
			acUnits?.reset();
			relief?.reset();
			stores?.reset();
			prefabs?.reset();
			hung?.reset();
			roofPlant?.reset();
			props?.stand?.();
			hazed = -1;
			hazeAt = null;
			// A new run's clock starts at 0.
			seconds = drawn = 0;
			view.frame(smoke.system, seconds, budget);
		}
	};
}
