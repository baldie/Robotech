// A cutscene holds the pilot, so it holds the buildings coming down too (#3987):
// the rumble, the last leg, the next tremor and the rounds on their way have as
// much left when control returns as when the scene began, watched or skipped.
import { describe, expect, it } from 'vitest';
import { cutWatching } from '../beacon/cutscene';
import { beaconPose } from '../beacon/pose';
import { rules, still } from '../drive/lostWithCar.checks';
import { WINDOW_CUT, windowCutOn } from '../guardian/windowCut';
import { STEP_MS } from '../loop';
import { startRun } from '../net/start';
import * as onFoot from '../onfoot';
import { stepRun, type Run, type RunInput } from '../run';
import { WAVES } from '../waves/waves';
import { NO_TEARS } from './reliefRuin';
import { RUIN, RUIN_STAGES, type Hurt, type Pending } from './ruin';
import type { RuinSim } from './ruinSim';

const { layout } = (rules.ruins as RuinSim).sim;
/** Plain blocks tall enough that nobody inside lives through the fall. */
const blocks = layout.buildings.flatMap((b, id) => {
	const p = b.parts[0]!;
	const plain = b.parts.length === 1 && p.shape === 'box' && !p.slope && !b.depot && !b.prefab;
	return plain && p.y1 - p.y0 > 30 && p.y1 - p.y0 < 45 ? [id] : [];
});
const [HOME, LEG, SHOT, SINKING] = blocks as [number, number, number, number];

const middle = (id: number, up: number) => {
	const p = layout.buildings[id]!.parts[0]!;
	return { x: (p.x0 + p.x1) / 2, y: p.y0 + up, z: (p.z0 + p.z1) / 2 };
};

const base = startRun(rules, { from: 'chase', speed: 150, stages: [] });

/** The pilot on foot in a block half a second into its rumble; a second in its last leg, a third with a round on its way. */
function doomed(from: Run = base): Run {
	const now = from.clock / 1000;
	const foot = onFoot.createPilot(middle(HOME, 0.1), 0);
	const hurt: Record<number, Hurt> = {
		[HOME]: { hp: 0, level: 4, hits: [], lastLegAt: now - 12, rumbleAt: now - 0.5, tremorAt: now },
		[LEG]: { hp: 0, level: 4, hits: [], lastLegAt: now - 3, tremorAt: now + 1 }
	};
	const pending: Pending[] = [{ at: now + 1, building: SHOT, damage: 1, where: middle(SHOT, 5) }];
	return {
		...from,
		foot,
		footBefore: foot,
		ruins: { buildings: { hurt, pending }, tears: NO_TEARS, thrown: [] }
	};
}

/** Seconds each has left: until the fall, the last leg's end, the next tremor, the round's landing. */
function left(run: Run) {
	const now = run.clock / 1000;
	const { hurt, pending } = run.ruins!.buildings;
	return {
		fall: hurt[HOME]!.rumbleAt! + RUIN.rumbleS - now,
		leg: hurt[LEG]!.lastLegAt! + RUIN_STAGES.floorS - now,
		tremor: hurt[LEG]!.tremorAt! - now,
		round: (pending.find((p) => p.building === SHOT)?.at ?? NaN) - now
	};
}

/** Steps while `on`, the skip pressed on step `skipAt`: how long it held, and the run as control returns. */
function watched(from: Run, on: (run: Run) => boolean, skipAt = -1) {
	expect(on(from)).toBe(true);
	let run = from;
	let steps = 0;
	for (; on(run) && !run.death.mia && steps < (60 * 1000) / STEP_MS; steps++) {
		const input: RunInput = { ...still, skip: () => steps === skipAt };
		run = stepRun(run, input, rules).run;
	}
	expect(run.death.mia, 'the pilot lives through the scene').toBeNull();
	expect(on(run)).toBe(false);
	return { run, ms: steps * STEP_MS };
}

/** Everything has as much left as before the scene. */
function kept(before: Run, after: Run) {
	const [was, now] = [left(before), left(after)];
	for (const k of ['fall', 'leg', 'tremor', 'round'] as const)
		expect(now[k], k).toBeCloseTo(was[k], 3);
}

const raidOn = (run: Run) => !!run.raid?.scene;

/** `run` with its next wave breaking in, the scene just begun, and the buildings as `doomed` has them. */
function toBlast(run: Run = base): Run {
	const waves = { index: 0, phase: 'rumble', phaseMs: WAVES.rumbleMs, escorts: [] } as const;
	let out: Run = { ...run, lead: null, waves };
	for (let i = 0; i < 5 && !raidOn(out); i++) out = stepRun(out, still, rules).run;
	return doomed(out);
}

describe('a building coming down through a cutscene (#3987)', () => {
	it("a wave's: the pilot inside has the rest of the rumble to get out", () => {
		const blast = toBlast();
		const { run, ms } = watched(blast, raidOn);
		// Longer than the whole rumble, and the whole of the last leg's floor.
		expect(ms).toBeGreaterThan(RUIN_STAGES.floorS * 1000);
		expect(run.clock - blast.clock, 'the clock runs on').toBeCloseTo(ms, 3);
		kept(blast, run);
	});

	it("a wave's, skipped after a second", () => {
		const blast = toBlast();
		kept(blast, watched(blast, raidOn, 60).run);
	});

	it('comes down once control returns, when its time is up', () => {
		const { run } = watched(toBlast(), raidOn);
		const steps = Math.ceil((left(run).fall * 1000) / STEP_MS);
		let now = run;
		let fell = 0;
		for (let i = 1; i <= steps + 2 && !fell; i++) {
			const out = stepRun(now, still, rules);
			if (out.ruins?.events?.some((e) => e.kind === 'fall' && e.building === HOME)) fell = i;
			now = out.run;
		}
		expect(Math.abs(fell - steps)).toBeLessThanOrEqual(1);
		expect(now.death.mia, 'who stayed inside is lost').not.toBeNull();
	});

	it("the Destroid's", () => {
		const { beacon } = beaconPose(base, rules, 'cut')!;
		const struck: Run = doomed({ ...base, beacon: beacon! });
		const cut = rules.beacon!.cut!.tuning;
		const on = (r: Run) => cutWatching(r.beacon, r.clock, cut, rules.beacon!.tuning);
		kept(struck, watched(struck, on).run);
	});

	it('the punch-in', () => {
		const run = doomed();
		const doll = { doll: 'x', eye: run.craft.position, floor: 0 };
		const window = { pane: 'none', x: 0, y: 0, z: 0 } as never;
		const cut: Run = { ...run, windowCut: { ...doll, window, at: run.clock } };
		const { run: after, ms } = watched(cut, (r) => windowCutOn(r.windowCut, r.clock));
		expect(ms).toBeGreaterThanOrEqual(WINDOW_CUT.ms - STEP_MS);
		kept(cut, after);
	});

	it('one already sinking goes on down under it', () => {
		const blast = toBlast();
		const now = blast.clock / 1000;
		const { buildings } = blast.ruins!;
		const sinking: Hurt = { hp: 0, level: 4, hits: [], rumbleAt: now - 4.1, fallAt: now - 0.1 };
		const hurt = { ...buildings.hurt, [SINKING]: sinking };
		const from: Run = { ...blast, ruins: { ...blast.ruins!, buildings: { ...buildings, hurt } } };
		const { run } = watched(from, raidOn);
		expect(run.ruins!.buildings.hurt[SINKING]).toEqual({ ...sinking, settled: true });
	});
});
