// One night on David's PC (#3865), start to finish: wait for the PC to be free,
// build main, time the set beside the old build, run anything slower again, and
// hunt for the change that did it. Everything it touches comes in through
// `NightDeps`, so the tests play whole nights with no browser and no clock.
import type { Look } from './guard.ts';
import { mayNotStart } from './guard.ts';
import {
	gaps,
	judge,
	missed,
	narrowed,
	nextToTry,
	nightWords,
	openSearch,
	recentNights,
	slowerThan,
	summarise,
	type Load,
	type Machine,
	type Measured,
	type Merge,
	type Night,
	type SceneNight,
	type Search
} from './judge.ts';
import { LOADS, SCENES, SET_VERSION, sceneNamed, type Scene } from './scenes.ts';

export type Built = { readonly dir: string } | { readonly failed: string };

export interface NightDeps {
	now(): Date;
	/** The PC's own date, `2026-12-31`. */
	today(): string;
	sleep(ms: number): Promise<void>;
	log(line: string): void;
	/** Every night so far, oldest first. */
	nights(): Promise<Night[]>;
	/** Writes nights down, replacing any of the same date. */
	save(nights: readonly Night[]): Promise<void>;
	look(): Look;
	/** Calls `stop` once if the PC is wanted back; returns how to stop watching. */
	watch(stop: (why: string) => void): () => void;
	/** Kills the browser and any build under way: called once, when the run is stopped. */
	kill(): void;
	machine(): Promise<Machine>;
	/** Main's newest commit, fetched now. */
	head(): Promise<string>;
	/** A build of `sha`, made or kept from before. */
	build(sha: string): Promise<Built>;
	/** The old build for this set of scenes, or null when there is none yet. */
	old(): { readonly sha: string; readonly dir: string } | null;
	/** Keeps a copy of `dir` as the old build. */
	keepOld(sha: string, dir: string): { readonly sha: string; readonly dir: string };
	/** The merges after `good` up to `bad` that touch what the game is built from, oldest first. */
	merges(good: string, bad: string): readonly Merge[];
	load(dir: string, scene: Scene): Promise<Load>;
	/** Waits for the rest of the PC to go quiet; false when it does not. */
	quiet(): Promise<boolean>;
}

/** How long it waits for the PC to come free. */
export const WAIT_MS = 60 * 60_000;
const LOOK_AGAIN_MS = 60_000;
/** The set, builds included, is over by then or the night is missed. */
export const SET_MS = 20 * 60_000;
/** The hunt for a cause ends this long after the start, and goes on the next night. */
export const HUNT_MS = 100 * 60_000;

/**
 * A load of any scene uses 10 to 12.5% of this PC's processor; beside a build
 * of main (`npm run latest`) or Tower's sweep it was 20%, and its times are off.
 */
export const STRAY = 0.16;
const TRIES = 4;

class Stopped extends Error {}
/** The night cannot be had, for a reason worth writing down. */
class NoNight extends Error {}

const SOFTWARE = /swiftshader|llvmpipe|basic render|no webgl/i;

export async function runNight(d: NightDeps): Promise<Night> {
	const nights = await d.nights();
	const date = d.today();
	const began = d.now().getTime();
	const since = () => d.now().getTime() - began;
	const past = nights.filter((n) => n.date < date);
	const holes = gaps(past, date);
	const history = [...past, ...holes];
	const finish = async (night: Night) => {
		await d.save([...holes, night]);
		d.log(nightWords(night));
		return night;
	};

	for (;;) {
		const why = blocked(d);
		if (!why) break;
		if (since() + LOOK_AGAIN_MS > WAIT_MS) return finish(missed(date, why));
		d.log(`waiting: ${why}`);
		await d.sleep(LOOK_AGAIN_MS);
	}

	const started = d.now();
	let stop: (why: string) => void = () => {};
	const stopped = new Promise<never>((_, reject) => {
		stop = (why) => {
			const at = d.now().toTimeString().slice(0, 5);
			reject(new Stopped(`${why} at ${at}`));
			d.kill();
		};
	});
	stopped.catch(() => {});
	/** Everything slow goes through here, so a stop ends it at once. */
	const go = <T>(work: Promise<T>): Promise<T> => Promise.race([work, stopped]);
	const unwatch = d.watch(stop);

	/** Why a scene could not be timed, by its name: one broken scene never costs the others. */
	const broken = new Map<string, string>();
	const time = async (dir: string, scene: Scene): Promise<Load | null> => {
		// A load beside other work is taken again; at worst the quietest is kept, never a night lost.
		let best: Load | null = null;
		for (let i = 0; i < TRIES && (!best || best.busy > STRAY); i++) {
			const load = await timeOnce(dir, scene);
			if (!load) return null;
			if (!best || load.busy < best.busy) best = load;
		}
		return best;
	};
	const timeOnce = async (dir: string, scene: Scene): Promise<Load | null> => {
		if (broken.has(scene.name)) return null;
		if (!(await go(d.quiet()))) throw new NoNight('something else kept the processor busy');
		let load: Load;
		try {
			// One more try: a page that failed to load once is not a broken scene.
			load = await go(d.load(dir, scene).catch(() => d.load(dir, scene)));
		} catch (e) {
			if (e instanceof Stopped) throw e;
			broken.set(scene.name, firstLine(e));
			return null;
		}
		if (SOFTWARE.test(load.renderer))
			throw new NoNight(`the graphics card was not used (${load.renderer})`);
		return load;
	};
	/**
	 * Each scene's loads from each build, the builds in turn and the scenes in
	 * rounds, so a busy minute falls on every build and on one load of a scene.
	 */
	const timeAll = async (
		jobs: readonly { readonly scene: Scene; readonly dirs: readonly string[] }[],
		overMs: number
	): Promise<(Measured | null)[][]> => {
		const loads = jobs.map((j) => j.dirs.map((): Load[] => []));
		for (let round = 0; round < LOADS; round++)
			for (const [i, { scene, dirs }] of jobs.entries())
				for (const [k, dir] of dirs.entries()) {
					if (since() > overMs) throw new NoNight('the set took too long');
					const load = await time(dir, scene);
					if (load) loads[i]![k]!.push(load);
				}
		return loads.map((of, i) =>
			of.map((all) => (broken.has(jobs[i]!.scene.name) ? null : summarise(all)))
		);
	};

	try {
		const machine = await go(d.machine());
		const commit = await go(d.head());
		const built = await go(d.build(commit));
		if ('failed' in built) throw new NoNight(`main did not build (${built.failed})`);
		const old = d.old() ?? d.keepOld(commit, built.dir);

		const setEnds = started.getTime() - began + SET_MS;
		const measured = await timeAll(
			SCENES.map((scene) => ({ scene, dirs: scene.old ? [built.dir, old.dir] : [built.dir] })),
			setEnds
		);
		const recent = (scene: string, where: 'scenes' | 'oldScenes') =>
			recentNights(history, scene, old.sha, where);
		if (broken.size === SCENES.length)
			throw new NoNight(`no scene could be timed (${[...broken.values()][0]})`);
		const failed = (scene: string): SceneNight => ({
			readings: {},
			also: {},
			verdict: 'failed',
			why: broken.get(scene) ?? 'unknown'
		});
		const judged = (m: Measured | null, scene: string, where: 'scenes' | 'oldScenes') =>
			m ? judge(m, recent(scene, where), scene, where) : failed(scene);
		const first = SCENES.map((scene, i) => ({
			scene,
			now: judged(measured[i]![0]!, scene.name, 'scenes'),
			old: scene.old ? judged(measured[i]![1]!, scene.name, 'oldScenes') : undefined
		}));

		// Slower once may be chance: again, the same way, and only what is slower both times counts.
		const again = first.filter((s) => s.now.verdict === 'slower' || s.old?.verdict === 'slower');
		if (again.length) {
			d.log(`again: ${again.map((s) => s.scene.name).join(', ')}`);
			const second = await timeAll(
				again.map(({ scene }) => ({ scene, dirs: scene.old ? [built.dir, old.dir] : [built.dir] })),
				setEnds + SET_MS
			);
			again.forEach((s, i) => {
				const twice = (
					was: SceneNight,
					now: Measured | null,
					where: 'scenes' | 'oldScenes'
				): SceneNight => {
					if (was.verdict !== 'slower') return was;
					const next = judged(now, s.scene.name, where);
					const both = (next.over ?? []).filter((o) =>
						was.over!.some((w) => w.reading === o.reading)
					);
					if (!now || next.verdict === 'not comparable') return next;
					// What is kept is the second time's: the one that settled it.
					return both.length
						? { ...now, verdict: 'slower', over: both }
						: { ...now, verdict: 'noise', over: was.over! };
				};
				s.now = twice(s.now, second[i]![0]!, 'scenes');
				if (s.old) s.old = twice(s.old, second[i]![1]!, 'oldScenes');
			});
		}

		const pc = first.some((s) => s.old?.verdict === 'slower');
		if (pc)
			for (const s of first) if (s.now.verdict === 'slower') s.now = { ...s.now, verdict: 'pc' };
		const slow = first.filter((s) => s.now.verdict === 'slower').map((s) => s.scene.name);

		let night: Night = {
			v: 1,
			date,
			state: 'ran',
			at: started.toISOString(),
			minutes: Math.round((d.now().getTime() - started.getTime()) / 60_000),
			commit,
			set: SET_VERSION,
			old: old.sha,
			machine,
			scenes: Object.fromEntries(first.map((s) => [s.scene.name, s.now])),
			oldScenes: Object.fromEntries(first.flatMap((s) => (s.old ? [[s.scene.name, s.old]] : []))),
			...(pc ? { pc } : {})
		};

		/** The hunt for what made `names` slower tonight, begun; null when there is no good night to start from. */
		const begin = (names: readonly string[]): Search | null => {
			const lead = first
				.filter((s) => names.includes(s.scene.name))
				.sort((a, b) => rise(b.now) - rise(a.now))[0];
			const good = lead && recent(lead.scene.name, 'scenes').at(-1)?.commit;
			if (!lead || !good) return null;
			// Only scenes last good on the same night can share a cause here.
			const scenes = names.filter((n) => recent(n, 'scenes').at(-1)?.commit === good);
			return {
				since: date,
				scene: lead.scene.name,
				reading: lead.now.over![0]!.reading,
				scenes,
				good,
				bad: commit,
				checked: false,
				left: d.merges(good, commit),
				skipped: [],
				state: 'open'
			};
		};

		const searches: Search[] = [];
		const carried = openSearch(history);
		if (carried) {
			const fine = !pc && carried.scenes.every((n) => night.scenes![n]?.verdict === 'ok');
			searches.push(fine ? { ...carried, state: 'gone' } : carried);
		}
		if (searches.at(-1)?.state !== 'open') {
			const s = begin(slow);
			if (s) searches.push(s);
		}
		if (searches.length) night = { ...night, searches };
		// Written down before the hunt: a hunt cut short loses none of the night.
		await finish(night);

		const keep = async (s: Search) => {
			searches[searches.length - 1] = s;
			night = { ...night, searches: [...searches] };
			await d.save([night]);
		};
		try {
			// A PC that is slow tonight would mislead the hunt.
			while (!pc && searches.at(-1)?.state === 'open' && since() < HUNT_MS) {
				const next = await step(searches.at(-1)!);
				await keep(next);
				if (next.state === 'open') continue;
				const done = searches.flatMap((s) => s.slowed ?? s.scenes);
				const more = begin(slow.filter((n) => !done.includes(n)));
				if (!more) break;
				searches.push(more);
			}
		} catch (e) {
			// Whatever it was, the night itself is good and stays written down.
			d.log(`the hunt goes on the next night: ${firstLine(e)}`);
		}
		d.log(nightWords(night));
		return night;
	} catch (e) {
		if (e instanceof Stopped || e instanceof NoNight) return finish(missed(date, e.message));
		return finish(missed(date, `the run broke: ${firstLine(e)}`));
	} finally {
		unwatch();
	}

	/** One build timed between the good and the slow one, and what that leaves. */
	async function step(s: Search): Promise<Search> {
		const scene = sceneNamed(s.scene);
		if (!scene) return { ...s, state: 'gave up' };
		const side = async (sha: string) => {
			const b = await go(d.build(sha));
			return 'failed' in b ? null : b.dir;
		};
		const good = await side(s.good);
		const bad = await side(s.bad);
		if (!good || !bad) return { ...s, state: 'gave up' };
		const at = (m: Measured) => m.readings[s.reading]?.ms ?? 0;
		if (!s.checked) {
			// The last good build, tonight: if it is as slow, no change did it.
			const [was, is] = (await timeAll([{ scene, dirs: [good, bad] }], HUNT_MS))[0]!;
			if (!was || !is || was.play !== is.play) return { ...s, state: 'gave up' };
			if (!s.left.length || !slowerThan(is, [was]).some((o) => o.reading === s.reading))
				return { ...s, state: 'no change' };
			return { ...s, checked: true };
		}
		const merge = nextToTry(s);
		if (!merge) {
			if (s.left.length > 1) return { ...s, state: 'gave up' };
			return found(s, scene);
		}
		const mid = await side(merge.sha);
		if (!mid) return narrowed(s, merge, 'skip');
		const [was, now, is] = (await timeAll([{ scene, dirs: [good, mid, bad] }], HUNT_MS))[0]!;
		// One build that will not run the scene says nothing of the others.
		broken.delete(scene.name);
		if (!was || !now || !is || now.play !== was.play) return narrowed(s, merge, 'skip');
		// The two ends must still stand apart, or this try says nothing: once more, then no further.
		if (!slowerThan(is, [was]).some((o) => o.reading === s.reading)) {
			d.log(`${s.scene}: the good and the slow build came out alike; ${merge.sha} not counted`);
			return narrowed(s, merge, 'skip');
		}
		return narrowed(s, merge, at(now) - at(was) > at(is) - at(now) ? 'slow' : 'fast');
	}

	/** One change left: which of the other slower scenes it slowed too. */
	async function found(s: Search, scene: Scene): Promise<Search> {
		const cause = s.left[0]!;
		const others = s.scenes.filter((n) => n !== s.scene).flatMap((n) => sceneNamed(n) ?? []);
		const before = await go(d.build(cause.parent));
		const after = await go(d.build(cause.sha));
		if ('failed' in before || 'failed' in after) return { ...s, state: 'found', slowed: [s.scene] };
		const pairs = await timeAll(
			[scene, ...others].map((of) => ({ scene: of, dirs: [before.dir, after.dir] })),
			HUNT_MS
		);
		const slowed = [scene, ...others]
			.filter((_, i) => {
				const [was, is] = pairs[i]!;
				return !!was && !!is && slowerThan(is, [was]).length > 0;
			})
			.map((of) => of.name);
		// The change against the commit before it, back to back: the proof, or none.
		return slowed.includes(s.scene) ? { ...s, state: 'found', slowed } : { ...s, state: 'gave up' };
	}
}

/** Not being able to look at the PC is a reason not to use it. */
function blocked(d: NightDeps): string | null {
	try {
		return mayNotStart(d.look());
	} catch (e) {
		return firstLine(e);
	}
}

const firstLine = (e: unknown) =>
	String((e as Error).message ?? e)
		.split('\n')[0]!
		.slice(0, 200);
const rise = (s: SceneNight) => (s.over?.length ? s.over[0]!.ms / s.over[0]!.was : 0);
