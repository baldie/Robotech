// Breakable street props (#224), drawn: cars are wrecked (#1335: glass broken,
// wheels gone, body charcoal, in the props' char channel) and poles, signs and trees
// topple. core/city/street breaks them on the fixed step (#2425) and
// core/city/breakables says how each is posed; this reads the run's record
// (`Run.street`) and what the step said (`RunStep.street`), and hands those
// poses to the prop instances (props.ts, kitView.ts). It decides nothing.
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
// Signals still running (#2406, `?signals=off`): a traffic signal's lens shows
// its aspect (core/city/signals) by the steps' clock, blinking amber once it
// is down and dark once its block's power is cut: below -1 in the same char.
import type { Scene } from '@babylonjs/core/scene';
import type { Placement } from '../../core/city/dressing';
import {
	BreakMotion,
	trunkLine,
	wreckOf,
	writeBroken,
	type BrokenState,
	type BreakKind
} from '../../core/city/breakables';
import { charAt, TREE_FIRE, TreeFires } from '../../core/city/treeFire';
import { claimFx } from '../../core/city/fxBudget';
import { OVERDRAW_BUDGET } from '../../core/smoke/system';
import { seeded } from '../../core/breach/random';
import { createSmokeView, type SmokeLook, type SmokeView } from '../smokeView';
import { itemSize } from '../../core/city/kits';
import { isCrate, treeEvent, type CityHeard } from '../../core/audio/city';
import type { Sounding } from '../../core/audio/carAlarm';
import { WHOLE, type Street, type StreetStep } from '../../core/city/street';
import { hazardsLit } from '../../core/city/hazards';
import { Blackout, isStreetLamp, transformerAt } from '../../core/city/blackout';
import { isSignal, SIGNAL_CHAR, SIGNALS, signalAspect, type Aspect } from '../../core/city/signals';
import type { Vec3 } from '../../core/math';
import type { CityProps } from './props';
import type { CarFireView } from './carFireView';

export interface BreakablesKit {
	/**
	 * Every fixed step the screen shows: the street as the run left it at
	 * `clock` (ms), and what the step said happened to it.
	 */
	step(street: Street | undefined, said: StreetStep | undefined, clock: number): void;
	/**
	 * Every frame: draws what moved since the last frame, by the run's clock,
	 * and returns what broke since then as heard from `eye` (#225).
	 */
	frame(eye?: Vec3): CityHeard[];
	/**
	 * Where rounds struck cars since the last call (#890), once each: a spark
	 * at each, so every hit on a car reads as one.
	 */
	takeSparks(): Vec3[];
	/**
	 * Transformer pops (#1055): where a felled pole's transformer burst since
	 * the last call, once each, for the blue-white sparks.
	 */
	takePops(): Vec3[];
	/** The car alarms sounding (#430), oldest first. */
	alarms(): readonly Sounding<number>[];
	/** The alarms finished off since the last call, once each: each one bleats. */
	takeChoked(): readonly Sounding<number>[];
	/** A new run: every prop drawn standing again. */
	reset(): void;
	/** Props broken or breaking now, by kind of placement counted in the city. */
	stats(): { broken: number; moving: number; burning: number };
	/** Cars blown up this run (#479). */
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
		fire = null,
		blast = null,
		start = WHOLE,
		signals = false
	}: {
		lowPower: boolean;
		/** Signals still running (#2406): the signals' lenses cycle. */
		signals?: boolean;
		/** Burning trees (#480): their smoke, or null with `?treefire=off`. */
		fire?: TreeFireView | null;
		/** Cars blow up under fire (#479): their fires, or null with `?carblast=off`. */
		blast?: CarFireView | null;
		/** The street every run starts at (#2486, core/city/street `StreetSim.start`): cars on fire. */
		start?: Street;
	}
): BreakablesKit {
	/** Every prop's id (#2425): its index here, as core counts them (core/city/street `streetProps`). */
	const ids = new Map(props.placements.map((p, i) => [p, i] as const));
	const idOf = (p: Placement) => ids.get(p) ?? -1;
	const at = (id: number) => props.placements[id]!;
	/** The run's street as the last step shown left it, and the clock it did. */
	let street: Street = start;
	let now = 0;
	const stateOf = (p: Placement): BrokenState | undefined => street.breaks.down[idOf(p)];
	const motion = new BreakMotion(props.placements);
	motion.see(start.breaks.down);
	// Gone from where it stood: a blown car leaves its rubble (#1044), a heap its pieces
	// (#1210), a prop taken off the street whole nothing (#1129, #3077).
	props.setGone((p) => street.breaks.gone[idOf(p)] !== undefined);
	props.setCleared((p) => street.breaks.gone[idOf(p)] === 'cleared');
	let sparks: Vec3[] = [];
	let choked: Sounding<number>[] = [];
	/** Cars that blew since the last frame (#479): the fire on each. */
	let blown: Placement[] = [];
	// Transformer pops (#1055, standard since David's verdict on #1385): the power cuts this
	// run, and the pops since the last frame.
	const blackout = new Blackout(props.placements, lowPower);
	let pops: Vec3[] = [];
	/** The run's power cuts the lamps have been told of. */
	let tripped = 0;
	let popped: Placement[] = [];
	// Signals still running (#2406): every signal, the aspect each was last drawn with
	// (a view's cache, read again from the clock, its fall and the blackout each frame).
	const signalProps = signals ? props.placements.filter((p) => isSignal(p.item)) : [];
	const signalItems = new Set(signalProps.map((p) => p.item));
	const shown: (Aspect | undefined)[] = signalProps.map(() => undefined);
	const aspectOf = (p: Placement): Aspect =>
		signalAspect(p, now, {
			downAt: stateOf(p)?.at,
			darkAt: blackout.any ? blackout.cutAt(p, SIGNALS.lampSpacingM) : undefined
		});
	/** The run's clock when last drawn: a frame draws the time stepped since. */
	let drawn = 0;
	/** Since the last frame: the cars a round or missile rang on, and the props that began to break. */
	let rung: Placement[] = [];
	let begun: { placement: Placement; kind: BreakKind }[] = [];
	/** Where cars the player left were run over (#2879): the drive's view draws them, this sounds them. */
	let crushed: Vec3[] = [];
	/** What had left the street when last drawn: a change draws those props, and what they leave, again. */
	let gone = street.breaks.gone;
	let moving = 0;
	props.setPoser((p: Placement, out, at) => {
		const s = stateOf(p);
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
		// No power for years (#2893).
		if (p.left && isStreetLamp(p.item)) return -1;
		if (blackout.any && isStreetLamp(p.item) && !blackout.light(p, now)) return -1;
		const s = stateOf(p);
		if (s?.kind === 'car') return wreckOf(s, now);
		return fires && s?.burning ? charAt((now - s.at) / 1000) : 0;
	});
	const budget = lowPower ? OVERDRAW_BUDGET.lowPower : OVERDRAW_BUDGET.desktop;
	/** Trees still blackening: written again each frame until they are charred through. */
	const charring = new Set<Placement>();
	const trunk = (p: Placement) => {
		const s = stateOf(p);
		return s ? trunkLine(p, s, now) : null;
	};
	// Car hazard lights (#807, standard since #1779): read off the alarms each frame (core/city/hazards);
	// a car's item is written again only when its lamps go on or off.
	let lit = new Set<number>();
	props.setHazard((p) => (lit.size && lit.has(idOf(p)) ? 1 : 0));
	function blink() {
		const next = hazardsLit(street.alarms.live, now);
		if (!next.size && !lit.size) return;
		const changed = new Set<Placement['item']>();
		for (const id of next) if (!lit.has(id)) changed.add(at(id).item);
		for (const id of lit) if (!next.has(id)) changed.add(at(id).item);
		lit = next;
		if (changed.size) props.refresh(changed);
	}

	/** The items to write again for the props that left the street, or came back, between two records. */
	function goneItems(a: Street['breaks']['gone'], b: Street['breaks']['gone']) {
		const items = new Set<Placement['item']>();
		if (a === b) return items;
		for (const id of Object.keys({ ...a, ...b }).map(Number)) {
			if (a[id] === b[id]) continue;
			const p = at(id);
			items.add(p.item);
			// What it leaves: a River City car's rubble, a crate's or the barrier's heap.
			const left = props.rubbleOf(p);
			if (left) items.add(left);
		}
		return items;
	}

	const kit: BreakablesKit = {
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
		step(next, said, clock) {
			// The clock went back: another run.
			if (clock < now) kit.reset();
			street = next ?? start;
			now = clock;
			motion.see(street.breaks.down);
			for (const { pole, at: when } of street.trips.slice(tripped)) blackout.trip(at(pole), when);
			tripped = street.trips.length;
			if (!said) return;
			rung.push(...(said.rang ?? []).map(at));
			sparks.push(...(said.sparks ?? []));
			choked.push(...(said.choked ?? []));
			blown.push(...(said.blasts ?? []).map((b) => at(b.id)));
			begun.push(...(said.broke ?? []).map((b) => ({ placement: at(b.id), kind: b.kind })));
			crushed.push(...(said.crushed ?? []).map((c) => c.at));
			for (const p of (said.pops ?? []).map(at)) {
				pops.push(transformerAt(p));
				popped.push(p);
			}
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
			// The street's burning cars (#1853): the fire on each, for its fuse; one that blew goes up in it.
			for (const { key } of street.damage.fuses) blast?.smoulder(at(key), at(key));
			for (const p of blown) blast?.ignite(p, p);
			blown = [];
			blast?.frame(dtMs);
			const items = motion.moving(now);
			moving = items.size;
			if (fires && smoke) {
				for (const { placement: p, state } of motion.ignited(now)) {
					fires.ignite(p, state.at / 1000);
					charring.add(p);
				}
				for (const p of charring) {
					items.add(p.item);
					const s = stateOf(p);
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
			// Blown, broken into a heap or taken away: the prop out, what it leaves in.
			for (const item of goneItems(gone, street.breaks.gone)) items.add(item);
			gone = street.breaks.gone;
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
									: isCrate(p.item)
										? 'crate'
										: 'prop',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			begun = [];
			if (eye)
				for (const p of crushed)
					heard.push({
						event: 'car',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			crushed = [];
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
		reset() {
			const items = goneItems(gone, WHOLE.breaks.gone);
			for (const item of goneItems(street.breaks.gone, WHOLE.breaks.gone)) items.add(item);
			for (const id of Object.keys(street.breaks.down)) items.add(at(Number(id)).item);
			for (const id of lit) items.add(at(id).item);
			lit = new Set();
			street = start;
			gone = street.breaks.gone;
			motion.reset();
			motion.see(start.breaks.down);
			tripped = 0;
			now = 0;
			for (const item of blackout.reset()) items.add(item);
			pops = [];
			popped = [];
			fires?.clear();
			charring.clear();
			sparks = [];
			choked = [];
			blown = [];
			rung = [];
			crushed = [];
			begun = [];
			drawn = now;
			blast?.reset();
			moving = 0;
			// Stood up at once: written again without a state.
			if (items.size) props.refresh(items);
		},
		stats() {
			return {
				broken: Object.keys(street.breaks.down).length,
				moving,
				burning: fires?.lit ?? 0
			};
		},
		alarms: () => street.alarms.live,
		takeChoked() {
			const out = choked;
			choked = [];
			return out;
		},
		get wrecks() {
			return street.damage.wrecks.length;
		}
	};
	return kit;
}
