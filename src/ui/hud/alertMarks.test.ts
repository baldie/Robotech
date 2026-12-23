/**
 * The ? and ! over every foe that heard or spotted you, escorts too (#2086).
 * From wave 2 an escort that spots the pilot plays the sting (#972) under its
 * own id; its ! must show over it, not only over the lead. Steps the real run,
 * on foot, as core/onfoot/footfalls.test.ts does.
 */
import { describe, expect, it } from 'vitest';
import { cityWorld } from '../../core/world/city';
import { ceilingBreach } from '../../core/arrival/ceiling';
import { cityLayout } from '../../core/city/layout';
import type { Graze } from '../../core/collision/graze';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { defaultShieldTuning } from '../../core/collision/shield';
import { box } from '../../core/collision/proxy';
import { createArcadeModel } from '../../core/flight/arcade';
import { defaultTuning } from '../../core/flight/model';
import { defaultGuardianTuning, stepGuardian } from '../../core/guardian/guardian';
import { ALERT } from '../../core/guide/alert';
import type { Lead } from '../../core/guide/lead';
import { roamRules, roamWorld, startRoam } from '../../core/guide/roam';
import { boulevardZ, leadRoute } from '../../core/guide/route';
import { STEP_MS } from '../../core/loop';
import { METERS } from '../../core/meters/meters';
import { defaultMissionTuning, lookRotation } from '../../core/mission/sequencer';
import * as onFootCode from '../../core/onfoot';
import { PILOT } from '../../core/onfoot';
import { createRun, stepRun, type Run, type RunInput, type RunRules } from '../../core/run';
import { FOE_LOOKS, FOE_MODELS, PODS } from '../../core/foes/pods';
import { viewOf } from '../../core/net/view';
import { createWorld, SOLO } from '../../core/players/world';
import { WAVES, type Role } from '../../core/waves/waves';
import { alertMarks } from './alertMark';

const passThrough: Graze = (_, after) => ({ state: after, contact: null });
const layout = cityLayout(7);
const breach = ceilingBreach(layout);
const route = leadRoute(breach, boulevardZ(layout, breach));
const boulevard = layout.streets.find((s) => s.median > 0)!.at;
const street = box({ x: 0, y: -30, z: 0 }, { x: 5000, y: 30, z: 5000 });
const world = roamWorld(layout, cityWorld(layout));

const rules: RunRules = {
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
	pods: PODS,
	waves: WAVES
};

const still: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
	exit: () => false,
	foot: () => onFootCode.STAND_STILL
};

/** A foe of `role` on its feet on the boulevard, `away` metres from the pilot. */
function walker(base: Lead, role: Role, away: number, salt: number): Lead {
	const stand = FOE_LOOKS[FOE_MODELS[role]].stand!;
	const at = { x: away, y: stand, z: boulevard };
	return {
		...startRoam(
			{ ...base, role, position: at, before: at, travelled: route.total },
			rules.roam!,
			salt
		),
		walker: { stand, grounded: true, stride: 0, hopMs: 9000 }
	};
}

/** The pilot out on the boulevard, a wave's lead far off and an escort beside them. */
function waveOnFoot(): Run {
	const run = createRun(rules, 'chase', 150);
	const craft = {
		position: { x: -40, y: defaultGuardianTuning.parkFootHeight, z: boulevard + 8 },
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
		foot: onFootCode.createPilot({ x: 0, y: 0, z: boulevard }, 0),
		footBefore: null,
		lead: walker(run.lead!, 'tactical', 900, 0),
		waves: {
			index: 1,
			phase: 'fighting',
			phaseMs: 0,
			escorts: [walker(run.lead!, 'officer', 30, 1)]
		}
	} as Run;
}

describe('the ? and ! over every foe that noticed you (#2086)', () => {
	it('an escort that spots the pilot wears its own !, and the song note replaces it', () => {
		let run = waveOnFoot();
		let stung: Run | null = null;
		for (let k = 0; k < Math.floor(8000 / STEP_MS) && !stung; k++) {
			const s = stepRun(run, still, rules);
			run = s.run;
			const escortId = run.waves!.escorts[0]!.id;
			if (
				(s.events ?? []).some(
					(e) => e.kind === 'alert' && e.level === 'spotted' && e.who.foe === escortId
				)
			)
				stung = run;
		}
		// The sting played for the escort (#972)...
		expect(stung).not.toBeNull();
		const escort = stung!.waves!.escorts[0]!;
		// ...so its ! shows over it, not only the lead's.
		const marks = alertMarks(stung!, []);
		expect(marks.map((m) => ({ id: m.foe.id, glyph: m.glyph }))).toContainEqual({
			id: escort.id,
			glyph: '!'
		});
		// Off the view the page is given (#2431), which has no foe's mind in it, the same marks.
		const view = viewOf(createWorld(stung!), SOLO);
		expect(alertMarks(view, []).map((m) => ({ id: m.foe.id, glyph: m.glyph }))).toEqual(
			marks.map((m) => ({ id: m.foe.id, glyph: m.glyph }))
		);
		// While the song holds it, the note shows instead (#761, Taste.md).
		expect(alertMarks(stung!, [escort]).some((m) => m.foe === escort)).toBe(false);
	});
});
