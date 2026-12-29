import { describe, expect, it } from 'vitest';
import { NO_TEARS } from '../city/reliefRuin';
import { pileLieAt, rubbleShape, RUIN } from '../city/ruin';
import { RuinSim, type Ruined } from '../city/ruinSim';
import { citySim } from '../city/simCity';
import { defaultGrazeTuning } from '../collision/graze';
import { createHealth } from '../combat/damage';
import { scoutAt, scoutWorld, stepScout } from '../earth/scout';
import { aimAt } from '../gun/gun';
import { STEP_MS } from '../loop';
import { length, scale, type Vec3 } from '../math';
import { lookRotation } from '../mission/sequencer';
import { cityRulesData } from '../net';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { code } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { createAlert, glimpse, sightLine } from './alert';
import { stepBuildingSearch } from './buildingSearch';
import { roundEnd } from './glassRounds';
import type { Lead } from './lead';
import { glassLine, markLine, roamRules, senseRoam, sheltered, shelterOf, startRoam } from './roam';
import { createTactic, stepTactic } from './tactics';

function fallenState(id: number, settled = true): Ruined {
	return {
		buildings: {
			hurt: {
				[id]: {
					hp: 0,
					level: 4,
					wound: true,
					rumbleAt: 0,
					fallAt: RUIN.rumbleS,
					...(settled ? { settled: true as const } : {}),
					hits: []
				}
			},
			pending: []
		},
		tears: NO_TEARS,
		thrown: []
	};
}

const SETTLED_MS = (RUIN.rumbleS + RUIN.sinkS + 2) * 1000;
const unit = (v: Vec3): Vec3 => scale(v, 1 / length(v));

describe('fallen building sight, shelter, and tactics (#3634)', () => {
	function macrossFixture() {
		const city = citySim('', 7, { lowPower: false, graze: defaultGrazeTuning });
		const ruins = new RuinSim(city);
		const id = city.layout.buildings.findIndex(
			(b) =>
				!b.depot && !b.prefab && b.parts.length === 1 && b.parts[0]!.y1 >= 24 && b.parts[0]!.shops
		);
		const b = city.layout.buildings[id]!;
		const cx = (b.lot.x0 + b.lot.x1) / 2;
		const cz = (b.lot.z0 + b.lot.z1) / 2;
		const shape = rubbleShape(city.layout, id);
		const rubbleY = pileLieAt(shape, cx, cz)!;
		const pilot = { x: cx, y: rubbleY, z: cz };
		const bossEye = { x: cx, y: rubbleY + 60, z: cz - 30 };
		const lookDown = lookRotation(unit({ x: 0, y: -60, z: 30 }));
		return { city, ruins, id, b, cx, cz, shape, rubbleY, pilot, bossEye, lookDown };
	}

	it('Macross City: pilot standing on settled rubble is not sheltered, and reset restores standing shelter', () => {
		const { city, ruins, id, pilot } = macrossFixture();
		expect(shelterOf(city.roam, pilot)).toBe(id);

		ruins.stand(fallenState(id), SETTLED_MS);
		expect(ruins.fallen(id)).toBe(true);
		expect(shelterOf(city.roam, pilot)).toBe(-1);
		expect(sheltered(city.roam, pilot)).toBe(false);

		// A fresh run on the same CitySim restores the building as standing shelter.
		ruins.stand(undefined, 0);
		expect(ruins.fallen(id)).toBe(false);
		expect(shelterOf(city.roam, pilot)).toBe(id);
	});

	it('Macross City: flying boss above open rubble sees the pilot in the open', () => {
		const { city, ruins, id, pilot, bossEye, lookDown } = macrossFixture();
		ruins.stand(fallenState(id), SETTLED_MS);

		expect(sightLine(city.roam, bossEye, { x: pilot.x, y: pilot.y + 1.4, z: pilot.z })).toBe(
			'clear'
		);
		expect(glimpse(city.roam, bossEye, lookDown, { position: pilot, afoot: true })).toBe('open');
	});

	it('Macross City: boss neither starts nor keeps a demolition siege on a fallen building, and markLine refuses it', () => {
		const { city, ruins, id, b, pilot, bossEye } = macrossFixture();
		const spotted = { ...createAlert(), state: 'spotted' as const, at: pilot, sees: true };

		// Before collapse, boss starts a siege when it sees you inside.
		const standing = stepTactic(createTactic(), {
			role: 'boss',
			world: city.roam,
			eye: bossEye,
			quarry: { position: pilot, afoot: true, forward: null },
			alert: spotted,
			raised: null,
			ear: 1,
			dtMs: STEP_MS
		});
		expect(standing.plan?.mark).toEqual({ kind: 'building', building: id });

		// Once the building collapses, neither a fresh step nor the prior hunch keeps the siege.
		ruins.stand(fallenState(id), SETTLED_MS);
		const fresh = stepTactic(createTactic(), {
			role: 'boss',
			world: city.roam,
			eye: bossEye,
			quarry: { position: pilot, afoot: true, forward: null },
			alert: spotted,
			raised: null,
			ear: 1,
			dtMs: STEP_MS
		});
		expect(fresh.plan?.mark).not.toEqual({ kind: 'building', building: id });

		const afterCollapse = stepTactic(standing.tactic, {
			role: 'boss',
			world: city.roam,
			eye: bossEye,
			quarry: {
				position: { x: b.lot.x0 - 20, y: 0, z: b.lot.z0 - 20 },
				afoot: true,
				forward: null
			},
			alert: { ...createAlert(), state: 'heard', at: pilot, sees: false },
			raised: null,
			ear: 1,
			dtMs: STEP_MS
		});
		expect(afterCollapse.plan?.mark).not.toEqual({ kind: 'building', building: id });
		expect(afterCollapse.tactic.hunch).toBeNull();
		expect(markLine(city.roam, { kind: 'building', building: id }, bossEye, () => 0.5)).toBeNull();
	});

	it('Macross City: officer does not ambush a fallen building doorway and drops an active ambush on collapse', () => {
		const { city, ruins, id, b, pilot } = macrossFixture();
		const eye = { x: b.lot.x0 - 30, y: 6, z: b.lot.z0 - 30 };
		const door = { x: b.lot.x0 - 1, y: 0, z: (b.lot.z0 + b.lot.z1) / 2 };

		// Before collapse, an officer with a hunch on the building sets up an ambush.
		const before = stepTactic(
			{
				...createTactic(),
				hunch: { building: id, door, certainty: 1, ms: 0 }
			},
			{
				role: 'officer',
				world: city.roam,
				eye,
				quarry: { position: pilot, afoot: true, forward: null },
				alert: { ...createAlert(), state: 'heard', at: door, sees: false },
				raised: null,
				ear: 1,
				dtMs: STEP_MS
			}
		);
		expect(before.tactic.post).not.toBeNull();

		// After collapse, an officer neither holds that ambush nor starts a new one.
		ruins.stand(fallenState(id), SETTLED_MS);
		const dropped = stepTactic(before.tactic, {
			role: 'officer',
			world: city.roam,
			eye,
			quarry: { position: pilot, afoot: true, forward: null },
			alert: { ...createAlert(), state: 'heard', at: door, sees: false },
			raised: null,
			ear: 1,
			dtMs: STEP_MS
		});
		expect(dropped.tactic.post).toBeNull();
		expect(dropped.plan).toBeNull();
	});

	it('Macross City: senseRoam treats a spotted pilot on rubble as exposed and buildingSearch drops on collapse', () => {
		const { city, ruins, id, b, pilot, bossEye, lookDown } = macrossFixture();
		ruins.stand(fallenState(id), SETTLED_MS);

		const rules = roamRules(city.roam);
		const baseLead: Lead = {
			position: bossEye,
			orientation: lookDown,
			before: bossEye,
			travelled: 0,
			moving: true,
			health: createHealth('leader'),
			role: 'boss'
		};
		const started = startRoam(baseLead, rules);
		const spottedRoam = {
			...started.roam!,
			alert: { ...createAlert(), state: 'spotted' as const, at: pilot, sees: true }
		};
		const sit = senseRoam(
			started,
			spottedRoam,
			{ position: pilot, afoot: true, forward: null },
			city.roam
		);
		expect(sit.exposed).toBe(1);

		const activeSearch = {
			building: id,
			entrance: { x: b.lot.x0 - 2, y: 0, z: (b.lot.z0 + b.lot.z1) / 2 },
			viewpoints: [
				{
					at: { x: b.lot.x0 - 18, y: 0, z: (b.lot.z0 + b.lot.z1) / 2 },
					look: { x: b.lot.x0 - 2, y: 0, z: (b.lot.z0 + b.lot.z1) / 2 }
				}
			],
			index: 0,
			dwellMs: 0,
			legMs: 0,
			searchMs: 0,
			active: true
		};
		const nextSearch = stepBuildingSearch(activeSearch, {
			world: city.roam,
			eye: { x: b.lot.x0 - 30, y: 6, z: (b.lot.z0 + b.lot.z1) / 2 },
			wasSeeing: false,
			sees: false,
			wasAt: null,
			now: 'heard',
			at: activeSearch.entrance,
			worldSound: false,
			shot: false,
			crossedBuilding: null,
			interrupted: false,
			dtMs: STEP_MS
		});
		expect(nextSearch).toBeUndefined();
	});

	it('Macross City: solid rubble pile blocks low sight and stops rounds without ghost glass hits', () => {
		const { city, ruins, id, b, cz, shape } = macrossFixture();
		ruins.stand(fallenState(id), SETTLED_MS);

		// A line well below the lowered rubble box top (ground + height * craftShare) hits solid rubble.
		const lowY = shape.ground + shape.height * RUIN.craftShare * 0.4;
		const from = { x: b.lot.x0 - 15, y: lowY, z: cz };
		const to = { x: b.lot.x1 + 15, y: lowY, z: cz };
		expect(sightLine(city.roam, from, to)).toBe('blocked');

		const panes = city.roam.panes!;
		const res = roundEnd(city.roam.occluders, from, to, 'enemyRound', {
			panes,
			broken: new Set()
		});
		expect(res.reached).toBe(false);
		expect(res.hit).toBeUndefined();
		expect(res.through).toBeUndefined();
	});

	it('Macross City: broken ground-floor panes of a fallen building do not let player or enemy rounds pass through rubble (#3636)', () => {
		const { city, ruins, id, b, cx } = macrossFixture();
		ruins.stand(fallenState(id), SETTLED_MS);
		expect(ruins.fallen(id)).toBe(true);

		const panes = city.roam.panes!;
		const rubbleBox = city.roam.buildings[id]!.boxes[0]!;
		const boxTop = rubbleBox.center.y + rubbleBox.half.y;
		const ghost = panes
			.near({ x: cx, y: Math.min(2, boxTop - 0.3), z: b.lot.z0 }, 20)
			.find(
				(p) =>
					p.pane.id.startsWith(`${id}.`) &&
					p.pane.y < boxTop - 0.2 &&
					Math.abs(p.pane.z - b.lot.z0) < 0.5
			)?.pane;
		expect(ghost).toBeDefined();

		// Wounding a building before collapse leaves its shattered panes in run.broken.
		const broken = new Set([ghost!.id]);
		const from = { x: ghost!.x, y: ghost!.y, z: b.lot.z0 - 15 };
		const insideRubble = { x: ghost!.x, y: ghost!.y, z: b.lot.z0 + 4 };
		const beyondRubble = { x: ghost!.x, y: ghost!.y, z: b.lot.z1 + 10 };

		for (const use of ['playerRound', 'enemyRound'] as const) {
			const end = roundEnd(city.roam.occluders, from, insideRubble, use, { panes, broken });
			expect(end.reached).toBe(false);
			expect(end.point.z).toBeLessThanOrEqual(b.lot.z0 + 0.2);
			expect(end.hit).toBeUndefined();
			expect(end.through).toBeUndefined();
		}

		// Gun-pod aimAt and enemy glassLine also stop on the collapsed rubble.
		const shot = aimAt(
			{
				origin: from,
				direction: { x: 0, y: 0, z: 1 },
				muzzle: { x: from.x, y: from.y, z: from.z + 1 }
			},
			{ occluders: city.roam.occluders, target: beyondRubble, windows: { panes, broken } }
		);
		expect(shot.lands).toBe('world');
		expect(shot.to.z).toBeLessThanOrEqual(b.lot.z0 + 0.2);
		expect(shot.pane).toBeUndefined();
		expect(
			glassLine(city.roam, from, {
				position: { x: beyondRubble.x, y: 0, z: beyondRubble.z },
				afoot: true,
				forward: null
			})
		).toBe(false);

		// While still sinking (before settling), the rubble box still stops rounds.
		ruins.stand(fallenState(id, false), (RUIN.rumbleS + RUIN.sinkS * 0.5) * 1000);
		const sinking = roundEnd(city.roam.occluders, from, insideRubble, 'playerRound', {
			panes,
			broken
		});
		expect(sinking.reached).toBe(false);
		expect(sinking.point.z).toBeLessThanOrEqual(b.lot.z0 + 0.2);

		// Sanity check: on a standing building (after reset), the same broken pane lets the round through.
		ruins.stand(undefined, 0);
		const standing = roundEnd(city.roam.occluders, from, insideRubble, 'playerRound', {
			panes,
			broken
		});
		expect(standing.reached).toBe(true);
		expect(standing.through).toEqual([ghost!.id]);
	});

	it('Macross City: gun-pod fire hitting a fallen building rubble pile does not record a ghost broken pane (#3636)', () => {
		const { city, id, b, cx } = macrossFixture();
		const data = cityRulesData('', { seed: 7, lowPower: false, arrival: true });
		const rules = buildCityRules(data, code, { sim: city });
		const fallen = fallenState(id);
		rules.ruins!.stand(fallen, SETTLED_MS);

		const rubbleBox = city.roam.buildings[id]!.boxes[0]!;
		const boxTop = rubbleBox.center.y + rubbleBox.half.y;
		const ghost = city.roam
			.panes!.near({ x: cx, y: Math.min(2, boxTop - 0.3), z: b.lot.z0 }, 20)
			.find(
				(p) =>
					p.pane.id.startsWith(`${id}.`) &&
					p.pane.y < boxTop - 0.2 &&
					Math.abs(p.pane.z - b.lot.z0) < 0.5
			)?.pane;
		expect(ghost).toBeDefined();

		const idle = {
			launch: () => false,
			intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false }),
			fire: () => false
		};
		let run: Run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		for (let k = 0; k < 400; k++) {
			run = stepRun(run, idle, rules).run;
			if (!run.opening && run.mission.phase === 'free-flight' && (run.gear?.extension ?? 0) === 0)
				break;
		}
		expect(run.mission.phase).toBe('free-flight');
		expect(run.gear?.extension ?? 0).toBe(0);

		// Fly in the open street clear of the ground, pitched down onto the ghost shopfront pane below rubble top.
		const dz = 15;
		const startY = 3.6;
		const pitch = Math.atan2(startY - 0.4 - 1.0, dz - 2.2);
		const orientation = { x: Math.sin(pitch / 2), y: 0, z: 0, w: Math.cos(pitch / 2) };
		const muzzle = rules.guardian!.fighterAim!({
			position: { x: 0, y: 0, z: 0 },
			orientation,
			speed: 0
		}).origin;
		const aimed: Run = {
			...run,
			clock: SETTLED_MS,
			ruins: fallen,
			broken: [],
			craft: {
				position: {
					x: ghost!.x - muzzle.x,
					y: startY,
					z: b.lot.z0 - dz
				},
				orientation,
				speed: 0
			}
		};

		const step = stepRun(aimed, { ...idle, fire: () => true }, rules);
		expect(step.gun?.shots.length).toBeGreaterThan(0);
		for (const s of step.gun!.shots) {
			expect(s.lands).toBe('world');
			expect(s.to.z).toBeLessThanOrEqual(b.lot.z0 + 0.2);
		}
		expect(step.run.broken ?? []).not.toContain(ghost!.id);
	});

	it('Earth: an Invid looking across a collapsed house sees a pilot standing in plain sight on its rubble', () => {
		const data = cityRulesData('?biome=earth&cityseed=5', {
			seed: 5,
			lowPower: false,
			arrival: false
		});
		const sim = citySim(data.search, 5, { lowPower: false, graze: data.graze });
		const ruins = new RuinSim(sim);
		const w = scoutWorld(sim.layout, sim.world, sim.roam);

		const id = sim.layout.buildings.findIndex((b) => !!b.prefab && b.parts.length >= 1);
		const b = sim.layout.buildings[id]!;
		const cx = (b.lot.x0 + b.lot.x1) / 2;
		const cz = (b.lot.z0 + b.lot.z1) / 2;
		const shape = rubbleShape(sim.layout, id);
		ruins.stand(fallenState(id), SETTLED_MS);
		expect(ruins.fallen(id)).toBe(true);

		const rubbleY = pileLieAt(shape, cx, cz) ?? 1.5;
		const pilot = { x: cx, y: rubbleY, z: cz };
		const scoutEye = { x: cx + 2, y: rubbleY + 1.7, z: b.lot.z0 - 12 };
		const facingPilot = lookRotation(unit({ x: -2, y: 0, z: cz - (b.lot.z0 - 12) }));
		expect(glimpse(w.sight, scoutEye, facingPilot, { position: pilot, afoot: true })).toBe('open');
		expect(sheltered(w.sight, pilot)).toBe(false);

		// A Scout stepping in the open facing the rubble pile sees the pilot through stepAlert.
		const heading = Math.atan2(cx - (cx + 2), cz - (b.lot.z0 - 12));
		const scout = scoutAt(w, { x: cx + 2, z: b.lot.z0 - 12 }, heading);
		const stepped = stepScout(scout, { position: pilot, afoot: true }, w, STEP_MS, ruins.fallen);
		expect(stepped.scout.alert.sees).toBe(true);
	});
});
