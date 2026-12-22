/**
 * What tells one foe from another goes by its id, never its slot (#2427,
 * multiplayer spec phase 4a item 5): the salt its own draws are seeded by, and
 * the victim a hit names. The list compacts whenever a foe goes down, so a
 * slot's salt changed hands mid-life and a hit held for a step could land on
 * the foe that moved into the slot.
 */
import { describe, expect, it } from 'vitest';
import { cityWorld } from '../world/city';
import { wallBreach } from '../arrival/wall';
import { cityLayout } from '../city/layout';
import { defaultGrazeTuning, type Graze } from '../collision/graze';
import { box } from '../collision/proxy';
import { createArcadeModel } from '../flight/arcade';
import { defaultTuning } from '../flight/model';
import { MIEN } from '../foes/mien';
import { LOOK_AROUND } from '../foes/lookAround';
import { PODS } from '../foes/pods';
import { defaultGuardianTuning, stepGuardian } from '../guardian/guardian';
import { gunAim } from '../guardian/view';
import type { Lead } from '../guide/lead';
import { roamRules, roamWorld } from '../guide/roam';
import { boulevardZ, leadRoute } from '../guide/route';
import { defaultMissionTuning } from '../mission/sequencer';
import { applyHit, createRun, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { WAVES } from '../waves/waves';
import { allFoes, foeById, saltOf } from './foes';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const doors = wallBreach(layout);
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const rules: RunRules = {
	fly: createArcadeModel(defaultTuning),
	hull: { sealed: passThrough, open: passThrough },
	flight: { ...defaultTuning },
	graze: { ...defaultGrazeTuning },
	mission: { ...defaultMissionTuning, freeFlightSeconds: Infinity },
	intro: null,
	arrival: doors,
	lead: leadRoute(doors, boulevardZ(layout, doors)),
	roam: roamRules(roamWorld(layout, cityWorld(layout))),
	guardian: {
		tuning: { ...defaultGuardianTuning },
		ground: [street],
		step: stepGuardian,
		aim: gunAim
	},
	waves: WAVES,
	pods: PODS,
	mien: MIEN,
	lookAround: LOOK_AROUND
};
const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.6, boost: false })
};

/** The second wave, all three of its foes loose in the city, as a run gets there. */
function secondWave(): Run {
	let run = createRun(rules, 'chase', 150);
	run = { ...run, lead: { ...run.lead!, health: { ...run.lead!.health, left: 0 } } };
	for (let k = 0; k < 60 * 60; k++) {
		run = stepRun(run, still, rules).run;
		const foes = allFoes(run);
		if (run.waves!.index === 1 && foes.length === 3 && foes.every((f) => f?.roam && !f.drop))
			return run;
	}
	throw new Error('the second wave never came loose');
}
const wave = secondWave();
const [first, second, third] = allFoes(wave) as [Lead, Lead, Lead];

/** `foe` before anything of its own was drawn: its next step draws it all from its salt. */
function undrawn(foe: Lead): Lead {
	const f: { -readonly [K in keyof Lead]: Lead[K] } = { ...foe };
	delete f.mien;
	delete f.gaze;
	return f;
}

describe("a foe's salt is its own (#2427)", () => {
	it("goes by its id: the run's first foe draws as the first slot always did", () => {
		expect(saltOf({ ...first, id: 1 }, 0)).toBe(0);
		expect(saltOf({ ...first, id: 7 }, 0)).toBe(6);
		expect(saltOf({ ...first, id: 7 }, 2)).toBe(6);
	});

	it('never stamped, it goes by its slot', () => {
		const bare: { -readonly [K in keyof Lead]: Lead[K] } = { ...first };
		delete bare.id;
		expect(saltOf(bare, 2)).toBe(2);
	});

	it('draws the same in the run after the foe before it goes down and the slots shift', () => {
		const foe = undrawn(third);
		const at = (lead: Lead, escorts: readonly Lead[]) =>
			foeById(
				stepRun({ ...wave, lead, waves: { ...wave.waves!, escorts } }, still, rules).run,
				third.id!
			)!;
		const inThird = at(first, [second, foe]);
		const inSecond = at(second, [foe]);
		const asLead = at(foe, [second]);
		expect(inThird.gaze).toBeDefined();
		expect(inSecond.gaze!.seed).toBe(inThird.gaze!.seed);
		expect(asLead.gaze!.seed).toBe(inThird.gaze!.seed);
		expect(inSecond.mien!.seed).toBe(inThird.mien!.seed);
		expect(asLead.mien!.seed).toBe(inThird.mien!.seed);
	});
});

describe('a hit names its foe by id (#2427)', () => {
	const hit = (id: number) => ({ victim: { kind: 'foe' as const, id }, damage: 1 });

	it('lands on that foe wherever its slot is now', () => {
		const shifted: Run = {
			...wave,
			lead: second,
			waves: { ...wave.waves!, escorts: [third] }
		};
		const { run } = applyHit(shifted, hit(second.id!));
		expect(foeById(run, second.id!)!.health.left).toBe(second.health.left - 1);
		expect(foeById(run, third.id!)!.health.left).toBe(third.health.left);
	});

	it('on a foe that is gone hurts nobody', () => {
		const shifted: Run = {
			...wave,
			lead: second,
			waves: { ...wave.waves!, escorts: [third] }
		};
		const struck = applyHit(shifted, hit(first.id!));
		expect(struck.run).toBe(shifted);
		expect(struck.events).toEqual([]);
		expect(struck.hull).toBe(false);
	});
});
