import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { TIERS } from '../combat/damage';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld, startRoam } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, missileTarget, stepRun, type Run, type RunInput, type RunRules } from '../run';
import {
	WAVES,
	canGoEndless,
	waveFoes,
	msSinceVictory,
	victorious,
	type WaveEvents
} from './waves';
import { applyAct } from '../net/acts';
import { createLoopback, createNetClient, startRun, type RunStart } from '../net';
import { pickWaves } from './waves';
import { viewOf } from '../net/view';
import { createWorld, SOLO } from '../players/world';
import type { RunStep } from '../run';
import { DEATH } from '../death/death';
import { killShot } from '../net/probes';
import { foeLook, PODS } from '../foes/pods';
import { CRAFTS } from '../craft';
import { existsSync } from 'node:fs';
import { POD_WALK } from '../foes/podGait';
import { LOOK_AROUND, pickLookAround } from '../foes/lookAround';
import { rotateVector, type Vec3 } from '../math';
import { METERS } from '../meters/meters';
import { scoreOf } from '../score/score';
import { postRefusal } from '../score/board';
import { FOE_SHIELDS, type FoeShieldTuning } from '../combat/foeShield';
import { fighterAim } from '../gun/gun';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });

function rules(over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: breach,
		lead: route,
		roam: roamRules(roamWorld(layout, cityWorld(layout))),
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		waves: WAVES,
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const pilot: RunInput = { launch: () => false, intent: () => level };
const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });

/** Steps on until `done`, gathering the waves' events. */
function until(run: Run, r: RunRules, done: (run: Run) => boolean, cap = 60 * 120) {
	const events: WaveEvents[] = [];
	for (let i = 0; i < cap && !done(run); i++) {
		const step = stepRun(run, pilot, r);
		if (step.waves) events.push(step.waves);
		run = step.run;
	}
	return { run, events };
}

describe('the waves in a run (#447)', () => {
	it('start at the first wave, its lead the battle pod you followed in, at the grunt tier', () => {
		const run = createRun(rules(), 'chase', 150);
		expect(run.waves).toMatchObject({ index: 0, phase: 'fighting', escorts: [] });
		expect(run.lead!.health.max).toBe(TIERS.grunt);
		// Off, the one intruder at the leader tier, as before.
		const off = createRun(rules({ waves: null }), 'chase', 150);
		expect(off.waves).toBeNull();
		expect(off.lead!.health.max).toBe(TIERS.leader);
		// Nor in space.
		expect(createRun(rules(), 'deck').waves).toBeNull();
	});

	it('bring the next wave through the ceiling once the first is down, and it takes to the streets', () => {
		const r = rules();
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		const broke = until(run, r, (now) => now.waves!.index === 1);
		const kinds = broke.events.map((e) =>
			e.cleared !== null ? 'cleared' : e.rumble ? 'rumble' : 'breach'
		);
		expect(kinds).toEqual(['cleared', 'rumble', 'breach']);
		run = broke.run;
		expect(run.lead!.drop).not.toBeNull();
		expect(run.waves!.escorts).toHaveLength(2);
		// Every one of them falls through the hole and roams.
		const loose = until(
			run,
			r,
			(now) => !now.lead!.drop && now.waves!.escorts.every((e) => !e.drop),
			60 * 15
		).run;
		for (const foe of [loose.lead!, ...loose.waves!.escorts]) {
			expect(foe.roam).toBeTruthy();
			expect(foe.position.y).toBeLessThan(breach.hole.y);
		}
		// Each roams its own way.
		const later = until(loose, r, () => false, 60 * 6).run;
		const [a, b, c] = [later.lead!, ...later.waves!.escorts].map((f) => f.position);
		expect(
			Math.hypot(a!.x - b!.x, a!.z - b!.z) + Math.hypot(b!.x - c!.x, b!.z - c!.z)
		).toBeGreaterThan(5);
	});

	it('with the battle pods on (#448), the pods walk the streets once loose, the boss still flies', () => {
		const r = rules({ pods: PODS });
		let run = createRun(r, 'arrival', 150);
		// The intruder you followed in: a tactical pod, loose (#499) and on its legs.
		expect(run.lead!.role).toBe('tactical');
		expect(run.lead!.walker).toBeTruthy();
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => now.waves!.index === 1).run;
		const loose = until(
			run,
			r,
			(now) => !now.lead!.drop && now.waves!.escorts.every((e) => !e.drop),
			60 * 15
		).run;
		// Down on the street a while later: the officer's pod and its two tactical pods.
		const later = until(loose, r, () => false, 60 * 12).run;
		for (const foe of [later.lead!, ...later.waves!.escorts]) {
			expect(foe.walker).toBeTruthy();
			expect(foe.position.y).toBeLessThan(foe.walker!.stand + 20);
		}
		// Off, nobody walks.
		const off = createRun(rules(), 'arrival', 150);
		expect(off.lead!.walker).toBeUndefined();
	});

	it('with the pods looking around (#805), a walker carries its gaze, within its arc', () => {
		const r = rules({ pods: PODS, lookAround: LOOK_AROUND });
		const run = until(createRun(r, 'arrival', 150), r, () => false, 60 * 3).run;
		const gaze = run.lead!.gaze;
		expect(gaze).toBeTruthy();
		expect(Math.abs(gaze!.yaw)).toBeLessThanOrEqual(LOOK_AROUND.alertArc);
		// The kill switch (`?lookaround=off`): inert, no gaze, the body drawn in line.
		for (const search of ['?lookaround=off']) {
			const off = rules({ pods: PODS, lookAround: pickLookAround(search) });
			const lead = until(createRun(off, 'arrival', 150), off, () => false, 60).run.lead!;
			expect(lead.walker).toBeTruthy();
			expect(lead.gaze).toBeUndefined();
			expect(foeLook(lead, PODS, POD_WALK).gaze).toBeUndefined();
		}
	});

	it('aims the missiles at the foe off the nose, an escort as well as the lead', () => {
		const r = rules();
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => now.waves!.index === 1).run;
		run = until(
			run,
			r,
			(now) => !now.lead!.drop && now.waves!.escorts.every((e) => !e.drop),
			60 * 15
		).run;
		const escort = run.waves!.escorts[0]!;
		// Point the craft straight at the first escort.
		const to = {
			x: escort.position.x - run.craft.position.x,
			y: escort.position.y - run.craft.position.y,
			z: escort.position.z - run.craft.position.z
		};
		const n = Math.hypot(to.x, to.y, to.z);
		const yaw = Math.atan2(to.x / n, to.z / n);
		const pitch = -Math.asin(to.y / n);
		const cy = Math.cos(yaw / 2),
			sy = Math.sin(yaw / 2),
			cp = Math.cos(pitch / 2),
			sp = Math.sin(pitch / 2);
		const aimed: Run = {
			...run,
			craft: { ...run.craft, orientation: { x: cy * sp, y: sy * cp, z: -sy * sp, w: cy * cp } }
		};
		expect(missileTarget(aimed)).toEqual(escort.position);
	});

	it('says where every foe a dumbfire brings down was, for each wreck’s scorch (#788)', () => {
		const r = rules({ meters: METERS });
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => now.waves!.index === 1).run;
		run = until(
			run,
			r,
			(now) => !now.lead!.drop && now.waves!.escorts.every((e) => !e.drop),
			60 * 15
		).run;
		// Inside the hold (#971 S3: a body is kept inside its bounds), mid-air.
		const middle = { x: 0, y: 120, z: 0 };
		run = {
			...run,
			craft: { ...run.craft, position: middle },
			craftBefore: { ...run.craft, position: middle }
		};
		// The three of the wave bunched 200 m off the nose, each one hit from down.
		const ahead = rotateVector(run.craft.orientation, { x: 0, y: 0, z: 1 });
		const side = rotateVector(run.craft.orientation, { x: 1, y: 0, z: 0 });
		const at = (k: number) => ({
			// Side by side across the line of fire, never inside each other (#971 S3:
			// bodies are pushed apart): the dumbfire bursts on the first it meets (#1540).
			x: run.craft.position.x + ahead.x * 200 + side.x * (k - 1) * 9,
			y: run.craft.position.y + ahead.y * 200,
			z: run.craft.position.z + ahead.z * 200 + side.z * (k - 1) * 9
		});
		const nearlyDown = (foe: Lead, k: number): Lead => ({
			...foe,
			position: at(k),
			before: at(k),
			health: { ...foe.health, left: 1 }
		});
		let cur: Run = {
			...run,
			lead: nearlyDown(run.lead!, 0),
			waves: { ...run.waves!, escorts: run.waves!.escorts.map((e, i) => nearlyDown(e, i + 1)) },
			meters: { ...run.meters!, bay: 'dumbfire' }
		};
		let downed: readonly Vec3[] = [];
		for (let k = 0; k < 120 && !downed.length; k++) {
			const step = stepRun(cur, { ...pilot, missile: () => k === 0 }, r);
			cur = step.run;
			downed = (step.events ?? []).flatMap((e) => (e.kind === 'down' ? [e.at] : []));
		}
		expect(downed).toHaveLength(3);
		// Each where it was hit: in the bunch, give or take their few steps on.
		for (const p of downed)
			expect(Math.hypot(p.x - at(1).x, p.y - at(1).y, p.z - at(1).z)).toBeLessThan(60);
		expect(new Set(downed.map((p) => `${p.x},${p.z}`)).size).toBe(3);
	});

	it('ends in victory after the third wave, the world held under the stamp', () => {
		// The pods on, as in a normal run (#448): each role wears its own model.
		const r = rules({ pods: PODS });
		let run = createRun(r, 'chase', 150);
		for (let wave = 0; wave < WAVES.lineup.length; wave++) {
			run = until(run, r, (now) => now.waves!.index === wave).run;
			// Bring every foe of the wave down.
			run = {
				...run,
				lead: down(run.lead!),
				waves: { ...run.waves!, escorts: run.waves!.escorts.map(down) }
			};
			if (wave === 1) expect(run.lead!.role).toBe('officer');
			// The third wave is a Torrak's (#2252): the boss comes at wave 12.
			if (wave === 2) expect(run.lead!.role).toBe('siege');
			if (wave === 2) expect(run.lead!.health.max).toBe(TIERS.siege);
			// The boss wears Miriya's Queadluun-Rau (#1289); the power armour
			// (the Meltrandi David picked before, #1151) is `?pods=off`'s.
			if (wave === 2) {
				const boss = { ...run.lead!, role: 'boss' as const };
				expect(foeLook(boss, PODS).model).toBe('miriya');
				expect(foeLook(boss, null).model).toBe('queadluun');
				expect(existsSync('public/assets/kits/queadluun/scene.glb')).toBe(true);
				expect(CRAFTS.queadluun.model).toBe('meltrandi');
				expect(existsSync('public/assets/meltrandi/slice/scene.gltf')).toBe(true);
			}
		}
		const won = until(run, r, (now) => now.waves!.phase === 'won', 60 * 2);
		expect(won.events.some((e) => e.won)).toBe(true);
		run = until(won.run, r, () => false, Math.ceil(WAVES.victoryMs / (1000 / 60)) + 2).run;
		const craft = run.craft.position;
		const held = until(run, r, () => false, 30).run;
		expect(held.craft.position).toEqual(craft);
	});
});

describe('dying in the won window (#1570)', () => {
	it('ends the run one way only: MIA, never MIA and the victory stamp together', () => {
		const r = rules({ pods: PODS, death: DEATH });
		let run = createRun(r, 'chase', 150);
		// The boss has just fallen: the won window is open, the stamp not yet down.
		run = { ...run, waves: { ...run.waves!, phase: 'won', phaseMs: 0, escorts: [] } };
		run = until(run, r, () => false, 5).run;
		expect(victorious(run.waves, r.waves)).toBe(false);
		// The pilot dies inside the window.
		run = killShot(run, r, { x: 0, y: 2, z: 20 });
		expect(run.death.mia).not.toBeNull();
		// Long past victoryMs.
		run = until(run, r, () => false, Math.ceil(WAVES.victoryMs / (1000 / 60)) + 120).run;
		expect(run.death.mia).not.toBeNull();
		expect(victorious(run.waves, r.waves) && !!run.death.mia).toBe(false);
		expect(msSinceVictory(run.waves, r.waves)).toBeNull();
	});
});

describe('endless waves after victory (#1590)', () => {
	const r = rules({ pods: PODS, death: DEATH });
	/** A run with the boss down and the victory stamp landed, `kills` foes downed on the way. */
	function stamped(kills = 7): Run {
		const run = createRun(r, 'chase', 150);
		return {
			...run,
			lead: down(run.lead!),
			waves: {
				...run.waves!,
				index: 2,
				phase: 'won',
				phaseMs: WAVES.victoryMs + WAVES.promptMs,
				escorts: [],
				kills
			}
		};
	}
	function steps(run: Run, n: number) {
		const out: RunStep[] = [];
		for (let i = 0; i < n; i++) {
			const step = stepRun(run, pilot, r);
			out.push(step);
			run = step.run;
		}
		return { run, out };
	}

	it('the endless act lifts the stamp and the fourth wave breaks in from the endless waves', () => {
		const won = stamped();
		expect(canGoEndless(won.waves, r.waves)).toBe(true);
		const run = applyAct(won, r, { kind: 'endless' });
		expect(run.waves).toMatchObject({ phase: 'quiet', endless: {} });
		expect(victorious(run.waves, r.waves)).toBe(false);
		const broke = until(run, r, (now) => now.waves!.index === 3, 60 * 40).run;
		expect(broke.waves!.phase).toBe('fighting');
		expect([broke.lead, ...broke.waves!.escorts].map((f) => f!.role)).toEqual(
			waveFoes(r.waves!, 3, broke.waves!).map((s) => s.role)
		);
		// Mid-run the act does nothing.
		expect(applyAct(broke, r, { kind: 'endless' })).toBe(broke);
	});

	it('death ends the run and says so once, with the score inputs: kills and time', () => {
		let run = applyAct(stamped(7), r, { kind: 'endless' });
		run = steps(run, 30).run;
		run = killShot(run, r, { x: 0, y: 2, z: 20 });
		expect(run.death.mia).not.toBeNull();
		const { out } = steps(run, 120);
		const overs = out.filter((s) => s.over);
		expect(overs).toHaveLength(1);
		expect(overs[0]!.over).toMatchObject({ why: 'mia', kills: 7, wave: 3, endless: true });
		expect(overs[0]!.over!.ms).toBeGreaterThan(0);
		expect(overs[0]!.over!.ms).toBe(run.clock);
	});

	it('quitting from ESC ends the run the same way, the world held', () => {
		let run = applyAct(stamped(4), r, { kind: 'endless' });
		run = steps(run, 30).run;
		const quit = applyAct(run, r, { kind: 'quit' });
		const { run: after, out } = steps(quit, 60);
		const overs = out.filter((s) => s.over);
		expect(overs).toHaveLength(1);
		expect(overs[0]!.over).toMatchObject({ why: 'quit', kills: 4, endless: true });
		expect(overs[0]!.over!.ms).toBe(quit.clock);
		expect(after.waves!.over).toBe('quit');
		// Held: nothing moves under it.
		expect(after.craft.position).toEqual(out[0]!.run.craft.position);
		// Outside an endless run there is nothing to quit.
		const plain = createRun(r, 'chase', 150);
		expect(applyAct(plain, r, { kind: 'quit' })).toBe(plain);
	});

	it("the run over carries its score (#1589): from kills, the foes' worth and the sim clock", () => {
		let run = applyAct(stamped(5), r, { kind: 'endless' });
		run = { ...run, waves: { ...run.waves!, worth: 5 * TIERS.heavy } };
		run = steps(run, 30).run;
		const quit = applyAct(run, r, { kind: 'quit' });
		const over = steps(quit, 5).out.find((s) => s.over)!.over!;
		expect(over).toMatchObject({ kills: 5, worth: 5 * TIERS.heavy });
		expect(over.score).toBe(scoreOf({ kills: 5, worth: 5 * TIERS.heavy, ms: quit.clock }));
		expect(over.score).toBeGreaterThan(0);
	});

	it('a death in the three-wave run reports its run over too, for the high scores (#1589)', () => {
		let run = createRun(r, 'chase', 150);
		run = killShot(run, r, { x: 0, y: 2, z: 20 });
		const overs = steps(run, 30).out.filter((s) => s.over);
		expect(overs).toHaveLength(1);
		expect(overs[0]!.over).toMatchObject({ why: 'mia', kills: 0, wave: 1, endless: false });
	});
});

describe('a short honest run makes the board (#2709)', () => {
	/** Wave one's pod gunned down from Fighter, then the player's death: what the run posts. */
	function shortRun(foeShields: FoeShieldTuning | null) {
		const base = rules({ pods: PODS, death: DEATH, foeShields });
		const r: RunRules = { ...base, guardian: { ...base.guardian!, fighterAim } };
		let run = createRun(r, 'chase', 150);
		const gunner: RunInput = { ...pilot, fire: () => true };
		let shielded = false;
		for (let i = 0; i < 60 * 20 && !run.waves!.kills; i++) {
			// Once its lead-in is over, held 200 m down the nose: a player with a good aim.
			const { origin, direction } = fighterAim(run.craft);
			const at = {
				x: origin.x + direction.x * 200,
				y: origin.y + direction.y * 200,
				z: origin.z + direction.z * 200
			};
			run = stepRun({ ...run, lead: { ...run.lead!, position: at, before: at } }, gunner, r).run;
			shielded ||= !!run.lead?.shield;
		}
		expect(run.waves!.kills).toBe(1);
		expect(shielded).toBe(!!foeShields);
		run = killShot(run, r, { x: 0, y: 2, z: 20 });
		for (let i = 0; i < 120; i++) {
			const step = stepRun(run, pilot, r);
			if (step.over) return step.over;
			run = step.run;
		}
		throw new Error('the run never ended');
	}

	it.each([
		['shields on, as shipped', FOE_SHIELDS],
		['shields off', null]
	])("one pod shot down, then death: the pod's full worth, and no refusal (%s)", (_, shields) => {
		const { kills, worth, ms, wave } = shortRun(shields);
		expect({ kills, worth, wave }).toEqual({ kills: 1, worth: TIERS.grunt, wave: 1 });
		expect(postRefusal({ name: 'Max', kills, worth, ms, wave, build: 'test' })).toBeNull();
	});
});

describe('the same seed and inputs give the same endless run (#1590, #835 loopback)', () => {
	it('through the local server as in the direct loop, the endless waves and the run over alike', () => {
		const r = rules({ pods: PODS, death: DEATH, waves: pickWaves('?wave=endless') });
		const start: RunStart = { from: 'chase', speed: 150, stages: [] };
		const ticks = 60 * 8;
		let a = startRun(r, start);
		const client = createNetClient(createLoopback());
		let b = client.start(start, r);
		for (let t = 0; t < ticks; t++) {
			a = stepRun(a, pilot, r).run;
			b = client.step(b, pilot, r).run;
		}
		expect(a.waves!.endless).toBeTruthy();
		expect(a.waves!.index).toBe(WAVES.lineup.length);
		// What the client holds is the view of the same run (#2431).
		expect(b).toEqual(viewOf(createWorld(a), SOLO, r));
		a = applyAct(a, r, { kind: 'quit' });
		b = client.act(b, { kind: 'quit' }, r);
		const sa = stepRun(a, pilot, r);
		const sb = client.step(b, pilot, r);
		expect(sb.over).toEqual(sa.over);
		expect(sa.over?.why).toBe('quit');
		expect(sb.run).toEqual(viewOf(createWorld(sa.run), SOLO, r));
	});
});

describe('a run opened on a later wave (#447, ?wave=)', () => {
	it('has the intruder down and breaks the wave in once the rumble is over', () => {
		const r = rules({ waves: { ...WAVES, start: 2 } });
		const run = createRun(r, 'chase', 150);
		expect(run.lead!.health.left).toBe(0);
		const broke = until(run, r, (now) => now.waves!.phase === 'fighting', 60 * 10);
		expect(broke.run.waves!.index).toBe(2);
		expect(broke.run.lead!.role).toBe('siege');
	});
});

describe('the flank in a run (#1150, guide/flank)', () => {
	const world = roamWorld(layout, cityWorld(layout));
	const I = 8;
	const J = 4;
	const x = world.xs[I]!;
	const z = world.zs[J]!;
	/** Wave 2, its Glaug behind one of its Regults on a street, the Veritech on its legs up it. */
	function column(r: RunRules): Run {
		let run = until(createRun(r, 'chase', 150), r, (now) => now.waves!.index === 0).run;
		run = {
			...run,
			lead: down(run.lead!),
			waves: { ...run.waves!, escorts: run.waves!.escorts.map(down) }
		};
		run = until(run, r, (now) => now.waves!.index === 1 && now.waves!.phase === 'fighting').run;
		const place = (foe: Lead, dz: number): Lead => {
			const position = { x, y: foe.walker?.stand ?? foe.position.y, z: z - dz };
			const loose = startRoam({ ...foe, drop: null, position, before: position }, r.roam!, 1);
			return {
				...loose,
				roam: {
					...loose.roam!,
					node: { i: I, j: J },
					from: { i: I, j: J - 1 },
					joined: true,
					brain: { ...loose.roam!.brain, action: 'hunt' }
				}
			};
		};
		const at = { x, y: 8, z: z + 240 };
		return {
			...run,
			lead: place(run.lead!, 40),
			waves: {
				...run.waves!,
				escorts: run.waves!.escorts.map((e, k) => (k === 0 ? place(e, 5) : down(e)))
			},
			mode: { ...run.mode!, form: 'guardian', progress: 1 },
			craft: { ...run.craft, position: at },
			craftBefore: { ...run.craft, position: at }
		} as Run;
	}

	it('the officer behind a grunt on its street is sent round; with it off, it is not', () => {
		const on = rules({ pods: PODS });
		const run = column(on);
		expect(run.lead!.role).toBe('officer');
		expect(run.waves!.escorts[0]!.role).toBe('tactical');
		const stepped = stepRun(run, pilot, on).run;
		expect(stepped.lead!.roam!.flank?.goals).toHaveLength(2);
		expect(stepped.waves!.escorts[0]!.roam!.flank).toBeUndefined();
		const off = rules({ pods: PODS, roam: { ...on.roam!, flank: null } });
		expect(stepRun(column(off), pilot, off).run.lead!.roam!.flank).toBeUndefined();
	});
});
