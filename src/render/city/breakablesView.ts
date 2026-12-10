// Breakable street props (#224), drawn: cars crumple and poles, signs and trees
// topple. core/city/breakables decides what breaks and how each prop is posed;
// this hands those poses to the prop instances (props.ts, kitView.ts).
//
// No mesh, no material, no draw call of its own: a broken prop is the same
// instance with another matrix, so the city's triangle and draw-call budget is
// exactly what it was (the heaviest city is 430,726 of 450,000 on a desktop,
// 224,173 of 300,000 on low power, render/city/build.test). The prop shader is
// not touched, so a prop nothing has broken is drawn as it always was.
import type { Placement } from '../../core/city/dressing';
import { Breakables, writeBroken, type BreakCause } from '../../core/city/breakables';
import { itemSize } from '../../core/city/kits';
import { massOf, type Body } from '../../core/city/breakThrough';
import { treeEvent, type CityHeard } from '../../core/audio/city';
import { CAR_ALARM, CarAlarms } from '../../core/audio/carAlarm';
import { CAR_BLAST, CarDamage } from '../../core/city/carBlast';
import type { Vec3 } from '../../core/math';
import type { CityProps } from './props';
import { CHARRED } from './kitView';
import type { CarFireView } from './carFireView';

export interface BreakablesKit {
	/** Something hit near the street: breaks the props in reach, rippling out, from `delayMs` on. */
	hit(cause: BreakCause, at: Vec3, strength?: number, delayMs?: number): number;
	/**
	 * A round going from `from` to `to`, landing `delayMs` on (#479): the first
	 * car on its line takes it. Nothing with the blasts off.
	 */
	shoot(from: Vec3, to: Vec3, delayMs?: number): void;
	/**
	 * The cars that blew up since the last call (#479), once each: where each
	 * stood, for the blast's star, its sound and what it does to the street.
	 */
	takeBlasts(): Vec3[];
	/**
	 * A mover's `body` going from `from` to `to` (#413): knocks over every whole
	 * prop it runs into and returns their masses (kg), in the order it met them,
	 * for core/city/breakThrough to slow it by.
	 */
	through(from: Vec3, to: Vec3, body: Body): number[];
	/** Every frame: `dtMs` of game time (0 while paused). Moves what is moving. */
	frame(dtMs: number, eye?: Vec3): CityHeard[];
	/** Whether a prop is down, or set going (#412: its pilot box goes with it). */
	isDown(p: Placement): boolean;
	/** A new run: every prop standing again. */
	reset(): void;
	/** Props broken or breaking now, by kind of placement counted in the city. */
	stats(): { broken: number; moving: number };
	/**
	 * Car alarms (#430, Options > Experimental): a car's goes off as it starts
	 * to crumple, and a second hit on it finishes it. Null with the toggle off.
	 */
	readonly alarms: CarAlarms<Placement> | null;
	/** Cars blown up this run (#479); 0 with the blasts off. */
	readonly wrecks: number;
}

export function createBreakablesKit(
	props: CityProps,
	{
		lowPower,
		alarms: alarmsOn = false,
		blast = null
	}: {
		lowPower: boolean;
		alarms?: boolean;
		/** Cars blow up under fire (#479): their fires, or null with `?carblast=off`. */
		blast?: CarFireView | null;
	}
): BreakablesKit {
	const core = new Breakables(props.placements, { lowPower });
	const alarms = alarmsOn ? new CarAlarms<Placement>(lowPower) : null;
	const damage = blast ? new CarDamage<Placement>() : null;
	const charred = new Set<Placement>();
	let blasts: Vec3[] = [];
	let now = 0;
	let moving = 0;
	props.setPoser((p: Placement, out, at) => {
		if (!core.count) return false;
		const s = core.stateOf(p);
		return s ? writeBroken(out, at, p, s, now) : false;
	});
	if (blast) props.setTinter((p) => (charred.size && charred.has(p) ? CHARRED : null));

	/** A car going up (#479): crumpled if it was whole, charred, burning, its alarm choked. */
	function blowUp(p: Placement) {
		alarms?.blow(p);
		// Knocked from below: it crumples where it stands, any way at all.
		core.knock(p, { x: p.x, y: p.y - 1, z: p.z }, now);
		charred.add(p);
		props.refresh(new Set([p.item]));
		blast?.ignite(p);
		blasts.push({ x: p.x, y: p.y + 1, z: p.z });
	}

	return {
		hit(cause, at, strength = 1, delayMs = 0) {
			// A dented car this lands on, its alarm going: finished off (#430).
			if (alarms?.sounding)
				for (const p of core.brokenCarsNear(at, CAR_ALARM.finishReach[cause]))
					alarms.strike(p, now + delayMs);
			// A missile on a car hurts it (#479); the dumbfire's blast blows it.
			if (damage && cause === 'missile')
				for (const p of core.carsNear(at, CAR_BLAST.missileReach))
					damage.shoot(p, now + delayMs, CAR_BLAST.missileDamage);
			// The dumbfire's blast (#445) blows the cars it lands among.
			if (damage && cause === 'dumbfire')
				for (const p of core.carsNear(at, CAR_BLAST.dumbfireReach))
					damage.shoot(p, now + delayMs, CAR_BLAST.hp);
			return core.hit(cause, at, now, strength, delayMs);
		},
		shoot(from, to, delayMs = 0) {
			if (!damage) return;
			const car = core.carOnLine(from, to, CAR_BLAST.pad);
			// It lands on the car a share of the way along its flight.
			if (car && !damage.isWreck(car.placement)) damage.shoot(car.placement, now + delayMs * car.t);
		},
		takeBlasts() {
			const out = blasts;
			blasts = [];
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
		frame(dtMs, eye) {
			now += dtMs;
			// The rounds and missiles that have landed on cars (#479): a hit's clang, or a blast.
			const heard: CityHeard[] = [];
			for (const { key: p, kind } of damage?.frame(now) ?? []) {
				if (kind === 'blast') blowUp(p);
				else if (eye)
					heard.push({
						event: 'carHit',
						distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
					});
			}
			blast?.frame(dtMs);
			const items = core.moving(now);
			moving = items.size;
			if (items.size) props.refresh(items);
			// What began to break this frame, for the sound (#225): a car crumpling,
			// a tree (large or small by its height) or a pole, sign or bin toppling.
			for (const { placement: p, kind } of core.started(now)) {
				if (kind === 'car')
					alarms?.start(p, { x: p.x, y: p.y + CAR_ALARM.height * p.scale, z: p.z }, now);
				if (!eye) continue;
				heard.push({
					event:
						kind === 'car'
							? 'car'
							: kind === 'tree'
								? treeEvent(itemSize(p.item)[1] * p.scale)
								: 'prop',
					distance: Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z)
				});
			}
			alarms?.frame(now);
			return heard;
		},
		isDown: (p) => core.isBroken(p),
		reset() {
			const items = new Set(props.placements.filter((p) => core.isBroken(p)).map((p) => p.item));
			for (const p of charred) items.add(p.item);
			core.reset();
			alarms?.reset();
			damage?.reset();
			charred.clear();
			blasts = [];
			blast?.reset();
			moving = 0;
			// Stood up at once: written again without a state.
			if (items.size) props.refresh(items);
		},
		stats() {
			return { broken: core.count, moving };
		},
		alarms,
		get wrecks() {
			return damage?.wrecked ?? 0;
		}
	};
}
