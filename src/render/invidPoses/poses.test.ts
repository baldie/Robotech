// The Invid pose viewer (#4054): its link, its tapes, how it is scrubbed, and that nothing
// in it reaches the game being played.
import { readFileSync } from 'node:fs';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { expressionOf } from '../../core/earth/colony/expression';
import { dataOf } from '../../core/earth/scout.checks';
import { STEP_MS } from '../../core/loop';
import { buildCityRules } from '../../core/net/cityRules';
import { startRun } from '../../core/net/start';
import * as onFoot from '../../core/onfoot';
import { stepRun, type Run } from '../../core/run';
import { stepGuardian } from '../../core/guardian/guardian';
import { gunAim } from '../../core/guardian/view';
import { EXPERIMENTS } from '../../core/experiments';
import { loadInBabylon } from '../../../tools/assets/babylon';
import { staticClosure } from '../../../tools/budget/bootChunk';
import { loadScout, SCOUT_URL } from '../city/scoutModel';
import { createScoutView } from '../city/scoutView';
import { createPoseViewer, tapesOf, type PoseTown } from './index';
import { CASTES, clipOf } from './clips';
import { pickInvidPose, POSE_VIEWS, poseLink } from './poseLink';
import { createPoseStage, type PoseViews } from './poseStage';
import type { PoseMoment, PoseTape } from './poseTape';
import { colonyShow } from './colonyReplay';
import { beginCurious, curiousScene, stepCurious } from './curiousReplay';
import { REPLAYS, stageOf } from './replay';

const TOWN: PoseTown = {
	start: { x: -186, z: 0, heading: Math.PI / 2 },
	seed: 5,
	search: '?biome=earth&cityseed=5',
	lowPower: false
};
const spec = (words: string) => pickInvidPose(`?${words}`)!;
const tapes = (words: string) => tapesOf(spec(words), TOWN).tapes;

/** `it` and all it holds, never to be written to again. */
function frozen<T>(it: T): T {
	if (it && typeof it === 'object' && !Object.isFrozen(it)) {
		Object.freeze(it);
		Object.values(it).forEach(frozen);
	}
	return it;
}

/** Views that keep what they were shown. */
function watching() {
	const seen: { now: PoseMoment; alpha: number; clock: number }[] = [];
	const views: PoseViews = {
		ready: Promise.resolve(),
		frame: (now, alpha, clock) => void seen.push({ now, alpha, clock }),
		dispose: () => undefined
	};
	return { seen, views };
}

describe('the pose viewer’s link (#4054)', () => {
	it('is off, and on no menu, without its word', () => {
		for (const s of ['', '?biome=earth', '?invidpose=', '?poseat=100&posecount=16'])
			expect(pickInvidPose(s)).toBeNull();
		expect(EXPERIMENTS.map((e) => e.param)).not.toContain('invidpose');
	});

	it('reads a pair, a crowd, a held moment and slow motion, and falls back on nonsense', () => {
		expect(
			spec(
				'invidpose=scout:notice,scout:limp&posecount=16&poseat=1200&posespeed=0.25&poseview=street'
			)
		).toEqual({
			show: ['scout:notice', 'scout:limp'],
			count: 16,
			at: 1200,
			held: true,
			speed: 0.25,
			view: 'street',
			walks: false
		});
		expect(spec('invidpose=scout:notice&posecount=x&poseat=x&posespeed=0&poseview=moon')).toEqual({
			show: ['scout:notice'],
			count: 1,
			at: 0,
			held: false,
			speed: 0.05,
			view: 'close',
			walks: true
		});
		expect(spec('invidpose=scout:notice&posecount=500').count).toBe(16);
	});

	it('says any moment back as a link to it', () => {
		for (const view of POSE_VIEWS) {
			const now = {
				...spec('invidpose=scout:tend,replay:swarm:gap:3&posecount=4'),
				...{ at: 1250, held: true, speed: 0.1, view }
			};
			const link = poseLink('?biome=earth&cityseed=5&poseat=9', now);
			expect(pickInvidPose(link)).toEqual(now);
			expect(link).toContain('cityseed=5');
		}
	});
});

describe('its poses (#4054)', () => {
	const all = CASTES.flatMap((c) => c.clips.map((clip) => `${c.word}:${clip.word}`));

	it('has every caste, and what the game can already show of each', () => {
		expect(CASTES.map((c) => c.word)).toEqual([
			...['scout', 'soldier', 'trooper', 'enforcer', 'royal', 'royalgreen', 'royalblack']
		]);
		expect(new Set(all).size).toBe(all.length);
		for (const word of ['patrol', 'notice', 'tend', 'search', 'windup', 'flinch', 'land'])
			expect(all).toContain(`scout:${word}`);
		for (const c of CASTES)
			for (const word of ['patrol', 'windup', 'flinch', 'down'])
				expect(all).toContain(`${c.word}:${word}`);
		expect(all).toEqual(expect.arrayContaining(['soldier:point', 'royal:point', 'royal:land']));
		expect(clipOf('scout:nothing')).toBeNull();
	});

	it.each(all)('%s is the same moment each time, and joins one tick to the next', (what) => {
		const [one] = tapes(`invidpose=${what}`);
		const [again] = tapes(`invidpose=${what}`);
		let was = one!.at(0).invid[0]!;
		for (let t = 0; t <= one!.ticks; t++) {
			const now = one!.at(t);
			expect(now).toEqual(again!.at(t));
			const [s] = now.invid;
			expect(Object.values(s!.position).every(Number.isFinite)).toBe(true);
			expect(s!.before).toEqual({ position: was.position, heading: was.heading });
			was = s!;
		}
	});

	it('has every kind but the Scout show an order and what it notices, and only there (#4060)', () => {
		for (const word of ['soldier', 'trooper', 'enforcer'])
			for (const pose of ['heed', 'lost', 'wonder', 'start'])
				expect(all).toContain(`${word}:${pose}`);
		expect(all).toEqual(expect.arrayContaining(['soldier:orders', 'royal:orders', 'royal:wonder']));
		for (const what of all) {
			const [tape] = tapes(`invidpose=${what}`);
			const minds = clipOf(what)!.clip.minds;
			expect(tape!.at(40).mind, what).toBe(minds ? 40 : undefined);
		}
		// What the game draws today is what it drew: neither replay of it keeps a mind.
		expect(tapes('invidpose=replay:soldier:24')[0]!.at(5).mind).toBeUndefined();
		expect(tapes('invidpose=replay:orders:24')[0]!.at(5).mind).toBe(5);
	}, 30_000);

	it('has each of a crowd notice a thing in its own time, not all at the first one’s (#4060)', () => {
		const [tape] = tapes('invidpose=soldier:start&posecount=4');
		const moods = (t: number) => {
			const { invid, mind } = tape!.at(t);
			return invid.map((s) => expressionOf(s, mind!)?.since ?? 0);
		};
		expect(moods(66)).toEqual([30, 22, 14, 6]);
	});

	it('lines up sixteen, each its own, a little behind the last', () => {
		const [tape] = tapes('invidpose=scout:notice&posecount=16');
		const { invid } = tape!.at(60);
		expect(new Set(invid.map((s) => s.id)).size).toBe(16);
		const apart = invid.flatMap((a, k) =>
			invid
				.slice(k + 1)
				.map((b) => Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z))
		);
		expect(Math.min(...apart)).toBeGreaterThan(3.75);
		expect(invid.filter((s) => s.alert.sees).length).toBeGreaterThan(0);
		expect(invid.filter((s) => s.alert.sees).length).toBeLessThan(16);
		// By its end they all have, the last as well.
		const looked = invid.map((_, n) =>
			Array.from({ length: tape!.ticks + 1 }, (_, t) => tape!.at(t).invid[n]!.alert.sees).some(
				Boolean
			)
		);
		expect(looked).toEqual(invid.map(() => true));
	});

	it('stands a pair side by side, on the spot, as different ids', () => {
		const [a, b] = tapes('invidpose=scout:patrol,scout:limp');
		const [p, q] = [a!.at(100).invid[0]!, b!.at(100).invid[0]!];
		expect(p.id).not.toBe(q.id);
		expect(p.position).toEqual(a!.at(0).invid[0]!.position);
		expect(Math.abs(p.position.z - q.position.z)).toBeCloseTo(4.5);
		expect(p.walked).toBeGreaterThan(q.walked);
	});

	it('leaves out a word that is nothing, and says so', () => {
		const said = vi.spyOn(console, 'error').mockImplementation(() => undefined);
		expect(tapes('invidpose=scout:dances')).toEqual([]);
		expect(said.mock.calls[0]![0]).toContain('scout:notice');
		said.mockRestore();
	});
});

describe('playing, slowing and scrubbing (#4054)', () => {
	const stageOn = (words: string) => {
		const { seen, views } = watching();
		const stage = createPoseStage(views);
		stage.load(tapes(words));
		return { seen, stage };
	};
	/** What the views were shown since they were last cleared. */
	const run = (seen: ReturnType<typeof watching>['seen']) =>
		seen.slice(seen.map((f) => f.now.invid.length).lastIndexOf(0) + 1);

	it('comes to a held moment by the same ticks, however it was come to', () => {
		const straight = stageOn('invidpose=scout:windup');
		straight.stage.hold(1200);
		const about = stageOn('invidpose=scout:windup');
		for (const ms of [2000, 300, 1700]) about.stage.hold(ms);
		about.stage.hold(1200);
		const slow = stageOn('invidpose=scout:windup');
		for (let ms = 0; ms < 1200; ms += 3.7) slow.stage.play(ms);
		slow.stage.hold(1200);
		expect(run(about.seen)).toEqual(run(straight.seen));
		expect(run(slow.seen)).toEqual(run(straight.seen));
		expect(run(straight.seen).map((f) => f.clock)).toEqual(
			Array.from({ length: Math.round(1200 / STEP_MS) + 1 }, (_, t) => t * STEP_MS)
		);
	});

	it('fires a laser once, slowed down or not', () => {
		const { seen, stage } = stageOn('invidpose=soldier:windup');
		for (let ms = 0; ms < stage.long; ms += 4) stage.play(ms);
		expect(seen.flatMap((f) => f.now.beams ?? [])).toHaveLength(1);
	});

	it('plays at the speed asked for, holds when told to, and goes round again', async () => {
		const { seen, views } = watching();
		const scene = new Scene(new NullEngine());
		const slow = await createPoseViewer(
			scene,
			TOWN,
			spec('invidpose=scout:patrol&posespeed=0.25'),
			{ views, panel: false }
		);
		for (let t = 0; t < 40; t++) slow.frame(100);
		expect(seen.at(-1)!.clock).toBeCloseTo(1000, -2);
		for (let t = 0; t < 400; t++) slow.frame(100);
		expect(seen.filter((f) => !f.now.invid.length).length).toBeGreaterThan(2);

		const still = watching();
		const held = await createPoseViewer(scene, TOWN, spec('invidpose=scout:patrol&poseat=500'), {
			views: still.views,
			panel: false
		});
		const shown = still.seen.length;
		for (let t = 0; t < 40; t++) held.frame(100);
		expect(still.seen).toHaveLength(shown);
		expect(held.view()).not.toBeNull();
	});
});

describe('it keeps off the game being played (#4054)', () => {
	const code = { core: { stepGuardian }, view: { gunAim }, foot: onFoot };
	const hands = {
		launch: () => false,
		intent: () => ({ pitch: 0, yaw: 0, roll: 0, throttle: 0, boost: false }),
		foot: () => ({ ...onFoot.STAND_STILL, forward: 1 as const })
	};

	it('a run steps the same with every pose and a replay playing between its steps', () => {
		const start = {
			from: 'deck',
			speed: 0,
			stages: [stageOf('replay:swarm:lure:5')!.stage]
		} as const;
		const played = (between: (t: number) => void) => {
			const rules = buildCityRules(dataOf(5), code);
			let run: Run = startRun(rules, start);
			for (let t = 0; t < 120; t++) {
				run = stepRun(run, hands, rules).run;
				between(t);
			}
			return JSON.stringify(run);
		};
		const alone = played(() => undefined);
		const { views } = watching();
		const stage = createPoseStage(views);
		const all = CASTES.flatMap((c) => c.clips.map((clip) => `${c.word}:${clip.word}`));
		const beside = played((t) => {
			stage.load(tapes(`invidpose=${all[t % all.length]},replay:swarm:gap:3`));
			stage.hold(300);
		});
		expect(beside).toBe(alone);
	}, 60_000);

	it('replays core’s own steps, the same each time, and only as far as asked', () => {
		const [one] = tapes('invidpose=replay:swarm:gap:3');
		const far = one!.at(150);
		const [two] = tapes('invidpose=replay:swarm:gap:3');
		expect(two!.at(150)).toEqual(far);
		expect(one!.at(10)).toEqual(two!.at(10));
		expect(far.invid).toHaveLength(3);
		expect(far.invid[0]!.walked).toBeGreaterThan(0);
		expect(far.quarry).not.toBeNull();
	}, 30_000);

	it('leaves a run of curious Scouts just as it was, drawn or not (#4061)', async () => {
		await loadInBabylon(`public${SCOUT_URL}`);
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${SCOUT_URL}`).toString('base64')}`;
		const view = createScoutView(scene, loadScout(scene, url));
		await view.ready;
		const base = buildCityRules(dataOf(5), code);
		const moods = new Set<string>();
		const played = (drawn: boolean) => {
			const { rules, run: from } = beginCurious('hit', base);
			let run = from;
			for (let t = 0; t < 300; t++) {
				run = stepCurious('hit', run, rules, t);
				if (!drawn) continue;
				const minds = view.minds(run.colony!.tick, rules.scouts!.world);
				view.frame(frozen(run.scouts!), 1, t * STEP_MS, null, minds);
				moods.add(minds.expression(run.scouts![0]!)?.mood ?? 'none');
			}
			return JSON.stringify(run);
		};
		expect(played(true)).toBe(played(false));
		expect([...moods]).toEqual(expect.arrayContaining(['uncertain', 'inspecting', 'none']));
		view.dispose();
		scene.getEngine().dispose();
	}, 30_000);

	it('is no part of the game’s own Earth: its run keeps no evidence, so none is shown (#4061)', () => {
		const rules = buildCityRules(dataOf(5), code);
		expect(rules.scouts!.colony).toBeUndefined();
		let run: Run = startRun(rules, { from: 'deck', speed: 0, stages: [] });
		for (let t = 0; t < 30; t++) run = stepRun(run, hands, rules).run;
		expect(run.colony).toBeUndefined();
		expect(readFileSync('src/main.ts', 'utf8')).toContain(
			'mind === undefined ? null : scoutView.minds('
		);
	});

	it('knows every replay it offers', () => {
		for (const what of REPLAYS)
			expect(stageOf(what) ?? curiousScene(what) ?? colonyShow(what), what).not.toBeNull();
		for (const what of ['replay:swarm:moon:5', 'replay:nothing', 'scout:notice', 'replay:toString'])
			expect(stageOf(what), what).toBeNull();
	});

	it('is drawn by the game’s own Scout view, which writes to none of it', async () => {
		await loadInBabylon(`public${SCOUT_URL}`);
		const scene = new Scene(new NullEngine());
		const url = `data:;base64,${readFileSync(`public${SCOUT_URL}`).toString('base64')}`;
		const view = createScoutView(scene, loadScout(scene, url));
		await view.ready;
		const [tape] = tapes('invidpose=scout:windup&posecount=16') as [PoseTape];
		for (let t = 0; t <= tape.ticks; t++) view.frame(frozen(tape.at(t)).invid, 1, t * STEP_MS);
		const drawn = scene.rootNodes.filter((n) => n.isEnabled() && n.getChildMeshes().length);
		expect(drawn).toHaveLength(16);
		view.dispose();
		scene.getEngine().dispose();
	}, 30_000);

	it('is no part of what the page loads at boot but its link', () => {
		const read = (path: string) => {
			try {
				return readFileSync(path, 'utf8');
			} catch {
				return null;
			}
		};
		const ours = staticClosure('src/main.ts', read).filter((f) => f.includes('/invidPoses/'));
		expect(ours).toEqual(['src/render/invidPoses/poseLink.ts']);
		const main = read('src/main.ts')!;
		expect(main).toContain('const posed = onEarth ? pickInvidPose(search) : null;');
		expect(main.match(/import\('\.\/render\/invidPoses'\)/g)).toHaveLength(1);
	});
});
