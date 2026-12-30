// Whole nights with no browser and no clock: builds are numbers, a load is
// what its build says it costs.
import { describe, expect, it } from 'vitest';

import type { Look } from './guard.ts';
import { nightWords, openSearch, type Load, type Merge, type Night } from './judge.ts';
import { runNight, WAIT_MS, type NightDeps } from './night.ts';
import type { Scene } from './scenes.ts';

const FREE: Look = { idleMs: 1e9, screen: 5, gpu: 0, builders: [] };
const MINUTE = 60_000;

/** A PC and a history of main: `main[i]` is merge `m<i>`, with what it adds to every frame. */
interface World {
	main: { slow?: Partial<Record<string, number>>; play?: string; broken?: true }[];
	/** Added to every build's frames: the PC itself. */
	pc: number;
	look: (minutes: number) => Look;
	renderer: string;
	machine: { card: string; driver: string; browser: string; windows: string };
	/** Called before each load, with its number tonight. */
	onLoad?: (n: number, stop: (why: string) => void) => void;
	/** Added to one load by its number tonight. */
	chance?: (n: number) => number;
	/** Added to every load of a scene. */
	sceneChance?: (scene: string) => number;
	loadMinutes: number;
	/** How busy the PC is during a load, by its number tonight. */
	busy: (n: number) => number;
}

function pc(world: Partial<World> = {}) {
	const w: World = {
		main: [{}],
		pc: 0,
		look: () => FREE,
		renderer: 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 SUPER)',
		machine: { card: 'RTX', driver: '1', browser: '150', windows: '10' },
		loadMinutes: 0.1,
		busy: () => 0.1,
		...world
	};
	let nights: Night[] = [];
	let old: { sha: string; dir: string } | null = null;
	const killed: string[] = [];
	const tried: string[] = [];
	const cost = (dir: string, scene: Scene) =>
		w.main
			.slice(0, Number(dir.slice(1)) + 1)
			.reduce((ms, m) => ms + (m.slow?.[scene.name] ?? 0), 5 + w.pc);

	const run = async (date: string): Promise<Night> => {
		let minutes = 0;
		let loads = 0;
		let stop: (why: string) => void = () => {};
		const deps: NightDeps = {
			now: () => new Date(Date.UTC(2027, 0, 1) + minutes * MINUTE),
			today: () => date,
			sleep: async (ms) => void (minutes += ms / MINUTE),
			log: () => {},
			nights: async () => nights,
			save: async (more) => {
				const by = new Map(nights.map((n) => [n.date, n]));
				// Through JSON, as the file is.
				for (const n of more) by.set(n.date, JSON.parse(JSON.stringify(n)) as Night);
				nights = [...by.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
			},
			look: () => w.look(minutes),
			watch: (s) => {
				stop = s;
				return () => {};
			},
			kill: () => void killed.push(date),
			machine: async () => w.machine,
			head: async () => `m${w.main.length - 1}`,
			build: async (sha) => {
				tried.push(sha);
				return w.main[Number(sha.slice(1))]!.broken ? { failed: 'src/x.ts: error' } : { dir: sha };
			},
			old: () => old,
			keepOld: (sha, dir) => (old = { sha, dir }),
			merges: (good, bad): Merge[] => {
				const from = Number(good.slice(1)) + 1;
				return w.main.slice(from, Number(bad.slice(1)) + 1).map((_, i) => ({
					sha: `m${from + i}`,
					parent: `m${from + i - 1}`,
					title: `Merge #${from + i}`
				}));
			},
			load: async (dir, scene): Promise<Load> => {
				minutes += w.loadMinutes;
				loads++;
				w.onLoad?.(loads, stop);
				const busy = w.busy(loads);
				const ms = cost(dir, scene) + (w.chance?.(loads) ?? 0) + (w.sceneChance?.(scene.name) ?? 0);
				if (!scene.parts) return { renderer: w.renderer, busy, frame: ms, also: {} };
				return {
					renderer: w.renderer,
					busy,
					frames: [ms, ms, ms],
					marks: [{ name: 'all', from: 0, to: 3 }],
					play:
						w.main
							.slice(0, Number(dir.slice(1)) + 1)
							.flatMap((m) => m.play ?? [])
							.at(-1) ?? 'same',
					also: {}
				};
			},
			quiet: async () => true
		};
		return runNight(deps);
	};
	return { w, run, killed, tried, nights: () => nights, old: () => old };
}

describe('a missed night', () => {
	it('is written down with its reason when the PC stays in use', async () => {
		const p = pc({ look: () => ({ ...FREE, idleMs: 1000 }) });
		await p.run('2027-01-01');
		expect(p.nights()).toEqual([
			{ v: 1, date: '2027-01-01', state: 'missed', reason: 'the PC was in use' }
		]);
		expect(p.tried).toEqual([]);
	});

	it('waits up to an hour for a builder, and never starts beside one', async () => {
		const busy = { ...FREE, builders: ['3900'] };
		const late = pc({ look: (m) => (m < 45 ? busy : FREE) });
		expect((await late.run('2027-01-01')).state).toBe('ran');
		const never = pc({ look: (m) => (m <= WAIT_MS / MINUTE ? busy : FREE) });
		expect(await never.run('2027-01-01')).toMatchObject({
			state: 'missed',
			reason: 'builders were busy on #3900'
		});
		expect(never.tried).toEqual([]);
	});

	it('stops at once when David comes back, keeps no number and leaves nothing running', async () => {
		let loads = 0;
		const p = pc({
			onLoad: (n, stop) => {
				loads = n;
				if (n === 7) stop('David came back');
			}
		});
		const night = await p.run('2027-01-01');
		expect(night).toMatchObject({ state: 'missed' });
		expect(night.reason).toMatch(/^David came back at \d\d:\d\d$/);
		expect(night.scenes).toBeUndefined();
		expect(p.killed).toEqual(['2027-01-01']);
		expect(loads).toBe(7);
	});

	it('says when main did not build', async () => {
		const p = pc({ main: [{ broken: true }] });
		expect(await p.run('2027-01-01')).toMatchObject({
			state: 'missed',
			reason: 'main did not build (src/x.ts: error)'
		});
	});

	it('is one the graphics card sat out', async () => {
		const p = pc({ renderer: 'ANGLE (Google, SwiftShader Device)' });
		expect((await p.run('2027-01-01')).reason).toMatch(/graphics card was not used/);
	});

	it('is one that took too long', async () => {
		const p = pc({ loadMinutes: 1 });
		expect((await p.run('2027-01-01')).reason).toBe('the set took too long');
	});

	it('is filled in by the next run when the PC was off', async () => {
		const p = pc();
		await p.run('2027-01-01');
		await p.run('2027-01-04');
		expect(p.nights().map((n) => [n.date, n.state])).toEqual([
			['2027-01-01', 'ran'],
			['2027-01-02', 'missed'],
			['2027-01-03', 'missed'],
			['2027-01-04', 'ran']
		]);
	});
});

describe('a night that ran', () => {
	it('keeps the first build as the old one, and finds nothing slower on the same commit', async () => {
		const p = pc();
		const first = await p.run('2027-01-01');
		expect(first.scenes!['street']!.verdict).toBe('first');
		p.w.main.push({});
		const second = await p.run('2027-01-02');
		expect(p.old()!.sha).toBe('m0');
		expect(new Set(Object.values(second.scenes!).map((s) => s.verdict))).toEqual(new Set(['ok']));
		expect(nightWords(second)).toContain('nothing slower');
	});

	it('takes a load again when something else ran beside it, and keeps the quietest at worst', async () => {
		const p = pc();
		await p.run('2027-01-01');
		// Every third load runs beside a build of main, and reads far too slow.
		p.w.busy = (n) => (n % 3 ? 0.1 : 0.3);
		p.w.chance = (n) => (n % 3 ? 0 : 9);
		const night = await p.run('2027-01-02');
		expect(new Set(Object.values(night.scenes!).map((s) => s.verdict))).toEqual(new Set(['ok']));
		p.w.busy = () => 0.3;
		p.w.chance = () => 0;
		expect((await p.run('2027-01-03')).state).toBe('ran');
	});

	it('calls a slowness that does not repeat noise', async () => {
		const p = pc();
		await p.run('2027-01-01');
		// Every load of the set, 14 builds and scenes three times over, and none of the second go.
		p.w.chance = (n) => (n <= 42 ? 3 : 0);
		const night = await p.run('2027-01-02');
		expect(night.scenes!['canyon']!.verdict).toBe('noise');
		expect(night.searches).toBeUndefined();
	});

	it('names the change that slowed it, and what else that change slowed', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push(...Array.from({ length: 40 }, () => ({})));
		p.w.main[23] = { slow: { street: 2, fall: 1.5 } };
		const night = await p.run('2027-01-02');
		expect(night.pc).toBeUndefined();
		// The old build beside it is not slower.
		expect(night.oldScenes!['street']!.verdict).toBe('ok');
		expect(night.searches).toHaveLength(1);
		expect(night.searches![0]).toMatchObject({ state: 'found', left: [{ sha: 'm23' }] });
		expect([...night.searches![0]!.slowed!].sort()).toEqual(['fall', 'street']);
		expect(nightWords(night)).toContain('Merge #23');
		// The next night knows how slow it is now, and stays quiet.
		expect((await p.run('2027-01-03')).scenes!['street']!.verdict).toBe('ok');
	});

	it('finds a second change once the first is found', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push(...Array.from({ length: 6 }, () => ({})));
		p.w.main[2] = { slow: { street: 3 } };
		p.w.main[5] = { slow: { towers: 1 } };
		const night = await p.run('2027-01-02');
		expect(night.searches!.map((s) => [s.state, s.left[0]!.sha, s.slowed])).toEqual([
			['found', 'm2', ['street']],
			['found', 'm5', ['towers']]
		]);
	});

	it('goes on with the hunt the next night when it runs out of time', async () => {
		const p = pc({ loadMinutes: 0.1 });
		await p.run('2027-01-01');
		p.w.main.push(...Array.from({ length: 40 }, () => ({})));
		p.w.main[9] = { slow: { street: 2 } };
		// Loads of the hunt are slow to come: only a few fit before it must end.
		p.w.onLoad = (n) => (p.w.loadMinutes = n > 50 ? 3 : 0.1);
		const night = await p.run('2027-01-02');
		expect(openSearch(p.nights())).not.toBeNull();
		expect(night.searches![0]!.left.length).toBeLessThan(40);
		delete p.w.onLoad;
		p.w.loadMinutes = 0.1;
		const next = await p.run('2027-01-03');
		expect(next.scenes!['street']!.verdict).toBe('slower');
		expect(next.searches![0]).toMatchObject({ state: 'found', left: [{ sha: 'm9' }] });
	});

	it('keeps the night when David comes back during the hunt', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push(...Array.from({ length: 20 }, () => ({})), { slow: { street: 2 } });
		p.w.onLoad = (n, stop) => void (n === 60 && stop('David came back'));
		const night = await p.run('2027-01-02');
		expect(night.state).toBe('ran');
		expect(p.nights().at(-1)!.scenes!['street']!.verdict).toBe('slower');
		expect(openSearch(p.nights())).not.toBeNull();
	});

	it('blames no change when the last good build turns out as slow that night', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push({}, {});
		// Slow all night in a scene the old build does not have.
		p.w.sceneChance = (scene) => (scene === 'canyon' ? 2 : 0);
		const night = await p.run('2027-01-02');
		expect(night.searches).toMatchObject([{ state: 'no change', scenes: ['canyon'] }]);
		expect(nightWords(night)).toContain('no change did it');
	});

	it('keeps the night when the hunt itself breaks', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push({}, { slow: { street: 2 } });
		p.w.onLoad = (n) => {
			if (n === 60) p.w.main.length = 0;
		};
		expect((await p.run('2027-01-02')).state).toBe('ran');
		expect(p.nights().at(-1)).toMatchObject({ state: 'ran', commit: 'm2' });
	});

	it('blames the PC, not the game, when the old build is slower too', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push({}, {});
		p.w.pc = 2;
		const night = await p.run('2027-01-02');
		expect(night.pc).toBe(true);
		expect(night.scenes!['canyon']!.verdict).toBe('pc');
		expect(night.searches).toBeUndefined();
		expect(nightWords(night)).toContain('the PC changed, not the game');
	});

	it('says not comparable when a rule change made the fight go differently, and judges the still views', async () => {
		const p = pc();
		await p.run('2027-01-01');
		p.w.main.push({ play: 'other', slow: { scouts: 4 } });
		const night = await p.run('2027-01-02');
		expect(night.scenes!['scouts']!.verdict).toBe('not comparable');
		expect(night.scenes!['street']!.verdict).toBe('ok');
		expect(night.searches).toBeUndefined();
		// The new baseline: slower than it is a slowdown again.
		p.w.main.push({ slow: { scouts: 4 } });
		const next = await p.run('2027-01-03');
		expect(next.scenes!['scouts']!.verdict).toBe('slower');
		expect(next.searches![0]).toMatchObject({ state: 'found', left: [{ sha: 'm2' }] });
	});

	it('times the rest when one scene will not run', async () => {
		const p = pc();
		p.w.onLoad = (n) => {
			// The second scene's first load and its second try.
			if (n === 3 || n === 4) throw new Error('the props never loaded');
		};
		const night = await p.run('2027-01-01');
		expect(night.state).toBe('ran');
		expect(night.scenes!['canyon']).toMatchObject({
			verdict: 'failed',
			why: 'the props never loaded'
		});
		expect(night.scenes!['towers']!.verdict).toBe('first');
	});
});
