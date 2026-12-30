import { describe, expect, it } from 'vitest';
import { add, length, scale, sub, type Vec3 } from '../math';
import { NEW_SDF1_LAYOUT } from '../mission/breach';
import { defaultMissionTuning, lookRotation } from '../mission/sequencer';
import { buildSpaceRules, spaceRulesData } from '../net/rules';
import { startRun } from '../net/start';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { clear } from '../world/occlusion';
import { pickMissionText, type LineId } from './lines';
import { NUDGE, wayToBreach } from './space';
import { loadTold, saveTold, TOLD_KEY } from './told';

// Mission text in space (#3829), on whole runs: the player is put where a case needs them, each tick.

const rulesOf = (words: string): RunRules => buildSpaceRules(spaceRulesData(`?${words}`), null);
const every = rulesOf('intro=0&missiontext=every');
const input: RunInput = {
	launch: () => false,
	intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0.5, boost: false })
};
const S = 60;
const { breach, wayIn } = NEW_SDF1_LAYOUT;

interface Said {
	readonly id: LineId;
	/** Ticks into the play it came up and went. */
	readonly from: number;
	to: number;
}

/** `ticks` of a run, the craft put `where` each tick (as it flies without one), and every line that came up. */
function play(
	run: Run,
	rules: RunRules,
	ticks: number,
	where?: (run: Run, tick: number) => Vec3 | null
) {
	const said: Said[] = [];
	const learned: string[] = [];
	for (let i = 0; i < ticks; i++) {
		const at = where?.(run, i);
		if (at) {
			const d = sub(at, run.craft.position);
			const orientation =
				length(d) > 0.1 ? lookRotation(scale(d, 1 / length(d))) : run.craft.orientation;
			run = { ...run, craft: { ...run.craft, position: at, orientation } };
		}
		const step = stepRun(run, input, rules);
		if (step.learned) learned.push(step.learned);
		const was = run.nudge?.line ?? null;
		run = step.run;
		const line = run.nudge?.line ?? null;
		if (was && line?.id !== was.id && said.length) said[said.length - 1]!.to = i;
		if (line && line.id !== was?.id) said.push({ id: line.id, from: i, to: ticks });
	}
	return { run, said, learned };
}

const begin = (rules: RunRules, told?: readonly LineId[]) =>
	startRun(rules, { from: 'deck', speed: 0, stages: [], ...(told ? { told } : {}) });
/** The intruder gone in and the hole open. */
const entry = rulesOf('intro=0&mission=entry&missiontext=every');
const front = (m: number) => add(breach.center, scale(breach.normal, m));
/** The far side of the ship: the carrier between them and the hole. */
const behind: Vec3 = add(breach.center, scale(breach.normal, -3000));

describe('mission text (#3829)', () => {
	it('is off unless the link or Options says who it greets', () => {
		expect(pickMissionText('?missiontext=every')).toBe('every');
		expect(pickMissionText('?missiontext=First')).toBe('first');
		expect(pickMissionText('?missiontext=off')).toBeNull();
		expect(pickMissionText('')).toBeNull();
		expect(begin(every).nudge).toBeDefined();
		expect(begin(rulesOf('intro=0')).nudge).toBeUndefined();
	});

	it('greets as the controls become yours, and is gone well before the intruder comes', () => {
		const { run, said } = play(begin(every), every, 12 * S + 10);
		expect(run.mission.phase).toBe('contact');
		expect(said).toEqual([{ id: 'chase', from: 0, to: expect.any(Number) }]);
		expect(said[0]!.to / S).toBeCloseTo(NUDGE.holdMs / 1000, 0);
	});

	it('off the catapult, waits for the bow to be cleared', () => {
		const rules = rulesOf('missiontext=every');
		const launch = { ...input, launch: () => true };
		let run = begin(rules);
		let before = 0;
		while (run.mission.phaseMs === 0 && before++ < 60 * S) {
			expect(run.nudge?.line ?? null).toBeNull();
			run = stepRun(run, launch, rules).run;
		}
		expect(before).toBeGreaterThan(S);
		expect(run.nudge?.line?.id).toBe('chase');
	});

	it('first time only greets a new device, never one that has been in the ship', () => {
		const first = rulesOf('intro=0&missiontext=first');
		expect(play(begin(first), first, 5 * S).said).toHaveLength(1);
		expect(play(begin(first, ['chase']), first, 5 * S).said).toHaveLength(0);
		expect(play(begin(every, ['chase']), every, 5 * S).said).toHaveLength(1);
	});

	it('comes back once for a player who hangs back, even one it no longer greets', () => {
		const first = rulesOf('intro=0&missiontext=first');
		const { said, run } = play(begin(first, ['chase']), first, 75 * S, ({ mission }) =>
			mission.intruder ? add(mission.intruder.position, { x: 0, y: 900, z: 0 }) : null
		);
		expect(run.mission.phase).toBe('chase');
		expect(said.map((s) => s.id)).toEqual(['chase']);
		const contact = defaultMissionTuning.freeFlightSeconds * S;
		expect((said[0]!.from - contact) / S).toBeCloseTo(NUDGE.chaseLostMs / 1000, 0);
	});

	it('leaves a player alone who is far behind and catching up, and goes when a lost one turns to it', () => {
		const off = (m: number) => (run: Run) =>
			run.mission.intruder ? add(run.mission.intruder.position, { x: 0, y: m, z: 0 }) : null;
		const start = play(begin(every), every, 13 * S).run;
		const closing = play(start, every, 40 * S, (r, i) => off(1600 - i / 3)(r));
		expect(closing.said).toEqual([]);
		// Lost at 900 m, then in at 100 m/s from the moment it shows.
		let up = -1;
		const lost = play(start, every, 30 * S, (r, i) => {
			if (up < 0 && r.nudge?.line) up = i;
			return off(up < 0 ? 900 : 900 - ((i - up) * 100) / S)(r);
		});
		expect(lost.said).toHaveLength(1);
		expect((lost.said[0]!.to - lost.said[0]!.from) / S).toBeLessThan(2);
	});

	it('flashes the breach at a player who flies off, until they head for it, and rests before it comes again', () => {
		const out = (m: number) => add(wayIn[0]!, { x: m, y: 0, z: 0 });
		const away = play(begin(entry), entry, 30 * S, (_, i) => out(i));
		expect(away.said).toEqual([{ id: 'breach', from: expect.any(Number), to: 30 * S }]);
		expect(away.said[0]!.from / S).toBeCloseTo(NUDGE.breachLostMs / 1000, 0);
		// In at 200 m/s: it goes within a second. Then they stop dead, and it comes back after its rest.
		const back = play(away.run, entry, 30 * S, (_, i) => out(30 * S - (Math.min(i, 60) * 200) / S));
		expect(back.said.map((s) => s.id)).toEqual(['breach']);
		expect(back.said[0]!.from / S).toBeGreaterThan(NUDGE.breachRestMs / 1000);
		expect(back.said[0]!.from / S).toBeLessThan(NUDGE.breachRestMs / 1000 + 2);
	});

	it('says nothing more to a player who flies straight through, who has then learned it', () => {
		const start = play(begin(every), every, 5 * S);
		expect(start.said).toHaveLength(1);
		// On the intruder's tail, all the way in.
		const { run, said, learned } = play(start.run, every, 180 * S, ({ mission, craft }) => {
			if (!mission.intruder || mission.phase === 'ended') return null;
			const goal = mission.phase === 'entry' ? front(-40) : mission.intruder.position;
			const d = sub(goal, craft.position);
			const gap = length(d);
			const stride = mission.phase === 'entry' ? 2 : gap > 150 ? 3 : 0;
			return add(craft.position, scale(d, Math.min(1, stride / Math.max(gap, 1e-6))));
		});
		expect(run.mission.phase).toBe('ended');
		expect(said).toEqual([]);
		expect(learned).toEqual(['chase']);
	});

	it('is quiet while the game flies the player in, and for one lost in action', () => {
		const lost = play(begin(entry), entry, 12 * S, () => front(2000)).run;
		expect(lost.nudge?.line?.id).toBe('breach');
		const autopilot = play(lost, entry, 90 * S, (r, i) =>
			r.autopilot || r.mission.phase === 'ended' ? null : front(2000 - 3 * i)
		);
		expect(autopilot.run.mission.phase).toBe('ended');
		expect(autopilot.said).toEqual([]);
		const mia = { ...lost, death: { ...lost.death, mia: { at: 0 } as never } };
		expect(stepRun(mia, input, entry).run.nudge?.line).toBeNull();
	});

	it('points a player on the far side of the ship round to the front, each leg clear of the hull', () => {
		const sees = (a: Vec3, b: Vec3) => clear(entry.occluders!, a, b, 'lock');
		expect(sees(behind, front(20))).toBe(false);
		let at = behind;
		const legs: Vec3[] = [];
		let left = Infinity;
		while (legs.length < 8) {
			const way = wayToBreach(NEW_SDF1_LAYOUT, at, sees);
			expect(sees(at, way.at)).toBe(true);
			const now = length(sub(way.at, at)) + way.rest;
			expect(now).toBeLessThan(left);
			left = now;
			legs.push(way.at);
			at = way.at;
			if (way.rest === 0) break;
		}
		expect(legs.length).toBeGreaterThan(1);
		expect(length(sub(at, breach.center))).toBeLessThan(30);
		// From the mouth of the way in, straight on.
		expect(
			length(sub(wayToBreach(NEW_SDF1_LAYOUT, wayIn[2]!, sees).at, breach.center))
		).toBeLessThan(30);
	});

	it('takes flying round the ship for heading there', () => {
		let pos = behind;
		const { run, said } = play(begin(entry), entry, 100 * S, (r) => {
			const goal = r.nudge?.way?.at;
			if (!goal || r.autopilot || r.mission.phase === 'ended') return null;
			const d = sub(goal, pos);
			pos = add(pos, scale(d, Math.min(1, 200 / S / Math.max(length(d), 1e-6))));
			return pos;
		});
		expect(run.mission.phase).toBe('ended');
		expect(said).toEqual([]);
	});

	it('brings a player who flies at the marker in without touching the ship, from anywhere behind it', () => {
		const bad: string[] = [];
		for (const x of [-900, 0, 900])
			for (const y of [-300, 200])
				for (const z of [-900, -1200, -1800, -3000]) {
					const from = add(breach.center, { x, y, z });
					let run = begin(entry);
					run = {
						...run,
						craft: { ...run.craft, position: from },
						craftBefore: { ...run.craft, position: from }
					};
					let touched = 0;
					for (let i = 0; i < 90 * S && run.mission.phase !== 'ended' && !run.death.mia; i++) {
						const goal = run.nudge?.way?.at;
						if (goal && !run.autopilot) {
							const d = sub(goal, run.craft.position);
							const orientation = lookRotation(scale(d, 1 / Math.max(length(d), 1e-6)));
							run = { ...run, craft: { ...run.craft, orientation } };
						}
						const step = stepRun(run, input, entry);
						if (step.contact) touched++;
						run = step.run;
					}
					if (touched || run.mission.phase !== 'ended')
						bad.push(`${x},${y},${z}: touched ${touched}, ${run.mission.phase}`);
				}
		expect(bad).toEqual([]);
	});

	it('remembers what a device has done, and forgets quietly where it cannot', () => {
		const kept = new Map<string, string>();
		const store = {
			getItem: (k: string) => kept.get(k) ?? null,
			setItem: (k: string, v: string) => void kept.set(k, v)
		};
		saveTold(store, 'chase');
		saveTold(store, 'chase');
		expect(loadTold(store)).toEqual(['chase']);
		kept.set(TOLD_KEY, '["chase","nonsense",3]');
		expect(loadTold(store)).toEqual(['chase']);
		kept.set(TOLD_KEY, '{');
		expect(loadTold(store)).toEqual([]);
		expect(loadTold(null)).toEqual([]);
	});
});
