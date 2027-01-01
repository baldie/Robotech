// Dust, smoke, flocks and losses in the real Earth town (#4056): what a Scout there makes of them.
import { describe, expect, it } from 'vitest';
import { seeded } from '../../../src/core/breach/random';
import { runsLoose } from '../../../src/core/drive';
import { LIMITS } from '../../../src/core/earth/colony/evidence';
import { LIFE } from '../../../src/core/earth/colony/life';
import { DUST } from '../../../src/core/earth/colony/trails';
import type { Scout } from '../../../src/core/earth/scout';
import { clearLine } from '../../../src/core/guide/alert';
import { createDustTrails } from '../../../src/core/smoke/dustTrails';
import type { Run, RunStep } from '../../../src/core/run';
import { withoutColony } from './colony.inject';
import {
	evident,
	looking,
	mineAt,
	playScene,
	SAND_X,
	sceneOf,
	SCENES,
	STREET,
	type Scene,
	type SceneName
} from './colony.scenes';
import { disturb } from './v2/disturb';

const plain = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const last = (steps: readonly RunStep[]): Run => steps.at(-1)!.run;
const kinds = (steps: readonly RunStep[]) =>
	steps.flatMap(({ run }) => run.colony!.sealed.map((o) => o.key.split(':')[0]!));
const sensesOf = (run: Run, id = 1) => run.scouts!.find((s) => s.id === id)?.senses ?? [];
/** One more step from `run`, with `scouts` there instead. */
const seenBy = (scene: Scene, run: Run, scouts: readonly Scout[], ticks = 1) =>
	last(playScene({ ...scene, run: { ...run, scouts }, script: [], before: undefined }, ticks));
/** Dust, and the smoke of a blast, which is told with its bang (#4057). */
const spots = (run: Run) =>
	run
		.colony!.patches.filter((p) => p.source === 'trail' || p.source === 'blast')
		.map((p) => p.cue.at);

describe('with it on, the game goes just as without (#4056)', () => {
	it.each(SCENES)('to the last field: %s', (name: SceneName) => {
		const ticks = 180;
		const without = playScene(sceneOf(name), ticks);
		const withIt = playScene(evident(sceneOf(name)), ticks);
		withIt.forEach((step, t) => {
			const bare = { ...step, run: withoutColony(step.run) };
			expect(plain(bare), `tick ${t}`).toEqual(plain(without[t]));
		});
		expect(kinds(withIt).length, 'something happened in it').toBeGreaterThan(0);
		// And on the same from the middle of it, out of JSON.
		const scene = evident(sceneOf(name));
		const half = last(playScene(scene, 90));
		const on = { ...scene, run: plain(half) as Run, script: [], before: undefined };
		const straight = { ...on, run: half };
		expect(plain(last(playScene(on, 60)))).toEqual(plain(last(playScene(straight, 60))));
	});
});

describe('what they feel already (#4056)', () => {
	it('a cell cracked open and a torn Flower call them as they did, and are not told here as well', () => {
		const calls = () => {
			const scene = sceneOf('mine');
			const run = { ...scene.run, mines: { ...scene.run.mines!, set: [] } };
			const before = (now: Run, t: number) =>
				t === 5 || t === 200
					? disturb(now, scene.rules, { kind: t === 5 ? 'flower' : 'cell', at: 0 }).run
					: now;
			return { ...scene, run, before };
		};
		const without = playScene(calls(), 400);
		const withIt = playScene(evident(calls()), 400);
		expect(plain(withoutColony(last(withIt)))).toEqual(plain(last(without)));
		const after = (steps: readonly RunStep[], t: number) => steps[t]!.run.scouts![0]!.alert.state;
		expect(after(without, 4)).toBe('unaware');
		expect(after(without, 60)).not.toBe('unaware');
		expect(withIt.some((s) => s.cells?.cracked)).toBe(true);
		expect(kinds(withIt)).toEqual([]);
	});
});

describe('dust on the sand (#4056)', () => {
	const scene = evident(sceneOf('dust'));
	const steps = playScene(scene, 420);

	it('stands behind the bike and never goes after it', () => {
		const { run } = steps[90]!;
		const z = run.drive!.z;
		const at = spots(run);
		expect(at.length).toBeGreaterThan(2);
		for (const p of at) expect(p.z).toBeLessThan(z);
		const next = steps[91]!.run;
		for (const p of spots(next).slice(0, -1)) expect(at).toContainEqual(p);
	});

	it('is there for one that comes late, and says nothing of where the bike has got to', () => {
		// The bike is long past, out of a Scout's sight; the dust is not.
		const { run } = steps[100]!;
		const old = spots(run)[0]!;
		const late = looking(scene.rules, { x: SAND_X + 30, z: old.z - 25 }, old, 9);
		const bike = run.drive!;
		expect(Math.hypot(bike.x - late.position.x, bike.z - late.position.z)).toBeGreaterThan(70);
		const now = seenBy(scene, run, [late]);
		const senses = sensesOf(now, 9);
		expect(senses.length).toBeGreaterThan(0);
		for (const s of senses) {
			expect(s.by).toEqual(['sight']);
			expect(s.where.kind).toBe('patch');
			if (s.where.kind === 'patch') {
				expect(spots(now).some((p) => Math.abs(p.z - (s.where as { z: number }).z) <= 4)).toBe(
					true
				);
				expect(Math.abs(s.where.z - bike.z)).toBeGreaterThan(20);
			}
		}
		expect(senses.some((s) => s.age > 10)).toBe(true);
		// Whoever has its back to it has none.
		const away = looking(scene.rules, late.position, { x: SAND_X + 90, z: old.z - 60 }, 9);
		expect(sensesOf(seenBy(scene, run, [away]), 9)).toEqual([]);
	});

	it('is gone from all of them when it has settled', () => {
		const { run } = steps[100]!;
		const parked = { ...run, drive: { ...run.drive!, vx: 0, vz: 0 } };
		const old = spots(run)[0]!;
		const watcher = looking(scene.rules, { x: SAND_X + 30, z: old.z - 25 }, old, 9);
		const still = seenBy(scene, parked, [watcher], DUST.life + 2);
		expect(spots(still)).toEqual([]);
		expect(sensesOf(still, 9)).toEqual([]);
	});

	it('is the same however the picture of it is drawn, or not at all', () => {
		// The dust's own picture, at both settings, stepped beside the run from the same records.
		const pictures = [false, true].map((lowPower) => {
			const { rules, run, script } = evident(sceneOf('dust'));
			const { layout } = rules.scouts!.world;
			const trails = createDustTrails(layout, { lowPower, rnd: seeded(1) });
			const out = playScene({ rules, run, script, ticks: 150 });
			out.forEach(({ run: now }, t) => {
				const { x, y, z, vx, vz } = now.drive!;
				const source = {
					id: 'c',
					at: { x, y, z },
					speed: Math.hypot(vx, vz),
					cyclone: true as const
				};
				trails.step(t / 60, 1 / 60, [source], { x, y: 3, z });
			});
			return { puffs: trails.system.liveCount, run: last(out) };
		});
		expect(pictures[0]!.puffs).toBeGreaterThan(pictures[1]!.puffs);
		expect(plain(pictures[1]!.run)).toEqual(plain(pictures[0]!.run));
		expect(plain(last(steps.slice(0, 150)))).toEqual(plain(pictures[0]!.run));
	});
});

describe('a bike left to roll (#4056)', () => {
	it('goes on raising it with nobody on it, and stopped leaves nothing to see', () => {
		const scene = evident(sceneOf('bail'));
		// Till it stands, and the dust has settled.
		const steps = playScene(scene, 1500);
		const rolling = steps.filter(({ run }) => run.cars?.some(runsLoose));
		expect(rolling.length).toBeGreaterThan(100);
		const { run } = rolling[60]!;
		expect(run.drive).toBeNull();
		const bike = run.cars!.find(runsLoose)!;
		expect(spots(run).some((p) => Math.abs(p.z - bike.z) < DUST.apart)).toBe(true);
		const end = last(steps);
		expect(end.cars!.some(runsLoose)).toBe(false);
		expect(spots(end)).toEqual([]);
	});
});

describe('the smoke of a blast (#4056)', () => {
	it('is seen by one that looks, and by one that comes after the bang, until it is gone', () => {
		const scene = evident(sceneOf('mine'));
		const steps = playScene(scene, 40);
		const [at] = spots(last(steps));
		expect(at).toMatchObject({ x: STREET.x, z: STREET.z });
		expect(steps.some(({ run }) => sensesOf(run).some((s) => s.age === 0))).toBe(true);
		const late = looking(scene.rules, { x: STREET.x + 25, z: 0 }, STREET, 9);
		const [smoke, ...more] = sensesOf(seenBy(scene, last(steps), [late]), 9);
		expect(more).toEqual([]);
		expect(smoke).toMatchObject({ by: ['sight'], where: { kind: 'patch', x: -120, z: 0 } });
		expect(smoke!.age).toBeGreaterThan(20);
		expect(sensesOf(seenBy(scene, last(steps), [late], 200), 9)).toEqual([]);
	});

	it('is nothing to one with a house between', () => {
		const scene = evident(sceneOf('mine'));
		const { run } = playScene(scene, 40).at(-1)!;
		const { sight, layout } = scene.rules.scouts!.world;
		const at = spots(run)[0]!;
		const eye = (s: Scout) => ({ ...s.position, y: s.position.y + 2 });
		const hidden = layout.buildings
			.map(({ lot }) => ({ x: (lot.x0 + lot.x1) / 2, z: lot.z0 > 0 ? lot.z1 + 6 : lot.z0 - 6 }))
			.filter((p) => Math.hypot(p.x - at.x, p.z - at.z) < 50)
			.map((p) => looking(scene.rules, p, at, 9))
			.find((s) => !clearLine(sight, eye(s), at));
		expect(hidden, 'somewhere behind a house').toBeDefined();
		expect(sensesOf(seenBy(scene, run, [hidden!]), 9)).toEqual([]);
	});
});

describe('one of theirs shot down (#4056)', () => {
	it('is seen by the other that looks at it, once', () => {
		const steps = playScene(evident(sceneOf('loss')));
		expect(kinds(steps).filter((k) => k === 'fell')).toHaveLength(1);
		expect(steps.some(({ run }) => sensesOf(run).some((s) => s.age === 0))).toBe(true);
		expect(steps.every(({ run }) => !run.scouts!.find((s) => s.id === 2)!.senses)).toBe(true);
	});

	it('is nothing to one behind a wall, or with its back to it', () => {
		const scene = evident(sceneOf('loss'));
		const [watcher, other] = scene.run.scouts!;
		const { sight, layout } = scene.rules.scouts!.world;
		const back = looking(scene.rules, watcher!.position, { x: STREET.x - 90, z: 0 });
		const walls = layout.buildings
			.map(({ lot }) => ({ x: (lot.x0 + lot.x1) / 2, z: lot.z0 > 0 ? lot.z1 + 6 : lot.z0 - 6 }))
			.filter((p) => Math.hypot(p.x - STREET.x, p.z) < LIFE.loss.sight.reach)
			.map((p) => looking(scene.rules, p, STREET))
			.filter((s) => !clearLine(sight, { ...s.position, y: 2 }, { ...STREET, y: 2 }));
		expect(walls.length).toBeGreaterThan(0);
		for (const blind of [back, walls[0]!]) {
			const run = { ...scene.run, scouts: [blind, other!] };
			// Up to the tick it falls and one more: it may turn round later.
			const steps = playScene({ ...scene, run }, 12);
			expect(kinds(steps)).toContain('fell');
			for (const { run: now } of steps) expect(sensesOf(now)).toEqual([]);
		}
	});
});

describe('the birds (#4056)', () => {
	it('go up from a shot as one thing seen, that says nothing of the shot', () => {
		const steps = playScene(evident(sceneOf('flock')));
		expect(kinds(steps).filter((k) => k === 'flock').length).toBeGreaterThan(0);
		const keys = steps.flatMap(({ run }) => run.colony!.sealed.map((o) => o.key));
		const flocks = keys.filter((k) => k.startsWith('flock'));
		expect(new Set(flocks).size, 'one a flock').toBe(flocks.length);
		const first = steps.find(({ run }) => run.colony!.sealed.some((o) => o.key === 'flock:0'))!;
		const up = first.run.colony!.sealed.find((o) => o.key === 'flock:0')!;
		expect(Object.keys(up.cue.channels)).toEqual(['sight']);
		const seen = sensesOf(first.run).filter((s) => s.by.includes('sight'));
		expect(seen).toHaveLength(1);
	});

	it('sent up by nothing but Invid are no news, however long they are driven from roof to roof', () => {
		const scene = evident(sceneOf('mine'));
		const perches = scene.rules.birds!.at;
		let run: Run = { ...scene.run, mines: { ...scene.run.mines!, set: [] } };
		let ups = 0;
		// The worst there could be: somebody always under the flock that sits, for three minutes.
		for (let t = 0; t < 180 * 60; t += 30) {
			const sits = perches[run.birds![(t / 30) % run.birds!.length]!.at]!;
			const s = looking(scene.rules, { x: 0, z: 0 }, STREET);
			const position = { x: sits.x, y: 0, z: sits.z };
			const under = { ...s, position, before: { ...s.before, position } };
			const [step] = playScene({ ...scene, run: { ...run, scouts: [under] } }, 1);
			ups += step!.birds?.startled.length ?? 0;
			expect(step!.run.colony!.sealed).toEqual([]);
			// Half a second on, with nothing told in it.
			run = { ...step!.run, clock: step!.run.clock + 29 * (1000 / 60) };
		}
		expect(ups).toBeGreaterThan(10);
	});
});

describe('after one thing has happened (#4056)', () => {
	it('it is over: nothing the Invid do about it is told as another', () => {
		const scene = sceneOf('mine');
		const others = [40, 55, 70].map((x, k) =>
			looking(scene.rules, { x: STREET.x + x, z: 0 }, STREET, k + 2)
		);
		const crowd = { ...scene.run, scouts: [...scene.run.scouts!, ...others] };
		const steps = playScene(evident({ ...scene, run: mineAt(crowd, STREET, 5) }), 60 * 60);
		const onsets = steps.flatMap(({ run }) => run.colony!.sealed.map((o) => o.onset));
		expect(onsets.length).toBeGreaterThan(0);
		expect(Math.max(...onsets), 'all of it with the blast').toBeLessThan(30);
		expect(last(steps).colony!.patches).toEqual([]);
		// They did go about, all that while.
		const moved = last(steps).scouts!.map((s) => s.walked);
		expect(Math.max(...moved)).toBeGreaterThan(20);
		for (const { run } of steps) expect(run.colony!.patches.length).toBeLessThan(LIMITS.patches);
	});
});
