import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { wallBreach } from '../arrival/wall';
import { CITY, cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultGravity } from '../flight/gravity';
import { defaultTuning } from '../flight/model';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import type { InputIntent } from '../input/intent';
import { defaultMissionTuning } from '../mission/sequencer';
import { createRun, stepReads, stepRun, type Run, type RunInput, type RunRules } from '../run';
import type { Beacon, Strike } from '../beacon/beacon';
import { openHoles, RAID, raidCut } from './raid';
import { WAVES } from './waves';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const doors = wallBreach(layout);
const route = leadRoute(doors, boulevardZ(layout, doors));
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const roam = roamRules(roamWorld(layout, cityWorld(layout)));

function rules(seed: number, over: Partial<RunRules> = {}): RunRules {
	return {
		fly: createArcadeModel(defaultTuning),
		hull: { sealed: passThrough, open: passThrough },
		flight: { ...defaultTuning },
		graze: { ...defaultGrazeTuning },
		mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
		intro: null,
		gravity: { ...defaultGravity },
		arrival: doors,
		lead: route,
		roam,
		guardian: {
			tuning: { ...defaultGuardianTuning },
			ground: [street],
			step: stepGuardian,
			aim: gunAim
		},
		missiles: true,
		waves: WAVES,
		raid: { hall: CITY, seed: () => seed },
		...over
	};
}

const level: InputIntent = { pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false };
const pilot: RunInput = { launch: () => false, intent: () => level };
const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
	Math.hypot(a.x - b.x, a.z - b.z);

function until(run: Run, r: RunRules, done: (run: Run) => boolean, cap = 60 * 120): Run {
	for (let i = 0; i < cap && !done(run); i++) run = stepRun(run, pilot, r).run;
	return run;
}

describe('raids in a run (#834)', () => {
	it('blast the next wave in through a new hole, in a cutscene that holds the player, and land it far off', () => {
		const r = rules(11);
		let run = createRun(r, 'chase', 150);
		expect(run.raid).toMatchObject({ seed: 11, holes: [], scene: null });
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => !!now.raid?.scene);
		expect(run.waves!.index).toBe(1);
		expect(run.raid!.holes).toHaveLength(1);
		const hole = run.raid!.holes[0]!;
		expect(flat(hole.hole, doors.hole)).toBeGreaterThanOrEqual(RAID.apart);
		// The player is held through it: the machine does not move.
		const held = run.craft.position;
		let steps = 0;
		while (run.raid!.scene && steps < 60 * 20) {
			run = stepRun(run, pilot, r).run;
			expect(run.craft.position).toEqual(held);
			steps++;
		}
		expect(run.raid!.scene).toBeNull();
		// Down, loose in the city, far from the hole they came in by.
		for (const foe of [run.lead!, ...run.waves!.escorts]) {
			expect(foe.drop ?? null).toBeNull();
			expect(foe.roam).toBeTruthy();
			expect(flat(foe.position, hole.hole)).toBeGreaterThan(RAID.near - RAID.spread * 2);
		}
		// The stick comes back.
		const after = stepRun(run, pilot, r).run;
		expect(after.craft.position).not.toEqual(held);
	});

	it('for eight players it is a bigger wave, the rest of it in through the same hole as the first fall (#3034)', () => {
		const r = { ...rules(11), cutScenes: false };
		const others = { onFoot: [], racks: [], playing: 7, up: true as const };
		let run: Run = { ...createRun(r, 'chase', 150), others };
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => now.waves!.index === 1);
		const foes = (now: Run) => [now.lead!, ...now.waves!.escorts];
		const first = foes(run);
		expect(first).toHaveLength(10);
		// Every one of them its own spot to come down at.
		expect(new Set(first.map((f) => `${f.drop!.to.x},${f.drop!.to.z}`)).size).toBe(10);
		const waiting = run.waves!.reserve!.slots.length;
		expect(waiting).toBeGreaterThan(0);
		const [fallen, ...standing] = run.waves!.escorts;
		run = { ...run, waves: { ...run.waves!, escorts: [down(fallen!), ...standing] } };
		// While the wave is still coming in, nobody follows it: its foes stand till the last is down.
		for (; run.raid!.scene; run = stepRun(run, pilot, r).run)
			expect(run.waves!.reserve!.slots).toHaveLength(waiting);
		const next = foes(run).find((f) => f.drop);
		expect(next!.drop).toMatchObject({ hole: 0 });
		expect(run.raid!.holes).toHaveLength(1);
		expect(run.waves!.reserve?.slots.length ?? 0).toBe(waiting - 1);
		expect(first.map((f) => f.id)).not.toContain(next!.id);
		run = until(run, r, (now) => !foes(now).some((f) => f.drop), 60 * 30);
		expect(foes(run).filter((f) => f.roam && f.health.left > 0)).toHaveLength(10);
	});

	it('picks a new hole and landing every run', () => {
		const holes = new Set<string>();
		for (const seed of [1, 2, 3, 4, 5]) {
			const r = rules(seed);
			let run = createRun(r, 'chase', 150);
			run = { ...run, lead: down(run.lead!) };
			run = until(run, r, (now) => !!now.raid?.scene);
			const h = run.raid!.holes[0]!.hole;
			holes.add(`${Math.round(h.x)},${Math.round(h.z)}`);
		}
		expect(holes.size).toBeGreaterThan(3);
	});

	it('says the step it tears a new hole, and no other (#2428)', () => {
		const r = rules(11);
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		const torn: { flagged: boolean; tore: boolean }[] = [];
		for (let i = 0; i < 60 * 120 && torn.length < 40; i++) {
			const step = stepRun(run, pilot, r);
			const tore = step.run.raid!.holes.length > run.raid!.holes.length;
			if (tore || torn.length) torn.push({ flagged: !!step.waves?.newHole, tore });
			else expect(step.waves?.newHole).toBeUndefined();
			run = step.run;
		}
		expect(torn.map((t) => t.flagged)).toEqual(torn.map((t) => t.tore));
		expect(torn[0]).toEqual({ flagged: true, tore: true });
	});

	it('opens each new hole only once its explosion covers it (#1476), across a seeded sample', () => {
		// The explosion's fireball is at its full size by the open time, before any foe comes through.
		expect(RAID.openMs).toBeGreaterThan(0);
		expect(RAID.openMs).toBeLessThan(RAID.blastMs);
		for (const seed of [1, 2, 3, 5, 8, 13, 21, 34]) {
			const r = rules(seed);
			let run = createRun(r, 'chase', 150);
			run = { ...run, lead: down(run.lead!) };
			// The step before the blast, then the blast's own step.
			run = until(run, r, (now) => !!now.raid?.scene);
			const index = run.raid!.scene!.hole;
			const hole = run.raid!.holes[index]!;
			const before = openHoles(run.raid);
			let opened = false;
			for (let i = 0; i < 120; i++) {
				const scene = run.raid!.scene!;
				const open = openHoles(run.raid);
				if (scene.ms < RAID.openMs) {
					// Not drawn, no cut in the wall: the holes the view reads are those from before it.
					expect(open).not.toContain(hole);
					expect(open).toEqual(before);
					// Nothing comes through it yet: every foe of its wave still waits outside.
					for (const foe of [run.lead!, ...run.waves!.escorts])
						if (foe.drop?.hole === index) expect(foe.drop.delayMs).toBeGreaterThan(0);
				} else {
					expect(open[index]).toBe(hole);
					expect(open).toBe(run.raid!.holes);
					opened = true;
				}
				run = stepRun(run, pilot, r).run;
			}
			expect(opened).toBe(true);
			// Once the cutscene is over, it stays open.
			run = until(run, r, (now) => !now.raid?.scene);
			expect(openHoles(run.raid)).toContain(hole);
		}
	});

	it('off, the wave comes through the doors as before', () => {
		const r = rules(1, { raid: null });
		let run = createRun(r, 'chase', 150);
		expect(run.raid).toBeUndefined();
		run = { ...run, lead: down(run.lead!) };
		run = until(run, r, (now) => now.waves!.index === 1);
		expect(run.lead!.drop!.hole).toBeUndefined();
	});
});

describe('raids in a world that plays no cut scenes (#1599)', () => {
	const blasted = (r: RunRules) => {
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		return until(run, r, (now) => !!now.raid?.scene);
	};
	const wave = (run: Run) => [run.lead!, ...run.waves!.escorts];
	const landed = (run: Run) => wave(run).every((foe) => !foe.drop || foe.drop.stage === 'landed');

	it("plays the wave's arrival with its core events, but never enters a cut scene", () => {
		const r = rules(11, { cutScenes: false });
		let run = createRun(r, 'chase', 150);
		run = { ...run, lead: down(run.lead!) };
		let rumble = false;
		let breach = false;
		for (let i = 0; i < 60 * 120 && !run.raid?.scene; i++) {
			const step = stepRun(run, pilot, r);
			rumble ||= !!step.waves?.rumble;
			breach ||= step.waves?.breach != null;
			run = step.run;
		}
		// The wave blasts in as ever: the rumble, the breach, a new hole, the arrival's timeline.
		expect(rumble).toBe(true);
		expect(breach).toBe(true);
		expect(run.waves!.index).toBe(1);
		expect(run.raid!.holes).toHaveLength(1);
		expect(run.raid!.scene).not.toBeNull();
		// Nobody watches it: no cut, no skip read, and the stick stays the player's.
		for (let i = 0; i < 60 * 3 && run.raid!.scene; i++) {
			expect(raidCut(run.raid, r)).toBe(false);
			expect(stepReads(run, r).skip).toBe(false);
			const before = run.craft.position;
			run = stepRun(run, pilot, r).run;
			expect(run.craft.position).not.toEqual(before);
		}
	});

	it('gives the same seed the same arrival in both modes, the shared world flying on through it', () => {
		const solo = rules(13);
		const shared = rules(13, { cutScenes: false });
		let a = blasted(solo);
		let b = blasted(shared);
		expect(b.raid!.holes).toEqual(a.raid!.holes);
		expect(b.raid!.scene).toEqual(a.raid!.scene);
		const held = a.craft.position;
		let moved = false;
		let steps = 0;
		while (!landed(a) && steps < 60 * 20) {
			// Each foe's arrival is its drop, from the hole to its touchdown's stand; one levelled
			// out already is in play (the cut freezes it; a shared world does not stop for it).
			const coming = wave(a).map((f) => !!f.drop);
			const sa = stepRun(a, pilot, solo);
			const sb = stepRun(b, pilot, shared);
			// The same flight in, step for step, and the same events for sound and VFX.
			expect(sb.waves ?? null).toEqual(sa.waves ?? null);
			a = sa.run;
			b = sb.run;
			const arriving = (run: Run) => wave(run).filter((_, k) => coming[k]);
			expect(arriving(b).map((f) => [f.position, f.drop ?? null])).toEqual(
				arriving(a).map((f) => [f.position, f.drop ?? null])
			);
			expect(openHoles(b.raid)).toEqual(openHoles(a.raid));
			expect(a.craft.position).toEqual(held);
			moved ||= b.craft.position.x !== held.x || b.craft.position.z !== held.z;
			steps++;
		}
		expect(landed(b)).toBe(true);
		expect(moved).toBe(true);
	});

	it('holds a beacon strike for an arrival nobody watches, as the cut holds it (#1599 review)', () => {
		const solo = rules(13);
		const shared = rules(13, { cutScenes: false });
		const planted = (run: Run): Run => {
			const at = { x: 0, y: 0, z: 0 };
			const strike: Strike = {
				from: at,
				post: at,
				outAt: run.clock + 200,
				fireAt: run.clock + 400,
				rounds: [],
				landed: 0,
				backAt: null
			};
			const beacon: Beacon = {
				phase: 'planted',
				planted: { at, building: 0, clock: run.clock },
				strike,
				marked: []
			};
			return { ...run, beacon };
		};
		let a = planted(blasted(solo));
		let b = planted(blasted(shared));
		const due = b.beacon!.strike!.fireAt;
		for (let i = 0; i < 60 && b.raid!.scene; i++) {
			a = stepRun(a, pilot, solo).run;
			b = stepRun(b, pilot, shared).run;
			// The strike waits the arrival out in both modes, step for step: it never comes due under it.
			expect(b.beacon!.strike!.fireAt).toBe(a.beacon!.strike!.fireAt);
			expect(b.beacon!.strike!.fireAt).toBeGreaterThan(b.clock);
		}
		expect(b.beacon!.strike!.fireAt).toBeGreaterThan(due);
	});

	it('single player still enters the cut scene, as it does when the world says it plays them', () => {
		for (const r of [rules(11), rules(11, { cutScenes: true })]) {
			const run = blasted(r);
			expect(raidCut(run.raid, r)).toBe(true);
			expect(stepReads(run, r)).toEqual({ stick: true, skip: true });
			const next = stepRun(run, pilot, r).run;
			expect(next.craft.position).toEqual(run.craft.position);
		}
	});
});

describe('an endless raid wave of eight (#2010)', () => {
	it('lands every foe of a seeded endless wave apart: none on the boss, the wave one boss', () => {
		for (const seed of [1, 2, 3, 5, 8]) {
			const r = rules(seed);
			let run = createRun(r, 'chase', 150);
			// Wave 13 (#2252) has the cap's eight foes, the boss leading.
			const index = 12;
			run = {
				...run,
				lead: down(run.lead!),
				waves: {
					index: index - 1,
					phase: 'rumble',
					phaseMs: WAVES.rumbleMs,
					escorts: [],
					endless: { seed }
				}
			};
			run = until(run, r, (now) => now.waves!.index === index);
			const foes = [run.lead!, ...run.waves!.escorts];
			expect(foes).toHaveLength(8);
			expect(foes.filter((f) => f.role === 'boss')).toHaveLength(1);
			expect(run.lead!.role).toBe('boss');
			const to = foes.map((f) => f.drop!.to);
			for (let i = 0; i < to.length; i++)
				for (let j = i + 1; j < to.length; j++)
					expect(flat(to[i]!, to[j]!)).toBeGreaterThanOrEqual(RAID.spread - 1e-6);
		}
	});
});
