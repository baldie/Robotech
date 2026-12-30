import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { defaultShieldTuning, shieldCapacity } from '../collision/shield';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { ALERT } from '../guide/alert';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { METERS } from '../meters/meters';
import { lookRotation } from '../mission/sequencer';
import { defaultMissionTuning } from '../mission/sequencer';
import * as onFootCode from '../onfoot';
import { PILOT } from '../onfoot';
import { STEP_MS } from '../loop';
import {
	buildingFell,
	createRun,
	silenceStereo,
	stageSong,
	stepRun,
	useOffer,
	type Run,
	type RunInput,
	type RunRules
} from '../run';
import { length, scale, sub, type Vec3 } from '../math';
import { createLearned, loadRegultMind } from '../mind/learned';
import { createBody, REGULT } from '../mind/regult';
import {
	beatOver,
	CASSETTE,
	type CassetteTuning,
	createCassette,
	cutsceneOn,
	holdPoint,
	playDisc,
	songOn,
	stereoStands,
	takeDisc
} from './cassette';
import { lockWarned } from '../body/foes';
import { BOSS_MOVES, createBoss } from '../foes/bossMoves';
import { PODS } from '../foes/pods';
import { createWaves, WAVES } from '../waves/waves';
import type { CassetteSites, Shop } from './sites';
import { clearLine } from './songRun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = roamWorld(layout, cityWorld(layout));

const shop = (building: number, at: Vec3): Shop => ({
	building,
	door: {
		a: [at.x - 1, at.z + 2.6],
		b: [at.x + 1, at.z + 2.6],
		out: [0, 1],
		y0: 0,
		y1: 2.4,
		shop: true,
		street: true
	},
	at,
	out: { x: 0, z: 1 },
	sign: 'RADIO',
	top: 0.758,
	yaw: 0
});
// Fakes: the tape beside where the pilot stands, the stereo a short walk on.
const sites: CassetteSites = {
	stores: [shop(1, { x: 20, y: 0, z: boulevard - 30 })],
	stereos: [shop(2, { x: 60, y: 0, z: boulevard - 30 })]
};

const r: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: breach,
	lead: route,
	roam: roamRules(world, undefined, null, ALERT),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: (craft) => ({ origin: craft.position, direction: { x: 0, y: 0, z: 1 } })
	},
	foot: { tuning: PILOT, world: { near: () => [street] }, code: onFootCode },
	shield: defaultShieldTuning,
	meters: METERS,
	// No beat (#748) and no insert click (#881) here: these watch what the song does once it is
	// noticed; the beat and the click have their own below.
	cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, leadMs: 0, insertMs: 0 } }
};
/** The same, with the song's beat alone first (#748), but no insert click (#881). */
const beat: RunRules = {
	...r,
	cassette: { sites, tops: () => 0, tuning: { ...CASSETTE, insertMs: 0 } }
};
/** As it ships: the disc's insert click (#881), then the song, its beat alone first. */
const shipped: RunRules = { ...r, cassette: { sites, tops: () => 0, tuning: CASSETTE } };

/** Parked on the boulevard, the pilot out at `at`, the intruder loose `away` metres up the street. */
function standing(at: Vec3, away = 300, over: Partial<Run> = {}): Run {
	const run = createRun(r, 'chase', 150);
	const lead = startRoam(
		{ ...run.lead!, position: { x: away, y: 48, z: boulevard }, travelled: route.total },
		r.roam!
	);
	const craft = {
		position: { x: 0, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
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
		foot: onFootCode.createPilot(at, 0),
		footBefore: null,
		lead,
		...over
	} as Run;
}

const press = (on: number[]): RunInput => {
	let step = -1;
	return {
		launch: () => false,
		intent: () => {
			step++;
			return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
		},
		exit: () => on.includes(step),
		foot: () => onFootCode.STAND_STILL
	};
};

function go(run: Run, input: RunInput, n: number, rules: RunRules = r) {
	const seen = { taken: 0, played: 0, silenced: 0, ended: 0, boarded: 0, fired: 0 };
	for (let i = 0; i < n; i++) {
		const s = stepRun(run, input, rules);
		run = s.run;
		if (s.cassette?.taken) seen.taken++;
		if (s.cassette?.played) seen.played++;
		if (s.cassette?.silenced) seen.silenced++;
		if (s.cassette?.ended) seen.ended++;
		if (s.foot?.boarded) seen.boarded++;
		if (s.intruderFire?.shots.length) seen.fired++;
	}
	return { run, seen };
}

describe("Minmei's cassette in a run (#450)", () => {
	it('starts on its shelf every run, and not at all with it off', () => {
		expect(createRun(r, 'chase', 150).cassette).toMatchObject({ phase: 'shelf' });
		expect(createRun({ ...r, cassette: null }, 'chase', 150).cassette).toBeUndefined();
	});

	it('is taken with the context press beside it: a tick on every bar, as protoculture', () => {
		const run = standing(sites.stores[0]!.at);
		const base = run.meters!;
		const { run: after, seen } = go(run, press([0]), 2);
		expect(seen.taken).toBe(1);
		expect(after.cassette!.phase).toBe('carried');
		expect(after.meters!.missiles.max).toBe(base.missiles.max + 1);
		expect(after.meters!.gun.max).toBe(base.gun.max + 1);
		expect(shieldCapacity(after.shield, defaultShieldTuning)).toBe(
			defaultShieldTuning.capacity + 1
		);
		// Still on foot: the press was the tape's, not Get in.
		expect(after.foot).not.toBeNull();
	});

	it('reached in for by a Battloid, long after the tap was let go, owes no tap (#3938)', () => {
		const at = sites.stores[0]!.at;
		const craft = {
			position: { x: at.x, y: defaultGuardianTuning.battloid.footHeight, z: at.z + 9 },
			orientation: lookRotation({ x: 0, y: 0, z: -1 }),
			speed: 0
		};
		const start = standing(at, 300, {
			craft,
			craftBefore: craft,
			foot: null,
			mode: {
				form: 'battloid',
				progress: 1,
				stand: 1,
				vy: 0,
				grounded: true,
				stride: 0,
				gait: 0,
				park: 0,
				canopy: 0
			}
		});
		expect(useOffer(start, r)).toBe('reach');
		// Use down for five ticks, then let go as a tap.
		let step = -1;
		const tap: RunInput = {
			...press([]),
			intent: () => {
				step++;
				return { pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false };
			},
			exit: () => step === 0,
			exitTap: () => step === 5
		};
		const early = go(start, tap, 10);
		expect(early.seen.taken, 'the hand is still on its way').toBe(0);
		const { run: after, seen } = go(early.run, tap, 100);
		expect(seen.taken).toBe(1);
		expect(after.cassette!.phase).toBe('carried');
		expect(after.tapOwed, 'no button is down, so the next tap is the player’s').toBeFalsy();
	});

	it('is played on the stereo: the tick spent, and the Zentraedi in earshot transfixed, the cutscene on it', () => {
		let run = go(standing(sites.stores[0]!.at), press([0]), 2).run;
		run = { ...run, foot: onFootCode.createPilot(sites.stereos[0]!.at, 0) };
		const { run: on, seen } = go(run, press([0]), 1);
		expect(seen.played).toBe(1);
		expect(on.cassette).toMatchObject({ phase: 'playing', playedAt: run.clock + STEP_MS });
		expect(on.meters!.gun.max).toBe(METERS.gun.base);
		expect(shieldCapacity(on.shield, defaultShieldTuning)).toBe(defaultShieldTuning.capacity);
		expect(on.lead!.transfix!.state).toBe('held');
		expect(on.cassette!.shot!.foe).toBe(on.lead!.id); // the lead, by its id (#1540)
		// The cutscene: the pilot stands still and the press does nothing.
		const walking: RunInput = {
			...press([0, 5]),
			foot: () => ({ ...onFootCode.STAND_STILL, forward: 1 })
		};
		const watched = go(on, walking, 30).run;
		expect(watched.foot!.position.x).toBeCloseTo(on.foot!.position.x, 5);
		expect(watched.foot!.position.z).toBeCloseTo(on.foot!.position.z, 5);
		// Held, it never fires, and comes to stand before the shop.
		const later = go(on, press([]), (40_000 / STEP_MS) | 0);
		expect(later.seen.fired).toBe(0);
		const hold = holdPoint(sites.stereos[0]!, 0);
		expect(later.run.lead!.position.x).toBeCloseTo(hold.x, 1);
		expect(later.run.lead!.position.z).toBeCloseTo(hold.z, 1);
		expect(later.run.cassette!.phase).toBe('playing');
	});

	it('plays alone a beat before the Zentraedi notice it and the cutscene cuts to one (#748)', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = go(run, press([0]), 1, beat).run;
		expect(run.cassette!.phase).toBe('playing');
		const at = run.cassette!.playedAt!;
		// The beat: the song plays, nobody has noticed, no cutscene, the pilot free to walk.
		const steps = Math.round(CASSETTE.leadMs / STEP_MS);
		const walking: RunInput = {
			...press([]),
			foot: () => ({ ...onFootCode.STAND_STILL, forward: 1 })
		};
		const during = go(run, walking, steps - 2, beat).run;
		expect(during.lead!.transfix).toBeUndefined();
		expect(during.cassette!.shot).toBeNull();
		expect(cutsceneOn(during.cassette, during.clock, CASSETTE)).toBe(false);
		expect(
			Math.hypot(
				during.foot!.position.x - run.foot!.position.x,
				during.foot!.position.z - run.foot!.position.z
			)
		).toBeGreaterThan(0.5);
		// Then, its beat out, the nearest turns to it and the cutscene is on it.
		run = go(run, press([]), steps, beat).run;
		expect(run.clock - at).toBeCloseTo(CASSETTE.leadMs, 3);
		expect(run.lead!.transfix!.state).toBe('held');
		expect(run.lead!.transfix!.ms).toBe(0);
		expect(run.cassette!.shot!.foe).toBe(run.lead!.id); // the lead, by its id (#1540)
		expect(cutsceneOn(run.cassette, run.clock, CASSETTE)).toBe(true);
		expect(cutsceneOn(run.cassette, at + CASSETTE.leadMs + CASSETTE.cutsceneMs, CASSETTE)).toBe(
			false
		);
	});

	it('puts the disc in with its click first: the song, and everything timed off it, start when the click ends (#881)', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		const before = run.clock;
		const pressed = go(run, press([0]), 1, shipped);
		run = pressed.run;
		// The press: the disc is in (the tick spent, the display lit), the click plays...
		expect(pressed.seen.played).toBe(1);
		expect(run.cassette!.phase).toBe('playing');
		const pressAt = before + STEP_MS;
		expect(run.clock).toBeCloseTo(pressAt, 6);
		// ...and the song is set to start when the click ends, its whole length on.
		expect(CASSETTE.insertMs).toBe(425);
		const songAt = run.cassette!.playedAt!;
		expect(songAt - pressAt).toBeCloseTo(CASSETTE.insertMs, 6);
		// While the click plays: no song, so nobody hears it.
		expect(songOn(run.cassette, run.clock)).toBe(false);
		const clickSteps = Math.ceil(CASSETTE.insertMs / STEP_MS);
		const clicking = go(run, press([]), clickSteps - 1, shipped).run;
		expect(clicking.clock).toBeLessThan(songAt);
		expect(songOn(clicking.cassette, clicking.clock)).toBe(false);
		expect(clicking.lead!.transfix).toBeUndefined();
		// The click over: the song is on, and its beat (#748) counts from here, not the press.
		const sung = go(clicking, press([]), 1, shipped).run;
		expect(sung.clock).toBeGreaterThanOrEqual(songAt);
		expect(songOn(sung.cassette, sung.clock)).toBe(true);
		expect(beatOver(sung.cassette, pressAt + CASSETTE.leadMs, CASSETTE)).toBe(false);
		// Nobody notices until the beat has played out after the song started...
		const beatSteps = Math.ceil((songAt + CASSETTE.leadMs - sung.clock) / STEP_MS);
		const waiting = go(sung, press([]), beatSteps - 1, shipped).run;
		expect(waiting.clock - songAt).toBeLessThan(CASSETTE.leadMs);
		expect(waiting.lead!.transfix).toBeUndefined();
		expect(cutsceneOn(waiting.cassette, waiting.clock, CASSETTE)).toBe(false);
		// ...then the nearest turns to it (#786's hold starts its clock now) and the cutscene is on it.
		const heard = go(waiting, press([]), 1, shipped).run;
		expect(heard.clock - songAt).toBeGreaterThanOrEqual(CASSETTE.leadMs - 1e-6);
		expect(heard.clock - songAt).toBeLessThan(CASSETTE.leadMs + STEP_MS);
		expect(heard.lead!.transfix!.state).toBe('held');
		expect(heard.lead!.transfix!.ms).toBe(0);
		expect(heard.cassette!.shot!.foe).toBe(heard.lead!.id); // the lead, by its id (#1540)
		expect(cutsceneOn(heard.cassette, heard.clock, CASSETTE)).toBe(true);
		expect(
			cutsceneOn(heard.cassette, songAt + CASSETTE.leadMs + CASSETTE.cutsceneMs + 1, CASSETTE)
		).toBe(false);
	});

	it('cuts the click short with the stereo: blown up before the song starts, it never plays (#881)', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = go(run, press([0]), 1, shipped).run;
		run = buildingFell(run, shipped, sites.stereos[0]!.building);
		expect(run.cassette!.phase).toBe('silent');
		run = go(run, press([]), Math.ceil(CASSETTE.insertMs / STEP_MS) + 2, shipped).run;
		expect(songOn(run.cassette, run.clock)).toBe(false);
	});

	it('leaves a Zentraedi out of earshot be, and takes it when it comes within', () => {
		let run = standing(sites.stereos[0]!.at, sites.stereos[0]!.at.x + CASSETTE.earshot + 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = go(run, press([0]), 1).run;
		expect(run.cassette!.phase).toBe('playing');
		expect(run.lead!.transfix).toBeUndefined();
		expect(run.cassette!.shot).toBeNull();
		run = { ...run, lead: { ...run.lead!, position: { x: 400, y: 48, z: boulevard } } };
		run = go(run, press([]), 1).run;
		expect(run.lead!.transfix!.state).toBe('held');
	});

	it('only staggers the boss, which comes back angrier: it has you, its guns cool', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = { ...run, lead: { ...run.lead!, role: 'boss' } };
		run = go(run, press([0]), 1).run;
		expect(run.lead!.transfix!.state).toBe('reeling');
		run = go(run, press([]), Math.ceil(CASSETTE.staggerMs / STEP_MS) + 1).run;
		expect(run.lead!.transfix!.state).toBe('woken');
		expect(run.lead!.roam!.alert!.state).toBe('spotted');
		expect(run.lead!.roam!.ammo).toBe(1);
		// And the song never holds it again.
		run = go(run, press([]), 10).run;
		expect(run.lead!.transfix!.state).toBe('woken');
	});

	it('warns of the boss lock the song catches her in until her salvo leaves (#3105)', () => {
		const rules: RunRules = { ...r, waves: WAVES, bossMoves: BOSS_MOVES };
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		const { roam, health, ...boss } = run.lead!;
		run = {
			...run,
			waves: { ...createWaves(), index: 1 },
			lead: {
				...boss,
				role: 'boss',
				health: { ...health, left: health.max / 2 },
				boss: createBoss(1),
				roam: {
					...roam!,
					alert: { ...roam!.alert!, state: 'spotted', sees: true, at: run.foot!.position }
				}
			}
		};
		// Played half way through her lock.
		const input = press([Math.round(BOSS_MOVES.lockMs / 2 / STEP_MS)]);
		const said: { kind: string; clock: number }[] = [];
		let reeled = false;
		for (let i = 0; i < 600 && said.at(-1)?.kind !== 'salvo'; i++) {
			const s = stepRun(run, input, rules);
			run = s.run;
			for (const e of s.events ?? [])
				if (e.kind === 'lock' || e.kind === 'salvo') said.push({ kind: e.kind, clock: run.clock });
			reeled ||= run.lead!.transfix?.state === 'reeling';
			// From the step she locks on to the one her swarm leaves, and no other.
			expect(lockWarned(run), `step ${i}`).toBe(said.at(-1)?.kind === 'lock');
		}
		expect(reeled).toBe(true);
		expect(said.map((e) => e.kind)).toEqual(['lock', 'salvo']);
		expect(said[1]!.clock - said[0]!.clock).toBeGreaterThan(CASSETTE.staggerMs);
		// An escort's lock warns as the lead's does; one shot down mid-lock does not.
		const locked = { ...run.lead!, boss: { ...run.lead!.boss!, bay: 'lock' as const } };
		const downed = { ...locked, health: { ...locked.health, left: 0 } };
		expect(lockWarned({ lead: null, waves: { escorts: [locked] } })).toBe(true);
		expect(lockWarned({ lead: downed })).toBe(false);
	});

	it('wakes a held Zentraedi where it stands when it is shot, its learned mind too (#749)', async () => {
		// A Regult the learned mind walked off to look into a sound, its body
		// still there, before the song took it to the shop.
		const learned = createLearned(await loadRegultMind(), layout, () => []);
		// Its body where it stands on the street (#786): its soles at the spot, its stand over them.
		const spot = holdPoint(sites.stereos[0]!, 0);
		const hold = { ...spot, y: spot.y + REGULT.stand };
		const rl: RunRules = {
			...r,
			roam: { ...r.roam!, learned },
			guardian: {
				...r.guardian!,
				aim: (craft) => ({
					origin: craft.position,
					direction: scale(sub(hold, craft.position), 1 / length(sub(hold, craft.position)))
				})
			}
		};
		const base = standing(sites.stereos[0]!.at, 300, {
			cassette: playDisc(takeDisc(createCassette(sites), 0), 0, 0)
		});
		const at = base.lead!.position;
		const lead = {
			...base.lead!,
			role: 'tactical' as const,
			walker: { stand: REGULT.stand, grounded: true, stride: 0, hopMs: 0 },
			roam: {
				...base.lead!.roam!,
				mind: {
					body: {
						...createBody(at.x, at.y, at.z, 0),
						heard: { x: at.x, z: at.z, age: 0, alarm: false }
					},
					quietMs: null
				}
			}
		};
		let run: Run = { ...base, lead, foot: null };
		const still: RunInput = { ...press([]), fire: () => false };
		for (let i = 0; i < Math.floor(40_000 / STEP_MS); i++) run = stepRun(run, still, rl).run;
		expect(run.lead!.transfix!.state).toBe('held');
		expect(run.lead!.position.x).toBeCloseTo(hold.x, 1);
		expect(run.lead!.position.z).toBeCloseTo(hold.z, 1);
		// Shot: it wakes, and every step on it is a step from where it stood.
		const firing: RunInput = { ...press([]), fire: () => true };
		let woke = false;
		for (let i = 0; i < 120; i++) {
			const was = run.lead!.position;
			run = stepRun(run, firing, rl).run;
			woke ||= run.lead!.transfix!.state === 'woken';
			expect(length(sub(run.lead!.position, was))).toBeLessThan(2);
		}
		expect(woke).toBe(true);
	});

	it('goes silent with the stereo, and every held Zentraedi wakes', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = go(run, press([0]), 2).run;
		expect(run.lead!.transfix!.state).toBe('held');
		const blown = silenceStereo(run);
		expect(blown.cassette!.phase).toBe('silent');
		expect(blown.lead!.transfix!.state).toBe('woken');
		// It fires again, and the song never holds it again.
		const after = go(blown, press([]), 10).run;
		expect(after.lead!.transfix!.state).toBe('woken');
		expect(silenceStereo(after)).toBe(after);
	});

	it('goes silent when the stereo’s building comes down, and only then (#454)', () => {
		let run = standing(sites.stereos[0]!.at, 300, {
			cassette: takeDisc(createCassette(sites), 0)
		});
		run = go(run, press([0]), 2).run;
		expect(run.lead!.transfix!.state).toBe('held');
		expect(buildingFell(run, r, sites.stores[0]!.building)).toBe(run);
		const fallen = buildingFell(run, r, sites.stereos[0]!.building);
		expect(fallen.cassette!.phase).toBe('silent');
		expect(fallen.lead!.transfix!.state).toBe('woken');
		expect(buildingFell(fallen, r, sites.stereos[0]!.building)).toBe(fallen);
	});

	it('loses the tape with the record store before it is found (#531)', () => {
		const run = standing(sites.stores[0]!.at, 300, {});
		expect(run.cassette!.phase).toBe('shelf');
		const lost = buildingFell(run, r, sites.stores[0]!.building);
		expect(lost.cassette!.phase).toBe('silent');
		// Nothing more to take, and nothing to play.
		expect(buildingFell(lost, r, sites.stores[0]!.building)).toBe(lost);
	});

	// #786 (David): "mezmerized intruders should be standing on the ground in front of the radio, not floating in mid air".
	it('brings every held battle pod down from high over the street onto its own spot on its feet (#786)', () => {
		const spots = [0, 1, 2].map((k) => holdPoint(sites.stereos[0]!, k));
		const rp: RunRules = {
			...r,
			pods: PODS,
			waves: WAVES,
			cassette: {
				sites,
				tops: () => 0,
				spots: [spots],
				tuning: { ...CASSETTE, raptureGruntMs: 1e9 }
			}
		};
		const start = createRun(rp, 'chase', 150);
		const escort = { ...start.lead!, role: 'tactical' as const };
		let run = stageSong({ ...start, waves: { ...start.waves!, escorts: [escort, escort] } }, rp);
		const foes = () => [run.lead!, ...run.waves!.escorts];
		// High in the air when the song takes them.
		expect(foes().every((f) => f.position.y > 100)).toBe(true);
		for (let i = 0; i < Math.floor(90_000 / STEP_MS); i++) run = stepRun(run, press([]), rp).run;
		const stood = foes();
		expect(stood).toHaveLength(3);
		for (const f of stood) {
			expect(f.transfix?.state).toBe('held');
			expect(f.walker?.grounded).toBe(true);
			// Soles on the street.
			expect(f.position.y - f.walker!.stand).toBeCloseTo(0, 3);
			// On one of the spots before the shop.
			expect(spots.some((p) => Math.hypot(p.x - f.position.x, p.z - f.position.z) < 0.1)).toBe(
				true
			);
		}
		// Each its own.
		for (let i = 0; i < 3; i++)
			for (let j = i + 1; j < 3; j++)
				expect(
					Math.hypot(
						stood[i]!.position.x - stood[j]!.position.x,
						stood[i]!.position.z - stood[j]!.position.z
					)
				).toBeGreaterThanOrEqual(CASSETTE.holdSpread - 0.01);
	});
	it('runs a pod down the streets to its spot, round the buildings, its feet landing as it goes (#892)', () => {
		const tops = (x: number, z: number) => {
			let top = 0;
			for (const b of layout.buildings) {
				const l = b.lot;
				if (x >= l.x0 && x <= l.x1 && z >= l.z0 && z <= l.z1)
					for (const part of b.parts) top = Math.max(top, part.y1);
			}
			return top;
		};
		const rp: RunRules = {
			...r,
			pods: PODS,
			waves: WAVES,
			cassette: {
				sites,
				tops,
				tuning: { ...CASSETTE, leadMs: 0, raptureGruntMs: 1e9 },
				streets: world
			}
		};
		const start = createRun(rp, 'chase', 150);
		// On its feet at an intersection blocks off, buildings between it and the shop.
		const hold = holdPoint(sites.stereos[0]!, 0);
		const corners = world.xs.flatMap((x) => world.zs.map((z) => ({ x, y: 13, z })));
		const at = corners.find(
			(c) =>
				Math.hypot(c.x - hold.x, c.z - hold.z) > 250 &&
				Math.hypot(c.x - hold.x, c.z - hold.z) < 600 &&
				!clearLine(c, hold, tops)
		)!;
		const pod = {
			...startRoam({ ...start.lead!, position: at, before: at, travelled: route.total }, rp.roam!),
			walker: { stand: 13, grounded: true, stride: 0, hopMs: 9000 }
		};
		let run: Run = {
			...standing(sites.stereos[0]!.at),
			lead: pod,
			cassette: playDisc(takeDisc(createCassette(sites), 0), 0, 0)
		};
		let s = stepRun(run, press([]), rp);
		run = s.run;
		const way = run.lead!.transfix!.route!;
		expect(way.length).toBeGreaterThan(2);
		let feet = 0;
		for (let k = 0; k < Math.floor(60_000 / STEP_MS); k++) {
			const was = run.lead!.position;
			s = stepRun(run, press([]), rp);
			run = s.run;
			feet += s.events?.filter((e) => e.kind === 'step' || e.kind === 'land').length ?? 0;
			const now = run.lead!.position;
			// Its route is the one worked out when it heard the song.
			expect(run.lead!.transfix!.route).toBe(way);
			// On the street, never over a building's lot.
			expect(now.y).toBeCloseTo(13, 3);
			expect(tops((was.x + now.x) / 2, (was.z + now.z) / 2)).toBe(0);
		}
		expect(run.lead!.position.x).toBeCloseTo(hold.x, 1);
		expect(run.lead!.position.z).toBeCloseTo(hold.z, 1);
		// A footfall every stride it ran.
		expect(feet).toBeGreaterThan(Math.floor(run.lead!.walker!.stride / 9) - 2);
		expect(feet).toBeGreaterThan(10);
	});
});

describe("Minmei's song as a timed rapture (#1969)", () => {
	/** `r`, with the song's numbers changed: short raptures and a short song keep these quick. */
	const tuned = (over: Partial<CassetteTuning>, at: CassetteSites = sites): RunRules => ({
		...r,
		cassette: { ...r.cassette!, sites: at, tuning: { ...r.cassette!.tuning, ...over } }
	});
	const steps = (ms: number) => Math.ceil(ms / STEP_MS) + 1;

	it('holds a Zentraedi for its rapture, then lets it go, and that boombox never holds it again', () => {
		const rules = tuned({ raptureGruntMs: 2000 });
		let run = standing(sites.stereos[0]!.at, 300, { cassette: takeDisc(createCassette(sites), 0) });
		run = go(run, press([0]), 1, rules).run;
		expect(run.lead!.transfix).toMatchObject({ state: 'held', forMs: 2000 });
		expect(run.lead!.caughtBy).toEqual([0]);
		run = go(run, press([]), steps(2000), rules).run;
		expect(run.lead!.transfix!.state).toBe('woken');
		// The song plays on, and it walks in earshot: immune.
		expect(run.cassette!.phase).toBe('playing');
		run = go(run, press([]), 60, rules).run;
		expect(run.lead!.transfix!.state).toBe('woken');
	});

	it('lets a newcomer be caught with its own full countdown, and another boombox catch a freed one once', () => {
		const two: CassetteSites = {
			stores: [sites.stores[0]!, sites.stores[0]!],
			stereos: [sites.stereos[0]!, shop(3, { x: 60, y: 0, z: boulevard + 600 })]
		};
		const rules = tuned({ raptureGruntMs: 2000 }, two);
		const playOn = (j: number) => playDisc(takeDisc(createCassette(two), 0), j, 0);
		// Caught by boombox 0 before: its song passes it by.
		const freed = standing(sites.stereos[0]!.at, 300, { cassette: playOn(0) });
		const immune = { ...freed, lead: { ...freed.lead!, caughtBy: [0] } };
		expect(go(immune, press([]), 2, rules).run.lead!.transfix).toBeUndefined();
		// Never caught by boombox 1: its song takes it, for a full rapture.
		const other = go({ ...immune, cassette: playOn(1) }, press([]), 2, rules).run;
		expect(other.lead!.transfix).toMatchObject({ state: 'held', forMs: 2000 });
		expect(other.lead!.caughtBy).toEqual([0, 1]);
	});

	it('gives stronger foes a shorter rapture', () => {
		const at = (role: 'tactical' | 'officer' | 'armour' | 'siege') => {
			let run = standing(sites.stereos[0]!.at, 300, {
				cassette: takeDisc(createCassette(sites), 0)
			});
			run = { ...run, lead: { ...run.lead!, role } };
			return go(run, press([0]), 1).run.lead!.transfix!.forMs;
		};
		expect(at('tactical')).toBe(40_000);
		expect(at('officer')).toBe(25_000);
		expect(at('armour')).toBe(25_000);
		expect(at('siege')).toBe(15_000);
	});

	it('plays the song once in full, then stops: every held Zentraedi wakes, and the boombox stands', () => {
		const rules = tuned({ songMs: 3000 });
		let run = standing(sites.stereos[0]!.at, 300, { cassette: takeDisc(createCassette(sites), 0) });
		run = go(run, press([0]), 1, rules).run;
		expect(run.lead!.transfix!.state).toBe('held');
		const { run: after, seen } = go(run, press([]), steps(3000), rules);
		expect(seen.ended).toBe(1);
		expect(after.cassette!.phase).not.toBe('playing');
		expect(songOn(after.cassette, after.clock)).toBe(false);
		expect(stereoStands(after.cassette!, 0)).toBe(true);
		expect(after.lead!.transfix!.state).toBe('woken');
		// It never loops: no second end, and nobody held again.
		const later = go(after, press([]), 120, rules);
		expect(later.seen.ended).toBe(0);
		expect(later.run.lead!.transfix!.state).toBe('woken');
	});

	it('plays for the recording’s whole length as it ships', () => {
		expect(CASSETTE.songMs).toBe(390_000);
	});
});
