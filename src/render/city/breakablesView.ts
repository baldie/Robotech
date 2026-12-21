// Breakable street props (#224), drawn: cars are wrecked (#1335: glass broken,
// wheels gone, body charcoal, in the props' char channel) and poles, signs and trees
// topple. core/city/breakables decides what breaks and how each prop is posed;
// this hands those poses to the prop instances (props.ts, kitView.ts).
//
// No mesh, no material, no draw call of its own: a broken prop is the same
// instance with another matrix, so the city's triangle and draw-call budget is
// exactly what it was (the heaviest city is 430,726 of 450,000 on a desktop,
// 224,173 of 300,000 on low power, render/city/build.test). A prop nothing has
// broken or burnt is drawn as it always was.
//
// Burning trees (#480): a tree the gun pod shoots down, or a missile fells,
// burns where it lies. Its flames and smoke are one pooled cel smoke mesh
// (core/city/treeFire, render/smokeView): one draw call while anything burns,
// none otherwise, at most 2 x the pool's capacity in triangles (504 on a
// desktop, 132 on low power), its share of the effects slice
// (core/city/fxBudget, #519). Its char is a per-instance attribute of the
// trees' own instances (propShader.ts CHAR): no mesh, no draw call.
//
// Transformer pops (#1055, standard since #1385): a utility pole going over
// pops its transformer, and its street's lamps die one by one
// (core/city/blackout). The pop is an event for main.ts's sparks and the ear;
// a lamp out is -1 in the same per-instance char: no mesh, no draw call.
//
// Signals still running (#2406, Experimental): a traffic signal's lens shows
// its aspect (core/city/signals) by the steps' clock, blinking amber once it
// is down and dark once its block's power is cut: below -1 in the same char.
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import {
	Breakables,
	breakKindOf,
	trunkLine,
	wreckOf,
	writeBroken,
	type BreakCause,
	type BreakKind
} from '../../core/city/breakables';
import { charAt, TREE_FIRE, TreeFires } from '../../core/city/treeFire';
import { claimFx } from '../../core/city/fxBudget';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { seeded } from '../../core/breach/random';
import type { Shot } from '../../core/gun/gun';
import { createSmokeView, type SmokeLook, type SmokeView } from '../smokeView';
import { itemSize } from '../../core/city/kits';
import { massOf, type Body } from '../../core/city/breakThrough';
import { treeEvent, type CityHeard } from '../../core/audio/city';
import { CAR_ALARM, CAR_ALARM_SHARE, CarAlarms, hasCarAlarm } from '../../core/audio/carAlarm';
import { CAR_BLAST, CarDamage } from '../../core/city/carBlast';
import { hazardsLit } from '../../core/city/hazards';
import { Blackout, isStreetLamp, isTransformerPole, transformerAt } from '../../core/city/blackout';
import { isSignal, SIGNAL_CHAR, SIGNALS, signalAspect, type Aspect } from '../../core/city/signals';
import type { Vec3 } from '../../core/math';
import type { Box } from '../../core/collision/proxy';
import type { CityProps } from './props';
import type { CarFireView } from './carFireView';

export interface BreakablesKit {
	/** Something hit near the street: breaks the props in reach, rippling out, from `delayMs` on. */
	hit(cause: BreakCause, at: Vec3, strength?: number, delayMs?: number, weight?: number): number;
	/**
	 * A round going from `from` to `to`, landing `delayMs` on (#479): the first
	 * car on its line takes `weight` of a round (the Veritech's, #638: 1/8).
	 * Nothing with the blasts off.
	 */
	shoot(from: Vec3, to: Vec3, delayMs?: number, weight?: number): void;
	/**
	 * Where rounds struck cars since the last call (#890), once each: a spark
	 * at each, so every hit on a car reads as one.
	 */
	takeSparks(): Vec3[];
	/**
	 * Transformer pops (#1055): where a felled pole's transformer burst since
	 * the last call, once each, for the blue-white sparks. None with the toggle off.
	 */
	takePops(): Vec3[];
	/**
	 * A mover's `body` going from `from` to `to` (#413): knocks over every whole
	 * prop it runs into and returns their masses (kg), in the order it met them,
	 * for core/city/breakThrough to slow it by.
	 */
	through(from: Vec3, to: Vec3, body: Body): number[];
	/**
	 * The gun pod's rounds this step, fired from `from` (#480): each that strikes
	 * a standing tree on its way lands on the tree instead, and wears it down;
	 * enough, and it falls away from the gun, burning. The rest pass unchanged.
	 */
	shootTrees(from: Vec3, shots: readonly Shot[]): readonly Shot[];
	/**
	 * Every fixed step (#813): `dtMs` of game time (0 once MIA freezes).
	 * Lands the rounds and missiles due on cars and starts what is due to
	 * break; returns the cars that blew up this step (#479), once each, where
	 * each stood: for the blast's star, its sound and what it does to the street.
	 */
	step(dtMs: number): Vec3[];
	/**
	 * Every frame: draws what moved since the last frame, by the steps' clock,
	 * and returns what broke since then as heard from `eye` (#225).
	 */
	frame(eye?: Vec3): CityHeard[];
	/**
	 * Takes cars off the street whole, silently (#1129: the Destroid's hatch
	 * clears its footprint): `which` picks them from every placement in the
	 * city, parked, jammed or any other. Not drawn, no rubble, no box (the
	 * world's `gone`), nothing hits them; no blast, no alarm, no wreck
	 * counted. Back on a new run. Returns how many it took.
	 */
	clear(which: (placements: readonly Placement[]) => readonly Placement[]): number;
	/** Whether a car was taken off the street (`clear`) this run. */
	isCleared(p: Placement): boolean;
	/** Whether a prop is down, or set going (#412: its pilot box goes with it). */
	isDown(p: Placement): boolean;
	/** Whether a car is burning, its fuse lit (#1853, core/city/carBlast): nobody gets in. */
	isBurning(p: Placement): boolean;
	/** The fallen trees at rest near (x, z), as boxes for the pilot on foot (#485). */
	lyingNear(x: number, z: number, reach: number): readonly Box[];
	/** A new run: every prop standing again. */
	reset(): void;
	/** Props broken or breaking now, by kind of placement counted in the city. */
	stats(): { broken: number; moving: number; burning: number };
	/**
	 * Car alarms (#430, standard since #545): a car's goes off as it starts
	 * to crumple, and a second hit on it finishes it. Null with `?caralarm=off`.
	 */
	readonly alarms: CarAlarms<Placement> | null;
	/** Cars blown up this run (#479); 0 with the blasts off. */
	readonly wrecks: number;
}

/** Burning trees (#480): where their smoke is drawn, and how. Null, nothing burns. */
export interface TreeFireView {
	readonly scene: Scene;
	readonly look: SmokeLook;
}

export function createBreakablesKit(
	props: CityProps,
	{
		lowPower,
		alarms: alarmsOn = false,
		seed = 0,
		alarmShare = CAR_ALARM_SHARE,
		fire = null,
		blast = null,
		gone = new Set<Placement>(),
		world = null,
		signals = false
	}: {
		lowPower: boolean;
		alarms?: boolean;
		/** Signals still running (#2406, the Options toggle): the signals' lenses cycle. */
		signals?: boolean;
		/**
		 * The city's seed (#1327): with each car's index in the placements, it
		 * decides which cars have an alarm (`hasCarAlarm`, one in four).
		 */
		seed?: number;
		/** The share of cars with an alarm: CAR_ALARM_SHARE unless a test fits them all. */
		alarmShare?: number;
		/** Burning trees (#480): their smoke, or null with `?treefire=off`. */
		fire?: TreeFireView | null;
		/** Cars blow up under fire (#479): their fires, or null with `?carblast=off`. */
		blast?: CarFireView | null;
		/**
		 * River City's cars (#1044): the world's `gone`, where a blown car goes,
		 * its box with it, and its rubble is drawn in its place (scorch and
		 * rubble, nothing else: answer 7). Its own set when none is given.
		 */
		gone?: Set<Placement>;
		/**
		 * The world's `gone` (#1129): where a cleared car's box goes, so
		 * nothing stands on or walks into it. Null, its box stays.
		 */
		world?: Set<Placement> | null;
	}
): BreakablesKit {
	// A heap (#1210) leaves the world for its heap as a blown car does: the same `gone`.
	const core = new Breakables(props.placements, {
		lowPower,
		treeFire: !!fire,
		gone,
		heapsGone: gone
	});
	props.setGone((p) => gone.has(p));
	/** The cars taken off the street whole this run (#1129). */
	const cleared = new Set<Placement>();
	props.setCleared((p) => cleared.size > 0 && cleared.has(p));
	const carIds = new Map(props.placements.map((p, i) => [p, i] as const));
	const alarms = alarmsOn
		? new CarAlarms<Placement>(lowPower, (p) => hasCarAlarm(seed, carIds.get(p) ?? -1, alarmShare))
		: null;
	const damage = blast ? new CarDamage<Placement>() : null;
	let blasts: Vec3[] = [];
	let sparks: Vec3[] = [];
	// Transformer pops (#1055, standard since David's verdict on #1385): the power cuts this
	// run, and the pops since the last frame.
	const blackout = new Blackout(props.placements, lowPower);
	let pops: Vec3[] = [];
	let popped: Placement[] = [];
	let now = 0;
	// Signals still running (#2406): every signal, the aspect each was last drawn with
	// (a view's cache, read again from the clock, its fall and the blackout each frame).
	const signalProps = signals ? props.placements.filter((p) => isSignal(p.item)) : [];
	const signalItems = new Set(signalProps.map((p) => p.item));
	const shown: (Aspect | undefined)[] = signalProps.map(() => undefined);
	const aspectOf = (p: Placement): Aspect =>
		signalAspect(p, now, {
			downAt: core.count ? core.stateOf(p)?.at : undefined,
			darkAt: blackout.any ? blackout.cutAt(p, SIGNALS.lampSpacingM) : undefined
		});
	/** The steps' clock when last drawn: a frame draws the time stepped since. */
	let drawn = 0;
	/** Since the last frame: the cars a round or missile rang on, and the props that began to break. */
	let rung: Placement[] = [];
	let begun: { placement: Placement; kind: BreakKind }[] = [];
	/** Heaps gone since the last frame (#1210): their props and heaps to draw again. */
	let heaped: Placement[] = [];
	let moving = 0;
	props.setPoser((p: Placement, out, at) => {
		if (!core.count) return false;
		const s = core.stateOf(p);
		return s ? writeBroken(out, at, p, s, now) : false;
	});
	// Burning trees (#480): the pool, its one mesh (with the city's props), and the char.
	const fires = fire ? new TreeFires<Placement>(lowPower, seeded(480)) : null;
	let smoke: SmokeView | null = null;
	if (fire && fires) {
		// Its share of the city's effects slice (#519).
		claimFx('treeFires', lowPower, 2 * fires.capacity);
		smoke = createSmokeView(fire.scene, 'Burning trees', fires.capacity, fire.look);
		smoke.mesh.parent = props.root;
	}
	// A tree's char (#480), a street lamp's power cut (#1055) below zero, and a
	// crushed car's wreck (#1335, core wreckOf: charcoal, wheels gone, glass broken), in one channel.
	props.setCharrer((p) => {
		if (signalItems.size && isSignal(p.item)) return SIGNAL_CHAR[aspectOf(p)];
		if (blackout.any && isStreetLamp(p.item) && !blackout.light(p, now)) return -1;
		if (!core.count) return 0;
		const s = core.stateOf(p);
		if (s?.kind === 'car') return wreckOf(s, now);
		return fires && s?.burning ? charAt((now - s.at) / 1000) : 0;
	});
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	/** Trees still blackening: written again each frame until they are charred through. */
	const charring = new Set<Placement>();
	const trunk = (p: Placement) => {
		const s = core.stateOf(p);
		return s ? trunkLine(p, s, now) : null;
	};
	// Car hazard lights (#807, standard since #1779): read off the alarms each frame (core/city/hazards);
	// a car's item is written again only when its lamps go on or off.
	let lit = new Set<Placement>();
	if (alarms) props.setHazard((p) => (lit.size && lit.has(p) ? 1 : 0));
	function blink() {
		if (!alarms) return;
		const next = alarms.sounding ? hazardsLit(alarms.list(), now) : new Set<Placement>();
		if (!next.size && !lit.size) return;
		const changed = new Set<Placement['item']>();
		for (const p of next) if (!lit.has(p)) changed.add(p.item);
		for (const p of lit) if (!next.has(p)) changed.add(p.item);
		lit = next;
		if (changed.size) props.refresh(changed);
	}

	/**
	 * A car going up (#479), River City's (#1044): it goes, box and all, its
	 * alarm choked, and its rubble lies where it stood under the fire (the
	 * scorch is main's).
	 */
	function blowUp(p: Placement) {
		alarms?.blow(p);
		gone.add(p);
		const rubble = props.rubbleOf(p);
		props.refresh(new Set(rubble ? [p.item, rubble] : [p.item]));
		blast?.ignite(p, p);
		blasts.push({ x: p.x, y: p.y + 1, z: p.z });
	}

	return {
		hit(cause, at, strength = 1, delayMs = 0, weight = 1) {
			// A dented car this lands on, its alarm going: finished off (#430).
			if (alarms?.sounding)
				for (const p of core.brokenCarsNear(at, CAR_ALARM.finishReach[cause]))
					alarms.strike(p, now + delayMs);
			// A missile on a car hurts it (#479); the dumbfire's blast blows it.
			if (damage && cause === 'missile')
				for (const p of core.carsNear(at, CAR_BLAST.missileReach))
					damage.shoot(p, now + delayMs, CAR_BLAST.missileDamage * weight);
			// The dumbfire's blast (#445) blows the cars it lands among.
			if (damage && cause === 'dumbfire')
				for (const p of core.carsNear(at, CAR_BLAST.dumbfireReach))
					damage.shoot(p, now + delayMs, CAR_BLAST.hp);
			return core.hit(cause, at, now, strength, delayMs);
		},
		shoot(from, to, delayMs = 0, weight = 1) {
			if (!damage) return;
			const car = core.carOnLine(from, to, CAR_BLAST.pad);
			// It lands on the car a share of the way along its flight.
			if (car && !damage.isWreck(car.placement)) {
				const t = car.t;
				const point = {
					x: from.x + (to.x - from.x) * t,
					y: from.y + (to.y - from.y) * t,
					z: from.z + (to.z - from.z) * t
				};
				damage.shoot(car.placement, now + delayMs * t, weight, point);
			}
		},
		takeSparks() {
			const out = sparks;
			sparks = [];
			return out;
		},
		takePops() {
			const out = pops;
			pops = [];
			return out;
		},
		through(from, to, body) {
			// Walked or flown back onto a dented car whose alarm is going (#430).
			if (alarms?.sounding)
				for (const p of core.crossed(from, to, body, true)) alarms.strike(p, now);
			const masses: number[] = [];
			for (const p of core.crossed(from, to, body))
				if (core.knock(p, from, now)) masses.push(massOf(p.item, p.scale));
			return masses;
		},
		shootTrees(from, shots) {
			if (!fires) return shots;
			let out: Shot[] | null = null;
			shots.forEach((shot, i) => {
				if (shot.lands === 'target') return;
				const strike = core.shoot(from, shot.to, now, shot.travelMs);
				if (!strike) return;
				out ??= [...shots];
				out[i] = { to: strike.at, travelMs: shot.travelMs * strike.t, lands: 'world' };
			});
			return out ?? shots;
		},
		step(dtMs) {
			now += dtMs;
			// The rounds and missiles that have landed on cars (#479): a hit's clang, or a blast.
			// Each round's spark where it struck, and the dent once it has taken enough (#890):
			// it crumples away from the hit, its alarm and hazards starting below as it does.
			for (const { key: p, kind, point } of damage?.frame(now) ?? []) {
				if (kind === 'blast') {
					blowUp(p);
					continue;
				}
				rung.push(p);
				if (point) sparks.push(point);
				// The round that empties it (#1853) crumples it too, if it stood whole: it burns dented.
				if (kind === 'dent' || (kind === 'ignite' && !core.isBroken(p)))
					core.knock(p, point ?? { x: p.x, y: p.y + 1, z: p.z }, now);
			}
			// What began to break this step: a car's alarm starts as it crumples (#430).
			for (const b of core.started(now)) {
				const p = b.placement;
				if (b.kind === 'car')
					alarms?.start(p, { x: p.x, y: p.y + CAR_ALARM.height * p.scale, z: p.z }, now);
				// A utility pole going over (#1055): its transformer pops, its street goes dark.
				if (isTransformerPole(p.item) && blackout.trip(p, core.stateOf(p)?.at ?? now)) {
					pops.push(transformerAt(p));
					popped.push(p);
				}
				begun.push(b);
			}
			alarms?.frame(now);
			heaped.push(...core.stepHeaps(now));
			const out = blasts;
			blasts = [];
			return out;
		},
		frame(eye) {
			const dtMs = now - drawn;
			drawn = now;
			const heard: CityHeard[] = [];
			if (eye)
				for (const p of rung)
					heard.push({
						event: 'carHit',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			rung = [];
			// The street's burning cars (#1853): the fire on each, for its fuse, from core's CarDamage.
			if (blast && damage) for (const p of damage.burning()) blast.smoulder(p, p);
			blast?.frame(dtMs);
			const items = core.moving(now);
			moving = items.size;
			if (fires && smoke) {
				for (const { placement: p, state } of core.ignited(now)) {
					fires.ignite(p, state.at / 1000);
					charring.add(p);
				}
				for (const p of charring) {
					items.add(p.item);
					const s = core.stateOf(p);
					if (!s || (now - s.at) / 1000 >= TREE_FIRE.charS) charring.delete(p);
				}
				fires.frame(now / 1000, dtMs / 1000, trunk);
				smoke.frame(fires.system, now / 1000, budget);
			}
			// The lamps flickering out (#1055): written while they change, then never again.
			for (const item of blackout.changed(now)) items.add(item);
			// The signals (#2406): written again when any one's aspect changes.
			let turned = false;
			signalProps.forEach((p, i) => {
				const a = aspectOf(p);
				if (a !== shown[i]) {
					shown[i] = a;
					turned = true;
				}
			});
			if (turned) for (const item of signalItems) items.add(item);
			// A heap gone (#1210): the prop out, its heap in.
			for (const p of heaped) {
				items.add(p.item);
				const heap = props.rubbleOf(p);
				if (heap) items.add(heap);
			}
			heaped = [];
			if (items.size) props.refresh(items);
			// What began to break, for the sound (#225): a car crumpling,
			// a tree (large or small by its height) or a pole, sign or bin toppling.
			// The hazard lights (#807) blink with the alarms the step started.
			blink();
			if (eye)
				for (const { placement: p, kind } of begun)
					heard.push({
						event:
							kind === 'car'
								? 'car'
								: kind === 'tree'
									? treeEvent(itemSize(p.item)[1] * p.scale)
									: 'prop',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			begun = [];
			// A transformer's pop, then each lamp's fizz as it dies (#1055).
			const dying = blackout.dying(now);
			if (eye) {
				for (const p of popped) {
					const t = transformerAt(p);
					heard.push({
						event: 'transformerPop',
						distance: Math.hypot(t.x - eye.x, t.y - eye.y, t.z - eye.z)
					});
				}
				for (const p of dying)
					heard.push({
						event: 'lampFizz',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			}
			popped = [];
			return heard;
		},
		clear(which) {
			const items = new Set<Placement['item']>();
			let took = 0;
			for (const p of which(props.placements)) {
				if (breakKindOf(p.item) !== 'car' || cleared.has(p) || gone.has(p)) continue;
				cleared.add(p);
				core.clear(p);
				alarms?.silence(p);
				damage?.drop(p);
				world?.add(p);
				items.add(p.item);
				took++;
			}
			if (items.size) props.refresh(items);
			return took;
		},
		isCleared: (p) => cleared.has(p),
		isDown: (p) => core.isBroken(p),
		isBurning: (p) => !!damage?.isBurning(p),
		lyingNear: (x, z, reach) => core.lyingNear(x, z, reach, now),
		reset() {
			const items = new Set(props.placements.filter((p) => core.isBroken(p)).map((p) => p.item));
			for (const p of gone) {
				items.add(p.item);
				const rubble = props.rubbleOf(p);
				if (rubble) items.add(rubble);
			}
			gone.clear();
			for (const p of cleared) {
				items.add(p.item);
				world?.delete(p);
			}
			cleared.clear();
			core.reset();
			alarms?.reset();
			for (const p of lit) items.add(p.item);
			lit = new Set();
			for (const item of blackout.reset()) items.add(item);
			pops = [];
			popped = [];
			fires?.clear();
			charring.clear();
			damage?.reset();
			blasts = [];
			sparks = [];
			rung = [];
			begun = [];
			drawn = now;
			blast?.reset();
			moving = 0;
			// Stood up at once: written again without a state.
			if (items.size) props.refresh(items);
		},
		stats() {
			return { broken: core.count, moving, burning: fires?.lit ?? 0 };
		},
		alarms,
		get wrecks() {
			return damage?.wrecked ?? 0;
		}
	};
}
