// The Invid swarm comparison's own starts (#3511): plain data on the start, as the page sends it, the same in every setting.
import { describe, expect, it } from 'vitest';
import { calling } from '../earth/decoy';
import { openGroundOf } from '../earth/openGround';
import { apart, dataOf, townOf } from '../earth/scout.checks';
import { scoutUp } from '../earth/scout';
import { pickShotSwarm, SWARM_SCENES, type SwarmScene } from '../earth/swarmPose';
import * as onFoot from '../onfoot';
import { SHOULDER } from '../onfoot/camera';
import { code, hands } from '../players/hands.checks';
import { stepRun, type Run, type RunInput, type RunRules } from '../run';
import { buildCityRules } from './cityRules';
import { isRunStart, startRun, type RunStart } from './start';

const from = (stage: unknown) => ({ from: 'deck', speed: 0, stages: [stage] }) as RunStart;
const MODES = ['&swarm=current', '&swarm=a', '&swarm=b', '&swarm=c', ''];
const { sim } = townOf(5);
function begin(scene: SwarmScene, count: number, more = ''): { rules: RunRules; run: Run } {
	const led = scene === 'soldier' ? '&bigger=waves' : '';
	const rules = buildCityRules(dataOf(5, `${led}&death=off${more}`), code, { sim });
	return { rules, run: startRun(rules, from({ kind: 'swarm', scene, count })) };
}
type Steps = (run: Run, t: number) => RunInput;
/** Played `ticks` on; whether any was ever under a Soldier's word, and the run as it ended. */
function play({ rules, run }: ReturnType<typeof begin>, ticks: number, input: Steps) {
	let told = 0;
	let lured = 0;
	let calls = 0;
	for (let t = 0; t < ticks; t++) {
		const step = stepRun(run, input(run, t), rules);
		run = step.run;
		calls += step.scouts?.calls?.length ?? 0;
		told += run.scouts!.filter((s) => s.told).length;
		// At the cell itself, while it calls: they start further from it than this.
		const cell = run.cells?.thrown?.find((c) => calling(c, run.clock));
		if (cell) lured += run.scouts!.filter((s) => apart(s.position, cell.at) < 10).length;
	}
	return { run, told, lured, calls };
}
const still: Steps = () => hands();

describe('`?shotswarm=<scene>:<n>`, to compare them from one start (#3511)', () => {
	it('is a scene and how many Scouts, on the wire as in the link, and nothing else', () => {
		expect(pickShotSwarm('?shotswarm=lure:8')).toEqual({ kind: 'swarm', scene: 'lure', count: 8 });
		expect(pickShotSwarm('?shotswarm=GAP')).toEqual({ kind: 'swarm', scene: 'gap', count: 5 });
		for (const word of ['', 'x', 'x:5', 'gap:0', 'gap:16', 'gap:1.5', 'gap:x', 'gap:5:5', 'gap:'])
			expect(pickShotSwarm(`?shotswarm=${word}`), word).toBeNull();
		for (const scene of SWARM_SCENES)
			expect(isRunStart(from({ kind: 'swarm', scene, count: 15 }))).toBe(true);
		for (const bad of [{ scene: 'x', count: 5 }, { scene: 'gap', count: 16 }, { scene: 'gap' }])
			expect(isRunStart(from({ kind: 'swarm', ...bad }))).toBe(false);
	});

	it.each(SWARM_SCENES)(
		'%s: as many as it says, each where it was put, alike in every setting',
		(scene) => {
			const ground = openGroundOf(sim.layout, sim.world);
			for (const count of [1, 5, 15]) {
				const runs = MODES.map((more) => begin(scene, count, more).run);
				const [{ scouts, foot }] = runs as [Run];
				expect(scouts!.filter((s) => !s.kind)).toHaveLength(count);
				expect(scouts!.filter((s) => s.kind)).toHaveLength(scene === 'soldier' ? 1 : 0);
				for (const run of runs) expect(run.scouts).toEqual(scouts);
				for (const run of runs) expect(run.foot).toEqual(foot);
				scouts!.forEach((s, k) => {
					expect(apart(ground.free(s.position), s.position)).toBeLessThan(1e-6);
					expect(apart(s.position, foot!.position)).toBeGreaterThan(18);
					for (const o of scouts!.slice(0, k))
						expect(apart(o.position, s.position)).toBeGreaterThan(3.9);
				});
			}
		}
	);

	it('gap: they come through it to the player', () => {
		const at = begin('gap', 5, '&swarm=b');
		expect(at.run.foot!.position.x).toBeCloseTo(-32.93, 1);
		expect(at.run.scouts!.every((s) => s.position.x < -50)).toBe(true);
		const { scouts } = play(at, 600, still).run;
		expect(scouts!.filter((s) => s.position.x > -39)).not.toHaveLength(0);
	});

	it('escape: starts on the running Cyclone; dismounting cuts the engine and lets the pilot slip away', () => {
		const cutAndRun: Steps = (_, t) => {
			if (t === 45) return hands({ exit: () => true });
			if (t >= 60 && t < 960) return hands({ foot: () => ({ ...onFoot.STAND_STILL, forward: 1 }) });
			return hands();
		};
		for (const more of ['', '&swarm=current']) {
			const at = begin('escape', 5, more);
			expect(at.run.drive, more).not.toBeNull();
			expect(
				at.run.scouts!.every((s) => !s.alert.sees),
				more
			).toBe(true);
			const heard = play(at, 45, still).run;
			expect(
				heard.scouts!.some((s) => s.alert.state === 'heard'),
				more
			).toBe(true);
			const after = play(at, 1000, cutAndRun).run;
			expect(after.drive, more).toBeNull();
			expect(apart(after.foot!.position, at.run.foot!.position), more).toBeGreaterThan(60);
			expect(
				after.scouts!.every((s) => !s.alert.sees),
				more
			).toBe(true);
		}
	});

	it('lure: three canisters on the belt, and one thrown draws Scouts in every setting', () => {
		const thrown: Steps = (_, t) => {
			if (t < 20) return hands({ foot: () => ({ ...onFoot.STAND_STILL, tilt: 0.42 / 20 }) });
			return hands({ exit: () => t === 30, exitHeld: () => t > 30 && t <= 60 });
		};
		for (const more of MODES) {
			const at = begin('lure', 5, more);
			expect(at.run.cells?.belt, more).toBe(at.run.cells?.whole);
			expect(at.run.cells!.belt, more).toBeGreaterThan(8);
			expect(play(at, 600, thrown).lured, more).toBeGreaterThan(0);
		}
	});

	it('soldier: it calls in every setting; Current, C and the default have Scouts that hear', () => {
		const told = MODES.map((more) => play(begin('soldier', 5, more), 300, still));
		expect(told.every((t) => t.calls > 0)).toBe(true);
		expect(told.map((t) => t.told > 0)).toEqual([true, false, false, true, true]);
	});

	it('soldier: the hand blaster brings it down, and in C its word goes with it', () => {
		/** Its middle under the reticle, which is over the right shoulder. */
		const aimed: Steps = (run, t) => {
			const chief = run.scouts!.find((s) => s.kind === 'soldier');
			const { position: p, yaw, pitch } = run.foot!;
			if (!chief || !scoutUp(chief)) return hands();
			const [x, z] = [chief.position.x - p.x, chief.position.z - p.z];
			const off = Math.hypot(x, z);
			const turn = Math.atan2(x, z) - Math.atan2(SHOULDER.right, off) - yaw;
			const up = Math.atan2(
				chief.position.y + 1.6 - (p.y + onFoot.PILOT.height - 0.12 + SHOULDER.up),
				off
			);
			const foot = {
				...onFoot.STAND_STILL,
				turn: Math.atan2(Math.sin(turn), Math.cos(turn)),
				tilt: up - pitch
			};
			return hands({ foot: () => foot, shoot: () => t % 20 === 10 });
		};
		const got = play(begin('soldier', 5, '&swarm=c'), 900, aimed);
		const chief = got.run.scouts!.find((s) => s.kind === 'soldier');
		expect(chief && scoutUp(chief)).toBe(false);
		expect(got.told).toBeGreaterThan(0);
		expect(got.run.scouts!.some((s) => s.told && s.told.phase !== 'lost')).toBe(false);
	});

	it('default and C with nobody to give orders go step for step as B', () => {
		const [b, c, def] = ['&swarm=b', '&swarm=c', ''].map(
			(more) => play(begin('gap', 8, more), 480, still).run
		);
		expect(b!.scouts).toHaveLength(8);
		expect(JSON.stringify(c)).toBe(JSON.stringify(b));
		expect(JSON.stringify(def)).toBe(JSON.stringify(b));
	});
});
