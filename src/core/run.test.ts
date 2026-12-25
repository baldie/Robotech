import { describe, expect, it } from 'vitest';
import { foeVictim } from './body/foes';
import { FOE_SHIELDS } from './combat/foeShield';
import { MIEN, createMien } from './foes/mien';
import policy from './guide/regultPolicy.json';
import { cityWorld } from './world/city';
import { createGraze, defaultGrazeTuning, type Contact, type Graze } from './collision/graze';
import {
	createShield,
	defaultShieldTuning,
	shieldFraction,
	strikeShield,
	type ShieldTuning
} from './collision/shield';
import { BOOST_THRUST, thrustTarget } from './exhaust/plume';
import { createArcadeModel } from './flight/arcade';
import { defaultTuning, type FlightModel } from './flight/model';
import type { InputIntent } from './input/intent';
import { defaultIntroTuning } from './intro/launch';
import { add, dot, length, scale, sub, type Vec3 } from './math';
import { RAM } from './collision/ram';
import { defaultAutopilotTuning } from './mission/autopilot';
import { NEW_SDF1_LAYOUT } from './mission/breach';
import { DOORS_HOLD_MS, DOORS_MS } from './mission/doors';
import { buildPath, pointAt, tangentAt } from './mission/path';
import {
	createMission,
	defaultMissionTuning,
	intruderRoute,
	lookRotation,
	stepMission,
	type MissionState
} from './mission/sequencer';
import { defaultIntruderAi } from './mission/tactics';
import { STEP_MS } from './loop';
import { DAMAGE, INCOMING } from './combat/damage';
import { sdf1Proxies, sdf1SealedProxies } from './collision/sdf1';
import { defaultGearTuning, STOWED_BY } from './gear/gear';
import { gearCues } from './audio/gear';
import { gearActuated } from './audio/film';
import { box, type Box } from './collision/proxy';
import { carAt, LIFTS, type Lift } from './city/lifts';
import * as onFootCode from './onfoot';
import { PILOT } from './onfoot';
import { defaultBattloidTuning, defaultGuardianTuning, stepGuardian } from './guardian/guardian';
import { defaultCoverTuning } from './guardian/cover';
import { SPAWN_POSITION, pickSpawn, shipLength } from './sdf1';
import { ARRIVAL } from './arrival/arrival';
import { ceilingBreach } from './arrival/ceiling';
import { cityLayout, CITY } from './city/layout';
import { defaultGravity } from './flight/gravity';
import { ARRIVAL_STALL_MS, endingVisual } from './mission/sequencer';
import { LEAD } from './guide/lead';
import { roamRules, roamWorld } from './guide/roam';
import { ALERT, createAlert } from './guide/alert';
import { boulevardZ, leadRoute } from './guide/route';
import { rotateVector } from './math';
import {
	airborne,
	applyHit,
	arrivalDue,
	canReplay,
	catapultFired,
	controlHandedOver,
	engineLit,
	createRun,
	firstContact,
	leadInOver,
	missileReady,
	doorsShut,
	msSinceEnd,
	quarryOf,
	runInCover,
	runThrust,
	stepRun,
	suspendRun,
	type Run,
	type RunInput,
	type RunRules
} from './run';
import { SLIPSTREAM } from './mission/slipstream';
import { createMissiles } from './missile/missile';
import { createDeath, DEATH, deadlyRoam } from './death/death';
import { ALARM } from './death/alarm';
import { riseOf, SPARE } from './spare/spare';
import { TAKEOFF, wheelHeight } from './spare/takeoff';
import { bayCandidates } from './spare/bays';
import { startRoam } from './guide/roam';
import { baseMeters, METERS } from './meters/meters';

const { breach: SDF1_BREACH, wayIn: SDF1_WAY_IN } = NEW_SDF1_LAYOUT;

const passThrough: Graze = (_, after) => ({ state: after, contact: null });

function rules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning },
		intro: { ...defaultIntroTuning },
		...over
	};
}

const held: InputIntent = { pitch: 0, yaw: -0.25, roll: 0.5, throttle: 0.5, boost: true };

/** A player who records which of their devices the run read. */
function player(pressLaunch = false) {
	const reads: string[] = [];
	const input: RunInput = {
		launch() {
			reads.push('launch');
			return pressLaunch;
		},
		intent() {
			reads.push('intent');
			return held;
		}
	};
	return { input, reads };
}

function steps(run: Run, input: RunInput, n: number, r = rules()): Run {
	for (let i = 0; i < n; i++) run = stepRun(run, input, r).run;
	return run;
}

/** A mission past the chase: the intruder has gone through the breach. */
function entryMission(): MissionState {
	const route = intruderRoute({
		position: SPAWN_POSITION,
		orientation: { x: 0, y: 0, z: 0, w: 1 }
	});
	const path = buildPath(route);
	const breachAt = path.knots[route.length - 2]!;
	return { ...createMission(), phase: 'entry', path, breachAt, travelled: breachAt };
}

const ended = (phaseMs = 0): MissionState => ({ ...createMission(), phase: 'ended', phaseMs });

describe('first contact (#266)', () => {
	it('is the step from free flight to contact, and no other edge', () => {
		expect(firstContact('free-flight', 'contact')).toBe(true);
		expect(firstContact('contact', 'contact')).toBe(false);
		expect(firstContact('free-flight', 'free-flight')).toBe(false);
		expect(firstContact('contact', 'chase')).toBe(false);
		expect(firstContact('free-flight', 'chase')).toBe(false);
	});
});

describe('a run with the launch intro (#65)', () => {
	it('opens on the title, parked on the deck, and waits there for the launch press', () => {
		const start = createRun(rules(), 'title');
		expect(start.intro?.phase).toBe('title');
		const { input, reads } = player(false);
		const waited = steps(start, input, 600);
		expect(waited.intro?.phase).toBe('title');
		expect(waited.craft).toEqual(start.craft);
		expect(new Set(reads)).toEqual(new Set(['launch']));
	});

	it('restarts from the deck on instant replay, not the title', () => {
		expect(createRun(rules(), 'deck').intro?.phase).toBe('deck');
	});

	it('keeps the craft on rails, with no flight input and no mission, until it clears the bow', () => {
		const { input, reads } = player(true);
		let run = createRun(rules(), 'title');
		for (let i = 0; i < 60 * 60 && run.intro?.phase !== 'flight'; i++) {
			run = stepRun(run, input, rules()).run;
		}
		expect(run.intro?.phase).toBe('flight');
		expect(reads).not.toContain('intent');
		expect(run.mission).toEqual(createMission());

		// The step after the handover flies from where the catapult let go.
		reads.length = 0;
		const handover = run.craft;
		const next = stepRun(run, input, rules()).run;
		expect(reads).toEqual(['intent']);
		expect(next.craftBefore).toBe(handover);
		expect(next.craft.position.x).toBeGreaterThan(handover.position.x);
		expect(next.mission.phaseMs).toBeCloseTo(STEP_MS);
		expect(next.roll).toBe(held.roll);
		// The yaw too: tilt and drag turn by it alone (#228).
		expect(next.yaw).toBe(held.yaw);
		expect(next.boost).toBe(true);
	});

	it('draws between the last two steps on the rails too', () => {
		const { input } = player(true);
		const run = steps(createRun(rules(), 'deck'), input, 60 * 5);
		expect(run.intro?.phase).toBe('launch');
		const next = stepRun(run, input, rules()).run;
		expect(next.craftBefore).toBe(run.craft);
		expect(next.craft.position.x).toBeGreaterThan(run.craft.position.x);
	});
});

describe('the catapult kick (#168)', () => {
	/** Steps a run until it hands over, counting the steps the catapult fires on. */
	function kicks(run: Run, input: RunInput) {
		let fired = 0;
		for (let i = 0; i < 60 * 60 && run.intro?.phase !== 'flight'; i++) {
			const next = stepRun(run, input, rules()).run;
			if (catapultFired(run, next)) {
				fired++;
				expect(next.intro?.phase).toBe('launch');
				expect(next.intro?.phaseMs).toBe(0);
			}
			run = next;
		}
		// And never again in flight.
		for (let i = 0; i < 120; i++) {
			const next = stepRun(run, input, rules()).run;
			if (catapultFired(run, next)) fired++;
			run = next;
		}
		return fired;
	}

	/** Steps from a fresh deck run to the one the catapult fires on. */
	function kickAfterDeck() {
		const { input } = player(true);
		let run = createRun(rules(), 'deck');
		for (let i = 0; i < 60 * 60; i++) {
			const next = stepRun(run, input, rules()).run;
			if (catapultFired(run, next)) return i;
			run = next;
		}
		return -1;
	}

	it('fires once per launch, on the step the stroke starts', () => {
		const { input } = player(true);
		expect(kicks(createRun(rules(), 'title'), input)).toBe(1);
	});

	it('fires again on instant replay: through flight, the reset to the deck, and a second stroke', () => {
		// As main.ts drives it: step, check each step's pair, and on replay swap
		// in a fresh run from the deck (its reset()).
		const { input } = player(true);
		const fired: number[] = [];
		let run = createRun(rules(), 'title');
		let step = 0;
		const play = (n: number) => {
			for (let i = 0; i < n; i++, step++) {
				const next = stepRun(run, input, rules()).run;
				if (catapultFired(run, next)) fired.push(step);
				run = next;
			}
		};
		play(60 * 15); // the title, the deck, the stroke and ten-odd seconds of flight
		expect(run.intro?.phase).toBe('flight');
		expect(fired).toHaveLength(1);
		const flying = run;
		const resetAt = step;
		run = createRun(rules(), 'deck');
		expect(catapultFired(flying, run)).toBe(false);
		play(60 * 10); // the deck again, the stroke again, and into flight
		expect(run.intro?.phase).toBe('flight');
		expect(fired).toHaveLength(2);
		expect(fired[1]!).toBeGreaterThan(resetAt);
		// The second stroke starts a whole deck beat after the reset, as the first did.
		expect(fired[1]! - resetAt).toBe(kickAfterDeck());
	});

	it('never fires without the intro', () => {
		const run = createRun(rules({ intro: null }), 'title');
		const { input } = player(true);
		expect(catapultFired(run, stepRun(run, input, rules({ intro: null })).run)).toBe(false);
	});
});

describe('a run without the intro (?intro=0)', () => {
	it('starts in free flight at the spawn point, at mid cruise', () => {
		const r = rules({ intro: null });
		const run = createRun(r, 'title');
		expect(run.intro).toBeNull();
		expect(run.craft.position).toEqual(SPAWN_POSITION);
		expect(run.craft.speed).toBe((r.flight.minSpeed + r.flight.maxSpeed) / 2);
		const { input, reads } = player();
		stepRun(run, input, r);
		expect(reads).toEqual(['intent']);
	});

	it('takes the spawn speed from the live flight tuning (the dev panel edits it)', () => {
		const r = rules({ intro: null });
		r.flight.maxSpeed = 300;
		expect(createRun(r, 'deck').craft.speed).toBe((r.flight.minSpeed + 300) / 2);
	});

	it('starts at the rules’ spawn pose when one is given (?at=)', () => {
		const spawn = pickSpawn('?at=breach');
		const run = createRun(rules({ intro: null, spawn }), 'title');
		expect(run.craft.position).toEqual(spawn.position);
		expect(run.craft.orientation).toEqual(spawn.orientation);
	});
});

describe('hull collision', () => {
	function recording() {
		const used: string[] = [];
		const hull = {
			sealed: ((before, after, dt) => (
				used.push('sealed'),
				passThrough(before, after, dt)
			)) as Graze,
			open: ((before, after, dt) => (used.push('open'), passThrough(before, after, dt))) as Graze
		};
		return { used, r: rules({ intro: null, hull }) };
	}

	it('keeps the breach sealed until the intruder has gone in (#57 review)', () => {
		const { used, r } = recording();
		const { input } = player();
		stepRun(createRun(r, 'title'), input, r);
		expect(used).toEqual(['sealed']);
		used.length = 0;
		stepRun({ ...createRun(r, 'title'), mission: entryMission() }, input, r);
		expect(used).toEqual(['open']);
	});

	it('opens the notch the step the breach is torn open, before the intruder is in (#390)', () => {
		const { used, r } = recording();
		const { input } = player();
		const chase = { ...createMission(), opened: false };
		stepRun({ ...createRun(r, 'title'), mission: chase }, input, r);
		expect(used).toEqual(['sealed']);
		used.length = 0;
		stepRun({ ...createRun(r, 'title'), mission: { ...chase, opened: true } }, input, r);
		expect(used).toEqual(['open']);
	});

	it('hands back the contact a step made, for the shake and sparks', () => {
		const contact: Contact = {
			point: SPAWN_POSITION,
			normal: { x: 0, y: 1, z: 0 },
			impactSpeed: 40
		};
		const r = rules({
			intro: null,
			hull: { sealed: (_, s) => ({ state: s, contact }), open: passThrough }
		});
		expect(stepRun(createRun(r, 'title'), player().input, r).contact).toBe(contact);
	});

	describe('the shield as the player’s health (#227, #235 B)', () => {
		const contact: Contact = {
			point: SPAWN_POSITION,
			// The hull is to the right (+x) of the craft, which faces +z.
			normal: { x: -1, y: 0, z: 0 },
			impactSpeed: 300
		};
		const scraping = (shield: ShieldTuning | null) =>
			rules({
				intro: null,
				shield,
				hull: { sealed: (_, s) => ({ state: s, contact }), open: passThrough }
			});

		it('starts full, and drains on every hit the hull lands', () => {
			const r = scraping({ ...defaultShieldTuning });
			let run = createRun(r, 'title');
			expect(shieldFraction(run.shield, run.clock, defaultShieldTuning)).toBe(1);
			const step = stepRun(run, player().input, r);
			expect(step.hit).not.toBeNull();
			expect(step.hit!.down).toBe(false);
			run = step.run;
			expect(shieldFraction(run.shield, run.clock, defaultShieldTuning)).toBeCloseTo(0.8, 9);
		});

		it('tells the tactical intruder how weak the player is (#192)', () => {
			const pose = { position: SPAWN_POSITION, orientation: { x: 0, y: 0, z: 0, w: 1 } };
			let mission = createMission();
			while (mission.phase !== 'chase') {
				mission = stepMission(mission, pose, STEP_MS, defaultMissionTuning);
			}
			const pressed = (shield: ShieldTuning | null) => {
				const r = scraping(shield);
				const withAi = { ...r, intruderAi: defaultIntruderAi };
				const run = steps({ ...createRun(withAi, 'title'), mission }, player().input, 60, withAi);
				return run.mission.tactics!.brain.scores!.attack;
			};
			expect(pressed({ ...defaultShieldTuning })).toBeGreaterThan(pressed(null) + 0.2);
		});

		it('keeps its clock in steps, and stops it with the run', () => {
			const r = scraping({ ...defaultShieldTuning });
			const run = steps(createRun(r, 'title'), player().input, 3, r);
			expect(run.clock).toBeCloseTo(3 * STEP_MS, 9);
			expect(createRun(r, 'deck').clock).toBe(0);
		});

		it('debounces a scrape into a hit every 250 ms, so a scrape empties it in a second or so', () => {
			const r = scraping({ ...defaultShieldTuning });
			let run = createRun(r, 'title');
			const hits = [];
			for (let i = 0; i < 90; i++) {
				const step = stepRun(run, player().input, r);
				run = step.run;
				if (step.hit) hits.push(step.hit);
			}
			// 1.5 s: six hits at full strength, the sixth on an empty shield.
			expect(hits.map((hit) => hit.down)).toEqual([false, false, false, false, false, true]);
		});

		it('knocks the nose away from the hull when a hit lands with the shield down, and only then', () => {
			const r = scraping({ ...defaultShieldTuning });
			let run = createRun(r, 'title');
			for (let i = 0; i < 90; i++) {
				const before = run.craft.orientation;
				const step = stepRun(run, player().input, r);
				// The flight model alone (no input turn here) swings nothing this far.
				const forward = rotateVector(step.run.craft.orientation, { x: 0, y: 0, z: 1 });
				const was = rotateVector(before, { x: 0, y: 0, z: 1 });
				const turned = Math.acos(Math.min(1, dot(forward, was)));
				if (step.hit?.down) {
					expect(turned).toBeGreaterThan(((defaultShieldTuning.downKnockDeg - 1) * Math.PI) / 180);
					// Away from the hull on the right: the nose goes left.
					expect(forward.x).toBeLessThan(was.x);
				} else {
					expect(turned).toBeLessThan((1 * Math.PI) / 180);
				}
				run = step.run;
			}
		});

		it('never ends the run: no death yet', () => {
			const r = scraping({ ...defaultShieldTuning });
			const run = steps(createRun(r, 'title'), player().input, 600, r);
			expect(msSinceEnd(run)).toBeNull();
		});

		describe('with death on (#441)', () => {
			it('a few hits with the shield down destroy the Veritech: MIA, and the run freezes there', () => {
				const r = { ...scraping({ ...defaultShieldTuning }), death: DEATH };
				let run = createRun(r, 'title');
				const hull: number[] = [];
				let mia = -1;
				for (let i = 0; i < 300 && mia < 0; i++) {
					const step = stepRun(run, player().input, r);
					run = step.run;
					if (step.death?.hull) hull.push(run.death.hits);
					if (step.death?.mia) mia = i;
				}
				expect(hull).toEqual([1, 2, 3].slice(0, DEATH.hullHits));
				expect(mia).toBeGreaterThan(0);
				expect(run.death.mia).toMatchObject({ afoot: false });
				// A graze is nobody's shot (#771): the MIA camera has no one to turn to.
				expect(run.death.mia!.from).toBeNull();
				// Frozen on the killing blow: nothing moves but the clock, and every press is read.
				const { input, reads } = player();
				const after = stepRun(run, input, r);
				expect(after.run.craft).toBe(run.craft);
				expect(after.run.craftBefore).toBe(run.craft);
				expect(after.contact).toBeNull();
				expect(after.hit).toBeNull();
				expect(after.run.clock).toBeCloseTo(run.clock + STEP_MS, 9);
				expect(reads).toEqual(['launch', 'intent']);
			});

			it('a new run, the retry too, starts at a sound hull and base bars (#442)', () => {
				const r = { ...scraping({ ...defaultShieldTuning }), death: DEATH, meters: METERS };
				const fresh = createRun(r, 'deck');
				expect(fresh.death).toEqual(createDeath());
				expect(fresh.meters).toEqual(baseMeters(METERS));
			});
		});

		it('with ?shield=off (rules.shield null) nothing drains and no hit fires', () => {
			const r = scraping(null);
			const step = stepRun(createRun(r, 'title'), player().input, r);
			expect(step.contact).toBe(contact);
			expect(step.hit).toBeNull();
			expect(step.run.shield).toEqual(createShield());
		});
	});

	it('freezes flight and collision once the run ends, so a craft on the hull cannot shake through the ending (#57 review)', () => {
		const contact: Contact = {
			point: SPAWN_POSITION,
			normal: { x: 0, y: 1, z: 0 },
			impactSpeed: 40
		};
		const always: Graze = (_, s) => ({ state: s, contact });
		const fly: FlightModel = () => {
			throw new Error('flew after the end');
		};
		const r = rules({ intro: null, fly, hull: { sealed: always, open: always } });
		const run = { ...createRun(r, 'title'), mission: ended(), roll: 1, yaw: 1, boost: true };
		const step = stepRun(run, player().input, r);
		expect(step.contact).toBeNull();
		expect(step.run.craft).toBe(run.craft);
		expect(step.run.roll).toBe(0);
		expect(step.run.yaw).toBe(0);
		expect(step.run.boost).toBe(false);
		expect(step.run.mission.phaseMs).toBeCloseTo(STEP_MS);
	});
});

describe('the ending and the replay', () => {
	const at = (mission: MissionState) => ({ ...createRun(rules(), 'title'), mission });

	it('counts time since the end, and nothing while the run is going', () => {
		expect(msSinceEnd(at(createMission()))).toBeNull();
		expect(msSinceEnd(at(ended(500)))).toBe(500);
	});

	it('offers the replay only once the prompt shows, so a held R cannot skip the door flash', () => {
		expect(canReplay(at(createMission()))).toBe(false);
		expect(canReplay(at(ended(0)))).toBe(false);
		expect(canReplay(at(ended(1199)))).toBe(false);
		expect(canReplay(at(ended(1200)))).toBe(true);
	});
});

describe('engine thrust', () => {
	it('runs at full burner down the catapult and at the throttle otherwise', () => {
		const { input } = player(true);
		const deck = createRun(rules(), 'deck');
		expect(runThrust(deck, 0.3)).toBe(thrustTarget(0.3, false));
		const stroke = steps(deck, input, 60 * 5);
		expect(stroke.intro?.phase).toBe('launch');
		expect(runThrust(stroke, 0.3)).toBe(BOOST_THRUST);
	});

	it('follows boost while flying', () => {
		const r = rules({ intro: null });
		const flying = stepRun(createRun(r, 'title'), player().input, r).run;
		expect(runThrust(flying, 0.3)).toBe(thrustTarget(0.3, true));
	});
});

describe('suspendRun (blur, hidden tab, the settings menu)', () => {
	it('lets go of the roll and draws the craft where it stands', () => {
		const r = rules({ intro: null });
		const flying = steps(createRun(r, 'title'), player().input, 3, r);
		expect(flying.roll).toBe(held.roll);
		const held2 = suspendRun(flying);
		expect(held2.roll).toBe(0);
		expect(held2.yaw).toBe(0);
		expect(held2.craftBefore).toBe(flying.craft);
		expect(held2.craft).toBe(flying.craft);
	});
});

describe('the handover (#182)', () => {
	it('fires once, on the step the craft leaves the rails', () => {
		const { input } = player(true);
		let run = createRun(rules(), 'title');
		const at: string[] = [];
		for (let i = 0; i < 60 * 60; i++) {
			const next = stepRun(run, input, rules()).run;
			if (controlHandedOver(run, next)) at.push(`${run.intro?.phase}->${next.intro?.phase}`);
			run = next;
		}
		expect(at).toEqual(['launch->flight']);
	});
	it('never fires for a run without the intro', () => {
		const { input } = player(true);
		const r = rules({ intro: null });
		const run = createRun(r, 'deck');
		expect(controlHandedOver(run, stepRun(run, input, r).run)).toBe(false);
	});
});

describe('the landing gear in the run (#229)', () => {
	const ground = sdf1SealedProxies;
	const withGear = (over: Partial<RunRules> = {}) =>
		rules({
			gear: { tuning: { ...defaultGearTuning }, ground: { sealed: ground, open: ground } },
			...over
		});

	it('is absent without gear rules: ?gear=off', () => {
		expect(createRun(rules(), 'deck').gear).toBeNull();
	});

	it('starts down on the deck, and up with the intro skipped', () => {
		expect(createRun(withGear(), 'deck').gear).toEqual({ down: true, extension: 1 });
		expect(createRun(withGear({ intro: null }), 'deck').gear).toEqual({
			down: false,
			extension: 0
		});
	});

	it('is down on the deck every replay, and tucked away after the launch', () => {
		const r = withGear();
		let run = createRun(r, 'deck');
		const { input } = player(true);
		for (let i = 0; i < 60 * 60 && run.intro!.phase !== 'flight'; i++) {
			run = stepRun(run, input, r).run;
		}
		expect(run.gear!.down).toBe(false);
		for (let i = 0; i < 60 * 3; i++) run = stepRun(run, input, r).run;
		expect(run.gear!.extension).toBe(0);
		expect(createRun(r, 'deck').gear).toEqual({ down: true, extension: 1 });
	});
});

describe('the landing gear at the breach (#239 review)', () => {
	it('stays up through the portal and the ending: the open hull is no ground', () => {
		const r = rules({
			intro: null,
			gear: {
				tuning: { ...defaultGearTuning },
				ground: { sealed: sdf1SealedProxies, open: sdf1Proxies }
			}
		});
		const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		const input: RunInput = { launch: () => false, intent: () => level };
		// Half a metre (canon) in front of the portal, nose in along its normal.
		const { center: C, normal: N } = SDF1_BREACH;
		const craft = {
			position: add(C, scale(N, shipLength(0.5))),
			orientation: lookRotation(scale(N, -1)),
			speed: 120
		};
		let run: Run = {
			...createRun(r, 'deck'),
			mission: entryMission(),
			craft,
			craftBefore: craft,
			gear: { down: false, extension: 0 }
		};
		for (let i = 0; i < 600 && run.mission.phase !== 'ended'; i++) {
			run = stepRun(run, input, r).run;
			expect(run.gear!.extension, `step ${i}`).toBe(0);
		}
		expect(run.mission.phase).toBe('ended');
		run = steps(run, input, 60, r);
		expect(run.gear!.extension).toBe(0);
	});
});

describe('the autopilot handoff (#200, ?autopilot=on)', () => {
	const { center: C, normal: N } = SDF1_BREACH;
	/** Lined up on the breach, `out` metres in front of it, nose in. */
	const lined = (out: number) => ({
		position: add(C, scale(N, out)),
		orientation: lookRotation(scale(N, -1))
	});
	const on = (over: Partial<RunRules> = {}) =>
		rules({ intro: null, autopilot: { ...defaultAutopilotTuning }, ...over });
	const hard: InputIntent = { pitch: 1, yaw: -1, roll: 1, throttle: 1, boost: true };
	const pilot = (intent: InputIntent): RunInput => ({ launch: () => false, intent: () => intent });

	it('is off unless the rules carry it: today’s run is untouched', () => {
		const r = rules({ intro: null, spawn: lined(300) });
		const run = { ...createRun(r, 'title'), mission: entryMission() };
		const step = stepRun(run, pilot(hard), r).run;
		expect(step.autopilot).toBeNull();
		expect(step.doors).toBe(false);
		expect(step.roll).toBe(hard.roll);
	});

	it('does not take control before the breach is open', () => {
		const r = on({ spawn: lined(300) });
		const step = stepRun(createRun(r, 'title'), pilot(hard), r).run;
		expect(step.autopilot).toBeNull();
		expect(step.roll).toBe(hard.roll);
	});

	it('does not take control outside the cone', () => {
		const r = on({ spawn: lined(defaultAutopilotTuning.range + 200) });
		const step = stepRun({ ...createRun(r, 'title'), mission: entryMission() }, pilot(hard), r).run;
		expect(step.autopilot).toBeNull();
	});

	it('takes control in the cone and stops flying the player’s intent', () => {
		const r = on({ spawn: lined(400) });
		const start = { ...createRun(r, 'title'), mission: entryMission() };
		const reads: string[] = [];
		const counting = (intent: InputIntent): RunInput => ({
			launch: () => false,
			intent: () => (reads.push('intent'), intent)
		});
		let a = start;
		let b = start;
		for (let i = 0; i < 30; i++) {
			a = stepRun(a, counting(hard), r).run;
			b = stepRun(b, pilot({ ...hard, pitch: -1, yaw: 1, roll: -1, boost: false }), r).run;
		}
		expect(a.autopilot).not.toBeNull();
		expect(a.craft).toEqual(b.craft);
		expect(a.roll).toBe(0);
		expect(a.boost).toBe(false);
		// Still read, so nothing banks up behind the handoff.
		expect(reads).toHaveLength(30);
	});

	it('flies through the opening, ends the run there, and keeps flying in as the doors close', () => {
		const r = on({ spawn: lined(400) });
		let run = { ...createRun(r, 'title'), mission: entryMission() };
		for (let i = 0; i < 60 * 20 && run.mission.phase !== 'ended'; i++) {
			run = stepRun(run, pilot(hard), r).run;
		}
		expect(run.mission.phase).toBe('ended');
		expect(run.doors).toBe(true);
		const through = run.craft.position;
		const later = steps(run, pilot(hard), 30, r);
		expect(dot(sub(later.craft.position, through), N)).toBeLessThan(-30);
	});

	it('keeps the landing gear up while it flies the craft in and the doors close (#239 review)', () => {
		const r = on({
			spawn: lined(400),
			gear: {
				tuning: { ...defaultGearTuning },
				ground: { sealed: sdf1SealedProxies, open: sdf1Proxies }
			}
		});
		let run: Run = {
			...createRun(r, 'title'),
			mission: entryMission(),
			gear: { down: false, extension: 0 }
		};
		for (let i = 0; i < 60 * 20 && run.mission.phase !== 'ended'; i++) {
			run = stepRun(run, pilot(hard), r).run;
			expect(run.gear!.extension, `step ${i}`).toBe(0);
		}
		expect(run.mission.phase).toBe('ended');
		expect(steps(run, pilot(hard), 120, r).gear!.extension).toBe(0);
	});

	it('coasts a craft in that crossed under its own control, with the doors on', () => {
		const r = on({ spawn: lined(-5) });
		const run = { ...createRun(r, 'title'), mission: ended() };
		const next = stepRun(run, pilot(hard), r).run;
		expect(next.autopilot).toBeNull();
		expect(dot(sub(next.craft.position, run.craft.position), N)).toBeLessThan(0);
	});

	it('holds the replay until the doors have shut and the black is down', () => {
		const r = on();
		const at = (mission: MissionState) => ({ ...createRun(r, 'title'), mission });
		expect(canReplay(at(ended(1200)))).toBe(false);
		expect(canReplay(at(ended(DOORS_MS)))).toBe(false);
		expect(canReplay(at(ended(DOORS_MS + 3000)))).toBe(true);
	});

	it('says when the doors meet, once', () => {
		const r = on({ spawn: lined(-5) });
		let run = { ...createRun(r, 'title'), mission: ended() };
		let sealed = 0;
		for (let i = 0; i < 60 * 4; i++) {
			const next = stepRun(run, pilot(hard), r).run;
			if (doorsShut(run, next)) {
				sealed++;
				expect(msSinceEnd(next)).toBeGreaterThanOrEqual(DOORS_MS);
			}
			run = next;
		}
		expect(sealed).toBe(1);
		const off = rules({ intro: null });
		let plain = { ...createRun(off, 'title'), mission: ended() };
		for (let i = 0; i < 60 * 4; i++) {
			const next = stepRun(plain, pilot(hard), off).run;
			expect(doorsShut(plain, next)).toBe(false);
			plain = next;
		}
	});

	it('starts with the breach open on ?mission=entry', () => {
		expect(createRun(rules({ intro: null, missionStart: 'entry' }), 'title').mission.phase).toBe(
			'entry'
		);
		expect(createRun(rules({ intro: null }), 'deck').mission).toEqual(createMission());
	});
});

describe('the whole opening, in at the elbow (#391)', () => {
	it('chases the intruder to the breach, takes the craft down the way in and through, and calls for the city', () => {
		const r = rules({
			intro: null,
			hull: {
				sealed: createGraze(sdf1SealedProxies, defaultGrazeTuning),
				open: createGraze(sdf1Proxies, defaultGrazeTuning)
			},
			mission: { ...defaultMissionTuning, freeFlightSeconds: 2 },
			intruderAi: defaultIntruderAi,
			autopilot: { ...defaultAutopilotTuning },
			arrives: true
		});
		const idle: RunInput = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
		};
		// The player's stand-in: 150 m behind the intruder in the chase, then
		// down the way in at 120 m/s until the autopilot has it.
		const wayIn = buildPath([...SDF1_WAY_IN, SDF1_BREACH.center]);
		let down = 0;
		let run = createRun(r, 'title');
		const seen = new Set<string>();
		let engaged = false;
		let contacts = 0;
		let acquired = 0;
		for (let i = 0; i < 60 * 900 && !arrivalDue(run); i++) {
			const m = run.mission;
			seen.add(m.phase);
			if (!run.autopilot && m.phase === 'chase' && m.intruder) {
				const p = m.intruder.position;
				const away = sub(run.craft.position, p);
				const d = Math.hypot(away.x, away.y, away.z) || 1;
				const position = add(p, scale(away, Math.min(d, 150) / d));
				run = {
					...run,
					craft: { ...run.craft, position, orientation: lookRotation(scale(away, -1 / d)) }
				};
			} else if (!run.autopilot && m.phase === 'entry') {
				down = Math.min(down + (120 * STEP_MS) / 1000, wayIn.total);
				run = {
					...run,
					craft: {
						position: pointAt(wayIn, down),
						orientation: lookRotation(tangentAt(wayIn, down)),
						speed: 120
					}
				};
			}
			const step = stepRun(run, idle, r);
			if (step.run.autopilot && step.contact) contacts++;
			if (step.acquired) acquired++;
			run = step.run;
			engaged ||= run.autopilot !== null;
		}
		// The hole opens at the home run (#390), so the autopilot may take the
		// stand-in in on the intruder's tail, before or after it is through.
		expect([...seen]).toEqual(expect.arrayContaining(['free-flight', 'chase', 'ended']));
		expect(engaged).toBe(true);
		// First contact (#266) is one step's event, once a run.
		expect(acquired).toBe(1);
		// The autopilot took it in before the stand-in reached the portal.
		expect(down).toBeLessThan(wayIn.total);
		expect(run.mission.phase).toBe('ended');
		expect(contacts).toBe(0);
		expect(run.doors).toBe(true);
		expect(arrivalDue(run)).toBe(true);
	});
});

describe('Guardian mode in the run (#218)', () => {
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const guardianRules = (over: Partial<RunRules> = {}) =>
		rules({
			intro: null,
			spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			guardian: { tuning: { ...defaultGuardianTuning }, ground: [street], step: stepGuardian },
			gear: { tuning: { ...defaultGearTuning }, ground: { sealed: [street], open: [street] } },
			...over
		});
	/**
	 * A pilot holding the stick still at half throttle, pressing transform on
	 * the steps listed, and a hold (#315, on to Battloid) on the `stands` steps.
	 */
	function pilot(presses: number[] = [], stands: number[] = [], pitch = 0, buttons: number[] = []) {
		let step = 0;
		let standStep = 0;
		let buttonStep = 0;
		const input: RunInput = {
			launch: () => false,
			intent: () => ({ pitch, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
			transform: () => presses.includes(step++),
			hold: () => stands.includes(standStep++),
			battloid: () => buttons.includes(buttonStep++)
		};
		return input;
	}
	const fly = (run: Run, input: RunInput, n: number, r: RunRules) => {
		const out = { run, footfalls: 0, thuds: [] as number[] };
		for (let i = 0; i < n; i++) {
			const step = stepRun(out.run, input, r);
			out.run = step.run;
			if (step.guardian?.footfall) out.footfalls++;
			if (step.guardian?.landed != null) out.thuds.push(step.guardian.landed);
		}
		return out;
	};

	it('has no mode without the switch, and the press does nothing', () => {
		const r = guardianRules({ guardian: null });
		const run = createRun(r, 'deck');
		expect(run.mode).toBeNull();
		const after = fly(run, pilot([0]), 30, r).run;
		expect(after.mode).toBeNull();
		expect(after.craft.speed).toBeGreaterThan(40);
	});

	it('flies as a fighter until the press, then transforms, falls and lands with a thud', () => {
		const r = guardianRules();
		const run = createRun(r, 'deck');
		expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
		const out = fly(run, pilot([10]), 60 * 4, r);
		expect(out.run.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
		// Stopped, it stands on its feet (#398).
		expect(out.run.craft.position.y).toBeCloseTo(defaultGuardianTuning.parkFootHeight, 3);
		expect(out.run.mode?.park).toBe(1);
		expect(out.thuds).toHaveLength(1);
		// Down with way still on it, it brakes in a step at most (#3022); then, planted at
		// half throttle with the stick centred, it stands still (#296).
		expect(out.footfalls).toBeLessThanOrEqual(1);
		expect(fly(out.run, pilot(), 60 * 4, r).footfalls).toBe(0);
		expect(Math.abs(out.run.craft.speed)).toBeLessThan(1);
		// The gear is away while the legs are down.
		expect(out.run.gear?.extension).toBe(0);
		// No roll held, and none reported to the lean.
		expect(out.run.roll).toBe(0);
	});

	it('stows the gear over its own cycle as the legs come down, not in one frame (#252 review)', () => {
		const r = guardianRules();
		const run = { ...createRun(r, 'deck'), gear: { down: true, extension: 1 } };
		const first = fly(run, pilot([0]), 1, r).run;
		// Not in one frame, but tied to the transform (#2345): away by STOWED_BY of it.
		expect(first.gear!.extension).toBeGreaterThan(0.9);
		const later = fly(first, pilot(), Math.ceil(defaultGearTuning.cycleSeconds * 60) + 1, r).run;
		expect(later.gear!.extension).toBe(0);
	});

	it('stows the gear as it leaves Fighter and keeps it stowed in Guardian and Battloid, parked or slow (#2345)', () => {
		const tuning = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
		const r = guardianRules({ guardian: { tuning, ground: [street], step: stepGuardian } });
		const start = createRun(r, 'deck');
		// Slow and low with the gear down: everything the deploy rule asks for.
		let run: Run = {
			...start,
			gear: { down: true, extension: 1 },
			craft: { ...start.craft, speed: defaultGearTuning.deploySpeed - 20 }
		};
		// To Guardian, landed and parked, then a hold up to Battloid and a while standing.
		const input = pilot([0], [60 * 4]);
		const seen: string[] = [];
		for (let i = 0; i < 60 * 9; i++) {
			run = stepRun(run, input, r).run;
			const { form, progress, stand } = run.mode!;
			if (progress >= STOWED_BY || form !== 'fighter') expect(run.gear!.down).toBe(false);
			if (progress >= STOWED_BY || stand > 0) {
				expect(run.gear!.extension).toBe(0);
				if (!seen.includes(form)) seen.push(form);
			}
		}
		expect(seen).toEqual(['guardian', 'battloid']);
		expect(run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
	});

	it('starts a capture stood as Guardian or Battloid with its gear away (#2345)', () => {
		for (const stood of ['guardian', true] as const) {
			const r = guardianRules({
				spawn: { position: { x: 0, y: 3, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 }, stood }
			});
			expect(createRun(r, 'deck').gear).toEqual({ down: false, extension: 0 });
		}
	});

	it('takes off with the second press and hands back to the flight model', () => {
		const r = guardianRules();
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		const out = fly(landed, pilot([0]), 60 * 3, r).run;
		expect(out.mode).toMatchObject({ form: 'fighter', progress: 0 });
		expect(out.craft.position.y).toBeGreaterThan(30);
		expect(out.craft.speed).toBeGreaterThanOrEqual(r.flight.minSpeed);
	});

	it('walks on the stick and stomps (#296: only on the stick)', () => {
		const r = guardianRules();
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		const out = fly(landed, pilot([], [], -1), 60 * 2, r);
		expect(out.footfalls).toBeGreaterThan(0);
		expect(out.run.craft.speed).toBeGreaterThan(10);
	});

	/**
	 * Both gear sounds a run's steps cue (#1850 review): the `landing_gear` clip
	 * (core/audio/gear) and the film's actuator (core/audio/film), each read from
	 * the step's core event as main.ts reads it.
	 */
	function listen(
		from: Run,
		input: RunInput,
		steps: number,
		r: RunRules,
		at?: (run: Run, i: number) => void
	) {
		let run = from;
		const heard: string[] = [];
		const clips: string[] = [];
		let actuator = 0;
		for (let i = 0; i < steps; i++) {
			const step = stepRun(run, input, r);
			if (step.landing?.gear) heard.push(step.landing.gear);
			for (const cue of gearCues(step.landing ?? {}, i))
				if (cue.clip === 'landing_gear') clips.push(cue.clip);
			if (gearActuated(step.landing)) actuator++;
			run = step.run;
			at?.(run, i);
		}
		return { run, heard, clips, actuator };
	}

	it('cues no gear sound of either kind when Guardian transforms to Fighter (#1850)', () => {
		const r = guardianRules();
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		expect(landed.mode).toMatchObject({ form: 'guardian', grounded: true });
		let flew = false;
		const out = listen(landed, pilot([0]), 60 * 6, r, (run, i) => {
			if (i > 0 && run.mode!.progress === 0 && run.gear!.extension > 0) flew = true;
		});
		expect(out.run.mode).toMatchObject({ form: 'fighter', progress: 0 });
		// The gear did come down and go up again on the way out, only without a sound.
		expect(flew).toBe(true);
		expect(out.run.gear).toMatchObject({ down: false, extension: 0 });
		expect(out.heard).toEqual([]);
		expect(out.clips).toEqual([]);
		expect(out.actuator).toBe(0);
	});

	it('still cues both gear sounds on a normal retraction after take-off in fighter mode (#1850)', () => {
		const r = guardianRules();
		const start = createRun(r, 'deck');
		const low: Run = {
			...start,
			gear: { down: true, extension: 1 },
			craft: { ...start.craft, speed: r.flight.minSpeed + 40 }
		};
		const out = listen(low, pilot(), 60 * 6, r);
		expect(out.run.mode!.form).toBe('fighter');
		expect(out.heard).toContain('up');
		expect(out.clips.length).toBe(out.heard.length);
		expect(out.actuator).toBe(out.heard.length);
	});

	it('still cues both gear sounds when the gear comes down to land (#1850)', () => {
		const r = guardianRules();
		const start = createRun(r, 'deck');
		// Slow and low over the deck, with the gear away: it comes down.
		const low: Run = {
			...start,
			gear: { down: false, extension: 0 },
			craft: { ...start.craft, speed: defaultGearTuning.deploySpeed - 20 }
		};
		const out = listen(low, pilot(), 30, r);
		expect(out.heard[0]).toBe('down');
		expect(out.clips.length).toBe(out.heard.length);
		expect(out.actuator).toBe(out.heard.length);
	});

	it('keeps the sound of a Fighter -> Guardian press made while the transform puts its gear away (#1850 review)', () => {
		const r = guardianRules();
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		// Out of Guardian, then find the first step the transform's quiet gear is down.
		let quietAt = -1;
		listen(landed, pilot([0]), 60 * 6, r, (run, i) => {
			if (quietAt < 0 && run.gear!.quiet && run.gear!.down && run.mode!.progress === 0) quietAt = i;
		});
		expect(quietAt).toBeGreaterThan(0);
		// The same flight, with a press back to Guardian on the step after.
		const out = listen(landed, pilot([0, quietAt + 1]), 60 * 6, r);
		expect(out.run.mode!.form).toBe('guardian');
		expect(out.heard).toContain('up');
		expect(out.actuator).toBe(out.heard.length);
	});

	it('stands Guardian up on a hold, crouches on a tap, and a hold in Battloid flies off (#315)', () => {
		const tuning = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
		const r = guardianRules({ guardian: { tuning, ground: [street], step: stepGuardian } });
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		const up = fly(landed, pilot([], [0]), 60 * 2, r);
		expect(up.run.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		expect(up.run.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
		expect(up.thuds.filter((v) => v > defaultGuardianTuning.thudSpeed)).toEqual([]);
		const down = fly(up.run, pilot([0]), 60 * 2, r).run;
		expect(down.mode).toMatchObject({ form: 'guardian', stand: 0, grounded: true });
		// And a hold in Battloid goes all the way, crouching and taking off.
		const off = fly(up.run, pilot([], [0]), 60 * 4, r).run;
		expect(off.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0 });
		expect(off.craft.speed).toBeGreaterThanOrEqual(r.flight.minSpeed);
	});

	it('reaches every form with taps on a phone: the Battloid button toggles Guardian and Battloid (#324)', () => {
		const tuning = { ...defaultGuardianTuning, battloid: { ...defaultBattloidTuning } };
		const r = guardianRules({ guardian: { tuning, ground: [street], step: stepGuardian } });
		// From the fighter, one tap of the Battloid button goes through Guardian to Battloid.
		const up = fly(createRun(r, 'deck'), pilot([], [], 0, [0]), 60 * 6, r).run;
		expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		// Again: crouch to Guardian, not off into the air.
		const down = fly(up, pilot([], [], 0, [0]), 60 * 2, r).run;
		expect(down.mode).toMatchObject({ form: 'guardian', stand: 0, grounded: true });
		// And the Transform tap flies off, as it does today.
		const off = fly(down, pilot([0]), 60 * 3, r).run;
		expect(off.mode).toMatchObject({ form: 'fighter', progress: 0 });
	});

	it('runs the engine low on the ground and at full burner for the takeoff', () => {
		const r = guardianRules();
		const landed = fly(createRun(r, 'deck'), pilot([0]), 60 * 4, r).run;
		expect(runThrust(landed, 0.5)).toBeLessThan(thrustTarget(0.5, false));
		const leaving = fly(landed, pilot([0]), 10, r).run;
		expect(runThrust(leaving, 0.5)).toBe(BOOST_THRUST);
	});
});

describe('on foot in the run (#222)', () => {
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const footRules = () =>
		rules({
			intro: null,
			spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			guardian: {
				tuning: { ...defaultGuardianTuning },
				ground: [street],
				step: stepGuardian,
				aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
			},
			foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode }
		});
	/** Presses E, G and the stick on the steps given. */
	function player(script: { e?: number[]; g?: number[]; walk?: [number, number] }) {
		let step = -1;
		const input: RunInput = {
			launch: () => false,
			intent: () => {
				step++;
				return { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
			},
			transform: () => script.e?.includes(step) ?? false,
			exit: () => script.g?.includes(step) ?? false,
			fire: () => true,
			foot: () => {
				const [a, b] = script.walk ?? [0, -1];
				return { ...onFootCode.STAND_STILL, forward: step >= a && step < b ? 1 : 0 };
			}
		};
		return input;
	}
	const go = (run: Run, input: RunInput, n: number, r: RunRules) => {
		const events = { exited: 0, boarded: 0, footfalls: 0 };
		for (let i = 0; i < n; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.foot?.exited) events.exited++;
			if (s.foot?.boarded) events.boarded++;
			if (s.foot?.footfall) events.footfalls++;
		}
		return { run, events };
	};

	it('gets out of Guardian at rest, walks, climbs back in and flies off', () => {
		const r = footRules();
		// Down to Guardian on the street, then still.
		let { run } = go(createRun(r, 'deck'), player({ e: [0] }), 60 * 8, r);
		expect(run.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
		const parked = run.craft.position;
		// G: out, beside it, and most of a second of running (Quake's start, #1008, is quicker off the line).
		const out = go(run, player({ g: [0], walk: [10, 64] }), 100, r);
		expect(out.events.exited).toBe(1);
		run = out.run;
		expect(run.foot).not.toBeNull();
		expect(run.foot!.position.y).toBeCloseTo(0, 3);
		expect(out.events.footfalls).toBeGreaterThan(0);
		// The machine has not moved, nor changed form, and the gun is quiet.
		expect(run.craft.position.x).toBeCloseTo(parked.x, 2);
		expect(run.craft.position.z).toBeCloseTo(parked.z, 2);
		expect(run.mode!.form).toBe('guardian');
		const fired = run.gun!.fired;
		// E does nothing on foot, and the trigger held does not fire.
		run = go(run, player({ e: [0] }), 60, r).run;
		expect(run.mode!.form).toBe('guardian');
		expect(run.gun!.fired).toBe(fired);
		// Run on 5 m off: G is no use out there.
		const far = go(run, player({ walk: [0, 60] }), 60, r).run;
		const missed = go(far, player({ g: [0] }), 5, r);
		expect(missed.events.boarded).toBe(0);
		expect(missed.run.foot).not.toBeNull();
		// Back beside it, G: in.
		const back = go(run, player({ g: [0] }), 5, r);
		expect(back.events.boarded).toBe(1);
		expect(back.run.foot).toBeNull();
		// And E takes off.
		const off = go(back.run, player({ e: [0] }), 60 * 3, r).run;
		expect(off.mode!.form).toBe('fighter');
		expect(off.craft.position.y).toBeGreaterThan(parked.y + 5);
	});

	it('rides a lift car: on its floor as it rises, in mid air or not, never walking off or falling (#634)', () => {
		const r = footRules();
		let { run } = go(createRun(r, 'deck'), player({ e: [0] }), 60 * 8, r);
		run = go(run, player({ g: [0], walk: [10, 40] }), 60, r).run;
		const start = run.foot!.position;
		// A lift going up 60 m from where they stand, its doors shut already.
		const stops = [{ y: start.y }, { y: start.y + 60 }];
		const lift = { id: 1, stops } as unknown as Lift;
		const lifts = { of: () => lift, at: () => null };
		const riding: RunRules = { ...r, foot: { ...r.foot!, lifts } };
		run = { ...run, lift: { building: 1, from: 0, to: 1, ms: LIFTS.shut * 1000 } };
		const input: RunInput = {
			...player({}),
			foot: () => ({ ...onFootCode.STAND_STILL, forward: 1, jump: true })
		};
		for (let i = 0; i < 120; i++) {
			const was = run.foot!.position.y;
			run = stepRun(run, input, riding).run;
			expect(run.foot!.position).toEqual({ x: start.x, y: carAt(lift, run.lift!), z: start.z });
			expect(run.foot!.position.y).toBeGreaterThan(was);
			expect(run.foot!.grounded).toBe(true);
			expect(run.footBefore!.position.y).toBe(was);
		}
		// Its building gone from under them, it lets them go.
		const gone = { ...riding, foot: { ...riding.foot!, lifts: { ...lifts, of: () => null } } };
		expect(stepRun(run, input, gone).run.lift).toBeNull();
	});

	it('never gets out in flight', () => {
		const r = footRules();
		const { run, events } = go(createRun(r, 'deck'), player({ g: [5, 30] }), 60, r);
		expect(events.exited).toBe(0);
		expect(run.foot).toBeNull();
	});

	it('has no way out without the on-foot rules', () => {
		const r = { ...footRules(), foot: null };
		let { run } = go(createRun(r, 'deck'), player({ e: [0] }), 60 * 8, r);
		run = go(run, player({ g: [0] }), 10, r).run;
		expect(run.foot).toBeNull();
	});
});

describe('the arrival in the city (#215)', () => {
	const breach = ceilingBreach(cityLayout(7));
	const city = (over: Partial<RunRules> = {}) =>
		rules({
			intro: null,
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			gravity: { ...defaultGravity },
			arrival: breach,
			...over
		});
	const hard: InputIntent = { pitch: 1, yaw: 0, roll: 0, throttle: 1, boost: false };
	const pilot = (intent: InputIntent): RunInput => ({ launch: () => false, intent: () => intent });
	const until = (run: Run, r: RunRules, stop: (run: Run) => boolean, intent = hard) => {
		for (let i = 0; i < 60 * 20 && !stop(run); i++) run = stepRun(run, pilot(intent), r).run;
		return run;
	};

	it('starts above the ceiling, on the route, with no stick', () => {
		const r = city();
		const run = createRun(r, 'arrival', 150);
		expect(run.arrival!.phase).toBe('descent');
		expect(run.craft.position.y).toBeGreaterThan(CITY.ceiling);
		expect(run.craft.speed).toBe(150);
		const next = stepRun(run, pilot(hard), r).run;
		expect(next.roll).toBe(0);
		expect(next.boost).toBe(false);
	});

	it('flies the route whatever the stick says, and hands over level over the roofs', () => {
		const r = city();
		const a = until(createRun(r, 'arrival', 150), r, (run) => run.arrival!.phase !== 'descent');
		const b = until(createRun(r, 'arrival', 150), r, (run) => run.arrival!.phase !== 'descent', {
			...hard,
			pitch: -1,
			roll: 1
		});
		expect(a.craft).toEqual(b.craft);
		expect(a.craft.position.y).toBeGreaterThan(260);
	});

	it('says the player has the controls when the route ends, once', () => {
		const r = city();
		let run = createRun(r, 'arrival', 150);
		let handed = 0;
		for (let i = 0; i < 60 * 8; i++) {
			const next = stepRun(run, pilot(hard), r).run;
			if (controlHandedOver(run, next)) {
				handed++;
				expect(run.arrival!.phase).toBe('descent');
			}
			run = next;
		}
		expect(handed).toBe(1);
	});

	it('weighs the stick in over the handover: half way, the pull is partial', () => {
		const r = city();
		const at = until(createRun(r, 'arrival', 150), r, (run) => run.arrival!.phase === 'handover');
		const nose = (run: Run) => rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 }).y;
		const first = stepRun(at, pilot(hard), r).run;
		const later = until(at, r, (run) => run.arrival!.phase === 'flight');
		const full = stepRun(later, pilot(hard), r).run;
		// Pitch up from about level: the first step barely answers, a handed-over one fully.
		expect(nose(first) - nose(at)).toBeLessThan((nose(full) - nose(later)) * 0.2);
	});

	it('takes gravity over with a sink, which settles at cruise', () => {
		const r = city();
		const at = until(createRun(r, 'arrival', 150), r, (run) => run.arrival!.phase === 'handover');
		const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
		const next = stepRun(at, pilot(level), r).run;
		expect(next.fall).toBeGreaterThan(ARRIVAL.settleFall * 0.9);
		const later = until(next, r, (run) => run.arrival!.ms > at.arrival!.ms + 3000, level);
		expect(later.fall).toBeLessThan(0.5);
		expect(later.craft.position.y).toBeLessThan(at.craft.position.y);
	});

	it('transforms to Guardian once the arrival hands over, not during the descent (#302)', () => {
		const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 50000, y: 30, z: 50000 });
		const r = city({
			guardian: { tuning: { ...defaultGuardianTuning }, ground: [street], step: stepGuardian }
		});
		let step = 0;
		const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
		const pressing: RunInput = { launch: () => false, intent: () => level, transform: () => true };
		const start = createRun(r, 'arrival', 150);
		expect(start.mode).toMatchObject({ form: 'fighter', progress: 0 });
		// Pressed all the way down the descent: the route flies it, the press is not read.
		let run = start;
		while (run.arrival!.phase === 'descent' && step++ < 60 * 20)
			run = stepRun(run, pressing, r).run;
		expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
		run = until(run, r, (now) => now.arrival!.phase === 'flight', level);
		// Handed over: one press, and it comes down on the street as Guardian.
		let pressed = false;
		const press: RunInput = {
			launch: () => false,
			intent: () => level,
			transform: () => (pressed ? false : (pressed = true))
		};
		for (let i = 0; i < 60 * 20 && !(run.mode?.grounded ?? false); i++) {
			run = stepRun(run, press, r).run;
		}
		expect(run.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
		expect(run.craft.position.y).toBeCloseTo(defaultGuardianTuning.footHeight, 3);
	});

	for (const follow of [false, true]) {
		it(`lands as Guardian and walks after the arrival, ${follow ? 'following' : 'without'} the intruder (#332)`, () => {
			const layout = cityLayout(7);
			const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 50000, y: 30, z: 50000 });
			const r = city({
				guardian: { tuning: { ...defaultGuardianTuning }, ground: [street], step: stepGuardian },
				lead: follow ? leadRoute(breach, boulevardZ(layout, breach)) : null
			});
			const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false };
			let press = false;
			let stick = 0;
			const player: RunInput = {
				launch: () => false,
				intent: () => ({ ...level, pitch: -stick }),
				transform: () => (press ? !(press = false) : false)
			};
			let run = createRun(r, 'arrival', 150);
			run = until(run, r, (now) => now.arrival!.phase === 'flight', level);
			expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
			// E, once, and it comes down on the street.
			press = true;
			for (let i = 0; i < 60 * 20 && !(run.mode?.grounded ?? false); i++)
				run = stepRun(run, player, r).run;
			expect(run.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
			// W: it walks.
			stick = 1;
			const from = run.craft.position;
			let footfalls = 0;
			for (let i = 0; i < 60 * 2; i++) {
				const step = stepRun(run, player, r);
				if (step.guardian?.footfall) footfalls++;
				run = step.run;
			}
			expect(footfalls).toBeGreaterThan(0);
			expect(
				Math.hypot(run.craft.position.x - from.x, run.craft.position.z - from.z)
			).toBeGreaterThan(20);
			expect(run.mode).toMatchObject({ form: 'guardian', grounded: true });
		});
	}

	it('runs no gravity in space, or with ?gravity=off', () => {
		const r = rules({ intro: null });
		const slow: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		const run = steps(createRun(r, 'title'), pilot(slow), 120, r);
		expect(run.craft.position.y).toBeCloseTo(SPAWN_POSITION.y, 6);
		expect(run.fall).toBe(0);
	});

	it('pulls a slow craft down in the city straight from ?biome=city, no arrival needed', () => {
		const r = city({
			arrival: null,
			spawn: { position: { x: 0, y: 300, z: 0 }, orientation: lookRotation({ x: 1, y: 0, z: 0 }) }
		});
		const slow: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		const run = steps(createRun(r, 'title'), pilot(slow), 180, r);
		expect(run.arrival).toBeNull();
		expect(run.craft.position.y).toBeLessThan(270);
	});

	it('brings the gear down over a street as gravity takes a slow craft down to it', () => {
		const street = {
			center: { x: 0, y: -30, z: 0 },
			half: { x: 2000, y: 30, z: 2000 },
			orientation: { x: 0, y: 0, z: 0, w: 1 }
		};
		const floor: Graze = (_, after) =>
			after.position.y < 8
				? { state: { ...after, position: { ...after.position, y: 8 } }, contact: null }
				: { state: after, contact: null };
		const r = city({
			arrival: null,
			hull: { sealed: floor, open: floor },
			spawn: { position: { x: 0, y: 60, z: 0 }, orientation: lookRotation({ x: 1, y: 0, z: 0 }) },
			gear: { tuning: { ...defaultGearTuning }, ground: { sealed: [street], open: [street] } }
		});
		const slow: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		const run = steps(createRun(r, 'title'), pilot(slow), 60 * 4, r);
		expect(run.craft.position.y).toBeGreaterThanOrEqual(8);
		expect(run.craft.position.y).toBeLessThan(20);
		expect(run.gear!.down).toBe(true);
	});
});

describe('the intruder leading the arrival in (#226)', () => {
	const layout = cityLayout(7);
	const breach = ceilingBreach(layout);
	const lead = leadRoute(breach, boulevardZ(layout, breach));
	const city = (over: Partial<RunRules> = {}) =>
		rules({
			intro: null,
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			gravity: { ...defaultGravity },
			arrival: breach,
			lead,
			...over
		});
	const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
	const pilot: RunInput = { launch: () => false, intent: () => level };

	it('keeps radar contact through the breach: ahead of the player from the black to the stick, and on', () => {
		const r = city();
		let run = createRun(r, 'arrival', 150);
		expect(run.lead).not.toBeNull();
		let handedOver = false;
		for (let i = 0; i < 60 * 10; i++) {
			const next = stepRun(run, pilot, r).run;
			handedOver ||= controlHandedOver(run, next);
			run = next;
			const ahead = sub(run.lead!.position, run.craft.position);
			const nose = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
			// In front of the nose, and never further than it waits at.
			expect(dot(ahead, nose)).toBeGreaterThan(0);
			expect(Math.hypot(ahead.x, ahead.y, ahead.z)).toBeLessThan(LEAD.wait + 1);
		}
		expect(handedOver).toBe(true);
	});

	it('opens already chasing with the test start (#392): level, the stick ours, the lead ahead', () => {
		const r = city();
		const run = createRun(r, 'chase', 150);
		expect(run.arrival!.phase).toBe('flight');
		expect(run.lead).not.toBeNull();
		const ahead = sub(run.lead!.position, run.craft.position);
		const nose = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
		expect(dot(ahead, nose)).toBeGreaterThan(0);
		expect(Math.hypot(ahead.x, ahead.y, ahead.z)).toBeLessThan(LEAD.wait);
		const start = run.lead!.travelled;
		let later = run;
		for (let i = 0; i < 60 * 3; i++) later = stepRun(later, pilot, r).run;
		expect(later.lead!.travelled).toBeGreaterThan(start);
		expect(later.arrival!.phase).toBe('flight');
		// Without the city's breach there is nothing to start from: the plain run.
		expect(createRun(city({ arrival: null }), 'chase', 150).lead).toBeNull();
	});

	it('has no intruder in the city without a lead, nor in space', () => {
		expect(createRun(city({ lead: null }), 'arrival', 150).lead).toBeNull();
		expect(createRun(city(), 'title').lead).toBeNull();
	});

	it('holds still while the run is suspended', () => {
		const r = city();
		const run = steps(createRun(r, 'arrival', 150), pilot, 30, r);
		const held = suspendRun(run);
		expect(held.lead!.before).toEqual(held.lead!.position);
	});
	describe('loose in the city once its lead-in is over (#411)', () => {
		const loose = city({ roam: roamRules(roamWorld(layout, cityWorld(layout))) });

		it('leads the way on its route while the player follows in Fighter', () => {
			let run = createRun(loose, 'chase', 150);
			for (let i = 0; i < 60 * 3; i++) run = stepRun(run, pilot, loose).run;
			expect(run.lead!.roam ?? null).toBeNull();
			expect(leadInOver(run, lead)).toBe(false);
		});

		it('roams once the player is out of Fighter, and its fire comes back with the step', () => {
			let run = createRun(loose, 'chase', 150);
			run = { ...run, mode: { ...run.mode!, form: 'guardian', progress: 1 } } as typeof run;
			expect(leadInOver(run, lead)).toBe(true);
			const step = stepRun(run, pilot, loose);
			expect(step.run.lead!.roam).toBeTruthy();
			// Far from a Veritech it never fears, it gets round to shooting up the street.
			let fired = 0;
			let now = step.run;
			const away = { ...now.craft, position: { x: -1150, y: 300, z: -650 } };
			for (let i = 0; i < 60 * 20; i++) {
				const s = stepRun({ ...now, craft: away }, pilot, loose);
				fired += s.intruderFire?.shots.length ?? 0;
				now = s.run;
			}
			expect(fired).toBeGreaterThan(0);
		});

		it('roams once its route has run out', () => {
			const run = createRun(loose, 'chase', 150);
			const done = { ...run, lead: { ...run.lead!, travelled: lead.total } };
			expect(leadInOver(done, lead)).toBe(true);
		});

		it('hearing (#449), it gets the noise the machine makes, and knows where it was', () => {
			const ears = city({
				roam: roamRules(roamWorld(layout, cityWorld(layout)), undefined, null, ALERT)
			});
			let run = createRun(ears, 'chase', 150);
			run = { ...run, mode: { ...run.mode!, form: 'guardian', progress: 1 } } as typeof run;
			run = stepRun(run, pilot, ears).run;
			expect(run.noise!.length).toBeGreaterThan(0);
			expect(run.noise![0]!.at).toEqual(run.craft.position);
			run = stepRun(run, pilot, ears).run;
			expect(run.lead!.roam!.alert).toBeTruthy();
			// Deaf (#411's), nothing is kept.
			expect(stepRun(createRun(loose, 'chase', 150), pilot, loose).run.noise).toBeUndefined();
		});

		it('world noise (#1150): its guns are heard by the others, never by itself', () => {
			const world = roamWorld(layout, cityWorld(layout));
			const ears = city({ roam: roamRules(world, undefined, null, ALERT) });
			const deaf = city({
				roam: { ...roamRules(world, undefined, null, ALERT), worldNoise: null }
			});
			const guns = (r: typeof ears) => {
				let run = createRun(r, 'chase', 150);
				run = { ...run, mode: { ...run.mode!, form: 'guardian', progress: 1 } } as typeof run;
				const away = { ...run.craft, position: { x: -1150, y: 300, z: -650 } };
				for (let i = 0; i < 60 * 30; i++) {
					const s = stepRun({ ...run, craft: away }, pilot, r);
					run = s.run;
					if (s.intruderFire?.shots.length) return s;
				}
				throw new Error('it never fired');
			};
			const fired = guns(ears);
			const made = fired.run.worldNoise!.filter((n) => n.world?.kind === 'guns');
			expect(made).toHaveLength(1);
			// Made by the lead, by its id (#1540).
			expect(made[0]!.world!.foe).toBe(fired.run.lead!.id);
			expect(made[0]!.at).toEqual(fired.run.lead!.position);
			// Tagged as the intruders' own (#1253).
			expect(made[0]!.world!.by).toBe('foe');
			// Its own guns do not send it looking: the next step, its lead is not a world sound.
			expect(stepRun(fired.run, pilot, ears).run.lead!.roam!.alert!.world).toBeUndefined();
			// Switched off, only the player is heard.
			expect(guns(deaf).run.worldNoise).toBeUndefined();
			expect(guns(deaf).run.noise!.some((n) => n.world)).toBe(false);
		});

		it('#1253: shooting up the city with the player far off, it raises no alert', () => {
			const ears = city({
				roam: roamRules(roamWorld(layout, cityWorld(layout)), undefined, null, ALERT)
			});
			let run = createRun(ears, 'chase', 150);
			run = { ...run, mode: { ...run.mode!, form: 'guardian', progress: 1 } } as typeof run;
			const away = { ...run.craft, position: { x: -9000, y: 300, z: -9000 } };
			let fired = 0;
			const alerts: string[] = [];
			for (let i = 0; i < 60 * 30; i++) {
				const s = stepRun({ ...run, craft: away }, pilot, ears);
				run = s.run;
				fired += s.intruderFire?.shots.length ?? 0;
				for (const e of s.events ?? []) if (e.kind === 'alert') alerts.push(e.level);
			}
			expect(fired).toBeGreaterThan(0);
			expect(alerts).toEqual([]);
			expect(run.lead!.roam!.alert!.state).toBe('unaware');
		});

		describe('shot from out of sight (#1486)', () => {
			const ears = city({
				roam: roamRules(roamWorld(layout, cityWorld(layout)), undefined, null, ALERT)
			});
			/** The intruder loose and unaware, the player in Guardian `range` metres off, beyond its sight. */
			function loose(range: number): Run {
				const run = createRun(ears, 'chase', 150);
				const it = startRoam({ ...run.lead!, travelled: lead.total }, ears.roam!);
				const at = it.position;
				const craft = { ...run.craft, position: { x: at.x + range, y: at.y, z: at.z } };
				return {
					...run,
					mode: { ...run.mode!, form: 'guardian', progress: 1 },
					craft,
					craftBefore: craft,
					lead: it
				} as Run;
			}
			const shot = (run: Run, shooter?: Vec3) =>
				applyHit(
					run,
					{
						victim: foeVictim(run, 0),
						hits: 1,
						damage: DAMAGE.round,
						...(shooter ? { shooter } : {})
					},
					ears
				).run;

			it.each([true, false])(
				'a hit interrupts a car inspection without revealing a hidden shooter (#2113, lab %s)',
				(learned) => {
					const run = loose(1000);
					const from = run.craft.position;
					const car = { ...from, x: from.x - 1010 };
					const lab = learned ? { policy, alarms: () => [{ at: car }] } : null;
					const r = { ...ears, roam: { ...ears.roam!, lab }, mien: MIEN, foeShields: FOE_SHIELDS };
					const pod = {
						...run.lead!,
						role: 'tactical' as const,
						orientation: { x: 0, y: 0, z: 0, w: 1 },
						walker: { stand: 13, grounded: true, stride: 0, hopMs: 5000 },
						mien: { ...createMien(1), hold: 'prod' as const, holdMs: 1500, holdOf: 2000, look: car }
					};
					const start = {
						...run,
						lead: pod,
						craft: { ...run.craft, position: { ...from, x: from.x + 500 } }
					};
					const hit = {
						victim: foeVictim(start, 0),
						damage: DAMAGE.round,
						shooter: from
					};
					const miss = applyHit(start, { ...hit, hits: 0 }, r).run;
					expect(stepRun(miss, pilot, r).run.lead!.mien?.hold).toBe('prod');
					for (const foeShields of [FOE_SHIELDS, null]) {
						const struck = applyHit(start, hit, { ...r, foeShields }).run;
						if (foeShields) {
							expect(struck.lead!.shield?.hitAt).toBe(start.clock);
							expect(struck.lead!.health.left).toBe(struck.lead!.health.max);
						} else expect(struck.lead!.health.left).toBeLessThan(pod.health.left);
						const next = stepRun(struck, pilot, r).run.lead!;
						expect(next.mien?.hold).toBeNull();
						expect(next.roam?.alert).toMatchObject({ state: 'heard', at: from, sees: false });
						expect(next.roam?.trial?.choice).toBe(learned ? 'search' : undefined);
						const facing = rotateVector(next.orientation, { x: 0, y: 0, z: 1 });
						expect(facing.x).toBeGreaterThan(0);
						expect(facing.x).toBeLessThan(1);
						// A burst while walking must not pin it in a fresh reaction each tick.
						let walking: Run = { ...start, lead: { ...pod, mien: createMien(1) } };
						for (let k = 0; k < 8; k++) {
							walking = stepRun(applyHit(walking, hit, { ...r, foeShields }).run, pilot, {
								...r,
								foeShields
							}).run;
							expect(walking.lead!.mien?.hold).toBeNull();
						}
						expect(rotateVector(walking.lead!.orientation, { x: 0, y: 0, z: 1 }).x).toBeGreaterThan(
							facing.x
						);
					}
				}
			);

			it('an unaware intruder hit from 1,000 m is heard, its point where the shot was fired, at once', () => {
				const run = loose(1000);
				expect(run.lead!.roam!.alert?.state ?? 'unaware').toBe('unaware');
				const from = run.craft.position;
				const hit = shot(run, from);
				expect(hit.lead!.roam!.alert!.state).toBe('heard');
				expect(hit.lead!.roam!.alert!.at).toEqual(from);
				// The step after, it still has it, and the step reports the ?.
				const next = stepRun(
					{ ...hit, craft: { ...hit.craft, position: { x: 0, y: 900, z: 0 } } },
					pilot,
					ears
				);
				expect(next.run.lead!.roam!.alert!.state).toBe('heard');
				expect(next.run.lead!.roam!.alert!.at).toEqual(from);
			});

			it('through the step: a salvo from beyond earshot turns it to where the craft fired from', () => {
				const r: RunRules = { ...ears, missiles: true };
				const start = loose(1000);
				const toward = lookRotation(sub(start.lead!.position, start.craft.position));
				let run: Run = {
					...start,
					mode: null,
					craft: { ...start.craft, orientation: toward, speed: 0 },
					missiles: createMissiles()
				} as Run;
				// Where the craft was as each missile left its rails.
				const fired: Vec3[] = [];
				let pressed = false;
				for (let k = 0; k < 60 * 12; k++) {
					// Held still on the nose: the lock first, then one press.
					const press: boolean = !pressed && !!run.missiles!.lock.locked;
					pressed ||= press;
					const still = {
						...start.craft,
						orientation: lookRotation(sub(run.lead!.position, start.craft.position)),
						speed: 0
					};
					const s = stepRun(
						{ ...run, craft: still, craftBefore: still },
						{ ...pilot, missile: () => press },
						r
					);
					if (s.missiles?.launched) fired.push(s.run.craft.position);
					run = s.run;
					if (
						run.lead!.roam!.alert?.state !== undefined &&
						run.lead!.roam!.alert.state !== 'unaware'
					)
						break;
				}
				expect(fired.length).toBeGreaterThan(0);
				const alert = run.lead!.roam!.alert!;
				expect(alert.state).toBe('heard');
				expect(fired).toContainEqual(alert.at);
				// From beyond its earshot of a launch, and the point is the shooter's, not the burst on it.
				expect(length(sub(alert.at!, run.lead!.position))).toBeGreaterThan(ALERT.hear.missile);
				// The burst's own sound on it, the step after, does not move it there.
				const after = stepRun(run, pilot, r).run.lead!.roam!.alert!;
				expect(after.state).toBe('heard');
				expect(after.at).toEqual(alert.at);
			});

			it('not hit, with the shooter outside earshot, it stays unaware', () => {
				let run = loose(1000);
				const far = run.craft;
				for (let i = 0; i < 60 * 2; i++) run = stepRun({ ...run, craft: far }, pilot, ears).run;
				expect(run.lead!.roam!.alert!.state).toBe('unaware');
				// A hit that is not the player's shot (a called strike's shell) sends it nowhere.
				expect(shot(run).lead!.roam!.alert!.state).toBe('unaware');
			});

			it('a heard intruder hit again moves its point to the new shot', () => {
				const first = { x: -1000, y: 50, z: 0 };
				const second = { x: 0, y: 50, z: 1200 };
				const run = shot(shot(loose(1000), first), second);
				expect(run.lead!.roam!.alert!.state).toBe('heard');
				expect(run.lead!.roam!.alert!.at).toEqual(second);
			});

			it('one that has spotted the player carries on, and deaf (`?hear=off`) nothing changes', () => {
				const run = loose(1000);
				const had = { ...createAlert(), state: 'spotted' as const, at: { x: 1, y: 2, z: 3 } };
				const spotted = {
					...run,
					lead: { ...run.lead!, roam: { ...run.lead!.roam!, alert: had } }
				};
				expect(shot(spotted, run.craft.position).lead!.roam!.alert).toBe(had);
				const deaf = city({ roam: roamRules(roamWorld(layout, cityWorld(layout))) });
				const hit = applyHit(
					run,
					{ victim: foeVictim(run, 0), damage: DAMAGE.round, shooter: run.craft.position },
					deaf
				).run;
				expect(hit.lead!.roam!.alert).toBeUndefined();
			});
		});

		describe('the shield, out of the fight (#692)', () => {
			const armed = city({
				roam: roamRules(roamWorld(layout, cityWorld(layout))),
				shield: defaultShieldTuning
			});
			/** Steps `seconds`, the craft held `place(run)` each step. */
			const hold = (place: (run: Run) => Run['craft']['position'], seconds: number) => {
				let run = createRun(armed, 'chase', 150);
				run = {
					...run,
					shield: { ...createShield(), spent: 3, hitAt: run.clock, calmAt: run.clock }
				};
				for (let i = 0; i < 60 * seconds; i++) {
					const s = stepRun(
						{ ...run, craft: { ...run.craft, position: place(run) } },
						pilot,
						armed
					);
					run = s.run;
				}
				return run;
			};

			it('comes back 2.5 s after the last hit with no foe in reach, silently (#706 B)', () => {
				const run = hold((r) => add(r.lead!.position, { x: 0, y: 1500, z: 0 }), 5);
				expect(shieldFraction(run.shield, run.clock, defaultShieldTuning)).toBeGreaterThan(0.4);
			});

			it('holds while a foe has a clear line on the machine, close above it', () => {
				const run = hold((r) => add(r.lead!.position, { x: 0, y: 60, z: 0 }), 5);
				expect(shieldFraction(run.shield, run.clock, defaultShieldTuning)).toBeCloseTo(0.4, 9);
			});
		});

		it('stays on its route with ?roam=off (no roam rules)', () => {
			let run = createRun(city(), 'chase', 150);
			run = { ...run, mode: { ...run.mode!, form: 'guardian', progress: 1 } } as typeof run;
			run = stepRun(run, pilot, city()).run;
			expect(run.lead!.roam ?? null).toBeNull();
		});
	});
});

describe('the parked Veritech and its spare (#451)', () => {
	const layout = cityLayout(7);
	const breach = ceilingBreach(layout);
	const route = leadRoute(breach, boulevardZ(layout, breach));
	const boulevard = layout.streets.find((s) => s.median > 0)!.at;
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const world = roamWorld(layout, cityWorld(layout));
	const r = rules({
		intro: null,
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		arrival: breach,
		lead: route,
		roam: deadlyRoam(roamRules(world, undefined, null, ALERT)),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
		},
		foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
		death: DEATH,
		meters: METERS,
		spare: { tuning: SPARE, bays: bayCandidates(layout), seed: 5 },
		gear: { tuning: { ...defaultGearTuning }, ground: { sealed: [street], open: [street] } }
	});
	const still: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		exit: () => false
	};
	/**
	 * Parked on the boulevard in plain sight, the pilot far off under a roof,
	 * and the intruder loose 200 m up the street.
	 */
	function parked(spares: number): Run {
		const run = createRun(r, 'chase', 150);
		const stand = defaultGuardianTuning.parkFootHeight;
		const at = { x: 0, y: stand, z: boulevard + 8 };
		const b = world.buildings.find((x) => x.top > 20 && x.lot.x0 > 600)!;
		const indoors = { x: (b.lot.x0 + b.lot.x1) / 2, y: 0, z: (b.lot.z0 + b.lot.z1) / 2 };
		const lead = startRoam(
			{ ...run.lead!, position: { x: 200, y: 48, z: boulevard }, travelled: route.total },
			r.roam!
		);
		const craft = {
			position: at,
			orientation: lookRotation({ x: 1, y: 0, z: 0 }),
			speed: 0
		};
		return {
			...run,
			arrival: { ...run.arrival!, phase: 'flight' },
			craft,
			craftBefore: craft,
			mode: {
				form: 'guardian',
				progress: 1,
				stand: 0,
				vy: 0,
				grounded: true,
				stride: 0,
				gait: 0,
				park: 1,
				canopy: 1
			},
			foot: onFootCode.createPilot(indoors, 0),
			footBefore: null,
			lead: { ...lead, roam: { ...lead.roam!, whim: 0.2, whimTarget: 0.2, whimMs: 1e9 } },
			hangar: { ...run.hangar!, spares }
		} as Run;
	}
	/** The spare as #451 had it, standing in Guardian and a target once up: `?sparewait=off`. */
	const standing: RunRules = { ...r, spare: { ...r.spare!, tuning: { ...SPARE, waits: false } } };
	function until(
		run: Run,
		done: (s: ReturnType<typeof stepRun>) => boolean,
		seconds = 60,
		rr: RunRules = r
	) {
		const seen = { fired: -1, hit: -1 };
		for (let i = 0; i < (seconds * 1000) / STEP_MS; i++) {
			const s = stepRun(run, still, rr);
			run = s.run;
			if (s.parked?.fired && seen.fired < 0) seen.fired = i;
			if (s.parked?.hit && seen.hit < 0) seen.hit = i;
			if (done(s)) return { run, step: s, seen };
		}
		throw new Error('it never happened');
	}

	it('sounds its damage warning once, on foot, one hit from MIA and under fire (#1173, #1269)', () => {
		// The hull's trouble (#441) and the attack on the parked machine (#451) are one burst: one warning.
		const start = { ...parked(1), death: { ...createDeath(), hits: DEATH.hullHits - 1, hitAt: 0 } };
		const plays: number[] = [];
		const causes: number[] = [];
		until(start, (s) => {
			if (s.alarm) plays.push(s.run.clock);
			if (s.run.alarmAt === s.run.clock) causes.push(s.run.clock);
			return !!s.parked?.lost;
		});
		expect(plays.length).toBeGreaterThanOrEqual(1);
		// Never twice inside a burst: each warning after the first follows a quiet gap with no reason at all.
		plays.slice(1).forEach((at) => {
			const before = causes.filter((c) => c < at).at(-1)!;
			expect(at - before).toBeGreaterThanOrEqual(ALARM.quietMs - 1e-6);
		});
		expect(plays.length).toBeLessThan(causes.length);
	});

	it('starts every run with one spare in the bays, and none without death', () => {
		expect(createRun(r, 'chase', 150).hangar).toMatchObject({ spares: 1, bay: null });
		expect(createRun({ ...r, death: null }, 'chase', 150).hangar).toBeNull();
		expect(createRun({ ...r, spare: null }, 'chase', 150).hangar).toBeNull();
	});

	it('is found and destroyed: the alert first, then the bay opens across the city', () => {
		// Protoculture has raised the shield to 7 hits this run (#444).
		const start = { ...parked(1), shield: { ...createShield(), capacity: 7 } };
		const before = start.craft.position;
		// As #451 had it: `?sparewait=off` (#674's kill switch), the spare stands in Guardian.
		const { run, step, seen } = until(start, (s) => !!s.parked?.lost, 60, standing);
		// It fired at the machine before a round of it landed.
		expect(seen.fired).toBeGreaterThanOrEqual(0);
		expect(seen.hit).toBeGreaterThanOrEqual(seen.fired);
		expect(step.parked!.lost).toMatchObject({ x: before.x, z: before.z });
		// Not the run's end: the spare is coming up at the bay, far off.
		expect(run.death.mia).toBeNull();
		expect(run.death.hits).toBe(0);
		expect(run.hangar!.spares).toBe(0);
		const bay = run.hangar!.bay!;
		const far = Math.hypot(bay.at.x - before.x, bay.at.z - before.z);
		expect(far).toBeGreaterThanOrEqual(SPARE.near);
		expect(far).toBeLessThanOrEqual(SPARE.far);
		expect(run.craft.position.x).toBeCloseTo(bay.at.x, 6);
		expect(run.craft.position.y).toBeLessThan(0);
		// Nearly empty: no missiles, the gun charged.
		expect(run.meters!.missiles.level).toBe(0);
		expect(run.meters!.gun.level).toBe(run.meters!.gun.max);
		// A full shield, as big as it had grown.
		expect(run.shield.capacity).toBe(7);
		expect(run.shield.spent).toBe(0);
		expect(run.foot).not.toBeNull();

		// The pilot at its feet: nobody boards it on the lift, even its last moment.
		let up: Run = {
			...run,
			foot: onFootCode.createPilot({ ...bay.at, x: bay.at.x + 6 }, 0)
		};
		const press = { ...still, exit: () => true };
		while (riseOf(bay, up.clock + STEP_MS).sink > 0.5) up = stepRun(up, still, standing).run;
		expect(riseOf(bay, up.clock + STEP_MS).up).toBe(false);
		expect(stepRun(up, press, standing).foot?.boarded ?? false).toBe(false);
		// Up, it stands on the street, and they climb in.
		up = steps(up, still, 60, standing);
		expect(up.mode!.form).toBe('guardian');
		expect(up.craft.position.y).toBeCloseTo(bay.at.y + defaultGuardianTuning.parkFootHeight, 3);
		// Not carried up on its nose (#523): still on the street beside it.
		expect(up.foot!.position.y).toBeCloseTo(bay.at.y, 3);
		expect(stepRun(up, press, standing).foot?.boarded).toBe(true);
	});

	it('with no spare left, losing it ends the run in MIA', () => {
		const { run, step } = until(parked(0), (s) => !!s.parked?.lost);
		expect(step.death?.mia).toBe(true);
		expect(run.death.mia).not.toBeNull();
		// The intruder's gun that did it, for the MIA camera to turn to (#771).
		expect(run.death.mia!.from).not.toBeNull();
		expect(run.hangar!.bay).toBeNull();
	});

	describe('the spare waits on its wheels until the pilot climbs in (#674)', () => {
		/** The first machine lost, and the spare all the way up its bay; the pilot still indoors. */
		function upSpare(): Run {
			let run = until(parked(1), (s) => !!s.parked?.lost).run;
			const bay = run.hangar!.bay!;
			while (!riseOf(bay, run.clock).up) run = stepRun(run, still, r).run;
			return steps(run, still, 30, r);
		}
		const spareUp = upSpare();
		const bay = spareUp.hangar!.bay!;
		const right = (run: Run) => rotateVector(run.craft.orientation, { x: 1, y: 0, z: 0 });
		const ahead = (run: Run) => rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
		/** The pilot beside its cockpit, on the street. */
		function beside(run: Run): Run {
			const side = right(run);
			const at = {
				x: run.craft.position.x - side.x * 3.6,
				y: bay.at.y,
				z: run.craft.position.z - side.z * 3.6
			};
			const pilot = onFootCode.createPilot(at, 0);
			return { ...run, foot: pilot, footBefore: pilot };
		}
		const flying = (throttle: number, over: Partial<RunInput> = {}): RunInput => ({
			...still,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle, boost: false }),
			...over
		});
		/** Climbed in, with the throttle where the pilot left it. */
		function boarded(throttle = 0.5): Run {
			const s = stepRun(beside(spareUp), flying(throttle, { exit: () => true }), r);
			expect(s.foot?.boarded).toBe(true);
			return s.run;
		}

		it('comes up as a Fighter on its gear, canopy open, nose square down the street', () => {
			const run = spareUp;
			expect(run.mode).toMatchObject({ form: 'fighter', progress: 0, stand: 0, canopy: 1 });
			expect(run.wheels).toEqual({ rolling: false, throttle: null });
			expect(run.craft.position.y).toBeCloseTo(bay.at.y + TAKEOFF.rideHeight, 6);
			expect(run.craft.position.x).toBeCloseTo(bay.at.x, 6);
			expect(run.craft.speed).toBe(0);
			expect(run.gear).toEqual({ down: true, extension: 1 });
			// Square on the bay, so it fits the opening on the way up.
			const f = ahead(run);
			expect(Math.abs(f.y)).toBeLessThan(1e-9);
			expect(Math.max(Math.abs(f.x), Math.abs(f.z))).toBeCloseTo(1, 9);
			expect(run.hangar!.untouched).toBe(true);
			// Cold and quiet with nobody in it: no burner, and no missiles from the pilot on foot.
			expect(runThrust(run, 0.5)).toBe(0);
			expect(missileReady(run)).toBe(false);
		});

		it('waits with its engines off, and they light once the pilot climbs in (#730)', () => {
			// Dark and silent up its bay, and on the way up.
			expect(engineLit(spareUp, SPARE)).toBe(false);
			expect(engineLit(beside(spareUp), SPARE)).toBe(false);
			let rising = until(parked(1), (s) => !!s.parked?.lost).run;
			rising = stepRun(rising, still, r).run;
			expect(rising.wheels).toBeTruthy();
			expect(engineLit(rising, SPARE)).toBe(false);
			// Climbed in: lit, idling on its brakes, then down the street.
			let run = boarded(0.5);
			expect(engineLit(run, SPARE)).toBe(true);
			expect(runThrust(run, 0.5)).toBe(0);
			run = stepRun(run, flying(0.8), r).run;
			expect(run.wheels?.rolling).toBe(true);
			expect(engineLit(run, SPARE)).toBe(true);
			expect(runThrust(run, 0.8)).toBeGreaterThan(0);
			// ?sparethrust=on: idling there as #674 had it.
			expect(engineLit(spareUp, { ...SPARE, cold: false })).toBe(true);
			// No spare rules, no change.
			expect(engineLit(spareUp, null)).toBe(true);
		});

		it('leaves every other machine running: the first one parked, and flying', () => {
			const first = parked(1);
			expect(first.foot).not.toBeNull();
			expect(engineLit(first, SPARE)).toBe(true);
			expect(engineLit(boarded(), SPARE)).toBe(true);
		});

		it('is no target before the pilot first climbs in: nothing sees it, fires on it or hurts it', () => {
			// The intruder loose in plain sight of it, 150 m down its runway.
			const f = ahead(spareUp);
			const lead = startRoam(
				{
					...spareUp.lead!,
					position: {
						x: bay.at.x + f.x * 150,
						y: 48,
						z: bay.at.z + f.z * 150
					},
					orientation: lookRotation({ x: -f.x, y: 0, z: -f.z })
				},
				r.roam!
			);
			let run: Run = {
				...spareUp,
				lead: { ...lead, roam: { ...lead.roam!, whim: 0.2, whimTarget: 0.2, whimMs: 1e9 } }
			};
			// The control: were it in their world, they would find it and open fire.
			const seen = until(
				{ ...run, hangar: { ...run.hangar!, untouched: false } },
				(s) => !!s.parked?.fired,
				40
			);
			expect(seen.step.parked!.fired).toBe(true);
			expect(quarryOf(run, SPARE).parked).toBeUndefined();
			for (let i = 0; i < (40 * 1000) / STEP_MS; i++) {
				const s = stepRun(run, still, r);
				run = s.run;
				expect(s.parked).toBeUndefined();
			}
			expect(run.death.hits).toBe(0);
			expect(run.death.mia).toBeNull();
			expect(run.shield.spent).toBe(0);
			expect(run.hangar!.firedAt).toBeNull();
			expect(run.craft.position).toEqual(spareUp.craft.position);
		});

		it('once boarded it is an ordinary Veritech: parked again, it can be found', () => {
			let run = boarded();
			expect(run.hangar!.untouched).toBe(false);
			expect(run.foot).toBeNull();
			// To Guardian on the spot, settled, and out again.
			run = stepRun(run, flying(0.5, { transform: () => true }), r).run;
			run = steps(run, flying(0.5), 120, r);
			expect(run.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
			const out = stepRun(run, flying(0.5, { exit: () => true }), r);
			expect(out.foot?.exited).toBe(true);
			expect(quarryOf(out.run, SPARE).parked).toBeDefined();
		});

		it('holds on its brakes, then takes off down the street at the throttle', () => {
			let run = boarded(0.5);
			expect(run.wheels).toEqual({ rolling: false, throttle: 0.5 });
			const start = run.craft.position;
			// The canopy shuts; it sits until asked.
			run = steps(run, flying(0.5), 60, r);
			expect(run.craft.position).toEqual(start);
			expect(run.mode!.canopy).toBe(0);
			// Throttle up: it rolls, and lifts off.
			let rolled = 0;
			let n = 0;
			while (run.wheels && n++ < 400) {
				run = stepRun(run, flying(0.8), r).run;
				rolled = Math.hypot(run.craft.position.x - start.x, run.craft.position.z - start.z);
				// On its wheels all the way, the pivot rising only with the nose (#2507).
				const up = wheelHeight(run.craft.orientation) - TAKEOFF.rideHeight;
				if (run.wheels) expect(run.craft.position.y).toBeCloseTo(start.y + up, 9);
			}
			expect(run.wheels).toBeNull();
			expect(n * STEP_MS).toBeLessThan(5000);
			expect(rolled).toBeGreaterThan(60);
			expect(rolled).toBeLessThan(200);
			// Down its runway, and flying: climbing out at flying speed.
			const f = ahead(spareUp);
			const along = (run.craft.position.x - start.x) * f.x + (run.craft.position.z - start.z) * f.z;
			expect(along).toBeCloseTo(rolled, 3);
			expect(run.craft.speed).toBeGreaterThanOrEqual(TAKEOFF.rotate);
			run = steps(run, flying(0.8), 120, r);
			expect(run.craft.position.y).toBeGreaterThan(start.y + 20);
			expect(run.mode!.form).toBe('fighter');
		});

		it('boost starts the roll too, and a press to Guardian stands it on its feet', () => {
			const run = steps(
				boarded(),
				flying(0.5, { intent: () => ({ ...flying(0.5).intent(), boost: true }) }),
				20,
				r
			);
			expect(run.wheels!.rolling).toBe(true);
			expect(run.craft.speed).toBeGreaterThan(0);
			let g = stepRun(boarded(), flying(0.5, { transform: () => true }), r).run;
			expect(g.wheels).toBeNull();
			g = steps(g, flying(0.5), 120, r);
			expect(g.mode).toMatchObject({ form: 'guardian', progress: 1, grounded: true });
			const foot = defaultGuardianTuning.footHeight;
			const sole =
				g.craft.position.y - (g.mode!.park > 0 ? defaultGuardianTuning.parkFootHeight : foot);
			expect(sole).toBeCloseTo(bay.at.y, 1);
		});

		describe('fires no missile while its wheels are on the street (#1140)', () => {
			const rm: RunRules = { ...r, missiles: true };
			/** Missiles aboard: the pods, and a full bay of salvos. */
			const armed = (run: Run): Run => ({
				...run,
				missiles: createMissiles(),
				meters: { ...run.meters!, bay: 'salvo', missiles: { ...run.meters!.missiles, level: 3 } }
			});
			const firing = (throttle: number): RunInput => flying(throttle, { missile: () => true });
			/** Steps on, holding the missile button, counting what went. */
			function hold(run: Run, input: RunInput, n: number, until?: (run: Run) => boolean) {
				let launched = 0;
				let salvos = 0;
				let empty = 0;
				// What went on a step that ended with its wheels still on the street.
				let onWheels = 0;
				for (let k = 0; k < n && !until?.(run); k++) {
					const s = stepRun(run, input, rm);
					run = s.run;
					launched += s.missiles?.launched ?? 0;
					if (s.missiles?.salvo) salvos++;
					if (s.missiles?.empty) empty++;
					if (s.missiles && run.wheels) onWheels++;
				}
				return { run, launched, salvos, empty, onWheels };
			}

			it('on its brakes: held for seconds, nothing launches, nothing is spent, nothing locks', () => {
				const run = armed(boarded(0.5));
				expect(run.mode).toMatchObject({ form: 'fighter', progress: 0 });
				expect(airborne(run)).toBe(false);
				expect(missileReady(run)).toBe(false);
				const out = hold(run, firing(0.5), 180);
				expect(out.run.wheels).toEqual({ rolling: false, throttle: 0.5 });
				expect(out).toMatchObject({ launched: 0, salvos: 0, empty: 0 });
				expect(out.run.meters!.missiles.level).toBe(3);
				expect(out.run.missiles!.salvos).toBe(0);
				expect(out.run.missiles!.lock.progress).toBe(0);
			});

			it('nothing on the take-off roll until the wheels leave the street, then a press fires', () => {
				const rolled = hold(armed(boarded(0.5)), firing(0.8), 400, (run) => !run.wheels);
				expect(rolled.run.wheels).toBeNull();
				// Not a missile, a salvo or an empty click while the wheels are down...
				expect(rolled.onWheels).toBe(0);
				// ...and the press still held fires the step it rotates, off the street.
				expect(rolled.salvos).toBeLessThanOrEqual(1);
				expect(airborne(rolled.run)).toBe(true);
				expect(missileReady(rolled.run)).toBe(true);
				const up = hold(rolled.run, firing(0.8), 60);
				expect(rolled.salvos + up.salvos).toBe(1);
				expect(rolled.launched + up.launched).toBeGreaterThan(0);
				expect(up.run.meters!.missiles.level).toBe(2);
			});
			it('back on its wheels, it cannot fire again until it is off them', () => {
				const flown = hold(armed(boarded(0.5)), flying(0.8), 400, (run) => !run.wheels).run;
				expect(missileReady(flown)).toBe(true);
				const down: Run = { ...flown, wheels: { rolling: true, throttle: 0.8 } };
				expect(airborne(down)).toBe(false);
				expect(missileReady(down)).toBe(false);
			});

			it('leaves Guardian on its feet and the pilot on foot as they were: no missiles', () => {
				const g = steps(
					stepRun(boarded(), flying(0.5, { transform: () => true }), r).run,
					still,
					120,
					r
				);
				expect(g.mode).toMatchObject({ form: 'guardian', progress: 1 });
				expect(airborne(g)).toBe(true);
				expect(missileReady(armed(g))).toBe(false);
				expect(missileReady(armed(beside(spareUp)))).toBe(false);
			});
		});
	});
});

describe('the space run holding its black for the arrival (#215)', () => {
	const r = rules({ intro: null, autopilot: { ...defaultAutopilotTuning }, arrives: true });
	const at = (ms: number) => ({ ...createRun(r, 'title'), mission: ended(ms) });

	it('offers no replay while it waits: the city is coming', () => {
		expect(canReplay(at(DOORS_MS + 3000))).toBe(false);
		expect(endingVisual(DOORS_MS + 3000, true, true).prompt).toBe(false);
	});

	it('falls back to the replay if the city never comes', () => {
		expect(canReplay(at(DOORS_MS + DOORS_HOLD_MS + ARRIVAL_STALL_MS))).toBe(true);
	});

	it('still waits 12 s after the doors, where a slow city load used to offer the replay (#904)', () => {
		expect(canReplay(at(DOORS_MS + DOORS_HOLD_MS + 12_000 + STEP_MS))).toBe(false);
		expect(canReplay(at(DOORS_MS + DOORS_HOLD_MS + 20_000))).toBe(false);
	});

	it('is due once the doors have shut and the black is all the way down', () => {
		expect(arrivalDue(at(DOORS_MS))).toBe(false);
		const black = (ms: number) => endingVisual(ms, true, true).black;
		let ms = DOORS_MS;
		while (black(ms) < 1) ms += STEP_MS;
		expect(arrivalDue(at(ms))).toBe(true);
		expect(arrivalDue({ ...at(ms), arrives: false })).toBe(false);
	});
});

describe('slipstream in the run (#267)', () => {
	const tail = { x: 0, y: 0, z: -80 };
	const chase = (phase: 'chase' | 'free-flight'): MissionState => ({
		...entryMission(),
		phase,
		travelled: 0,
		intruder: {
			position: { x: 0, y: 0, z: 0 },
			orientation: { x: 0, y: 0, z: 0, w: 1 },
			visible: true
		}
	});
	const idle: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
	};
	/** n steps with the craft and the intruder held where they are, so only the speed and the wake move. */
	function hold(r: RunRules, phase: 'chase' | 'free-flight', n: number, at = tail): Run {
		let run: Run = {
			...createRun(r, 'title'),
			mission: chase(phase),
			craft: { ...createRun(r, 'title').craft, position: at, speed: 100 }
		};
		for (let i = 0; i < n; i++) {
			const next = stepRun(run, idle, r).run;
			run = { ...next, mission: chase(phase), craft: { ...next.craft, position: at } };
		}
		return run;
	}
	const on = () => rules({ intro: null, slipstream: SLIPSTREAM });
	const cruise = defaultTuning.minSpeed + 0.5 * (defaultTuning.maxSpeed - defaultTuning.minSpeed);

	it('raises the target speed up to 15% over about a second in the chase', () => {
		const half = hold(on(), 'chase', 30);
		expect(half.wake).toBeGreaterThan(0.4);
		expect(half.wake).toBeLessThan(0.6);
		const full = hold(on(), 'chase', 600);
		expect(full.wake).toBe(1);
		expect(full.craft.speed).toBeCloseTo(cruise * 1.15, 1);
		expect(runThrust(full, 0.5, 1)).toBeGreaterThan(runThrust(full, 0.5));
	});

	it('does nothing outside the chase', () => {
		const run = hold(on(), 'free-flight', 600);
		expect(run.wake).toBe(0);
		expect(run.craft.speed).toBeCloseTo(cruise, 1);
	});

	it('does nothing out of the cone, and fades once it leaves it', () => {
		const out = hold(on(), 'chase', 600, { x: 60, y: 0, z: -80 });
		expect(out.wake).toBe(0);
		const full = hold(on(), 'chase', 600);
		const gone = {
			...full,
			mission: chase('chase'),
			craft: { ...full.craft, position: { x: 60, y: 0, z: -80 } }
		};
		const after = steps(gone, idle, 15, on());
		expect(after.wake).toBeGreaterThan(0.4);
		expect(after.wake).toBeLessThan(0.6);
	});

	it('changes nothing with the toggle off', () => {
		const off = rules({ intro: null });
		const run = hold(off, 'chase', 600);
		expect(run.wake).toBeUndefined();
		expect(run.craft.speed).toBeCloseTo(cruise, 1);
		const explicit = hold(rules({ intro: null, slipstream: null }), 'chase', 600);
		expect(explicit.craft).toEqual(run.craft);
		expect(Object.keys(explicit)).toEqual(Object.keys(run));
	});
});

describe('Battloid crouches in the run (#689, #1108)', () => {
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const coverRules = (ground: Box[]) =>
		rules({
			intro: null,
			spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			guardian: {
				tuning: { ...defaultGuardianTuning },
				ground,
				step: stepGuardian,
				aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
			},
			foot: { tuning: PILOT, world: { near: () => ground }, code: onFootCode }
		});
	/**
	 * G on the `g` steps, the stick forward on the `walk` steps, C held on the
	 * `crouch` steps, Battloid's hold on step 0.
	 */
	function player(script: {
		g?: number[];
		walk?: number[];
		crouch?: (step: number) => boolean;
		stand?: boolean;
		fire?: boolean;
	}) {
		let step = -1;
		let held = 0;
		return {
			launch: () => false,
			intent: () => {
				step++;
				const pitch = script.walk?.includes(step) ? -1 : 0;
				const crouch = script.crouch?.(step) ?? false;
				return {
					pitch,
					yaw: 0,
					roll: 0,
					throttle: 0.5,
					boost: false,
					...(crouch ? { crouch } : {})
				};
			},
			transform: () => false,
			hold: () => !!script.stand && held++ === 0,
			exit: () => script.g?.includes(step) ?? false,
			fire: () => !!script.fire,
			foot: () => onFootCode.STAND_STILL
		} satisfies RunInput;
	}
	const go = (run: Run, input: RunInput, n: number, r: RunRules) => {
		let exited = 0;
		for (let i = 0; i < n; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.foot?.exited) exited++;
		}
		return { run, exited };
	};
	/** A Battloid stood on an open street, nothing near it. */
	function stood(ground: (at: { x: number; z: number }) => Box[] = () => []) {
		const landed = coverRules([street]);
		const up = go(createRun(landed, 'deck'), player({ stand: true }), 60 * 8, landed).run;
		expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		const r = coverRules([street, ...ground(up.craft.position)]);
		return { run: up, r };
	}
	const always = () => true;

	it('C held kneels it in the open, the pivot down to footHeight; let go, it stands', () => {
		const { run, r } = stood();
		const down = go(run, player({ crouch: always }), 60, r).run;
		expect(down.foot).toBeNull();
		expect(down.mode?.cover).toBe(true);
		expect(down.craft.position.y).toBeCloseTo(defaultCoverTuning.footHeight, 3);
		expect(runInCover(down)).toBe(true);
		const up = go(down, player({}), 60, r).run;
		expect(up.mode?.cover).toBe(false);
		expect(up.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
	});

	it('moving stands it up, held or not', () => {
		const { run, r } = stood();
		const down = go(run, player({ crouch: always }), 60, r).run;
		const moved = go(down, player({ crouch: always, walk: [0, 1, 2] }), 3, r).run;
		expect(moved.mode?.cover).toBe(false);
		expect(runInCover(moved)).toBe(false);
	});

	it('facing a wall, G gets out: there is no take-cover offer any more', () => {
		const { run, r } = stood((p) => [box({ x: p.x, y: 10, z: p.z + 10 }, { x: 30, y: 10, z: 2 })]);
		const out = go(run, player({ g: [0] }), 30, r);
		expect(out.exited).toBe(1);
		expect(out.run.mode?.cover).toBeFalsy();
	});

	it('on its knee, G does not get out: it stands first', () => {
		const { run, r } = stood();
		const down = go(run, player({ crouch: always }), 60, r).run;
		expect(go(down, player({ crouch: always, g: [0] }), 30, r).exited).toBe(0);
	});

	it('with ?crouch=off, C does nothing', () => {
		const { run, r } = stood();
		const off: RunRules = {
			...r,
			guardian: { ...r.guardian!, tuning: { ...r.guardian!.tuning, cover: null } }
		};
		const held = go(run, player({ crouch: always }), 60, off).run;
		expect(held.mode?.cover).toBeFalsy();
		expect(held.craft.position.y).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
	});
});

describe('Battloid’s thruster hop in the run (#705)', () => {
	const street: Box = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
	const hopRules = (hop = true) =>
		rules({
			intro: null,
			spawn: { position: { x: 0, y: 30, z: 0 }, orientation: { x: 0, y: 0, z: 0, w: 1 } },
			mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
			guardian: {
				tuning: { ...defaultGuardianTuning, ...(hop ? {} : { hop: null }) },
				ground: [street],
				step: stepGuardian
			}
		});
	/** Battloid's hold on step 0, the jump's press on the `hop` steps. */
	function player(hop: number[] = [], stand = false) {
		let step = -1;
		let held = 0;
		return {
			launch: () => false,
			intent: () => {
				step++;
				return {
					pitch: 0,
					yaw: 0,
					roll: 0,
					throttle: 0.5,
					boost: false,
					...(hop.includes(step) ? { hop: true } : {})
				};
			},
			transform: () => false,
			hold: () => stand && held++ === 0
		} satisfies RunInput;
	}
	function go(run: Run, input: RunInput, n: number, r: RunRules) {
		let hops = 0;
		let top = -Infinity;
		let thud = 0;
		for (let i = 0; i < n; i++) {
			const s = stepRun(run, input, r);
			run = s.run;
			if (s.guardian?.hopped) hops++;
			thud = Math.max(thud, s.guardian?.landed ?? 0);
			top = Math.max(top, run.craft.position.y);
		}
		return { run, hops, top, thud };
	}
	const stood = (r: RunRules) => {
		const up = go(createRun(r, 'deck'), player([], true), 60 * 8, r).run;
		expect(up.mode).toMatchObject({ form: 'battloid', stand: 1, grounded: true });
		return up;
	};

	it('a press hops a standing Battloid, and it comes down with a thud', () => {
		const r = hopRules();
		const out = go(stood(r), player([0]), 60 * 5, r);
		expect(out.hops).toBe(1);
		expect(out.top - defaultBattloidTuning.footHeight).toBeGreaterThan(10);
		expect(out.thud).toBeGreaterThan(defaultGuardianTuning.thudSpeed);
		expect(out.run.mode).toMatchObject({ form: 'battloid', grounded: true });
	});

	it('does nothing with `?hop=off`', () => {
		const r = hopRules(false);
		const out = go(stood(r), player([0]), 60 * 2, r);
		expect(out.hops).toBe(0);
		expect(out.top).toBeCloseTo(defaultBattloidTuning.footHeight, 3);
	});
});

describe('the craft and the space intruder collide (#903)', () => {
	const flat = { x: 0, y: 0, z: 0, w: 1 };
	/** The chase with the intruder flying a straight line from `start` along `heading` (unit). */
	function chaseAlong(
		start: { x: number; y: number; z: number },
		heading: { x: number; y: number; z: number }
	): MissionState {
		const path = buildPath([
			start,
			add(start, scale(heading, 4000)),
			add(start, scale(heading, 8000))
		]);
		return {
			...createMission(),
			phase: 'chase',
			path,
			travelled: 0,
			breachAt: path.total * 2,
			intruder: { position: start, orientation: lookRotation(heading), visible: true }
		};
	}
	const full: RunInput = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 1, boost: false })
	};
	const on = () =>
		rules({ intro: null, ram: RAM, shield: { ...defaultShieldTuning }, intruderAi: null });
	/** n steps from a craft at the origin flying +Z at `speed`: what happened. */
	function collide(mission: MissionState, speed: number, n: number, r = on()) {
		let run: Run = {
			...createRun(r, 'title'),
			mission,
			missionBefore: mission,
			craft: { position: { x: 0, y: 0, z: 0 }, orientation: flat, speed }
		};
		run = { ...run, craftBefore: run.craft };
		let closest = Infinity;
		let hits = 0;
		let rams = 0;
		for (let i = 0; i < n; i++) {
			const step = stepRun(run, full, r);
			run = step.run;
			if (step.hit) hits++;
			if (step.ram) rams++;
			const foe = run.mission.intruder!.position;
			closest = Math.min(closest, length(sub(run.craft.position, foe)));
		}
		return { run, closest, hits, rams };
	}
	const reach = defaultGrazeTuning.radius + RAM.foeRadius;
	const headOn = () => chaseAlong({ x: 0, y: 0, z: 150 }, { x: 0, y: 0, z: -1 });

	it('bounces them apart head-on, never overlapping, with one hit on both shields', () => {
		const { run, closest, hits, rams } = collide(headOn(), 200, 30);
		expect(closest).toBeGreaterThanOrEqual(reach - 1e-6);
		expect(hits).toBe(1);
		expect(rams).toBe(1);
		// The player's shield took it; the intruder's health too.
		expect(shieldFraction(run.shield, run.clock, defaultShieldTuning)).toBeLessThan(1);
		expect(run.intruderHealth.left).toBeLessThan(run.intruderHealth.max);
		// Each was bounced back the way it came.
		expect(run.ram!.craftDrift.z).toBeLessThan(0);
		expect(run.ram!.foeOffset.z).toBeGreaterThan(0);
	});

	it('costs more the faster they close', () => {
		const hard = collide(headOn(), 200, 30).run;
		// Overtaking it from behind: 200 against its 110, 90 m/s closing.
		const soft = collide(chaseAlong({ x: 0, y: 0, z: 40 }, { x: 0, y: 0, z: 1 }), 200, 60).run;
		const lost = (r: Run) => r.intruderHealth.max - r.intruderHealth.left;
		expect(lost(soft)).toBeGreaterThan(0);
		expect(lost(hard)).toBeGreaterThan(lost(soft) * 2);
		const drained = (r: Run) => 1 - shieldFraction(r.shield, r.clock, defaultShieldTuning);
		expect(drained(hard)).toBeGreaterThan(drained(soft) * 2);
	});

	it('flies through as before without the rule', () => {
		const { closest, rams } = collide(headOn(), 200, 30, rules({ intro: null, intruderAi: null }));
		expect(rams).toBe(0);
		expect(closest).toBeLessThan(reach);
	});

	it('lets the knocked intruder ease back onto its own course', () => {
		let { run } = collide(headOn(), 200, 30);
		let peak = 0;
		for (let i = 0; i < 300; i++) {
			run = stepRun(run, full, on()).run;
			peak = Math.max(peak, length(run.ram!.foeOffset));
		}
		expect(peak).toBeGreaterThan(5);
		expect(length(run.ram!.foeOffset)).toBeLessThan(peak / 10);
	});
});

describe('everything the player takes, a share off (#1241)', () => {
	it('drains the machine shield by 0.985 of each hit, at the one damage path', () => {
		expect(INCOMING).toBe(0.985);
		const armed = rules({ shield: defaultShieldTuning });
		const run = createRun(armed, 'chase');
		const direction = { x: 0, y: 0, z: 1 };
		const struck = applyHit(
			run,
			{ victim: { kind: 'machine' }, damage: 1, flare: { strength: 1, direction } },
			armed
		);
		const whole = strikeShield(
			run.shield,
			{ strength: 1, direction, damage: 1 },
			run.clock,
			defaultShieldTuning
		);
		const share = strikeShield(
			run.shield,
			{ strength: 1, direction, damage: INCOMING },
			run.clock,
			defaultShieldTuning
		);
		expect(struck.run.shield).toEqual(share.shield);
		expect(struck.run.shield).not.toEqual(whole.shield);
	});
});
