/**
 * One player's Battloid stands idle, lifts a car, walks with it, pitches it and
 * stands idle again; another page watches (#3006). Played by core's own step
 * through either kind of room: the relay, and one stepped world.
 */
import { expect } from 'vitest';
import * as driveCode from '../../drive';
import { DRIVE, type MovedCar, type ParkedCar } from '../../drive/drive';
import { CAR_THROW, releaseMs } from '../../guardian/carThrow';
import { defaultCarryTuning } from '../../guardian/carry';
import { defaultGrappleTuning } from '../../guardian/grapple';
import type { ModeState } from '../../guardian/mode';
import type { InputIntent } from '../../input/intent';
import { STEP_MS } from '../../loop';
import type { Quat, Vec3 } from '../../math';
import * as onFootCode from '../../onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { createLatch, latch, replayInput } from '../input';
import { OPEN_AIR } from '../predict.checks';
import type { MpClient } from './client';
import { createHarness } from './harness';
import { createHeldCars } from './heldCars';
import type { Pose } from './messages';
import { HANDS, line, record } from './script.checks';
import { seatPose } from './seat';
import { createSharedRoom } from './sharedRoom.checks';
import type { SimOptions } from './sim';

const plain: RunRules = {
	...OPEN_AIR,
	guardian: {
		...OPEN_AIR.guardian!,
		tuning: {
			...OPEN_AIR.guardian!.tuning,
			grapple: defaultGrappleTuning,
			carry: defaultCarryTuning
		}
	},
	foot: {
		tuning: onFootCode.PILOT,
		world: { near: () => OPEN_AIR.guardian!.ground },
		code: onFootCode
	}
};

/** A Battloid stood on the street. */
const stood = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => HANDS,
		hold: () => hold
	});
	let run = createRun(plain, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), plain).run;
	expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	return run;
})();

const spot = stood.craft.position;
const parked = (id: number, x: number, z: number): ParkedCar => ({
	id,
	item: 'rivercars/sedan',
	cls: 'sedan',
	x,
	y: 0,
	z,
	heading: 0,
	hw: 0.9,
	hd: 2.3,
	h: 1.5
});
/** The car in front of the thrower is the second the city parks. */
export const CAR = 1;
export const stock = [parked(0, spot.x - 300, spot.z), parked(CAR, spot.x, spot.z + 8)];
const rules: RunRules = {
	...plain,
	drive: { cars: stock, condition: () => 'whole', tuning: DRIVE, code: driveCode }
};

const ticks = (ms: number) => Math.ceil(ms / STEP_MS);
/** The thrower's ticks: lifts, walks and turns with it overhead, stops, pulls the trigger, lets go. */
export const LIFT = 60;
const WALK = LIFT + ticks(CAR_THROW.liftMs) + 5;
const STOP = WALK + 40;
export const PULL = STOP + 60;
export const GONE = PULL + ticks(releaseMs());
const END = GONE + ticks(defaultCarryTuning.flightMs) + 90;

const handsAt = (tick: number) => {
	const intent: InputIntent =
		tick >= WALK && tick < STOP ? { ...HANDS, pitch: -0.6, yaw: 0.3 } : HANDS;
	return record(tick, { presses: tick === LIFT ? ['exit'] : [], fire: tick === PULL, intent });
};

/** The thrower's own machine and car after one of its ticks. */
export interface Own {
	readonly mode: ModeState;
	readonly at: Vec3;
	readonly orientation: Quat;
	readonly car: MovedCar | undefined;
}
/** One frame of the watcher's. */
export interface Frame {
	readonly pose: Pose;
	/** The thrown car as the watcher draws it. */
	readonly car: MovedCar | undefined;
	/** The thrower's own ticks either side of the moment drawn, and how far between them it is. */
	readonly own: readonly [Own, Own];
	readonly k: number;
}

const ownOf = (run: Pick<Run, 'mode' | 'craft' | 'cars'>): Own => ({
	mode: run.mode!,
	at: run.craft.position,
	orientation: run.craft.orientation,
	car: run.cars?.find((c) => c.id === CAR)
});

export type Room = 'relay' | 'shared world';
export const ROOMS: readonly (readonly [Room, string, SimOptions])[] = [
	['relay', 'a perfect pipe', {}],
	['relay', 'a slow, jittered pipe', { delay: 80, jitter: 20 }],
	['shared world', 'a perfect pipe', {}],
	['shared world', 'a slow, jittered pipe', { delay: 80, jitter: 20 }]
];

/** Every frame the watcher drew, at 60 a second. */
export function watched(room: Room, pipe: SimOptions): readonly Frame[] {
	const held = createHeldCars();
	const own = new Map<number, Own>();
	const frames: Frame[] = [];
	const draw = (mp: MpClient, cars: readonly MovedCar[] | undefined, nowMs: number) => {
		const remotes = mp.remotes(nowMs);
		const shown = held.frame(cars ?? [], remotes, (id) => mp.latest(id), stock);
		const pose = remotes[0]?.pose;
		if (!pose) return;
		const [a, b] = [own.get(Math.floor(pose.tick)), own.get(Math.ceil(pose.tick))];
		if (!a || !b) return;
		const car = shown.find((c) => c.id === CAR);
		frames.push({ pose, car, own: [a, b], k: pose.tick - Math.floor(pose.tick) });
	};
	if (room === 'relay') {
		let run = stood;
		let theirs: readonly MovedCar[] = [];
		const h = createHarness({
			players: 2,
			clock: 'host',
			pipes: pipe,
			script(i, tick) {
				if (i === 1) return { record: record(tick), pose: line(9, tick) };
				const device = createLatch();
				latch(device, handsAt(tick));
				run = stepRun(run, replayInput(device, handsAt(tick)), rules).run;
				own.set(tick, ownOf(run));
				return {
					record: handsAt(tick),
					pose: seatPose(run, tick, stock),
					cars: { drive: null, cars: run.cars, stock }
				};
			}
		});
		for (let t = 1; t < END; t++) {
			h.run(STEP_MS);
			const mp = h.clients[1]!;
			const act = mp.carsAct({ drive: null, cars: theirs, stock });
			if (act?.kind === 'cars') {
				const told = new Map(act.cars.map((c) => [c.id, c]));
				theirs = [...theirs.filter((c) => !told.has(c.id)), ...told.values()];
			}
			draw(mp, theirs, t * STEP_MS);
		}
		return frames;
	}
	let seated = 0;
	const h = createSharedRoom({
		rules,
		pipe,
		world: {
			start: () => {
				const craft = { ...stood.craft, position: { ...spot, x: spot.x + seated++ * 60 } };
				return { ...stood, craft, craftBefore: craft };
			}
		},
		alive: false,
		script: (i, tick) => (i === 0 ? handsAt(tick) : record(tick))
	});
	for (let t = 1; t < END; t++) {
		h.run(1);
		const [thrower, watcher] = h.pages;
		const you = thrower!.mp.you;
		if (you === null || !h.inside.world || !watcher!.run) continue;
		const truth = h.inside.truth(you);
		if (truth?.mode) own.set(h.room.ticks, ownOf(truth));
		draw(watcher!.mp, watcher!.run.cars, t * STEP_MS);
	}
	return frames;
}
