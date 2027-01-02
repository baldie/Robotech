// An Invid Scout ahead of a speeding Cyclone raises its claw early to strike as you arrive (#4574).
import { describe, expect, it } from 'vitest';
import { forwardSpeed, type Drive } from '../drive';
import { STEP_MS } from '../loop';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { placePilot } from '../onfoot/placePilot';
import { code, hands, use } from '../players/hands.checks';
import { aroundOf, createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { pilotInvincible, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { AIR_CODE } from './airHunt';
import { armoured, go } from './armourJump.checks';
import { SCOUT, scoutAt, stepScout, withEdge, type Scout } from './scout';
import { dataOf, townOf } from './scout.checks';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (more = ''): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${more}`), code, { sim });
const rules = rulesFor();
const begin = (r = rules): Run => startRun(r, { from: 'deck', speed: 0, stages: [] });
const EAST = Math.PI / 2;
const WEST = -Math.PI / 2;

const stick = (forward: number, right = 0, sprint = false): RunInput =>
	hands({ foot: () => ({ ...onFoot.STAND_STILL, forward, right, sprint, gas: forward > 0 }) });

const mountedCache = new WeakMap<RunRules, Run>();
function mounted(r: RunRules): Run {
	let cached = mountedCache.get(r);
	if (!cached) {
		const run = begin(r);
		const left = run.cars![0]!;
		cached = stepRun(placePilot(run, r, { x: left.x, y: 0, z: left.z - 0.9 }, 0), use, r).run;
		expect(cached.drive?.cls).toBe('cyclone');
		mountedCache.set(r, cached);
	}
	return cached;
}

/** Mounted on the Cyclone at `(x, z)` heading `heading` at `speed` m/s, with `scouts` placed in town. */
function ridingWith(
	x: number,
	z: number,
	heading: number,
	speed: number,
	scouts: readonly Scout[],
	r = rules
): Run {
	const on = mounted(r);
	const drive: Drive = {
		...on.drive!,
		x,
		y: 0,
		z,
		heading,
		vx: Math.sin(heading) * speed,
		vz: Math.cos(heading) * speed
	};
	return {
		...on,
		drive,
		foot: { ...on.foot!, position: { x, y: 0, z }, facing: heading, yaw: heading, pitch: 0 },
		tank: { level: 10, max: 10 },
		scouts
	};
}

/** A Scout stood at `(x, z)` facing `heading`, already alerted or unaware. */
function scoutOn(
	x: number,
	z: number,
	heading: number,
	id = 1,
	edge = 0,
	spottedAt?: { readonly x: number; readonly y: number; readonly z: number }
): Scout {
	const base = withEdge(scoutAt(world, { x, z }, heading, id), edge);
	return {
		...base,
		heading,
		before: { position: base.position, heading },
		...(spottedAt
			? {
					alert: {
						...base.alert,
						state: 'spotted' as const,
						sees: true,
						seeMs: 600,
						at: { ...spottedAt },
						unseenMs: 0
					}
				}
			: {})
	};
}

/** Hold `targetSpeed` (m/s) using real Cyclone throttle/boost controls, steering by `steer`. */
function cruiseInput(run: Run, targetSpeed: number, steer = 0): RunInput {
	const v = run.drive ? forwardSpeed(run.drive) : 0;
	const needGas = v < targetSpeed;
	return stick(needGas ? 1 : 0, steer, needGas && targetSpeed > 32);
}

interface PassResult {
	readonly clawed: boolean;
	readonly thrown: boolean;
	readonly sawRaise: boolean;
	readonly sawSwipe: boolean;
	readonly raiseTicks: number;
	readonly raiseDist: number;
	readonly end: Run;
}

/**
 * Ride east (`+x`, heading `+pi/2`) down the main street toward `x = 0`, holding `kmh` km/h.
 * Note: heading `+pi/2`, positive `steer` (right) turns toward `-z` and negative `steer` (left) turns toward `+z`.
 * Optional `evade` kicks in `reactMs` after any Scout raises its claw (`'swerve'` or `'brake'`).
 */
function ridePass(
	kmh: number,
	scouts: readonly Scout[],
	{
		startX = -105,
		startZ = 0,
		endX = 35,
		evade = null,
		steer = 1,
		swerveZ = 3.6,
		reactMs = 250,
		r = rules
	}: {
		readonly startX?: number;
		readonly startZ?: number;
		readonly endX?: number;
		readonly evade?: 'swerve' | 'brake' | null;
		readonly steer?: number;
		readonly swerveZ?: number;
		readonly reactMs?: number;
		readonly r?: RunRules;
	} = {}
): PassResult {
	const speed = kmh / 3.6;
	let run = ridingWith(startX, startZ, EAST, speed, scouts, r);
	let clawed = false;
	let thrown = false;
	let sawRaise = false;
	let sawSwipe = false;
	let sawRest = false;
	let raiseTicks = 0;
	let raiseDist = 0;
	let raisedAtMs: number | null = null;
	const maxTicks = 60 * 10;

	for (let t = 0; t < maxTicks; t++) {
		const activeRaise = run.scouts?.find((s) => s.claw?.phase === 'raise');
		if (activeRaise) {
			if (!sawRaise) {
				sawRaise = true;
				raisedAtMs = run.clock;
				const bike = run.drive ?? run.foot!.position;
				raiseDist = Math.hypot(activeRaise.position.x - bike.x, activeRaise.position.z - bike.z);
			}
			raiseTicks++;
		}
		if (run.scouts?.some((s) => s.claw?.phase === 'swipe')) sawSwipe = true;
		if (sawSwipe && run.scouts?.some((s) => s.claw?.phase === 'rest')) sawRest = true;

		let input = cruiseInput(run, speed, 0);
		if (evade && raisedAtMs !== null && run.clock - raisedAtMs >= reactMs) {
			if (evade === 'brake') input = stick(-1, 0, false);
			else {
				// Smooth lane-change swerve to `targetZ`, staying on the street clear of buildings (`|z| < 10`).
				const z = run.drive?.z ?? startZ;
				const targetZ = startZ - steer * swerveZ;
				const wantHeading = EAST + Math.max(-0.45, Math.min(0.45, (z - targetZ) * 0.14));
				const diff = wantHeading - (run.drive?.heading ?? EAST);
				const s = Math.max(-1, Math.min(1, diff * 6));
				input = cruiseInput(run, speed, s);
			}
		}

		const beforeHurt = run.pilotHurt?.damage ?? 0;
		const step = stepRun(run, input, r);
		run = step.run;
		if (
			((run.pilotHurt?.damage ?? 0) > beforeHurt || step.death?.pilot || step.death?.mia) &&
			!clawed
		) {
			clawed = true;
			thrown = !!step.drive?.thrown && !run.drive;
		}
		const x = run.drive?.x ?? run.foot!.position.x;
		if (clawed || run.death.mia || x >= endX) break;
		// When braking to dodge the committed swing, stop once the swing has completed and the bike is slowed.
		if (evade === 'brake' && sawRest && run.drive && forwardSpeed(run.drive) < 2) break;
	}
	return { clawed, thrown, sawRaise, sawSwipe, raiseTicks, raiseDist, end: run };
}

/**
 * East at a Scout `z` m beside the line, at `kmh`, then (with `weave`) the stick hard over to
 * `right` from `reactMs` after the claw goes up. Ends as the swing does.
 */
function fullLock(
	kmh: number,
	z: number,
	edge: number,
	id: number,
	weave: { readonly reactMs: number; readonly right: number; readonly floored: boolean } | null
): { clawed: boolean; swung: boolean; raiseMs: number } {
	const speed = kmh / 3.6;
	const x = kmh >= 150 ? -125 : -60;
	let run = ridingWith(x, 0, EAST, speed, [scoutOn(0, z, WEST, id, edge, { x, y: 0, z: 0 })]);
	let upAt: number | null = null;
	let raiseMs = 0;
	let swung = false;
	for (let t = 0; t < 60 * 10; t++) {
		const claw = run.scouts![0]!.claw;
		if (claw?.lead) {
			upAt ??= run.clock;
			raiseMs = claw.lead.raiseMs;
			swung ||= claw.phase === 'swipe';
		}
		if (claw?.phase === 'rest' || !run.drive) break;
		const weaves = weave && upAt !== null && run.clock - upAt >= weave.reactMs;
		const input = !weaves
			? cruiseInput(run, speed)
			: weave.floored
				? stick(1, weave.right, true)
				: cruiseInput(run, speed, weave.right);
		run = stepRun(run, input, rules).run;
		if (run.pilotHurt?.damage) return { clawed: true, swung: true, raiseMs };
	}
	return { clawed: false, swung, raiseMs };
}

describe('Scout early lead claw against a speeding Cyclone (#4574)', () => {
	it('claws a rider riding straight past at 50, 100 and 200 km/h most of the time, with longer warning at speed', () => {
		const raiseBySpeed: Record<number, number> = {};
		for (const kmh of [50, 100, 200]) {
			const trials = 12;
			let hits = 0;
			let totalRaiseMs = 0;
			let raisedCount = 0;
			const startX = kmh >= 150 ? -125 : -90;
			for (let k = 0; k < trials; k++) {
				// Standing 2.4 m to the left (+z) of the bike's line, clear of the Scout's solid body.
				const s = scoutOn(0, 2.4, WEST, k + 1, 0, { x: startX, y: 0, z: 0 });
				const res = ridePass(kmh, [s], { startX });
				if (res.clawed) {
					hits++;
					expect(res.thrown, `${kmh} km/h trial ${k}: thrown off Cyclone`).toBe(true);
					expect(res.end.pilotHurt?.damage).toBeCloseTo(SCOUT.claw.damage, 6);
					expect(res.end.foot?.tumble, `${kmh} km/h: tuck and roll`).toBeDefined();
					expect(pilotInvincible(res.end), `${kmh} km/h: 1.5 s safety`).toBe(true);
				}
				if (res.sawRaise) {
					raisedCount++;
					totalRaiseMs += res.raiseTicks * STEP_MS;
					expect(res.raiseDist, `${kmh} km/h: started early, before inReach`).toBeGreaterThan(
						SCOUT.claw.reach + 2
					);
				}
			}
			expect(raisedCount, `${kmh} km/h: Scout raises early`).toBe(trials);
			expect(
				hits,
				`${kmh} km/h: clawed most of the time (${hits}/${trials})`
			).toBeGreaterThanOrEqual(Math.ceil(trials * 0.65));
			raiseBySpeed[kmh] = totalRaiseMs / raisedCount;
		}
		// At speed the raised claw is up for longer than today's 450 ms, and longer at 200 than 50.
		expect(raiseBySpeed[50]!).toBeGreaterThan(SCOUT.claw.raiseMs + 60);
		expect(raiseBySpeed[100]!).toBeGreaterThan(raiseBySpeed[50]! + 40);
		expect(raiseBySpeed[200]!).toBeGreaterThan(raiseBySpeed[100]! + 40);
	});

	it('misses when the rider swerves cleanly after the claw goes up at 50, 100 and 200 km/h', () => {
		for (const kmh of [50, 100, 200]) {
			const startX = kmh >= 150 ? -125 : -90;
			// Scout on the +z (left) side of the road; rider swerves right (`steer: 1`, toward -z) after seeing the claw go up.
			const s = scoutOn(0, 2.4, WEST, 1, 0, { x: startX, y: 0, z: 0 });
			const res = ridePass(kmh, [s], { startX, evade: 'swerve', steer: 1, reactMs: 250 });
			expect(res.sawRaise, `${kmh} km/h: warning claw went up`).toBe(true);
			expect(res.raiseDist, `${kmh} km/h: raised early enough to swerve`).toBeGreaterThan(
				SCOUT.claw.reach + 2
			);
			expect(res.sawSwipe, `${kmh} km/h: Scout committed and swung`).toBe(true);
			expect(res.clawed, `${kmh} km/h: swerve avoided the claw`).toBe(false);
			expect(res.end.drive, `${kmh} km/h: still riding the Cyclone`).not.toBeNull();
		}
	});

	// The review's table (#4641): the plainest weave there is, the stick hard over, at the
	// reaction time of an ordinary rider, whichever way, wherever the Scout stands, however sharp it is.
	it.each([50, 80, 100, 200])(
		'misses a full-lock weave begun 250 to 350 ms after the claw goes up at %i km/h',
		(kmh) => {
			const caught: string[] = [];
			let swings = 0;
			for (const edge of [0, 6])
				for (const z of [0, 2.4])
					for (const id of [1, 2, 3]) {
						const straight = fullLock(kmh, z, edge, id, null);
						expect(straight.clawed, `edge ${edge}, ${z} m, id ${id}: straight on`).toBe(true);
						for (const reactMs of [250, 350])
							for (const right of [1, -1])
								for (const floored of [false, true]) {
									const res = fullLock(kmh, z, edge, id, { reactMs, right, floored });
									if (res.swung) swings++;
									if (res.clawed)
										caught.push(`edge ${edge} ${z} m ${reactMs} ms ${right} id ${id} ${floored}`);
								}
					}
			expect(swings, 'the Scout swung every time').toBe(2 * 2 * 3 * 2 * 2 * 2);
			expect(caught).toEqual([]);
		}
	);

	it('gives a sharp Scout better timing, never a shorter warning', () => {
		for (const kmh of [50, 100, 200])
			for (const edge of [0, 3, 6, 12])
				for (const id of [1, 2, 3, 4]) {
					const { raiseMs } = fullLock(kmh, 0, edge, id, null);
					expect(raiseMs, `${kmh} km/h edge ${edge} id ${id}`).toBeGreaterThanOrEqual(850);
				}
	});

	it('misses one who has jumped over it', () => {
		const swing = (jumps: boolean) => {
			let s = scoutOn(0, 0, WEST, 1, 6, { x: -60, y: 0, z: 0 });
			for (let t = 0, x = -60; t < 240; t++, x += 100 / 3.6 / 60) {
				const up = jumps && s.claw?.lead ? SCOUT.claw.high + 0.5 : 0;
				const step = stepScout(s, { position: { x, y: up, z: 0 }, afoot: true }, world, STEP_MS);
				s = step.scout;
				if (step.struck) return true;
			}
			return false;
		};
		expect(swing(false)).toBe(true);
		expect(swing(true)).toBe(false);
	});

	it('leaves the armour on its legs to the claw of today, running or jumping', () => {
		const leads = (start: Run, input: (run: Run) => RunInput) => {
			let run = { ...start, scouts: [scoutOn(0, 0, WEST, 1, 0, { x: -50, y: 0, z: 0 })] };
			let fastest = 0;
			for (let t = 0; t < 60 * 5; t++) {
				run = stepRun(run, input(run), rules).run as typeof run;
				const d = run.drive;
				if (!d || d.x > 0) break;
				fastest = Math.max(fastest, Math.hypot(d.vx, d.vz));
				if (run.scouts[0]?.claw?.lead) return { lead: true, fastest };
			}
			return { lead: false, fastest };
		};
		const suit = armoured(rules, -50, 0, EAST);
		for (const sprint of [false, true])
			for (const jump of [false, true]) {
				const ran = leads(suit, () => go({ forward: 1, sprint, jump }));
				expect(ran.fastest, 'fast enough to be led').toBeGreaterThan(SCOUT.claw.lead.minSpeed);
				expect(ran.lead, `sprint ${sprint}, jump ${jump}`).toBe(false);
			}
		// The same speed on its wheels is led.
		expect(leads(ridingWith(-50, 0, EAST, 16, []), (run) => cruiseInput(run, 16)).lead).toBe(true);
	});

	it('knows a teammate in armour from one on wheels while a jet is up', () => {
		const told = (mate: Run) => {
			const w = joinWorld(createWorld(begin(), SOLO), 'ben', mate);
			const around = aroundOf(w, rules).filter((a) => a.id === 'ben');
			expect(around).toHaveLength(1);
			const run = { ...begin(), others: { ...begin().others!, around } };
			const jet = { position: { x: 0, y: 60, z: 0 }, afoot: false, flying: true as const };
			return AIR_CODE.huntOf(run, jet)!.others[0]!.armoured;
		};
		expect(told(armoured(rules, -50, 0, EAST))).toBe(true);
		expect(told(ridingWith(-50, 0, EAST, 16, []))).toBeUndefined();
	});

	it('drops its stand to get clear of a house coming down', () => {
		const at = { x: -60, y: 0, z: 0 };
		const moved = (falling: boolean) => {
			let s = scoutOn(0, 0, WEST, 1, 0, at);
			let x = at.x;
			for (let t = 0; t < 240 && !s.claw?.lead; t++, x += 100 / 3.6 / 60)
				s = stepScout(s, { position: { ...at, x }, afoot: true }, world, STEP_MS).scout;
			expect(s.claw?.lead, 'claw up').toBeDefined();
			const from = s.position;
			const plan = { x0: from.x - 3, x1: from.x + 3, z0: from.z + 1, z1: from.z + 9 };
			const rumbles = falling ? [{ building: 0, plan, ms: 1e5 }] : [];
			for (let t = 0; t < 40; t++, x += 100 / 3.6 / 60) {
				const q = { position: { ...at, x }, afoot: true };
				s = stepScout(s, q, world, STEP_MS, undefined, [], [], undefined, [], [], rumbles).scout;
			}
			return Math.hypot(s.position.x - from.x, s.position.z - from.z);
		};
		expect(moved(false), 'planted for the swing').toBeLessThan(0.5);
		expect(moved(true), 'making off').toBeGreaterThan(1);
	});

	it('misses when the rider brakes hard after the claw goes up', () => {
		const s = scoutOn(0, 2.4, WEST, 1, 0, { x: -90, y: 0, z: 0 });
		const res = ridePass(100, [s], { startX: -90, evade: 'brake', reactMs: 250 });
		expect(res.sawRaise, 'warning claw went up').toBe(true);
		expect(res.raiseDist, 'raised early enough to brake').toBeGreaterThan(SCOUT.claw.reach + 2);
		expect(res.sawSwipe, 'Scout committed and swung at where you were heading').toBe(true);
		expect(res.clawed, 'braking avoided the claw').toBe(false);
		expect(res.end.drive, 'still on the Cyclone').not.toBeNull();
	});

	it('leaves chasing from behind, approaching from the side, and blind ambushes unchanged', () => {
		// Control: straight ahead at 100 km/h DOES raise early and claw.
		const ahead = ridePass(100, [scoutOn(0, 2.4, WEST, 1, 0, { x: -90, y: 0, z: 0 })], {
			startX: -90
		});
		expect(ahead.sawRaise).toBe(true);
		expect(ahead.clawed).toBe(true);

		// From behind: Scout behind the rider as they pull away east at 100 km/h -> never claws.
		const behind = ridePass(100, [scoutOn(-96, 2.4, EAST, 1, 0, { x: -90, y: 0, z: 0 })], {
			startX: -90,
			endX: -20
		});
		expect(behind.clawed).toBe(false);

		// Off to the side (passing well outside reach): does not raise a lead claw.
		const side = ridePass(100, [scoutOn(0, 6.5, WEST, 1, 0, { x: -35, y: 0, z: 0 })], {
			startX: -35
		});
		expect(side.sawRaise).toBe(false);
		expect(side.clawed).toBe(false);

		// Scout facing away with no awareness until the rider is already passing: never ambushes.
		const unseen = ridePass(100, [scoutOn(0, 2.4, EAST, 1)], { startX: -18 });
		expect(unseen.clawed).toBe(false);
	});

	it('improves lead timing accuracy with endless edge skill', () => {
		const trials = 16;
		let baseHits = 0;
		let sharpHits = 0;
		for (let k = 0; k < trials; k++) {
			const base = ridePass(200, [scoutOn(0, 2.4, WEST, k + 1, 0, { x: -125, y: 0, z: 0 })], {
				startX: -125
			});
			const sharp = ridePass(200, [scoutOn(0, 2.4, WEST, k + 1, 6, { x: -125, y: 0, z: 0 })], {
				startX: -125
			});
			if (base.clawed) baseHits++;
			if (sharp.clawed) sharpHits++;
		}
		expect(baseHits, `base edge=0 hits (${baseHits}/${trials})`).toBeGreaterThanOrEqual(
			Math.ceil(trials * 0.65)
		);
		expect(sharpHits, `sharp edge=6 hits (${sharpHits}/${trials})`).toBeGreaterThanOrEqual(
			Math.ceil(trials * 0.9)
		);
		expect(sharpHits).toBeGreaterThanOrEqual(baseHits);
	});

	it('never makes a wall: a pack across the street does not all swing for the same line and leaves a way through at 100 km/h', () => {
		const makePack = (startX: number) => [
			// Two Scouts straddling the center line (`z = -2.5` and `z = +2.5`), plus a third across the +z lane.
			scoutOn(0, -2.5, WEST, 1, 0, { x: startX, y: 0, z: 0 }),
			scoutOn(0, 2.5, WEST, 2, 0, { x: startX, y: 0, z: 0 }),
			scoutOn(0, 6.2, WEST, 3, 0, { x: startX, y: 0, z: 0 })
		];
		// Riding straight between the straddling Scouts: at most one raises a lead claw at a time, and you get clawed.
		let run = ridingWith(-90, 0, EAST, 100 / 3.6, makePack(-90));
		let maxRaisedAtOnce = 0;
		let straightClawed = false;
		for (let t = 0; t < 60 * 6; t++) {
			const raised = (run.scouts ?? []).filter((s) => s.claw?.phase === 'raise').length;
			maxRaisedAtOnce = Math.max(maxRaisedAtOnce, raised);
			const beforeHurt = run.pilotHurt?.damage ?? 0;
			const step = stepRun(run, cruiseInput(run, 100 / 3.6, 0), rules);
			run = step.run;
			if ((run.pilotHurt?.damage ?? 0) > beforeHurt || step.death?.pilot || step.death?.mia) {
				straightClawed = true;
				break;
			}
			if ((run.drive?.x ?? run.foot!.position.x) >= 30) break;
		}
		expect(straightClawed, 'riding straight through the pack gets you clawed').toBe(true);
		expect(maxRaisedAtOnce, 'side-by-side Scouts do not all swing for the same line').toBe(1);

		// Steering right (toward -z, around the outside of Scout 1 at z=-2.5) after the claw goes up clears the pack at 100 km/h.
		const weaved = ridePass(100, makePack(-90), {
			startX: -90,
			endX: 30,
			evade: 'swerve',
			steer: 1,
			swerveZ: 6.2,
			reactMs: 250
		});
		expect(weaved.sawRaise, 'pack raised a warning claw').toBe(true);
		expect(weaved.clawed, 'steering right cleared the pack without being clawed').toBe(false);
		expect(weaved.end.drive, 'still on the Cyclone past the pack').not.toBeNull();
		expect(weaved.end.drive!.x).toBeGreaterThanOrEqual(28);
	});

	it('respects the ?leadclaw=off sim kill switch and works for any target passed in (co-op)', () => {
		const offRules = rulesFor('&leadclaw=off');
		const withLead = ridePass(100, [scoutOn(0, 2.4, WEST, 1, 0, { x: -90, y: 0, z: 0 })], {
			startX: -90,
			r: rules
		});
		const withoutLead = ridePass(100, [scoutOn(0, 2.4, WEST, 1, 0, { x: -90, y: 0, z: 0 })], {
			startX: -90,
			r: offRules
		});
		expect(withLead.clawed, 'default claws a straight 100 km/h pass').toBe(true);
		expect(withoutLead.clawed, '?leadclaw=off brings back today’s claw').toBe(false);

		// Direct stepScout accepts any target position as an argument (not "the player").
		let direct = scoutOn(0, 2.4, WEST, 1, 6, { x: -60, y: 0, z: 0 });
		let directStruck = false;
		const speed = 100 / 3.6;
		for (let t = 0; t < 240; t++) {
			const q = {
				position: { x: -60 + (speed * (t * STEP_MS)) / 1000, y: 0, z: 0 },
				afoot: false
			};
			const step = stepScout(direct, q, world, STEP_MS);
			direct = step.scout;
			if (step.struck) {
				directStruck = true;
				break;
			}
		}
		expect(directStruck, 'direct stepScout lead-claws the passed target').toBe(true);

		// In a 2-player co-op world, the rider gets clawed off while a distant teammate stays unhurt.
		const ada = ridingWith(-90, 0, EAST, speed, [
			scoutOn(0, 2.4, WEST, 1, 6, { x: -90, y: 0, z: 0 })
		]);
		const ben = placePilot(begin(), rules, { x: 120, y: 0, z: 0 }, 0);
		let w = joinWorld(createWorld(ada, SOLO), 'ben', ben);
		let adaClawed = false;
		for (let t = 0; t < 60 * 6; t++) {
			const cur = seatOf(w, SOLO);
			const res = stepWorld(w, { [SOLO]: cruiseInput(cur, speed, 0), ben: hands() }, rules);
			w = res.world;
			const after = seatOf(w, SOLO);
			if (after.pilotHurt?.damage) {
				adaClawed = true;
				break;
			}
		}
		expect(adaClawed, 'co-op rider clawed off at speed').toBe(true);
		expect(seatOf(w, 'ben').pilotHurt, 'distant co-op teammate untouched').toBeUndefined();
	});
});
