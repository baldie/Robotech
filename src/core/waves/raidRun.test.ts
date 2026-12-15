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
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { openHoles, RAID } from './raid';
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
