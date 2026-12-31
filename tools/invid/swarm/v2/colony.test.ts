// The colony with nobody in it (#4053): short runs here, the five minutes in ./colony.sweep.test.ts.
import { describe, expect, it } from 'vitest';
import { STEP_MS } from '../../../../src/core/loop';
import { createWorld, seatOf, SOLO } from '../../../../src/core/players/world';
import { stepRun, type Run, type RunRules } from '../../../../src/core/run';
import type { SwarmCase } from '../cases';
import { runCase } from '../runner';
import { caseNamed, planOf, playColony, settleBy, townOf } from './colony';
import { disturb, LEAST, SCRIPTS, type Kind } from './disturb';
import { begin, HANDS, PLACEHOLDERS, scriptAt, stepColony } from './colony.scene';
import { movedIn, printOf } from './towns';
import pinned from './towns.json';
import { leaksOf, unobserved, withoutPilot, worldOf } from './unobserved';
import { colonyPage, eyeOn, lookOf } from './watch';
import { offBy, opened, shownOf } from './watch.page';

const c = caseNamed('development-01/quiet/n5');
const short = { ...c, ticks: 300 };

/** `run` stepped `n` times as `c`, and whatever leaked. */
function on(run: Run, alone: ReturnType<typeof begin>['alone'], n: number) {
	const leaks: string[] = [];
	const heard = new Set<number>();
	let blew = 0;
	for (let k = 0; k < n; k++) {
		const out = stepColony(c, run, alone, 0);
		run = out.step.run;
		leaks.push(...out.leaks);
		blew += out.step.mines?.blew?.length ?? 0;
		for (const s of run.scouts!) if (s.alert.state === 'heard') heard.add(s.id);
	}
	return { run, leaks, heard: heard.size, blew };
}

describe('with nobody there', () => {
	it('is the same colony wherever the placeholder is, and shows no sign of it', () => {
		const [a, b] = PLACEHOLDERS.map((placeholder) => playColony({ ...short, placeholder }));
		expect(a!.faults).toEqual([]);
		expect(b).toEqual(a);
		expect(a!.scouts.every((s) => s.metres > 10)).toBe(true);
	});

	it('is, step for step, the game with its player where no Invid can tell of them', () => {
		const { run: first, alone } = begin(c, townOf(c));
		const invid = first.scouts!.map(({ position: { x, z }, heading }) => ({
			...{ role: 'scout' as const, x, z, heading }
		}));
		const game: SwarmCase = {
			...{ id: 'far', scenario: 'far', town: c.town, words: '', rng: c.rng, mind: 'B' },
			...{ death: false, scouts: 5, soldiers: 0, horizon: 300, invid, script: [] },
			player: { x: 0, z: 560, yaw: 0 }
		};
		let run = first;
		let spotted = 0;
		runCase(game, (t) => {
			run = stepColony(c, run, alone, t.tick - 1).step.run;
			spotted += t.invid.filter((f) => f.sees).length;
			const ours = run.scouts!.map((s) => [s.position.x, s.position.z, s.heading]);
			expect(ours).toEqual(t.invid.map((f) => [f.x, f.z, f.heading]));
		});
		expect(spotted).toBe(0);
	});

	it('still has the dust between any two others', () => {
		const rules = townOf(c);
		const at = PLACEHOLDERS[0];
		const { rules: alone, refused } = unobserved(rules, at);
		const pairs = [0, 300, 600, 900, 1200].map(
			(x) =>
				[
					{ x: 5, z: 5 },
					{ x, z: 40 }
				] as const
		);
		for (const [a, b] of pairs)
			expect(alone.storm!.stormHides(a, b)).toBe(rules.storm!.stormHides(a, b));
		expect(new Set(pairs.map(([a, b]) => rules.storm!.stormHides(a, b))).size).toBe(2);
		expect(refused()).toBe(0);
		expect(alone.storm!.stormHides({ x: 5, z: 5 }, at)).toBe(true);
		expect([refused(), refused()]).toEqual([1, 0]);
	});
});

describe('a player who is there after all', () => {
	const at = PLACEHOLDERS[0];
	const { run, alone } = begin(c, townOf(c));

	it('is seen by a Scout, and told of, unless the rules leave them out', () => {
		// The placeholder right in front of the first of them, in the open.
		const { position: p, heading } = run.scouts![0]!;
		const placeholder = { x: p.x + 10 * Math.sin(heading), y: 0, z: p.z + 10 * Math.cos(heading) };
		const near = begin({ ...c, placeholder }, townOf(c));
		const { storm } = townOf(c);
		const after = (rules: RunRules) => {
			const leaks: string[] = [];
			let now = near.run;
			for (let t = 0; t < 60; t++) {
				const step = stepRun(now, HANDS, rules);
				leaks.push(...leaksOf(now, step, placeholder, near.alone.refused()));
				now = step.run;
			}
			return leaks;
		};
		expect(after(near.alone.rules)).toEqual([]);
		const leaks = after({ ...near.alone.rules, storm: storm! });
		expect(leaks).toContain('5 Invid, and the quarry kept from 0');
		expect(leaks).toContain('1 has a quarry');
	});

	it('is told of in the run, on the move, and in what an Invid does', () => {
		const step = stepRun(run, HANDS, alone.rules);
		const leaks = (more: Partial<Run>) =>
			leaksOf(run, { ...step, run: { ...step.run, ...more } }, at, 5);
		expect(leaks({})).toEqual([]);
		const [first, ...rest] = step.run.scouts!;
		const alert = { ...first!.alert, state: 'spotted', sees: true } as const;
		expect(leaks({ scouts: [{ ...first!, alert }, ...rest] })).toEqual(['1 has a quarry']);
		const craft = { ...step.run.craft, position: { x: 1, y: 0, z: 0 } };
		expect(leaks({ craft })).toEqual(['the placeholder moved']);
		expect(leaksOf(run, { ...step, noticed: 0.5 }, at, 5)).toEqual(['a player was noticed']);
	});

	it('is out of the run, and only where they were not is left of them', () => {
		expect([run.foot, run.drive, run.waves]).toEqual([null, undefined, null]);
		const elsewhere = withoutPilot(run, PLACEHOLDERS[1]);
		expect(worldOf(elsewhere)).toEqual(worldOf(run));
	});
});

describe('a disturbance', () => {
	const { run, alone } = begin(c, townOf(c));
	const after = (kind: Kind, ticks: number) => {
		const { run: hit, did } = disturb(run, alone.rules, { kind, at: 0 });
		return { did, ...on(hit, alone, ticks) };
	};

	it('of a cell draws those in reach of it, to it and to nobody', () => {
		const { did, leaks, heard } = after('cell', 90);
		expect(did).toMatchObject({ kind: 'cell', fallback: false });
		expect(did.near).toBeGreaterThanOrEqual(LEAST);
		expect(leaks).toEqual([]);
		expect(heard).toBeGreaterThan(0);
	});

	it('of a torn plant draws them all', () => {
		const { leaks, heard } = after('flower', 30);
		expect(leaks).toEqual([]);
		expect(heard).toBe(5);
	});

	it('of a blast is one blast, which hurts nobody and is news to none of them yet', () => {
		const { run: now, leaks, heard, blew } = after('blast', 60);
		expect([blew, heard, leaks]).toEqual([1, 0, []]);
		expect(now.scouts!.every((s) => s.health.left === s.health.max)).toBe(true);
	});

	it('comes when the script says, once', () => {
		const mixed = { ...c, script: 'mixed' as const };
		const ticks = SCRIPTS.mixed.map((d) => Math.round((d.at * 1000) / STEP_MS));
		const did = (t: number) => scriptAt(mixed, run, alone.rules, t).did?.kind ?? null;
		expect(ticks.map(did)).toEqual(['blast', 'cell', 'flower']);
		expect(ticks.map((t) => did(t + 1))).toEqual([null, null, null]);
		expect(scriptAt(c, run, alone.rules, ticks[0]!).run).toBe(run);
	});

	it('has longer to settle the further off they were', () => {
		const lastsMs = 10_000;
		expect(settleBy({ far: 600, lastsMs })).toBeGreaterThan(settleBy({ far: 60, lastsMs }));
	});
});

describe('the page', () => {
	it('starts and steps the very colony that is measured', async () => {
		const page = globalThis as { document?: unknown };
		page.document = { body: { dataset: {} } };
		try {
			const { stepWorld } = await import('./watch.page');
			let world = createWorld(opened(c, 20, townOf(c)));
			const { run: first, alone } = begin(c, townOf(c));
			let run = first;
			for (let t = 0; t < 60; t++) {
				run = stepColony(c, run, alone, t).step.run;
				if (t >= 20) world = stepWorld(world).world;
			}
			expect(seatOf(world, SOLO).scouts).toEqual(run.scouts);
			const shown = shownOf(run, 60);
			expect(offBy(shown, shownOf(seatOf(world, SOLO), 60))).toBe(0);
			expect(offBy(shown, { ...shown, tick: 61 })).toBe(Infinity);
		} finally {
			delete page.document;
		}
	});

	it('is swapped in for the local server alone, and the build fails if it was not', () => {
		const p = colonyPage() as unknown as {
			resolveId(source: string, importer?: string): string | null;
			buildEnd(): void;
		};
		expect(p.resolveId('./start', '/r/src/main.ts')).toBeNull();
		expect(p.resolveId('./view', '/r/src/core/net/server.ts')).toBeNull();
		expect(p.resolveId('./start', '/r/src/core/net/server.ts')).toMatch(/watch\.page\.ts$/);
		expect(() => p.buildEnd()).toThrow('no longer starts');
		p.resolveId('../players/world', '/r/src/core/net/server.ts');
		expect(() => p.buildEnd()).not.toThrow();
	});

	it('takes only what it knows', () => {
		expect(lookOf(['--case', 'development-02/flower/n3', '--at', '95', '--on', '3'])).toMatchObject(
			{
				...{ at: 95, on: 3, built: false, camera: null }
			}
		);
		expect(() => lookOf(['--on', '6'])).toThrow('--on wants 1 to 5');
		expect(() => lookOf(['--upload'])).toThrow('What is --upload?');
		expect(eyeOn({ x: 1, z: -2 })).toBe('1.0:1.2:-2.0,16,35,-28');
	});
});

describe('the names', () => {
	it('are of development towns, scripts and sizes there are', () => {
		expect(planOf(['--towns', '2', '--sizes', '1,16', '--scripts', 'quiet']).cases).toHaveLength(4);
		for (const id of [
			'validation-01/quiet/n5',
			'development-01/loud/n5',
			'development-01/quiet/n4'
		])
			expect(() => caseNamed(id)).toThrow(`There is no colony ${id}`);
	});

	it('say when a town is no longer the one that was pinned', () => {
		expect(pinned.towns).toHaveLength(24);
		expect(new Set(pinned.towns.map((t) => t.layout)).size).toBe(24);
		const now = printOf('development-01', c.town);
		expect(movedIn(now, [now])).toEqual([]);
		expect(movedIn(now, [{ ...now, layout: 'other' }])).toEqual(['layout']);
		expect(movedIn(now, [])).toEqual(['nobody has pinned it']);
	});
});
