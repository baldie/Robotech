// The ledger's tick (#4052): order, room, delays and episodes, with no town in it.
import { describe, expect, it } from 'vitest';
import { seeded } from '../../breach/random';
import { LIMITS, SOURCES, type ColonyRun, type Fact } from './evidence';
import { leftOf, NO_COLONY, sealTick } from './ledger';

const fact = (key: string, more: Partial<Fact> = {}): Fact => ({
	source: 'script',
	key,
	at: { x: 1, y: 0, z: 2 },
	channels: { sound: { strength: 0.5, reach: 40 } },
	...more
});
const loud = (strength: number) => ({ sound: { strength, reach: 40 } });
const smoke = { sight: { strength: 0.5, reach: 40 } };
const keys = (list: readonly { readonly key: string }[]) => list.map((o) => o.key);
/** One tick for each of `reports`, on from `run`. */
const ticks = (reports: readonly (readonly Fact[])[], run: ColonyRun = NO_COLONY) =>
	reports.reduce(sealTick, run);
const many = (n: number, more: (k: number) => Partial<Fact> = () => ({})) =>
	Array.from({ length: n }, (_, k) => fact(`k${String(k).padStart(3, '0')}`, more(k)));

describe('what a tick writes down (#4052)', () => {
	it('names each by tick, source slot and place, and keeps two shots of one tick apart', () => {
		const run = ticks([
			[],
			[
				fact('b'),
				fact('strike', { source: 'impact' }),
				fact('a'),
				fact('shot', { source: 'weapon' })
			]
		]);
		expect(run.sealed.map(({ id, key }) => [key, ...id])).toEqual([
			['shot', 2, SOURCES.indexOf('weapon'), 0],
			['strike', 2, SOURCES.indexOf('impact'), 0],
			['a', 2, SOURCES.indexOf('script'), 0],
			['b', 2, SOURCES.indexOf('script'), 1]
		]);
		expect(run.sealed.every((o) => o.onset === 2)).toBe(true);
		expect(ticks([[]], run).sealed).toEqual([]);
	});

	it('comes out the same whatever order it was reported in, one thing reported twice and all', () => {
		const facts = [
			...many(70, (k) => ({ channels: loud((k % 7) / 10 + 0.1), delay: k % 3 })),
			fact('pane:1', { source: 'impact', at: { x: 3, y: 1, z: 4 }, channels: smoke, life: 9 }),
			fact('pane:1', { source: 'blast', danger: true, channels: loud(0.9), by: 3 }),
			fact('pane:1', { source: 'impact', at: { x: 2, y: 1, z: 4 }, channels: loud(0.2) })
		];
		const there = ticks([facts, [], []]);
		expect(ticks([[...facts].reverse(), [], []])).toEqual(there);
		const [pane] = sealTick(NO_COLONY, [...facts].reverse()).sealed.filter(
			(o) => o.key === 'pane:1'
		);
		expect(pane).toMatchObject({ source: 'impact', danger: true });
		expect(pane!.cue).toEqual({
			at: { x: 2, y: 1, z: 4 },
			...{ radius: 0, life: 9, echo: [] },
			channels: { ...smoke, ...loud(0.9) }
		});
	});

	it('keeps what a sound or a pulse is of, whoever reported that (#4058)', () => {
		const gun = fact('gun', {
			source: 'weapon',
			channels: { sound: { strength: 0.5, reach: 40, of: 'shot' } }
		});
		for (const both of [
			[gun, fact('gun')],
			[fact('gun'), gun]
		])
			expect(sealTick(NO_COLONY, both).sealed[0]!.cue.channels.sound).toEqual({
				...{ strength: 0.5, reach: 40, of: 'shot' }
			});
		expect(sealTick(NO_COLONY, [fact('a'), fact('a')]).sealed[0]!.cue.channels.sound).toEqual({
			...{ strength: 0.5, reach: 40 }
		});
	});

	it('has no room for a 65th: what can hurt stays, then the stronger, then the newer, then the lower id', () => {
		const full = sealTick(NO_COLONY, many(LIMITS.pending + 1));
		expect(full.sealed).toHaveLength(LIMITS.pending);
		expect(keys(full.sealed)).not.toContain('k064');
		expect(full.dropped).toEqual({ script: 1 });

		const faint = fact('faint', { source: 'blast', danger: true, channels: loud(0.01) });
		const strong = fact('strong', { source: 'life', channels: loud(0.9) });
		const both = sealTick(full, [...many(LIMITS.pending), faint, strong]);
		expect(keys(both.sealed)).toEqual(expect.arrayContaining(['faint', 'strong']));
		expect(keys(both.sealed)).not.toContain('k063');
		expect(both.dropped).toEqual({ script: 3 });

		// Newer: those yet to happen before those of now.
		const late = sealTick(
			NO_COLONY,
			many(LIMITS.pending + 1, (k) => (k === 64 ? { delay: 5 } : {}))
		);
		expect(keys(late.waiting)).toEqual(['k064']);
		expect(keys(late.sealed)).not.toContain('k063');
	});

	it('keeps those that putting every one in its order by hand would, flood after flood (#4066)', () => {
		const rnd = seeded(4066);
		for (const n of [3, LIMITS.pending, LIMITS.pending + 1, 200]) {
			const facts = many(n, () => ({
				channels: rnd() < 0.5 ? loud(Math.ceil(rnd() * 4) / 4) : { ...smoke, ...loud(0.2) },
				...(rnd() < 0.2 ? { danger: true as const } : {})
			}));
			const strength = (f: Fact) =>
				Math.max(...Object.values(f.channels).map((p) => p.strength)) + (f.danger ? 9 : 0);
			// All of one tick, their ids go by their keys, which `many` counts up.
			const best = [...facts].sort((a, b) => strength(b) - strength(a) || (a.key < b.key ? -1 : 1));
			const run = sealTick(NO_COLONY, [...facts].reverse());
			expect(keys(run.sealed)).toEqual(keys(best.slice(0, LIMITS.pending)).sort());
			expect(run.dropped.script ?? 0).toBe(Math.max(0, n - LIMITS.pending));
		}
	});

	it('holds one yet to happen until it does, once, and goes on the same from JSON', () => {
		const first = sealTick(NO_COLONY, [fact('late', { delay: 3 }), fact('now')]);
		expect([keys(first.sealed), keys(first.waiting)]).toEqual([['now'], ['late']]);
		const second = sealTick(first, []);
		expect(second.sealed).toEqual([]);
		const copy = JSON.parse(JSON.stringify(second)) as ColonyRun;
		expect(copy).toEqual(second);
		const on = [ticks([[], []], second), ticks([[], []], copy)];
		expect(on[1]).toEqual(on[0]);
		expect(on[0]!.sealed).toMatchObject([{ key: 'late', id: [1, 6, 0], onset: 4 }]);
		expect(ticks([[]], on[0]).sealed).toEqual([]);
	});
});

describe('what stays to be seen (#4052)', () => {
	const dust = (key = 'dust', more: Partial<Fact> = {}) =>
		fact(key, { source: 'trail', channels: smoke, life: 4, ...more });

	it('fades where it was, and is one episode for as long as it is renewed', () => {
		let run = sealTick(NO_COLONY, [dust()]);
		expect(keys(run.sealed)).toEqual(['dust']);
		const left = [];
		for (let t = 0; t < 5; t++) {
			run = sealTick(run, []);
			left.push(run.patches.map((p) => Number(leftOf(p, run.tick).toFixed(2))));
		}
		expect(left).toEqual([[0.8], [0.6], [0.4], [0.2], []]);

		run = ticks([[dust()], [], [dust('dust', { at: { x: 50, y: 0, z: 50 } })]]);
		expect(run.sealed).toEqual([]);
		expect(run.patches).toMatchObject([
			{ id: [1, 4, 0], onset: 1, renewed: 3, cue: { at: { x: 1 } } }
		]);
		// Gone, and back: another.
		expect(ticks([[], [], [], [], [], [dust()]], run).sealed).toMatchObject([{ onset: 9 }]);
	});

	it('has room for 16, and one put out by a stronger does not come back as new each tick', () => {
		const all = Array.from({ length: LIMITS.patches }, (_, k) => dust(`d${k}`));
		const big = dust('big', { source: 'blast', channels: { sight: { strength: 0.9, reach: 90 } } });
		let run = ticks([all, [big, ...all]]);
		expect(run.patches).toHaveLength(LIMITS.patches);
		expect(keys(run.sealed)).toEqual(['big']);
		for (let t = 0; t < 5; t++) {
			run = sealTick(run, [big, ...all]);
			expect(run.sealed).toEqual([]);
		}
		expect(run.dropped).toEqual({ trail: 6 });
		// One that went off is told of, though there is no room for its smoke.
		const faint = dust('bang', { channels: { sight: { strength: 0.1, reach: 9 }, ...loud(0.2) } });
		run = sealTick(run, [faint, ...all, big]);
		expect(keys(run.sealed)).toEqual(['bang']);
		expect(keys(run.patches)).not.toContain('bang');
	});
});
