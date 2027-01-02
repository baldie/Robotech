/**
 * The Alpha Fighter's part of `stepRun` (#4473; what it is, is ./alphaFlight): getting
 * in and out, its step in place of the pilot's own, its guns, what hurts it, and its
 * tank. `stepRun` calls these; the order is its own.
 *
 * In it the pilot is a fighter's, as in the city: `Run.craft` is the jet, `Run.mode` a
 * Fighter's, and there is a machine in the run (`Run.noMachine` absent) till they are
 * out of it again. Where it stands, its tank and its hull are the world's
 * (`AlphaHangar.jet`), so whoever comes to it next finds it as it was left.
 */
import { createGraze, type Contact, type Graze } from '../collision/graze';
import { floorIndex, type FloorIndex } from '../collision/floor';
import { nearBoxes } from '../collision/near';
import type { Box } from '../collision/proxy';
import { reachOf } from '../collision/reach';
import { struckBy, scoutOut } from '../drive/armourStep';
import { missileWay } from '../drive/armourWay';
import { enemyMissiles, intercepted } from '../missile/intercept';
import {
	climbOut,
	levelAt,
	headingOn,
	blockedOver,
	parkedWheels,
	TAKEOFF,
	wantsGo
} from '../spare/takeoff';
import { noseDown, stepGravity } from '../flight/gravity';
import type { FlightState } from '../flight/model';
import { defaultGearTuning, stepGear } from '../gear/gear';
import { LANDING, landedCraft, landedWheels, onGear, taxiing, touchesDown } from '../gear/landing';
import { createMode } from '../guardian/mode';
import { createGun, fighterAim, GUN, stepGun } from '../gun/gun';
import type { InputIntent } from '../input/intent';
import { groundInput } from '../input/strafe';
import { STEP_MS } from '../loop';
import {
	add,
	clamp,
	decay,
	dot,
	length,
	rotateVector,
	scale,
	slerp,
	sub,
	type Vec3
} from '../math';
import {
	copyMissiles,
	createMissiles,
	MISSILE,
	noseOf,
	stepMissiles,
	type MissileTuning
} from '../missile/missile';
import type { FootSurroundings } from '../onfoot/exit';
import type { PlayerId } from '../players/id';
import {
	applyHit,
	facesPlace,
	missionOn,
	occludersOf,
	onWheels,
	streetWorld,
	youOf,
	type Run,
	type RunInput,
	type RunRules,
	type RunStep
} from '../run';
import {
	ALPHA_FLIGHT as T,
	ALPHA_SHAPE,
	type AlphaFlight,
	type AlphaFlightTold
} from './alphaFlight';
import {
	ALPHA_BODY,
	ALPHA_HANGAR,
	atHangar,
	hangarSolids,
	type AlphaHangar,
	type AlphaJet,
	type HangarPlace
} from './alphaHangar';
import { ALPHA_PILE, alphaPower } from './alphaPile';
import { CELLS } from './cellTuning';
import type { Pulse } from './feel';
import { spotFrom } from './garage';
import { openGroundOf } from './openGround';
import { scoutBody } from './scout';
import { STORM, stormOut } from './stormRing';

const DT = STEP_MS / 1000;
const RIDE = TAKEOFF.rideHeight;
/** How far its body reaches under its pivot, its wheels up (m). */
const BELLY = Math.max(...ALPHA_SHAPE.map(({ at, radius }) => radius - at.y));

/** Whether the pilot is in it. */
export const inAlpha = (run: Run): run is Run & { readonly alphaFlight: AlphaFlight } =>
	!!run.alphaFlight && !run.foot;

// ---- Where it is ----

/** Where it stands in its stall, and before the doorway: its pivot. */
const stall = (at: HangarPlace): Vec3 => ({ ...spotFrom(at, 0, ALPHA_HANGAR.alpha), y: RIDE });
const outside = (at: HangarPlace): Vec3 => ({
	...spotFrom(at, 0, ALPHA_HANGAR.deep / 2 + T.stands),
	y: RIDE
});

/** The jet, whether it has been flown yet or not; null until it is repaired. */
function jetOf(h: AlphaHangar | undefined, at: HangarPlace): AlphaJet | null {
	if (!h || h.stage < ALPHA_HANGAR.stages.length) return null;
	return (
		h.jet ?? {
			position: stall(at),
			orientation: levelAt(at.yaw),
			fuel: T.tank,
			harm: 0,
			home: true
		}
	);
}

const without = <K extends keyof Run>(run: Run, ...keys: K[]): Run => {
	const out: { -readonly [P in keyof Run]: Run[P] } = { ...run };
	for (const k of keys) delete out[k];
	return out;
};
function withJet(run: Run, jet: AlphaJet | undefined, h = run.alphaHangar!): Run {
	const { jet: _, ...rest } = h;
	void _;
	return { ...run, alphaHangar: jet ? { ...rest, jet } : rest };
}
/** `jet` with nobody in it. */
function empty(jet: AlphaJet): AlphaJet {
	const { by: _, ...rest } = jet;
	void _;
	return rest;
}

/** Stands the jet's boxes in its stall while it is there, and under the ground while it is not: runs share a world. */
function stand(at: HangarPlace, h: AlphaHangar | undefined): void {
	const home = !h?.jet || !!h.jet.home;
	for (const b of hangarSolids(at).alpha as readonly { center: Vec3 }[]) {
		// As built, its foot is on or over the floor: sunk, it is this far down.
		const sunk = b.center.y < 0;
		if (sunk === home) b.center = { ...b.center, y: b.center.y + (home ? SUNK : -SUNK) };
	}
}
const SUNK = 60;

const boxesOf = new WeakMap<AlphaJet, readonly Box[]>();
/** What of it is solid where it was left. */
function solidsOf(jet: AlphaJet): readonly Box[] {
	let all = boxesOf.get(jet);
	if (!all) {
		const { position: p, orientation: q } = jet;
		all = ALPHA_BODY.map(({ right, up, out }): Box => {
			const mid = { x: (right[0] + right[1]) / 2, y: 0, z: (out[0] + out[1]) / 2 };
			const at = rotateVector(q, mid);
			return {
				center: { x: p.x + at.x, y: p.y - RIDE + (up[0] + up[1]) / 2, z: p.z + at.z },
				half: {
					x: (right[1] - right[0]) / 2,
					y: (up[1] - up[0]) / 2,
					z: (out[1] - out[0]) / 2
				},
				orientation: q
			};
		});
		boxesOf.set(jet, all);
	}
	return all;
}
/** `world` with the jet in it, where it stands anywhere but its stall. */
function aroundIt(run: Run, world: FootSurroundings): FootSurroundings {
	const jet = run.alphaHangar?.jet;
	if (!jet || jet.home || jet.by !== undefined) return world;
	const { x: jx, y: jy, z: jz } = jet.position;
	return {
		...world,
		near(x, z, reach, y0, y1) {
			const near = world.near(x, z, reach, y0, y1);
			if (Math.hypot(x - jx, z - jz) > reach + 7 || y1 < jy - RIDE || y0 > jy + 1.5) return near;
			return [...near, ...solidsOf(jet)];
		}
	};
}

// ---- What is under it and round it ----

const floors = new WeakMap<readonly Box[], FloorIndex>();
/** The ground or the roof under `p`; the sand goes on flat past the edge of what is built. */
function floorUnder(rules: RunRules, p: Vec3): number {
	const ground = rules.guardian!.ground;
	let index = floors.get(ground);
	if (!index) floors.set(ground, (index = floorIndex(ground)));
	return Math.max(0, index.below(p.x, p.y, p.z));
}

/** Ground without end, for where the town's own runs out. */
const SAND: Box = {
	center: { x: 0, y: -5, z: 0 },
	half: { x: 50_000, y: 5, z: 50_000 },
	orientation: { x: 0, y: 0, z: 0, w: 1 }
};
const sands = new WeakMap<object, Graze>();
/** What it flies into at `p`. */
function hullAt(rules: RunRules, p: Vec3): Graze {
	if (Math.max(Math.abs(p.x), Math.abs(p.z)) < STORM.wall) return rules.hull.sealed;
	let graze = sands.get(rules.graze);
	if (!graze) sands.set(rules.graze, (graze = createGraze([SAND], rules.graze)));
	return graze;
}

/** What its wheels roll on and into near `craft`. */
function wheelsOn(rules: RunRules, craft: FlightState): readonly Box[] {
	const p = craft.position;
	const near = nearBoxes(rules.guardian!.ground);
	return [...near(p, { ...p, y: p.y + LANDING.clearHeight }, 9 + craft.speed * DT, 0), SAND];
}

/** Wider than this either way (m) is the ground itself. */
const GROUND = 200;
/** How high it has to be to be over everything within `T.lift.near` of `p` (m). */
function overAll(rules: RunRules, p: Vec3): number {
	let top = floorUnder(rules, p);
	for (const b of rules.guardian!.ground) {
		const r = reachOf(b);
		if (r.x > GROUND || r.z > GROUND) continue;
		if (Math.abs(b.center.x - p.x) > T.lift.near + r.x) continue;
		if (Math.abs(b.center.z - p.z) > T.lift.near + r.z) continue;
		top = Math.max(top, b.center.y + r.y);
	}
	return top + RIDE + T.lift.over;
}

/** Its wings and a little, either side (m), and how far it needs to roll and climb away (m). */
const LANE = 5;
const RUN = 200;
const LANES = [0, -1, 1, -0.5, 0.5, -0.25, 0.25, -0.75, 0.75];
/** Whether it can roll for the air from where it stands, the way its nose is. Never before its own hangar. */
function hasRoom(rules: RunRules, craft: FlightState, at: HangarPlace): boolean {
	const { x, y, z } = craft.position;
	if (atHangar(at, x, z, 2)) return false;
	const psi = headingOn(craft.orientation);
	const [fx, fz] = [Math.sin(psi), Math.cos(psi)];
	const along = rules.guardian!.ground.filter((b) => {
		const r = reachOf(b);
		const [dx, dz] = [b.center.x - x, b.center.z - z];
		const [ahead, side] = [dx * fx + dz * fz, dx * fz - dz * fx];
		const far = Math.hypot(r.x, r.z);
		return ahead > -far && ahead < RUN + far && Math.abs(side) < LANE + far;
	});
	const blocked = blockedOver(along, y - RIDE, { kerb: TAKEOFF.kerb, clearHeight: 12 }, { x, z });
	for (let d = 2; d <= RUN; d += 2)
		for (const k of LANES) {
			const s = k * LANE;
			if (blocked(x + fx * d + fz * s, z + fz * d - fx * s)) return false;
		}
	return true;
}

// ---- In and out ----

/** Whether the Use would get the pilot into it: repaired, nobody in it, and them on their feet beside it, facing it (or not, with `faces` off). */
function boards(run: Run, rules: RunRules, faces = true): boolean {
	const kit = rules.alphaHangar;
	const { foot: pilot, alphaHangar: h } = run;
	if (!kit || !h || !rules.guardian || !pilot?.grounded || run.alphaFlight) return false;
	if (run.drive || run.tramRide || run.lift || run.opening || run.death.mia) return false;
	const jet = jetOf(h, kit.at);
	if (!jet || jet.by !== undefined) return false;
	const { position: p, orientation: q } = jet;
	if (Math.abs(pilot.position.y - (p.y - RIDE)) > T.board) return false;
	const off = rotateVector(
		{ x: -q.x, y: -q.y, z: -q.z, w: q.w },
		{ x: pilot.position.x - p.x, y: 0, z: pilot.position.z - p.z }
	);
	const on = { x: clamp(off.x, -1.75, 1.75), y: 0, z: clamp(off.z, -5.15, 5.13) };
	if (Math.hypot(off.x - on.x, off.z - on.z) > T.board) return false;
	const side = rotateVector(q, on);
	return !faces || facesPlace(run, rules, { x: p.x + side.x, z: p.z + side.z }, 0.8);
}

/** The pilot in it, this step: from its stall it starts at once, and anywhere else it waits on its brakes. */
function boarded(run: Run, rules: RunRules, throttle: number): RunStep {
	const { at } = rules.alphaHangar!;
	const was = jetOf(run.alphaHangar, at)!;
	const jet: AlphaJet = { ...was, by: youOf(run) };
	const craft = { position: jet.position, orientation: jet.orientation, speed: 0 };
	const next: Run = {
		...without(run, 'noMachine', 'hangarHold', 'blaster'),
		foot: null,
		footBefore: null,
		craft,
		craftBefore: craft,
		mode: createMode(),
		gear: { down: true, extension: 1 },
		wheels: { ...parkedWheels(), throttle },
		missiles: createMissiles(),
		gun: createGun(),
		fall: 0,
		clock: run.clock + STEP_MS,
		alphaFlight: { phase: jet.home ? 'out' : 'wheels' }
	};
	return {
		run: withJet(next, jet),
		contact: null,
		hit: null,
		foot: { exited: false, boarded: true, footfall: false },
		alphaFlight: { at: craft.position, started: true }
	};
}

/** `run` with nobody in a machine any more: as a run on Earth begins (core/run `createRun`). */
function afoot(run: Run): Run {
	return {
		...without(run, 'alphaFlight', 'climbOut'),
		noMachine: true,
		mode: { ...createMode(), form: 'guardian', progress: 1, stand: 0, grounded: true },
		gear: null,
		wheels: null,
		missiles: null,
		fall: 0,
		roll: 0,
		yaw: 0,
		boost: false
	};
}

/** On the ground, and still. */
const stopped = (run: Run): boolean =>
	inAlpha(run) &&
	(run.alphaFlight.phase === 'stall' || run.alphaFlight.phase === 'wheels') &&
	Math.abs(run.craft.speed) < 1;

/**
 * Stopped out in the storm (#2899), where nothing is seen: it turns whoever is on foot
 * round to face the town, so they could never walk back to it. Nobody gets out there.
 */
const stormbound = (run: Run): boolean =>
	stopped(run) && stormOut(run.craft.position.x, run.craft.position.z) > STORM.blind;
/** It has stopped somewhere its pilot can get out, and come back to it. */
const stands = (run: Run): boolean => stopped(run) && !stormbound(run);

function gotOut(run: Run, rules: RunRules): Run | null {
	const { foot, guardian } = rules;
	if (!foot || !guardian || !run.mode || !stands(run)) return null;
	const world = streetWorld(run, rules);
	const pilot = foot.code.exitPilot(run.craft, run.mode, guardian.tuning, foot.tuning, world);
	const jet = run.alphaHangar?.jet;
	if (!pilot || !jet) return null;
	return {
		...withJet(afoot(run), empty(jet)),
		foot: pilot,
		footBefore: pilot,
		// The press has its release still to come: it does nothing more.
		tapOwed: true
	};
}

// ---- Its step ----

/** Level on its heading, its nose coming round as the stick asks. */
function turned(craft: FlightState, intent: InputIntent, rate: number): number {
	const { turn, strafe } = groundInput(intent);
	const stick = clamp(turn + strafe + intent.yaw, -1, 1);
	return headingOn(craft.orientation) + ((stick * rate * Math.PI) / 180) * DT;
}

/** `v` brought toward `to` by no more than `by`. */
function toward(v: Vec3, to: Vec3, by: number): Vec3 {
	const d = sub(to, v);
	const far = length(d);
	return far <= by ? to : add(v, scale(d, by / far));
}

/** Whether a hold of the Use would bring it in from here. */
function landable(run: Run, rules: RunRules): boolean {
	const kit = rules.alphaHangar;
	if (!kit || !inAlpha(run) || run.death.mia) return false;
	const { phase } = run.alphaFlight;
	if (phase === 'land') return true;
	// Going back up after one it was let go of, it may have another; on its way out it has only just left.
	if (phase !== 'fly' && !(phase === 'lift' && run.alphaFlight.drift)) return false;
	const { position: p, speed } = run.craft;
	const to = outside(kit.at);
	if (Math.hypot(p.x - to.x, p.z - to.z) > T.land.near || speed > T.land.slow) return false;
	return p.y < T.land.high;
}

/** What a part of its step leaves. */
interface Moved {
	readonly craft: FlightState;
	readonly flight: AlphaFlight;
	readonly run?: Partial<Run>;
	readonly contact?: Contact | null;
	readonly touchdown?: { readonly at: Vec3; readonly speed: number };
	readonly told?: Partial<AlphaFlightTold>;
}

/** Rolling by itself to `to`, `back` or nose first. */
function rolls(craft: FlightState, yaw: number, to: Vec3): { craft: FlightState; there: boolean } {
	const off = { x: to.x - craft.position.x, y: 0, z: to.z - craft.position.z };
	const left = Math.hypot(off.x, off.z);
	const speed = Math.min(
		craft.speed + T.roll.accel * DT,
		T.roll.speed,
		Math.sqrt(2 * T.roll.accel * left) + 0.15
	);
	const there = left <= speed * DT + 1e-3;
	const by = there ? 1 : (speed * DT) / left;
	const position = {
		x: craft.position.x + off.x * by,
		y: RIDE,
		z: craft.position.z + off.z * by
	};
	return { craft: { position, orientation: levelAt(yaw), speed: there ? 0 : speed }, there };
}

const NO_WAY: Vec3 = { x: 0, y: 0, z: 0 };
/** Straight up from where it is. */
const lifts = (rules: RunRules, craft: FlightState, up = 0): AlphaFlight => ({
	phase: 'lift',
	up,
	over: overAll(rules, craft.position)
});

/** On its gear: waiting on its brakes, taxiing, rolling for the air, or up it goes. */
function onGround(
	run: Run & { readonly alphaFlight: AlphaFlight },
	intent: InputIntent,
	rules: RunRules
): Moved {
	const { craft } = run;
	let flight = run.alphaFlight;
	let wheels = run.wheels ?? { ...parkedWheels(), throttle: intent.throttle };
	if (!wheels.rolling && wantsGo(wheels, intent)) wheels = landedWheels(intent.throttle);
	const goes = wheels.rolling && !taxiing(intent);
	if (!goes && flight.runs) flight = { phase: 'wheels' };
	// Once, as it opens up: with the speed to go on, it goes on.
	if (goes && !flight.runs) {
		if (craft.speed < 30 && !hasRoom(rules, craft, rules.alphaHangar!.at))
			return {
				craft: { ...craft, speed: 0 },
				flight: lifts(rules, craft),
				run: { wheels: null },
				told: { lifted: true }
			};
		flight = { phase: 'wheels', runs: true };
	}
	const ground = wheelsOn(rules, craft);
	const rolled = onWheels(run.mode!, craft, wheels, intent, false, rules.guardian!, ground);
	const now = rolled.step.craft;
	// Something in the way after all, it takes the other way up.
	if (flight.runs && now.speed === 0)
		return {
			craft: now,
			flight: lifts(rules, now),
			run: { wheels: null },
			told: { lifted: true }
		};
	if (rolled.airborne)
		return {
			craft: now,
			flight: { phase: 'fly' },
			run: { wheels: null, climbOut: true },
			told: { lifted: true }
		};
	return { craft: now, flight, run: { wheels: rolled.wheels, mode: rolled.step.mode } };
}

/** Up over everything near it on its thruster, and then away level till its wings have it. */
function goesUp(
	{ craft, alphaFlight: flight }: Run & { readonly alphaFlight: AlphaFlight },
	intent: InputIntent,
	rules: RunRules
): Moved {
	const { position: p } = craft;
	const over = flight.over ?? 0;
	const clear = p.y >= over;
	const was = flight.up ?? 0;
	const want = clear ? T.lift.speed / 4 : T.lift.speed;
	const up = was + clamp(want - was, -T.lift.accel * DT, T.lift.accel * DT);
	const psi = turned(craft, intent, T.lift.turn);
	// Until it is clear it only goes up; what way it had on, it loses.
	const speed = Math.max(0, craft.speed + (clear ? 1 : -1) * T.away.accel * DT);
	const level = slerp(craft.orientation, levelAt(psi), 1 - decay(STEP_MS, 0.3));
	const to: FlightState = {
		position: {
			x: p.x + Math.sin(psi) * speed * DT,
			y: p.y + up * DT,
			z: p.z + Math.cos(psi) * speed * DT
		},
		orientation: level,
		speed
	};
	// Straight up from where it stood, there is nothing it can meet.
	const met = speed > 0 ? hullAt(rules, p)(craft, to, STEP_MS, ALPHA_SHAPE) : null;
	const now = met?.contact ? { ...to, position: met.state.position, speed: 0 } : to;
	if (clear && speed >= T.away.flies)
		return { craft: now, flight: { phase: 'fly' }, run: { climbOut: true } };
	return { craft: now, flight: { ...flight, up } };
}

/** In over the roofs to its hangar, round to face out of it, and down before the doorway. */
function comesDown(run: Run & { readonly alphaFlight: AlphaFlight }, rules: RunRules): Moved {
	const { craft, alphaFlight: flight } = run;
	const { at } = rules.alphaHangar!;
	const spot = outside(at);
	const { position: p } = craft;
	const over = flight.over ?? overAll(rules, spot);
	const was = flight.drift ?? scale(sub(p, run.craftBefore.position), 1 / DT);
	const off = { x: spot.x - p.x, y: 0, z: spot.z - p.z };
	const far = Math.hypot(off.x, off.z);
	const down = far < 2;
	const pace = far < 1e-3 ? 0 : Math.min(T.down.across, far * 0.9) / far;
	const high = p.y - spot.y;
	// Up over the roofs before it goes anywhere.
	const low = !down && p.y < over - 6;
	const want = {
		x: low ? 0 : off.x * pace,
		y: down
			? -Math.min(T.down.sink, Math.max(T.down.soft, high * 0.6))
			: clamp((over - p.y) * 0.8, -12, 14),
		z: low ? 0 : off.z * pace
	};
	const drift = toward(was, want, T.down.accel * DT);
	const to = add(p, scale(drift, DT));
	const speed = Math.hypot(drift.x, drift.z);
	// Round to face out of the hangar as it gets there; the way it goes till then.
	const faces = far < 40 || speed < 8 ? at.yaw : Math.atan2(drift.x, drift.z);
	const orientation = slerp(craft.orientation, levelAt(faces), 1 - decay(STEP_MS, 0.55));
	if (down && to.y <= spot.y + 0.02) {
		const landed = { position: spot, orientation: levelAt(at.yaw), speed: 0 };
		return {
			craft: landed,
			flight: { phase: 'in' },
			run: { gear: { down: true, extension: 1 } },
			touchdown: { at: spot, speed: 0 },
			told: { landed: true }
		};
	}
	const next: FlightState = { position: to, orientation, speed };
	const met = down ? null : hullAt(rules, p)(craft, next, STEP_MS, ALPHA_SHAPE);
	const now = met?.contact ? { ...next, position: met.state.position } : next;
	return { craft: now, flight: { ...flight, phase: 'land', over, drift } };
}

/** Flying: the arcade model, its weight, the climb that fades, and the ground. */
function flies(
	run: Run & { readonly alphaFlight: AlphaFlight },
	intent: InputIntent,
	rules: RunRules
): Moved {
	const { craft, alphaFlight: flight } = run;
	let climbing = false;
	let fall = run.fall;
	let moved = rules.fly(craft, intent, STEP_MS);
	if (run.climbOut) ({ craft: moved, climbing } = climbOut(craft, moved, intent.boost, STEP_MS));
	if (rules.gravity)
		({ craft: moved, fall } = stepGravity(moved, fall, STEP_MS, {
			...rules.gravity,
			liftSpeed: T.liftSpeed,
			maxFall: Math.min(rules.gravity.maxFall, T.sinks)
		}));
	const { y } = craft.position;
	const rise = moved.position.y - y;
	const [fades, gone] = T.climb;
	if (rise > 0 && y > fades) {
		const keeps = clamp((gone - y) / (gone - fades), 0, 1);
		const lost = (rise * (1 - keeps)) / DT;
		moved = {
			...moved,
			position: { ...moved.position, y: y + rise * keeps },
			orientation: noseDown(moved, lost, STEP_MS, T.levels)
		};
	}
	const height = moved.position.y - floorUnder(rules, { ...moved.position, y: y + 1 });
	if (touchesDown(craft, moved, run.gear, height, BELLY, STEP_MS)) {
		const landed = landedCraft(moved, height);
		return {
			craft: landed,
			flight: { phase: 'wheels' },
			run: { wheels: landedWheels(intent.throttle), climbOut: false, fall: 0 },
			touchdown: { at: landed.position, speed: landed.speed },
			told: { landed: true }
		};
	}
	const met = hullAt(rules, craft.position)(craft, moved, STEP_MS, ALPHA_SHAPE);
	const soft =
		!!met.contact && met.contact.normal.y > 0.7 && onGear(craft, moved, run.gear, STEP_MS);
	return {
		craft: met.state,
		flight,
		run: { climbOut: climbing, fall },
		contact: soft ? null : met.contact
	};
}

/** What it drinks in a step of `phase` (s of its tank). */
function drinks(phase: AlphaFlight['phase'], intent: InputIntent): number {
	if (phase !== 'fly' && phase !== 'lift' && phase !== 'land') return 0;
	if (phase === 'fly' && intent.boost) return DT * T.burner;
	return DT * (phase === 'fly' ? 0.5 + intent.throttle : 1);
}

const pushes = (i: InputIntent): boolean =>
	Math.max(Math.abs(i.pitch), Math.abs(i.yaw), Math.abs(i.roll)) > T.takes || i.boost;

/** The step of a pilot in it, in place of the one on foot. Every press is read, and the one that changes form does nothing yet (#4363). */
function flown(run: Run, input: RunInput, rules: RunRules): RunStep {
	if (!inAlpha(run)) return { run, contact: null, hit: null };
	const read: InputIntent = { ...input.intent() };
	delete read.speedBonus;
	const used = input.exit?.() ?? false;
	const holding = input.exitHeld?.() ?? false;
	const tap = input.exitTap?.() ?? false;
	input.transform?.();
	input.hold?.();
	input.battloid?.();
	input.foot?.();
	input.drop?.();
	const clock = run.clock + STEP_MS;
	const { at } = rules.alphaHangar!;
	const jet = run.alphaHangar?.jet ?? jetOf(run.alphaHangar, at);
	if (!jet) return { run: { ...run, clock }, contact: null, hit: null };
	if (run.tapOwed && (tap || holding)) run = { ...run, tapOwed: false };
	if (!inAlpha(run)) return { run, contact: null, hit: null };
	if (used) {
		const out = gotOut(run, rules);
		if (out)
			return {
				run: { ...out, clock, craftBefore: out.craft },
				contact: null,
				hit: null,
				foot: { exited: true, boarded: false, footfall: false }
			};
	}
	// Dry, it flies at its slowest.
	const dry = jet.fuel <= 0;
	const intent = dry ? { ...read, throttle: Math.min(read.throttle, 0), boost: false } : read;
	const { alphaFlight: flight, craft } = run;
	const wants = holding && !pushes(read) && landable(run, rules);
	let phase = flight.phase;
	let moved: Moved;
	if (phase === 'stall') {
		const go = wantsGo(run.wheels ?? parkedWheels(), read);
		moved = { craft: { ...craft, speed: 0 }, flight: go ? { phase: 'out' } : flight };
	} else if (phase === 'out') {
		const r = rolls(craft, at.yaw, outside(at));
		const waits = { ...parkedWheels(), throttle: read.throttle };
		moved = r.there
			? { craft: r.craft, flight: { phase: 'wheels' }, run: { wheels: waits } }
			: { craft: r.craft, flight };
	} else if (phase === 'in') {
		const r = rolls(craft, at.yaw, stall(at));
		const waits = { ...parkedWheels(), throttle: read.throttle };
		moved = r.there
			? { craft: r.craft, flight: { phase: 'stall' }, run: { wheels: waits }, told: { home: true } }
			: { craft: r.craft, flight };
	} else if (phase === 'wheels')
		// Dry, its throttle still asks to go: the thruster has enough for that.
		moved = onGround(run, read, rules);
	else if (wants) {
		phase = 'land';
		moved = comesDown(run, rules);
	} else if (phase === 'land') {
		// Let go, it is the pilot's: with way on it flies, and hanging there it goes back up.
		const level = { ...craft, orientation: levelAt(headingOn(craft.orientation)) };
		moved =
			craft.speed >= T.liftSpeed
				? flies({ ...run, alphaFlight: { phase: 'fly' } }, intent, rules)
				: { craft: level, flight: { ...lifts(rules, craft, flight.drift?.y ?? 0), drift: NO_WAY } };
	} else if (phase === 'lift') moved = goesUp(run, intent, rules);
	else moved = flies(run, intent, rules);

	const { craft: now } = moved;
	const fuel = Math.max(0, jet.fuel - drinks(phase, intent));
	const at2 = now.position;
	const far = Math.hypot(at2.x, at2.z) > T.far;
	const outMs = far ? (flight.outMs ?? 0) + STEP_MS : undefined;
	const { outMs: _, ...rest } = moved.flight;
	void _;
	const height = at2.y - floorUnder(rules, at2);
	const actual = length(sub(at2, craft.position)) / DT;
	const grounded = ['stall', 'out', 'wheels', 'in'].includes(moved.flight.phase);
	const gear = grounded
		? { down: true, extension: 1 }
		: stepGear(
				run.gear ?? { down: true, extension: 1 },
				moved.flight.phase === 'lift' ? Infinity : now.speed,
				height,
				STEP_MS,
				defaultGearTuning,
				actual
			);
	const home = moved.flight.phase === 'stall';
	const { home: __, ...away } = jet;
	void __;
	let next: Run = withJet(
		{
			...run,
			gear,
			...moved.run,
			...missionOn(run, now, 1, rules),
			craftBefore: craft,
			craft: now,
			clock,
			roll: phase === 'fly' ? intent.roll : 0,
			yaw: phase === 'fly' ? intent.yaw : 0,
			boost: phase === 'fly' && intent.boost,
			alphaFlight: { ...rest, ...(outMs === undefined ? {} : { outMs }) }
		},
		{
			...away,
			position: at2,
			orientation: now.orientation,
			fuel,
			by: youOf(run),
			...(home ? { home: true as const } : {})
		}
	);
	const contact = moved.contact ?? null;
	const into = contact?.impactSpeed ?? 0;
	if (into > T.crash.from && clock - (flight.struckAt ?? -Infinity) > T.crash.gapMs) {
		next = { ...next, alphaFlight: { ...next.alphaFlight!, struckAt: clock } };
		next = struck(next, (into - T.crash.from) / T.crash.each, rules);
	}
	const told = {
		...moved.told,
		...(!dry && fuel <= 0 ? { dry: true as const } : {})
	};
	const geared = gear.down !== run.gear?.down ? { gear: gear.down ? 'down' : 'up' } : {};
	const landing = {
		...geared,
		...(moved.touchdown ? { touchdown: moved.touchdown } : {})
	} as NonNullable<RunStep['landing']>;
	const step: RunStep = {
		run: next,
		contact,
		hit: null,
		...(Object.keys(landing).length ? { landing } : {}),
		...(Object.keys(told).length ? { alphaFlight: { at: at2, ...told } } : {})
	};
	return rules.death && (outMs ?? 0) >= T.backMs && inAlpha(next) ? missing(step, rules) : step;
}

/** Too far out for too long: missing in action, by the one damage path, and the jet with them. */
function missing(step: RunStep, rules: RunRules): RunStep {
	const { alphaFlight } = step.run;
	// No jet takes this one for them.
	const out = without(stageDown(step.run), 'alphaFlight');
	const { run } = applyHit(out, { victim: { kind: 'pilot' }, damage: 1, through: true }, rules);
	return {
		...step,
		run: alphaFlight ? { ...run, alphaFlight } : run,
		death: { hull: false, mia: true }
	};
}

// ---- What hurts it ----

/** What it takes before it is lost: more with better shields (#4368). */
const hullOf = (run: Run): number => alphaPower(run.alphaHangar, 'shields');

/** The hangar with the jet in it again, one repair stage down. */
function stageDown(run: Run): Run {
	const h = run.alphaHangar!;
	const stage = ALPHA_HANGAR.stages.length - 1;
	const paid = Math.max(0, ALPHA_HANGAR.stages[stage]! - T.downPrice);
	return withJet(run, undefined, { ...h, stage, paid, stageAt: run.clock });
}

/** `run` with a blow of `damage` (in pilots) taken by the jet they are in. */
function struck(run: Run, damage: number, rules: RunRules): Run {
	const jet = run.alphaHangar?.jet;
	if (!inAlpha(run) || !jet || !(damage > 0) || run.death.mia) return run;
	const harm = jet.harm + damage;
	if (harm < hullOf(run) - 1e-6)
		return withJet({ ...run, alphaFlight: { ...run.alphaFlight, news: 'hurt' } }, { ...jet, harm });
	return bailedOut(run, rules);
}

/** Out of it, and down to clear ground near by; nothing touches them on the way. */
function bailedOut(run: Run, rules: RunRules): Run {
	const kit = rules.foot!;
	const { position: p, orientation } = run.craft;
	const out = stormOut(p.x, p.z);
	const k = out > STORM.from ? STORM.from / out : 1;
	const scouts = rules.scouts?.world;
	const near = { x: p.x * k, z: p.z * k };
	const spot = scouts ? openGroundOf(scouts.layout, scouts.world).free(near) : near;
	const floor = floorUnder(rules, { ...spot, y: 200 });
	const y = clamp(p.y - RIDE, floor + 0.05, floor + T.bail.high);
	const at = { x: spot.x, y, z: spot.z };
	const pilot = {
		...kit.code.createPilot(at, headingOn(orientation)),
		grounded: false,
		fallFrom: y
	};
	return {
		...stageDown(afoot(run)),
		foot: pilot,
		footBefore: pilot,
		alphaFlight: { phase: 'bail', news: 'lost', lostAt: p },
		pilotHurt: {
			...run.pilotHurt,
			damage: run.pilotHurt?.damage ?? 0,
			safeUntil: run.clock + T.bail.safeMs
		}
	};
}

/** What happened to it since the last step is told, and whoever bailed out of it comes down softly. */
function settled(step: RunStep): RunStep {
	const { run } = step;
	const { alphaFlight: flight, foot } = run;
	if (!flight) return step;
	const { news, lostAt, ...rest } = flight;
	let next = news ? { ...run, alphaFlight: rest as AlphaFlight } : run;
	if (flight.phase === 'bail' && foot) {
		if (foot.grounded) next = without(next, 'alphaFlight');
		else
			next = {
				...next,
				foot: { ...foot, vy: Math.max(foot.vy, -T.bail.sink), fallFrom: foot.position.y }
			};
	}
	if (next === run) return step;
	if (!news) return { ...step, run: next };
	const told = news === 'lost' ? { lost: true as const } : { hurt: true as const };
	const at = lostAt ?? run.craft.position;
	return { ...step, run: next, alphaFlight: { at, ...step.alphaFlight, ...told } };
}

/** In its stall it fills up and mends, for nothing, whoever is in it or nobody. */
function filled(run: Run): Run {
	const jet = run.alphaHangar?.jet;
	if (!jet?.home || run.others?.worldMoved) return run;
	if (jet.fuel >= T.tank && jet.harm <= 0) return run;
	const by = DT / T.fills;
	return withJet(run, {
		...jet,
		fuel: Math.min(T.tank, jet.fuel + T.tank * by),
		harm: Math.max(0, jet.harm - hullOf(run) * by)
	});
}

/** `run` as its pilot leaves the world (#2434): the jet stands where it stood, or, in the air, is back in its hangar. */
function left(run: Run): Run {
	const jet = run.alphaHangar?.jet;
	if (!inAlpha(run) || !jet) return run;
	return withJet(run, stands(run) ? empty(jet) : undefined);
}

// ---- Its guns ----

const SALVOS = ALPHA_PILE.missiles.map((salvo) => ({
	...MISSILE,
	salvo,
	rippleMs: T.salvo.rippleMs,
	weaveNear: T.salvo.weaveNear,
	meets: T.salvo.meets,
	dodges: T.salvo.dodges,
	lockMs: 1,
	lockConeDeg: 60,
	holdConeDeg: 90,
	lockRange: T.salvo.lockRange,
	reloadMs: T.salvo.reloadMs,
	fuse: T.salvo.fuse
})) as unknown as readonly MissileTuning[];
const HITS = { missileDamage: T.salvo.damage, blast: T.salvo.blast };
const cosine = (deg: number) => Math.cos((deg * Math.PI) / 180);

/** Whether its guns may fire: off the ground and the pilot's, with something in its tank. */
const armed = (run: Run): boolean =>
	inAlpha(run) &&
	(run.alphaFlight.phase === 'fly' || run.alphaFlight.phase === 'lift') &&
	(run.alphaHangar?.jet?.fuel ?? 0) > 0 &&
	!run.death.mia;

/** Its gun down its nose, and a salvo shared out over the Invid ahead of it: flying, with something in its tank. */
function fires(step: RunStep, input: RunInput, rules: RunRules): RunStep {
	const trigger = input.fire?.() ?? false;
	const press = input.missile?.() ?? false;
	input.shoot?.();
	const { run } = step;
	if (!inAlpha(run) || !run.gun || !run.missiles) return step;
	const ready = armed(run);
	const occluders = occludersOf(rules);
	const nose = noseOf(run.craft);
	const ahead = (run.scouts ?? []).filter(scoutOut).flatMap((s) => {
		const at = scoutBody(s).center;
		const off = sub(at, run.craft.position);
		const far = length(off);
		return far < 1 ? [] : [{ id: s.id, at, far, near: dot(off, nose) / far }];
	});
	// The gun: the nearest the nose of those it is all but on.
	let on: (typeof ahead)[number] | null = null;
	if (trigger && ready)
		for (const s of ahead)
			if (s.far < T.gun.range && s.near > cosine(T.gun.assistDeg) && s.near > (on?.near ?? 0))
				on = s;
	const line = ready ? fighterAim(run.craft) : null;
	const way = on && line ? sub(on.at, line.origin) : null;
	const aim = line && way ? { ...line, direction: scale(way, 1 / length(way)) } : line;
	const shot = stepGun(
		run.gun,
		trigger,
		ready,
		aim,
		{ occluders, target: on?.at ?? null, tag: on?.id ?? -1 },
		STEP_MS,
		GUN
	);
	let next: Run = { ...run, gun: shot.gun };
	shot.tags.forEach((id, k) => {
		if (id < 0) return;
		const { from, target } = shot.lines[k]!;
		next = applyHit(
			next,
			{
				victim: { kind: 'scout', id },
				damage: alphaPower(run.alphaHangar, 'guns'),
				shooter: from,
				...(target ? { at: target } : {})
			},
			rules
		).run;
	});
	// The salvo.
	const missiles = copyMissiles(run.missiles);
	const way2 = missileWay(run, rules);
	const marks =
		ready && (press || missiles.queued > 0)
			? ahead
					.filter((s) => s.far < T.salvo.lockRange && s.near > cosine(T.salvo.share))
					.filter((s) => {
						const dir = scale(sub(s.at, run.craft.position), 1 / s.far);
						return way2(run.craft.position, dir, s.far - 1, 'missile') === null;
					})
					.sort((a, b) => b.near - a.near)
			: [];
	const first = marks[0] && marks[0].near > cosine(T.salvo.cone) ? marks[0] : undefined;
	const empty = press && ready && missiles.reloadMs > 0;
	const incoming = enemyMissiles(run);
	const flew = stepMissiles(
		missiles,
		press,
		ready,
		run.craft,
		{
			occluders,
			way: (from, dir, max) => way2(from, dir, max, 'missile'),
			target: first?.at ?? null,
			targetId: first?.id ?? null,
			share: first ? marks.map((s) => s.id) : [],
			incoming,
			foes: (run.scouts ?? []).filter(scoutOut).map((s) => ({
				id: s.id,
				at: scoutBody(s).center
			}))
		},
		STEP_MS,
		SALVOS[run.alphaHangar?.levels?.missiles ?? 0]!
	);
	next = struckBy({ ...next, missiles }, flew.bursts, HITS, rules);
	const { shots } = shot;
	const flown: RunStep = {
		...step,
		run: next,
		...(shots.length
			? { gun: { shots, from: run.craft.position, muzzle: line!.origin, events: [] } }
			: {}),
		...(flew.launched || flew.salvo || flew.bursts.length || empty
			? {
					missiles: {
						launched: flew.launched,
						salvo: flew.salvo,
						load: 'salvo' as const,
						bursts: flew.bursts,
						events: [],
						...(empty ? { empty: true as const } : {})
					}
				}
			: {})
	};
	return intercepted(flown, incoming, flew.bursts);
}

// ---- What the rest of the run asks of it ----

/** What the Invid feel of it: its engines, from the moment they are lit, all over the map. */
const pulses = (run: Run): readonly Pulse[] =>
	inAlpha(run) && run.alphaFlight.phase !== 'stall' && !run.death.mia
		? [{ at: run.craft.position, reach: T.felt, runs: true }]
		: [];

/** What the Use does for whoever is in it. */
const offer = (run: Run, rules: RunRules): 'out' | 'landAlpha' | null =>
	stands(run) ? 'out' : landable(run, rules) ? 'landAlpha' : null;

/** Its tank as the Cyclone's is counted (./pickupStep), in ticks: how much there is, and how much there is room for. */
const TICK = T.cell / CELLS.cell;
function tankOf(run: Run): { readonly level: number; readonly max: number } | null {
	const jet = run.alphaHangar?.jet;
	return inAlpha(run) && jet ? { level: jet.fuel / TICK, max: T.tank / TICK } : null;
}
const withTank = (run: Run, level: number): Run =>
	withJet(run, { ...run.alphaHangar!.jet!, fuel: Math.min(T.tank, level * TICK) });

/** The jet with somebody else in it, or nobody: where it is to be drawn. */
const elsewhere = (h: AlphaHangar | undefined, you: PlayerId): AlphaJet | null =>
	h?.jet && h.jet.by !== you ? h.jet : null;

/** What `RunRules.alphaHangar` brings with it for the jet itself, for `stepRun` and the page. */
export const ALPHA_FLIGHT_CODE = {
	inAlpha,
	stand,
	aroundIt,
	boards,
	boarded,
	flown,
	armed,
	fires,
	struck,
	settled,
	filled,
	left,
	offer,
	pulses,
	tankOf,
	withTank,
	elsewhere,
	stormbound,
	/** Seconds left to turn back in; null where it is not too far out. */
	backIn: (run: Run): number | null =>
		inAlpha(run) && run.alphaFlight.outMs !== undefined
			? Math.max(0, (T.backMs - run.alphaFlight.outMs) / 1000)
			: null,
	/** What its hull has left and how much that can be, in halves of a pilot's worth, for whoever is in it. */
	hullOf: (run: Run): { readonly level: number; readonly max: number } | null =>
		inAlpha(run)
			? {
					level: Math.ceil((hullOf(run) - (run.alphaHangar?.jet?.harm ?? 0)) * 2),
					max: hullOf(run) * 2
				}
			: null,
	/** How full its tank is, 0 to 1, for whoever is in it. */
	fuelOf: (run: Run): number | null =>
		inAlpha(run) ? (run.alphaHangar?.jet?.fuel ?? T.tank) / T.tank : null
} as const;
