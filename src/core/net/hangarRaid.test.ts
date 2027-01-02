// Invid raids on the Alpha Fighter's hangar (#4369): warning, breaching, stealing
// protoculture, dropping on stop, banking into the hive, jet stage-down limits,
// guarding (mine, decoy, player), once-per-wave cap, and shared-world sync.
import { describe, expect, it } from 'vitest';
import {
	besideJet,
	end,
	fly,
	flying,
	inAir,
	LEVEL,
	press,
	rolledOut,
	rulesOf,
	toward
} from '../earth/alphaFlight.checks';
import { ALPHA_HANGAR, type AlphaHangar } from '../earth/alphaHangar';
import { NO_ALPHA_LEVELS, pileCans } from '../earth/alphaPile';
import { CELLS } from '../earth/cells';
import { spotFrom } from '../earth/garage';
import {
	atHangarDoors,
	doorBefore,
	HANGAR_RAID,
	hangarDoorAt,
	hangarDoorState,
	hangarRaidAlert,
	thiefCanAt
} from '../earth/hangarRaid';
import { scoutAt, scoutUp, type Scout } from '../earth/scout';
import { STEP_MS } from '../loop';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, seatOf, SOLO, stepWorld } from '../players/world';
import { hands } from '../players/hands.checks';
import { applyHit, stepRun, type Run, type RunRules } from '../run';
import { jsonUnsafe, throughJson } from './json.checks';
import { viewOf } from './view';

const SEED = 5;
const rules: RunRules = rulesOf(SEED, '&alphahives=on&at=chase&wave=2');
const hangarAt = rules.alphaHangar!.at;
const hiveAt = rules.hive!.at;
const can = CELLS.cell;

const READY: AlphaHangar = {
	uncoveredAt: -60_000,
	stageAt: -60_000,
	stage: 3,
	paid: 0
};

/** Hive canisters currently lying inside the hive chamber. */
const hiveCans = (run: Run) =>
	(run.hand?.dropped ?? []).filter(
		({ item }) => item.kind === 'cell' && (item as { hive?: number }).hive !== undefined
	);

/** Loose non-hive canisters dropped on the ground (e.g. dropped by a stopped thief). */
const droppedCans = (run: Run) =>
	(run.hand?.dropped ?? []).filter(
		({ item }) =>
			item.kind === 'cell' &&
			(item as { hive?: number }).hive === undefined &&
			(item as { spot?: number }).spot === undefined &&
			!(item as { pod?: number }).pod
	);

/** Live raid thieves in `run`. */
const thievesOf = (run: Run) => (run.scouts ?? []).filter((s) => s.thief && scoutUp(s));

/** A run with the pilot far away (outside the hive), `hangar` state, and no distracting wave Scouts. */
function awayRun(hangar: AlphaHangar, r: RunRules = rules): Run {
	const base = besideJet(r, hangar);
	const far = { x: hiveAt.x + 110, y: 0, z: hiveAt.z };
	return {
		...placePilot(base, r, far, 0),
		scouts: []
	};
}

/** Advances `run` by `ms` with hands off, or until `stop(run)` holds. */
function runFor(
	run: Run,
	ms: number,
	stop: (r: Run) => boolean = () => false,
	r: RunRules = rules
) {
	const steps = fly(run, r, ms, undefined, stop);
	return { run: end(run, steps), steps };
}

describe('Invid raids on the Alpha Fighter’s hangar (#4369)', () => {
	it('never starts before the cloth is off, with too little stored, or while guarded', () => {
		// Covered hangar, even with 5 canisters and pilot far away: no raid.
		const covered = awayRun({ stage: 0, paid: 0, pile: 5 * can });
		expect(runFor(covered, HANGAR_RAID.unguardedMs + 3000).run.alphaHangar?.raid).toBeUndefined();

		// Uncovered, but fewer than minCans stored (spent protoculture is safe): no raid.
		const sparse = awayRun({ ...READY, pile: (HANGAR_RAID.minCans - 1) * can });
		expect(runFor(sparse, HANGAR_RAID.unguardedMs + 3000).run.alphaHangar?.raid).toBeUndefined();

		// Uncovered with 5 canisters, but pilot guarding inside the hangar: no raid.
		const guarded = besideJet(rules, { ...READY, pile: 5 * can });
		expect(runFor(guarded, HANGAR_RAID.unguardedMs + 3000).run.alphaHangar?.raid).toBeUndefined();
	});

	it('warns when five canisters are left unguarded far away, and the jet can get back in time while a bike from across town does not always', () => {
		const start = awayRun({ ...READY, pile: 5 * can });
		const { run: warned, steps } = runFor(
			start,
			HANGAR_RAID.unguardedMs + 2000,
			(r) => !!r.alphaHangar?.raid
		);
		const raid = warned.alphaHangar?.raid;
		expect(raid).toBeDefined();
		expect(raid!.phase).toBe('warn');
		expect(raid!.breachAt - raid!.startedAt).toBe(HANGAR_RAID.warnMs);
		expect(steps.some((s) => s.alphaHangar?.raidWarn)).toBe(true);
		// Radar marks the hangar with an urgent alert flag, and HUD alert counts down.
		expect(rules.alphaHangar!.code.hangarOnRadar(warned, rules)).toMatchObject({ alert: true });
		expect(hangarRaidAlert(warned.alphaHangar, warned.clock)).toMatchObject({
			phase: 'warn'
		});
		expect(thievesOf(warned)).toHaveLength(HANGAR_RAID.thieves);

		// Distance from hive to hangar: jet cruising over town beats the 30 s warning with time to spare.
		const dist = Math.hypot(hiveAt.x - hangarAt.x, hiveAt.z - hangarAt.z);
		expect(dist).toBeGreaterThan(350);
		const airborne = inAir(
			flying(rules, rolledOut(rules, besideJet(rules, READY))),
			{ x: hiveAt.x, y: 120, z: hiveAt.z },
			Math.atan2(hangarAt.x - hiveAt.x, hangarAt.z - hiveAt.z),
			95
		);
		const door = hangarDoorAt(hangarAt);
		const flightSteps = fly(
			{ ...airborne, alphaHangar: { ...airborne.alphaHangar!, pile: 5 * can }, scouts: [] },
			rules,
			HANGAR_RAID.warnMs,
			(r) => ({ stick: { ...toward(r, { x: door.x, y: 90, z: door.z }), throttle: 0.4 } }),
			(r) => Math.hypot(r.craft.position.x - door.x, r.craft.position.z - door.z) < 90
		);
		const jetTimeMs = flightSteps.length * STEP_MS;
		expect(jetTimeMs).toBeLessThan(HANGAR_RAID.warnMs * 0.6);
		// On a bike weaving out of the hive across ruined streets (~15 m/s effective pace), a 550 m+ route can exceed 30 s.
		expect(dist / 15).toBeGreaterThan(HANGAR_RAID.warnMs / 1000 - 10);
	}, 30_000);

	it('smashes the door after the warning, steals one canister per thief in plain sight, drops on stop, and enriches the hive by one when one gets home', () => {
		const start = awayRun({ ...READY, pile: 5 * can });
		const hiveBefore = hiveCans(start).length;
		expect(hiveBefore).toBe(15);

		// Wait until the raid triggers and breaches the doors.
		const { run: breached, steps: breachSteps } = runFor(
			start,
			HANGAR_RAID.unguardedMs + HANGAR_RAID.warnMs + 15_000,
			(r) => r.alphaHangar?.raid?.phase === 'breach'
		);
		expect(breached.alphaHangar?.raid?.phase).toBe('breach');
		expect(breached.alphaHangar?.doorSmashedAt).toBeDefined();
		expect(breachSteps.some((s) => s.alphaHangar?.breached)).toBe(true);
		expect(hangarDoorState(breached.alphaHangar, false, false)).toBe('smashed');

		// Wait until thieves enter and steal canisters (each takes 1 -> 5 - 3 = 2 left).
		const { run: stolen } = runFor(
			breached,
			25_000,
			(r) => (r.alphaHangar?.raid?.stolen ?? 0) >= HANGAR_RAID.thieves
		);
		expect(pileCans(stolen.alphaHangar)).toBe(5 - HANGAR_RAID.thieves);
		const fleeing = thievesOf(stolen).filter((s) => s.thief?.phase === 'flee' && s.thief.carries);
		expect(fleeing).toHaveLength(HANGAR_RAID.thieves);
		// Carried canister is positioned cleanly in front of each fleeing thief in plain sight.
		for (const f of fleeing) {
			const canPos = thiefCanAt(f, 0.5);
			expect(canPos).not.toBeNull();
			expect(canPos!.y).toBeGreaterThan(1.2);
		}

		// Stop thief #0 on the way -> it drops what it took on the ground, once.
		const victim = fleeing[0]!;
		const shot = applyHit(
			stolen,
			{ victim: { kind: 'scout', id: victim.id }, damage: 99, source: victim.position },
			rules
		).run;
		const afterDrop = runFor(shot, 200).run;
		expect(droppedCans(afterDrop)).toHaveLength(1);
		expect(afterDrop.scouts!.find((s) => s.id === victim.id)?.thief?.carries).toBeUndefined();
		// Stepping again does not drop a second canister.
		expect(droppedCans(runFor(afterDrop, 500).run)).toHaveLength(1);

		// Move thief #1 right to the hive entrance so it banks its canister (enriching even a full 15-can hive -> 16!).
		const runner = fleeing[1]!;
		const nearHive = {
			x: hiveAt.x + Math.sin(hiveAt.turn) * 32,
			y: 0,
			z: hiveAt.z + Math.cos(hiveAt.turn) * 32
		};
		const atHiveRun: Run = {
			...afterDrop,
			scouts: afterDrop.scouts!.map((s) =>
				s.id === runner.id
					? { ...s, position: nearHive, before: { position: nearHive, heading: s.heading } }
					: s
			)
		};
		const afterBank = runFor(atHiveRun, 1500, (r) => hiveCans(r).length > hiveBefore).run;
		expect(hiveCans(afterBank).length).toBe(hiveBefore + 1);
		expect(afterBank.scouts!.some((s) => s.id === runner.id)).toBe(false);

		// And taking that banked extra canister from the hive sets off the hive alarm so you can raid it back.
		const extra = hiveCans(afterBank).find((c) => (c.item as { hive?: number }).hive! >= 15)!;
		expect(extra).toBeDefined();
		const raidingBack = placePilot(
			{ ...afterBank, scouts: [], hive: { ...afterBank.hive!, alarm: null } },
			rules,
			{ x: extra.at.x, y: 0, z: extra.at.z },
			0
		);
		const gotBack = runFor(raidingBack, 600).run;
		expect(gotBack.cells!.belt).toBeGreaterThanOrEqual(can);
		expect(gotBack.hive!.alarm).toBeTruthy();
	}, 30_000);

	it('also enriches a partially-raided hive by one when a thief gets home', () => {
		const start = awayRun({ ...READY, pile: 5 * can });
		// Remove two canisters from the hive so it has 13 canisters.
		const partial: Run = {
			...start,
			hive: { ...start.hive!, taken: [0, 1] },
			hand: {
				...start.hand!,
				dropped: start.hand!.dropped.filter(
					(d) => !(d.item.kind === 'cell' && (d.item.hive === 0 || d.item.hive === 1))
				)
			}
		};
		expect(hiveCans(partial)).toHaveLength(13);
		const at = {
			x: hiveAt.x + Math.sin(hiveAt.turn) * 30,
			y: 0,
			z: hiveAt.z + Math.cos(hiveAt.turn) * 30
		};
		const thief: Scout = {
			...scoutAt(rules.scouts!.world, at, 0, 500),
			guest: true,
			thief: { phase: 'flee', carries: true }
		};
		const withThief: Run = {
			...partial,
			alphaHangar: {
				...partial.alphaHangar!,
				raid: { wave: 1, phase: 'breach', startedAt: 0, breachAt: 0, stolen: 1, banked: 0 }
			},
			scouts: [thief]
		};
		const after = runFor(withThief, 500).run;
		expect(hiveCans(after)).toHaveLength(14);
	});

	it('damages a parked jet only when nothing is left to steal, at most one stage per visit, and never destroys it or removes upgrades', () => {
		const upgrades = { ...NO_ALPHA_LEVELS, guns: 2, shields: 1 };
		const runVisit = (stage: number): Run => {
			// Breach with 0 canisters left on the bench (e.g. player spent them) and 3 thieves inside!
			const base = awayRun({
				...READY,
				stage,
				pile: 0,
				levels: upgrades,
				raid: {
					wave: 1,
					phase: 'breach',
					startedAt: 0,
					breachAt: 0,
					stolen: 0,
					banked: 0
				},
				doorSmashedAt: 0
			});
			const door = doorBefore(hangarAt, 1);
			const party = [0, 1, 2].map((k): Scout => ({
				...scoutAt(
					rules.scouts!.world,
					spotFrom(hangarAt, (k - 1) * 2.2, ALPHA_HANGAR.deep / 2 - 2),
					hangarAt.yaw + Math.PI,
					600 + k
				),
				guest: true,
				thief: { phase: 'breach' }
			}));
			expect(door).toBeDefined();
			return runFor({ ...base, scouts: party }, 12_000).run;
		};

		// Visit 1: stage 3 -> stage 2 (never 1 or 0 even with 3 thieves!), upgrades intact.
		const v1 = runVisit(3);
		expect(v1.alphaHangar!.stage).toBe(2);
		expect(v1.alphaHangar!.levels).toEqual(upgrades);
		expect(v1.alphaHangar!.uncoveredAt).toBeDefined();

		// Visit 2: stage 2 -> stage 1.
		const v2 = runVisit(2);
		expect(v2.alphaHangar!.stage).toBe(1);

		// Visit 3: stage 1 -> stage 0.
		const v3 = runVisit(1);
		expect(v3.alphaHangar!.stage).toBe(0);

		// Visit 4: stage 0 stays 0 — never destroyed, never negative, cloth never put back, upgrades safe!
		const v4 = runVisit(0);
		expect(v4.alphaHangar!.stage).toBe(0);
		expect(v4.alphaHangar!.uncoveredAt).toBeDefined();
		expect(v4.alphaHangar!.levels).toEqual(upgrades);
	}, 30_000);

	it('guarding works: a mine on the doorstep kills incoming thieves, a decoy down the street draws them off, and waiting inside makes them fight', () => {
		// 1. Mine on the doorstep stops the raid before breach.
		const start = awayRun({ ...READY, pile: 5 * can });
		const doorstep = doorBefore(hangarAt, 3.5);
		const mined: Run = {
			...start,
			mines: {
				held: false,
				next: 1,
				set: [{ id: 0, at: { x: doorstep.x, y: 0, z: doorstep.z }, yaw: 0, setAt: -5000 }]
			}
		};
		const { run: warnMined } = runFor(
			mined,
			HANGAR_RAID.unguardedMs + 2000,
			(r) => !!r.alphaHangar?.raid
		);
		expect(warnMined.alphaHangar?.raid?.phase).toBe('warn');
		const { run: afterMine, steps: mineSteps } = runFor(
			warnMined,
			20_000,
			(r) => !r.mines?.set.length
		);
		expect(mineSteps.some((s) => (s.mines?.blew?.length ?? 0) > 0)).toBe(true);
		expect(thievesOf(afterMine).length).toBeLessThan(HANGAR_RAID.thieves);

		// 2. Decoy down the street pulls an approaching thief off the hangar doorway.
		const decoySpot = doorBefore(hangarAt, 28, 12);
		const approachPos = doorBefore(hangarAt, 10, 0);
		const decoyThief: Scout = {
			...scoutAt(rules.scouts!.world, approachPos, hangarAt.yaw + Math.PI, 700),
			guest: true,
			thief: { phase: 'approach' }
		};
		const decoyedRun: Run = {
			...start,
			alphaHangar: {
				...start.alphaHangar!,
				raid: { wave: 1, phase: 'warn', startedAt: 0, breachAt: 30_000, stolen: 0, banked: 0 }
			},
			scouts: [decoyThief],
			cells: {
				...start.cells!,
				thrown: [
					{
						id: 1,
						at: { x: decoySpot.x, y: 0, z: decoySpot.z },
						before: { x: decoySpot.x, y: 0, z: decoySpot.z },
						yaw: 0,
						thrownAt: -1000,
						crackedAt: 0
					}
				]
			}
		};
		const afterDecoy = runFor(decoyedRun, 5000).run;
		const movedThief = afterDecoy.scouts!.find((s) => s.id === 700)!;
		const distStart = Math.hypot(approachPos.x - decoySpot.x, approachPos.z - decoySpot.z);
		const distEnd = Math.hypot(
			movedThief.position.x - decoySpot.x,
			movedThief.position.z - decoySpot.z
		);
		expect(distEnd).toBeLessThan(distStart - 8);

		// 3. Waiting inside the hangar: approaching thief spots the player and fights instead of walking past.
		const inside = placePilot(
			besideJet(rules, {
				...READY,
				pile: 5 * can,
				raid: { wave: 1, phase: 'breach', startedAt: 0, breachAt: 0, stolen: 0, banked: 0 },
				doorSmashedAt: 0
			}),
			rules,
			{ ...spotFrom(hangarAt, 0, ALPHA_HANGAR.deep / 2 - 4), y: 0 },
			hangarAt.yaw
		);
		const intruder: Scout = {
			...scoutAt(rules.scouts!.world, doorBefore(hangarAt, 4), hangarAt.yaw + Math.PI, 710),
			guest: true,
			thief: { phase: 'breach' }
		};
		const fought = runFor({ ...inside, scouts: [intruder] }, 2000).run;
		expect(fought.scouts!.find((s) => s.id === 710)?.alert.state).toBe('spotted');
	}, 30_000);

	it('never raids the hangar twice in one wave, and allows a fresh raid on the next wave', () => {
		const start = awayRun({ ...READY, pile: 5 * can });
		// First raid in wave 1.
		const { run: warned } = runFor(
			start,
			HANGAR_RAID.unguardedMs + 2000,
			(r) => !!r.alphaHangar?.raid
		);
		expect(warned.alphaHangar?.raid?.wave).toBe(warned.waves!.index);
		expect(warned.alphaHangar?.raidedWave).toBe(warned.waves!.index);

		// Defend it by killing every thief.
		let cleared = warned;
		for (const t of thievesOf(warned)) {
			cleared = applyHit(
				cleared,
				{ victim: { kind: 'scout', id: t.id }, damage: 99, source: t.position },
				rules
			).run;
		}
		const afterClear = runFor(cleared, 1000).run;
		expect(afterClear.alphaHangar?.raid).toBeUndefined();

		// Stay far away with 5 canisters for way longer than unguardedMs in the same wave: no second raid!
		const sameWave = runFor(afterClear, HANGAR_RAID.unguardedMs + 10_000).run;
		expect(sameWave.alphaHangar?.raid).toBeUndefined();

		// Move to the next wave -> now eligible for a raid again!
		const nextWave: Run = {
			...sameWave,
			waves: { ...sameWave.waves!, index: sameWave.waves!.index + 1, phase: 'fighting', phaseMs: 0 }
		};
		const second = runFor(
			nextWave,
			HANGAR_RAID.unguardedMs + 2000,
			(r) => !!r.alphaHangar?.raid
		).run;
		expect(second.alphaHangar?.raid?.wave).toBe(nextWave.waves!.index);
	}, 30_000);

	it('respects co-op guarding and syncs cleanly as plain JSON over the wire', () => {
		const farRun = awayRun({ ...READY, pile: 5 * can });
		const guardRun = besideJet(rules, { ...READY, pile: 5 * can });

		// Player 1 is far away, Player 2 is guarding the hangar -> NO raid!
		let guardedWorld = joinWorld(createWorld(farRun, SOLO), 'ben', guardRun);
		for (let k = 0; k < (HANGAR_RAID.unguardedMs + 2000) / STEP_MS; k++) {
			guardedWorld = stepWorld(guardedWorld, { [SOLO]: hands(), ben: hands() }, rules).world;
		}
		expect(seatOf(guardedWorld, SOLO).alphaHangar?.raid).toBeUndefined();

		// Both players far away -> raid starts once and both views match through JSON!
		let unguardedWorld = joinWorld(createWorld(farRun, SOLO), 'ben', farRun);
		for (let k = 0; k < (HANGAR_RAID.unguardedMs + 2000) / STEP_MS; k++) {
			unguardedWorld = stepWorld(unguardedWorld, { [SOLO]: hands(), ben: hands() }, rules).world;
			if (unguardedWorld.alphaHangar?.raid) break;
		}
		expect(unguardedWorld.alphaHangar?.raid?.phase).toBe('warn');
		expect(jsonUnsafe(unguardedWorld.alphaHangar)).toEqual([]);
		const viewA = throughJson(viewOf(unguardedWorld, SOLO, rules));
		const viewB = throughJson(viewOf(unguardedWorld, 'ben', rules));
		expect(viewA.alphaHangar).toEqual(viewB.alphaHangar);
		expect(viewA.scouts?.filter((s) => s.thief)).toHaveLength(HANGAR_RAID.thieves);
	}, 30_000);

	it('drops a stolen canister cleanly even if a non-lead stepRun kills the thief', () => {
		const start = awayRun({
			...READY,
			pile: 4 * can,
			raid: { wave: 1, phase: 'breach', startedAt: 0, breachAt: 0, stolen: 1, banked: 0 }
		});
		const spot = doorBefore(hangarAt, 15);
		const thief: Scout = {
			...scoutAt(rules.scouts!.world, spot, 0, 800),
			guest: true,
			health: { max: 6, left: 0 },
			thief: { phase: 'flee', carries: true }
		};
		const stepped = stepRun({ ...start, scouts: [thief] }, hands(), rules).run;
		expect(droppedCans(stepped)).toHaveLength(1);
		expect(stepped.scouts!.find((s) => s.id === 800)?.thief?.carries).toBeUndefined();
	});

	/** A raid past its warning, the door down. */
	const BROKEN_IN = {
		raid: { wave: 1, phase: 'breach', startedAt: 0, breachAt: 0, stolen: 0, banked: 0 },
		doorSmashedAt: 0
	} as const;
	/** One thief on its way in through the broken door. */
	const comingIn = (id: number): Scout => ({
		...scoutAt(rules.scouts!.world, doorBefore(hangarAt, 1), hangarAt.yaw + Math.PI, id),
		guest: true,
		thief: { phase: 'breach' }
	});

	it('a thief that spotted a player goes back to its stealing once they have backed off', () => {
		const inside = placePilot(
			besideJet(rules, { ...READY, pile: 5 * can, ...BROKEN_IN }),
			rules,
			{ ...spotFrom(hangarAt, 0, ALPHA_HANGAR.deep / 2 - 4), y: 0 },
			hangarAt.yaw
		);
		const spotted = runFor(
			{ ...inside, scouts: [comingIn(720)] },
			2000,
			(r) => r.scouts![0]!.alert.state === 'spotted'
		).run;
		expect(spotted.scouts![0]!.alert.state).toBe('spotted');

		const backedOff = placePilot(spotted, rules, { x: hiveAt.x + 110, y: 0, z: hiveAt.z }, 0);
		const after = runFor(backedOff, 15_000, (r) => !!r.alphaHangar?.raid?.stolen).run;
		expect(after.alphaHangar!.raid!.stolen).toBe(1);
		expect(pileCans(after.alphaHangar)).toBe(4);
		const thief = after.scouts!.find((s) => s.id === 720)!;
		expect(thief.thief).toEqual({ phase: 'flee', carries: true });
		expect(thief.alert.state).toBe('unaware');
	}, 30_000);

	it('never touches a parked jet with a pilot sat in it, who can still get out', () => {
		const empty = { ...READY, pile: 0, ...BROKEN_IN };
		const start = { ...awayRun(empty), scouts: [comingIn(730)] };
		const aboard = end(besideJet(rules, empty), fly(besideJet(rules, empty), rules, 50, press()));
		expect(aboard.foot).toBeNull();
		// Home again and sat in the stall, with the other player far away: nobody to fight.
		const sat: Run = { ...aboard, alphaFlight: { phase: 'stall' } };
		const jet = { ...aboard.alphaHangar!.jet!, by: 'ben', home: true as const };
		let world = joinWorld(
			createWorld({ ...start, alphaHangar: { ...empty, jet } }, SOLO),
			'ben',
			sat
		);
		for (let k = 0; k < 12_000 / STEP_MS; k++)
			world = stepWorld(
				world,
				{ [SOLO]: hands(), ben: hands({ intent: () => LEVEL }) },
				rules
			).world;
		expect(world.alphaHangar!.stage).toBe(3);
		expect(world.alphaHangar!.jet?.by).toBe('ben');
		// It found nothing to take, and left.
		expect(world.scouts!.find((s) => s.id === 730)?.thief?.phase).not.toBe('breach');

		const out = hands({ intent: () => LEVEL, exit: () => true });
		world = stepWorld(world, { [SOLO]: hands(), ben: out }, rules).world;
		expect(seatOf(world, 'ben').foot).not.toBeNull();
	}, 30_000);

	it('opens the shut doors for whoever is at them, warning or not, and keeps them shut otherwise', () => {
		const calm = { ...READY };
		const warned = { ...READY, raid: { ...BROKEN_IN.raid, phase: 'warn' as const } };
		const { x, z } = doorBefore(hangarAt, HANGAR_RAID.doorClear - 1);
		const at = { x, y: 0, z };
		const street = { ...doorBefore(hangarAt, 18), y: 0 };
		expect(hangarDoorState(warned, true, atHangarDoors(hangarAt, at))).toBe('open');
		expect(hangarDoorState(warned, true, atHangarDoors(hangarAt, street))).toBe('shut');
		expect(hangarDoorState(calm, true, atHangarDoors(hangarAt, street))).toBe('open');
		// Over the roof is not at the doors.
		expect(atHangarDoors(hangarAt, { ...at, y: 40 })).toBe(false);
	});
});
