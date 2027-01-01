/**
 * End-to-end multiplayer player animation sync (#3646):
 * - Wire & snapshot round-trip for crouch, air, boost, radar, and arms.reach
 * - Battloid crouch/kneel, hop (air), dash (boost), grapple (grip), building reach,
 *   and car carry/throw (#3006) through both relay and shared world, swapping roles
 * - Joining mid-animation (mid-walk, mid-crouch, mid-air, mid-grapple, mid-reach,
 *   mid-radar) and verifying transitions back to idle.
 */
import { describe, expect, it } from 'vitest';
import type { Lead } from '../../guide/lead';
import { defaultBattloidTuning, defaultGuardianTuning } from '../../guardian/mode';
import { defaultGrappleTuning, newGrip } from '../../guardian/grapple';
import { defaultReachTuning } from '../../guardian/reach';
import { STEP_MS } from '../../loop';
import * as onFootCode from '../../onfoot';
import { PILOT } from '../../onfoot/pilot';
import { SUIT_PRESS } from '../../onfoot/suitRadar';
import { createWorld, joinWorld, playerIdOf } from '../../players/world';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../run';
import { createRemoteGait } from '../../../render/mp/remoteGait';
import { createRemoteCraftGait } from '../../../render/mp/remoteCraftGait';
import { OPEN_AIR } from '../predict.checks';
import { viewOf } from '../view';
import { armReach, blendArms } from './arms';
import { createHarness } from './harness';
import { createPoseTrack } from './interp';
import { MP_VERSION, type Pose } from './messages';
import { createRoom } from './room';
import { HANDS, record } from './script.checks';
import { seatPose } from './seat';
import { othersIn } from './sharedPoses';
import { createSharedRoom } from './sharedRoom.checks';
import { decodeSnap, encodeSnap } from './snap';
import { isPose } from './wire';

const rules: RunRules = {
	...OPEN_AIR,
	guardian: {
		...OPEN_AIR.guardian!,
		tuning: {
			...defaultGuardianTuning,
			grapple: defaultGrappleTuning,
			reach: defaultReachTuning
		}
	},
	foot: {
		tuning: PILOT,
		world: { near: () => OPEN_AIR.guardian!.ground },
		code: onFootCode
	}
};

/** A Battloid stood on the open floor. */
const stoodBattloid = (() => {
	const hands = (hold: boolean): RunInput => ({
		launch: () => false,
		intent: () => HANDS,
		hold: () => hold
	});
	let run = createRun(rules, 'deck');
	for (let i = 0; i < 480; i++) run = stepRun(run, hands(i === 0), rules).run;
	return run;
})();

const baseCraft: Pose = {
	tick: 50,
	body: 'craft',
	form: 'battloid',
	progress: 1,
	stand: 1,
	park: 0,
	x: 0,
	y: 11.37,
	z: 0,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1
};

const basePilot: Pose = {
	tick: 50,
	body: 'pilot',
	form: 'fighter',
	progress: 0,
	stand: 0,
	park: 0,
	x: 0,
	y: 0,
	z: 0,
	qx: 0,
	qy: 0,
	qz: 0,
	qw: 1
};

describe('wire & snapshot roundtrip for new animation fields (#3646)', () => {
	it('accepts and round-trips crouch, air, boost, arms.reach, and pilot radar', () => {
		const variants: Pose[] = [
			{ ...baseCraft, crouch: 0.75 },
			{ ...baseCraft, air: true },
			{ ...baseCraft, form: 'fighter', progress: 0, stand: 0, boost: true },
			{ ...baseCraft, boost: true, air: true, crouch: 0.5 },
			{
				...baseCraft,
				arms: {
					idle: false,
					fired: 4,
					reach: { amount: 0.85, target: { x: 10, y: 12, z: 20 }, lean: 1.4 }
				}
			},
			{ ...basePilot, radar: true },
			{ ...basePilot, stance: 'crouch', held: 'kit', radar: true }
		];
		for (const pose of variants) {
			expect(isPose(pose), JSON.stringify(pose)).toBe(true);
			const snap = { tick: 50, players: [{ id: 1, pose }] };
			expect(decodeSnap(encodeSnap(snap)), JSON.stringify(pose)).toEqual(snap);
		}
	});

	it('refuses invalid crouch, air, boost, radar, and arms.reach values', () => {
		expect(
			isPose({
				...baseCraft,
				crouch: 0.5,
				air: true,
				boost: true,
				arms: {
					idle: false,
					fired: 0,
					reach: { amount: 0.5, target: { x: 1, y: 2, z: 3 }, lean: 0.5 }
				}
			})
		).toBe(true);
		expect(isPose({ ...baseCraft, crouch: 1.5 })).toBe(false);
		expect(isPose({ ...baseCraft, crouch: -0.1 })).toBe(false);
		expect(isPose({ ...baseCraft, air: false as unknown as true })).toBe(false);
		expect(isPose({ ...baseCraft, boost: false as unknown as true })).toBe(false);
		expect(isPose({ ...basePilot, radar: false as unknown as true })).toBe(false);
		expect(
			isPose({
				...baseCraft,
				arms: { idle: false, fired: 0, reach: { amount: 2, target: { x: 0, y: 0, z: 0 }, lean: 0 } }
			})
		).toBe(false);
		expect(
			isPose({
				...baseCraft,
				arms: {
					idle: false,
					fired: 0,
					reach: { amount: 0.5, target: { x: 0, y: 0, z: 0 }, lean: -1 }
				}
			})
		).toBe(false);
		// Cut off inside the reach.
		const badReach = encodeSnap({
			tick: 1,
			players: [
				{
					id: 1,
					pose: {
						...baseCraft,
						arms: {
							idle: false,
							fired: 0,
							reach: { amount: 0.5, target: { x: 1, y: 2, z: 3 }, lean: 0.5 }
						}
					}
				}
			]
		});
		expect(decodeSnap(badReach.slice(0, -1))).toBeNull();
	});

	const parked = {
		...{ form: 'fighter', progress: 0, stand: 0, park: 0 },
		...{ x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1 }
	} as const;
	const car = {
		...{ key: 7, seat: 'driver', pitch: 0, roll: 0, lift: 0 },
		...{ health: 7, dead: false, blown: false }
	} as const;
	const arms = { idle: true, fired: 0 };
	/** Every optional field of a pose, by the one body it belongs to. */
	const OWN = {
		craft: { boost: true, air: true, crouch: 0.5, smokes: true, arms },
		pilot: { radar: true, stance: 'crouch', held: 'kit', parked, car }
	} as const;

	it.each([
		...Object.entries(OWN.craft).map(([k, v]) => [k, 'craft', { [k]: v }] as const),
		...Object.entries(OWN.pilot).map(([k, v]) => [k, 'pilot', { [k]: v }] as const)
	])('the door takes %s on a %s only', (_, owner, field) => {
		const [own, other] = owner === 'craft' ? [baseCraft, basePilot] : [basePilot, baseCraft];
		expect(isPose({ ...own, ...field })).toBe(true);
		expect(isPose({ ...other, ...field })).toBe(false);
	});

	it('a snapshot refuses boost, air and crouch on a pilot, and radar on a craft', () => {
		const back = (pose: Pose) => decodeSnap(encodeSnap({ tick: 1, players: [{ id: 1, pose }] }));
		for (const field of [{ boost: true }, { air: true }, { crouch: 0.5 }] as const) {
			expect(back({ ...baseCraft, ...field }), JSON.stringify(field)).not.toBeNull();
			expect(back({ ...basePilot, ...field }), JSON.stringify(field)).toBeNull();
		}
		expect(back({ ...basePilot, radar: true })).not.toBeNull();
		expect(back({ ...baseCraft, radar: true })).toBeNull();
	});

	it('every pose the door takes, a snapshot brings back: any mix of fields on either body', () => {
		const fields = Object.entries({ ...OWN.craft, ...OWN.pilot });
		const lost: string[] = [];
		let taken = 0;
		for (const base of [baseCraft, basePilot])
			for (let mix = 0; mix < 1 << fields.length; mix++) {
				const some = Object.fromEntries(fields.filter((_, i) => mix & (1 << i)));
				const pose: unknown = { ...base, ...some };
				if (!isPose(pose)) continue;
				taken++;
				if (!decodeSnap(encodeSnap({ tick: 1, players: [{ id: 1, pose }] })))
					lost.push(`${base.body}: ${Object.keys(some).join(' ')}`);
			}
		expect(taken).toBeGreaterThanOrEqual(2 * 32);
		expect(lost.slice(0, 5)).toEqual([]);
	});

	it.each([
		['boost on a pilot', { ...basePilot, boost: true }],
		['air on a pilot', { ...basePilot, air: true }],
		['crouch on a pilot', { ...basePilot, crouch: 0.5 }],
		['radar on a craft', { ...baseCraft, radar: true }],
		['arms on a pilot with a parked craft', { ...basePilot, arms, parked }]
	] as const)('one page sending %s spoils no snapshot of the relay room', (_, bad) => {
		const room = createRoom();
		for (const [conn, name] of ['Rick', 'Max'].entries())
			room.receive(conn + 1, { kind: 'hello', v: MP_VERSION, name });
		room.receive(1, { kind: 'input', records: [], pose: bad });
		room.receive(2, { kind: 'input', records: [], pose: baseCraft });
		const snaps = Array.from({ length: 12 }, () => room.tick().out)
			.flat()
			.flatMap(({ message: m }) => (m.kind === 'snap' ? [decodeSnap(m.data)] : []));
		expect(snaps.length).toBeGreaterThan(0);
		for (const snap of snaps) expect(snap?.players.map((p) => p.id)).toEqual([2]);
	});

	it('blends crouch and arms.reach smoothly between snapshots', () => {
		const track = createPoseTrack();
		track.push({
			...baseCraft,
			tick: 10,
			crouch: 0,
			arms: {
				idle: false,
				fired: 0,
				reach: { amount: 0.2, target: { x: 0, y: 10, z: 10 }, lean: 0.4 }
			}
		});
		track.push({
			...baseCraft,
			tick: 16,
			crouch: 1,
			arms: {
				idle: false,
				fired: 0,
				reach: { amount: 1, target: { x: 0, y: 10, z: 14 }, lean: 2 }
			}
		});
		// Sample halfway at tick 13 (delay is 6 ticks -> tick 16 - 6 = 10, advance 3 ticks = 50 ms).
		track.sample(0);
		const mid = track.sample(50)!;
		expect(mid.crouch).toBeCloseTo(0.5, 1);
		const r = armReach(mid)!;
		expect(r).not.toBeNull();
		expect(r.amount).toBeCloseTo(0.6, 1);
		expect(r.target.z).toBeCloseTo(12, 1);
		expect(r.lean).toBeCloseTo(1.2, 1);

		// blendArms smoothly eases out when reach ends.
		const fading = blendArms(
			{ idle: false, fired: 0, reach: { amount: 1, target: { x: 0, y: 10, z: 14 }, lean: 2 } },
			{ idle: false, fired: 0 },
			0.5,
			25
		);
		expect(fading?.reach?.amount).toBeCloseTo(0.5, 1);
	});
});

describe('shared world & relay: Battloid animations and role swapping (#3646)', () => {
	it.each([0, 1] as const)(
		'shared world (actor seat %i): crouch, hop (air), dash (boost), walk and stop reach the observer',
		(actor) => {
			const observer = 1 - actor;
			let seated = 0;
			const h = createSharedRoom({
				rules,
				pipe: { delay: 40, jitter: 10 },
				world: {
					start: () => {
						const craft = {
							...stoodBattloid.craft,
							position: { ...stoodBattloid.craft.position, x: seated++ * 40 }
						};
						return { ...stoodBattloid, craft, craftBefore: craft };
					}
				},
				alive: false,
				script: (i, tick) => {
					if (i !== actor) return record(tick);
					// Walk (10..60), stop (61..90), crouch (91..140), stand (141..170), hop (171..230), dash (231..270), stop (271..330)
					if (tick >= 10 && tick <= 60) return record(tick, { intent: { ...HANDS, pitch: -1 } });
					if (tick >= 91 && tick <= 140)
						return record(tick, { intent: { ...HANDS, crouch: true } });
					if (tick === 171) return record(tick, { intent: { ...HANDS, hop: true } });
					if (tick >= 231 && tick <= 270)
						return record(tick, { intent: { ...HANDS, pitch: -1, boost: true } });
					return record(tick);
				}
			});
			const craftGait = createRemoteCraftGait();
			let sawWalkSwing = 0;
			let sawCrouch = 0;
			let sawAir = false;
			let sawBoost = false;
			let lastSwing = 1;
			let lastCrouch = 1;
			for (let t = 1; t <= 500; t++) {
				h.run(1);
				const pose = h.pages[observer]!.mp.remotes(t * STEP_MS)[0]?.pose;
				if (!pose) continue;
				const g = craftGait.step(pose);
				if (pose.tick >= 20 && pose.tick <= 65)
					sawWalkSwing = Math.max(sawWalkSwing, Math.abs(g.right));
				if (pose.crouch && pose.crouch > sawCrouch) sawCrouch = pose.crouch;
				if (pose.air) sawAir = true;
				if (pose.boost) sawBoost = true;
				if (t >= 480) {
					lastSwing = Math.abs(g.right);
					lastCrouch = pose.crouch ?? 0;
				}
			}
			expect(sawWalkSwing).toBeGreaterThan(defaultBattloidTuning.swing * 0.7);
			expect(sawCrouch).toBeGreaterThan(0.8);
			expect(sawAir).toBe(true);
			expect(sawBoost).toBe(true);
			// Returned cleanly to idle.
			expect(lastSwing).toBeLessThan(0.02);
			expect(lastCrouch).toBe(0);
		}
	);

	it('grapple (grip) and building reach (with low kneel + lean) cross both relay seatPose and shared world viewOf/othersIn', () => {
		const foe = {
			id: 42,
			position: { x: 0, y: 11.37, z: 12 },
			before: { x: 0, y: 11.37, z: 12 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			beforeOrientation: { x: 0, y: 0, z: 0, w: 1 },
			distance: 0,
			health: { current: 10, max: 10, hitAt: null },
			speed: 0,
			role: 'tactical',
			grappled: { phase: 'held' }
		} as unknown as Lead;
		const grip = { ...newGrip(42, 5, 12, defaultGrappleTuning), ms: 250 };
		const grappling: Run = {
			...stoodBattloid,
			lead: foe,
			mode: { ...stoodBattloid.mode!, grip }
		};
		// Relay path: seatPose -> snap -> armReach
		const relayGrip = decodeSnap(
			encodeSnap({ tick: 10, players: [{ id: 1, pose: seatPose(grappling, 10) }] })
		)!.players[0]!.pose;
		const rGrip = armReach(relayGrip);
		expect(rGrip).not.toBeNull();
		expect(rGrip!.amount).toBeCloseTo(1, 3);
		expect(rGrip!.target).toEqual({ x: 0, y: 11.37, z: 12 });
		expect(rGrip!.lean).toBe(0);

		// Shared world path: viewOf -> othersIn -> armReach
		const p1 = playerIdOf('t1');
		const p2 = playerIdOf('t2');
		let world = createWorld(grappling, p1);
		world = joinWorld(world, p2, stoodBattloid);
		const seenGrip = othersIn(viewOf(world, p2, rules), [{ id: 1, player: p1 }], 10, rules)[0]!
			.pose;
		expect(armReach(seenGrip)?.target).toEqual({ x: 0, y: 11.37, z: 12 });
		expect(armReach(seenGrip)?.amount).toBeCloseTo(1, 3);

		// Building reach (low doorway): reaches hand out, leans forward, and kneels (crouch = 1).
		const spot = stoodBattloid.craft.position;
		const hand = { x: spot.x, y: 3, z: spot.z + 8 };
		const reachRun: Run = {
			...stoodBattloid,
			mode: {
				...stoodBattloid.mode!,
				crouch: 1,
				reach: {
					target: {
						id: 'b0.0',
						kind: 'protoculture',
						through: 'door',
						hand,
						building: 0
					},
					ms: defaultReachTuning.extendMs,
					got: false,
					low: true,
					soles: 0
				}
			}
		};
		const relayReach = seatPose(reachRun, 20);
		expect(relayReach.crouch).toBe(1);
		expect(armReach(relayReach)?.amount).toBeCloseTo(1, 3);
		expect(armReach(relayReach)?.target.z).toBeCloseTo(hand.z, 2);
		expect(armReach(relayReach)?.lean).toBeGreaterThan(0);

		let reachWorld = createWorld(reachRun, p1);
		reachWorld = joinWorld(reachWorld, p2, stoodBattloid);
		const seenReach = othersIn(
			viewOf(reachWorld, p2, rules),
			[{ id: 1, player: p1 }],
			20,
			rules
		)[0]!.pose;
		expect(seenReach.crouch).toBe(1);
		expect(armReach(seenReach)?.lean).toBeGreaterThan(0);
	});
});

describe('joining mid-animation & on-foot pilot animation fixes (#3646)', () => {
	it('pilot joining mid-crouch, mid-air, or mid-radar press shows the pose immediately and returns to idle', () => {
		// Join mid-crouch: first frame immediately crouched, then stands up cleanly.
		const crouchGait = createRemoteGait();
		const firstCrouch = crouchGait.step({ ...basePilot, tick: 100, stance: 'crouch' });
		expect(firstCrouch.crouch).toBe(1);
		let stood = firstCrouch;
		for (let t = 101; t <= 140; t++) stood = crouchGait.step({ ...basePilot, tick: t });
		expect(stood.crouch).toBeLessThan(0.01);

		// Join mid-air: first frame immediately aloft, then lands cleanly.
		const airGait = createRemoteGait();
		const firstAir = airGait.step({ ...basePilot, tick: 100, y: 1.5, stance: 'air' });
		expect(firstAir.air).toBe(1);
		let landed = firstAir;
		for (let t = 101; t <= 140; t++) landed = airGait.step({ ...basePilot, tick: t, y: 0 });
		expect(landed.air).toBeLessThan(0.01);

		// Join mid-radar press: first frame immediately has press = 1, then eases back to 0 on release.
		const radarGait = createRemoteGait();
		const firstRadar = radarGait.step({ ...basePilot, tick: 100, radar: true });
		expect(firstRadar.press).toBe(1);
		let lowered = firstRadar;
		for (let t = 101; t <= 140; t++) lowered = radarGait.step({ ...basePilot, tick: t });
		expect(lowered.press ?? 0).toBeLessThan(0.01);

		// Starting radar from idle eases up over SUIT_PRESS.reachMs and eases back down on release.
		const liveGait = createRemoteGait();
		liveGait.step({ ...basePilot, tick: 0 });
		let raised = liveGait.step({ ...basePilot, tick: 1, radar: true });
		for (let t = 2; t <= Math.ceil(SUIT_PRESS.reachMs / STEP_MS) + 5; t++)
			raised = liveGait.step({ ...basePilot, tick: t, radar: true });
		expect(raised.press).toBeGreaterThan(0.95);
	});

	it('suit radar press crosses both relay seatPose and shared world viewOf/othersIn', () => {
		const foot = {
			...onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0),
			radar: { on: true, held: true, presses: 1, sinceMs: SUIT_PRESS.holdMs }
		};
		const onFootRun: Run = { ...stoodBattloid, foot, footBefore: foot };
		const relayPose = seatPose(onFootRun, 15);
		expect(relayPose.radar).toBe(true);

		const p1 = playerIdOf('p1');
		const p2 = playerIdOf('p2');
		let world = createWorld(onFootRun, p1);
		world = joinWorld(world, p2, stoodBattloid);
		const sharedPose = othersIn(viewOf(world, p2, rules), [{ id: 1, player: p1 }], 15, rules)[0]!
			.pose;
		expect(sharedPose.radar).toBe(true);
	});

	it('a pilot looking round and braking crosses both relay seatPose and shared world viewOf/othersIn (#4080)', () => {
		const foot = { ...onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0), yaw: 0.8, brake: 50 };
		const run: Run = { ...stoodBattloid, foot, footBefore: foot };
		const p1 = playerIdOf('p1');
		const p2 = playerIdOf('p2');
		const world = joinWorld(createWorld(run, p1), p2, stoodBattloid);
		const shared = othersIn(viewOf(world, p2, rules), [{ id: 1, player: p1 }], 15, rules)[0]!.pose;
		for (const pose of [seatPose(run, 15), shared]) {
			expect(pose.stance).toBe('brake');
			expect(pose.look).toBeCloseTo(0.8, 9);
			expect(isPose(pose)).toBe(true);
		}
	});

	it('what a pilot reacts to crosses both relay seatPose and shared world viewOf/othersIn (#4082)', () => {
		const pilot = onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0);
		const seen = (reaction: typeof pilot.reaction) => {
			const foot = { ...pilot, ...(reaction ? { reaction } : {}) };
			const run: Run = { ...stoodBattloid, foot, footBefore: foot };
			const p1 = playerIdOf('p1');
			const p2 = playerIdOf('p2');
			const world = joinWorld(createWorld(run, p1), p2, stoodBattloid);
			const roster = [{ id: 1, player: p1 }];
			return [seatPose(run, 15), othersIn(viewOf(world, p2, rules), roster, 15, rules)[0]!.pose];
		};
		for (const pose of seen({ how: 'claw', ms: 50, shove: 1.2345 })) {
			expect([pose.reacts, pose.shove]).toEqual(['claw', 1.23]);
			expect(isPose(pose)).toBe(true);
		}
		for (const pose of seen({ how: 'land', ms: 50, brief: true })) {
			expect(pose.reacts).toBe('land');
			expect(pose).not.toHaveProperty('shove');
		}
		for (const pose of seen(undefined)) expect(pose).not.toHaveProperty('reacts');
	});

	it('what a pilot’s hands are at crosses both relay seatPose and shared world viewOf/othersIn (#4083)', () => {
		const pilot = onFootCode.createPilot({ x: 0, y: 0, z: 0 }, 0);
		for (const job of [{ how: 'beacon' as const, ms: 50, at: pilot.position }, undefined]) {
			const foot = { ...pilot, ...(job ? { job } : {}) };
			const run: Run = { ...stoodBattloid, foot, footBefore: foot };
			const [p1, p2] = [playerIdOf('p1'), playerIdOf('p2')];
			const world = joinWorld(createWorld(run, p1), p2, stoodBattloid);
			const roster = [{ id: 1, player: p1 }];
			const other = othersIn(viewOf(world, p2, rules), roster, 15, rules)[0]!.pose;
			for (const pose of [seatPose(run, 15), other]) {
				expect(pose.job).toBe(job?.how);
				expect(isPose(pose)).toBe(true);
			}
		}
	});

	it('observer joining mid-walk in relay sees Battloid stepping right away and settling to idle on stop', () => {
		const speed = defaultBattloidTuning.walkSpeed;
		const h = createHarness({
			players: 2,
			clock: 'host',
			script: (i, tick) => {
				if (i === 1) return { record: record(tick), pose: { ...baseCraft, tick, x: 30 } };
				// Player 0 is already walking from tick 0..120, then stops 121..200.
				const z = (speed * Math.min(tick, 120)) / 60;
				return { record: record(tick), pose: { ...baseCraft, tick, z } };
			}
		});
		// Advance 60 ticks before observer starts rendering (simulating mid-walk join).
		h.run(1000);
		const lateTrack = createPoseTrack();
		const lateGait = createRemoteCraftGait();
		let sawSwing = 0;
		let finalSwing = 1;
		for (let t = 61; t <= 220; t++) {
			h.run(STEP_MS);
			const latest = h.clients[1]!.latest(1);
			if (latest) lateTrack.push(latest);
			const sampled = lateTrack.sample(t * STEP_MS);
			if (!sampled) continue;
			const out = lateGait.step(sampled);
			if (t <= 125) sawSwing = Math.max(sawSwing, Math.abs(out.right));
			if (t >= 210) finalSwing = Math.abs(out.right);
		}
		expect(sawSwing).toBeGreaterThan(defaultBattloidTuning.swing * 0.7);
		expect(finalSwing).toBeLessThan(0.02);
	});
});
