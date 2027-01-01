// The colony's replays in the pose viewer (#4065): five minutes with nobody there, and blind pairs from one start.
import { describe, expect, it, vi } from 'vitest';
import { expressionOf } from '../../core/earth/colony/expression';
import { BLIND, BLIND_SPECTATOR, playsOf, SIDES } from './blind';
import { COLONY_REPLAYS, colonyShow } from './colonyReplay';
import { tapesOf, type PoseTown } from './index';
import { poseEye } from './poseEye';
import { pickInvidPose } from './poseLink';
import type { PoseMoment, PoseTape } from './poseTape';
import { REPLAYS } from './replay';

const TOWN: PoseTown = {
	start: { x: -186, z: 0, heading: Math.PI / 2 },
	seed: 5,
	search: '?biome=earth&cityseed=5',
	lowPower: false
};
const tapeOf = (what: string, more = '', seed = 5) => {
	const town = { ...TOWN, seed, search: `?biome=earth&cityseed=${seed}${more}` };
	return tapesOf(pickInvidPose(`?invidpose=${what}`)!, town).tapes[0];
};
const moods = (now: PoseMoment | undefined) =>
	(now?.invid ?? []).map((s) =>
		now!.mind === undefined ? null : expressionOf(s, now!.mind)?.mood
	);
/** Every mood anybody shows in the first `ticks` of `tape`. */
function moodsOf(tape: PoseTape, ticks: number) {
	const all = new Set<string | null | undefined>();
	for (let t = 0; t <= ticks; t++) moods(tape.at(t)).forEach((m) => all.add(m));
	return all;
}
const bodies = (now: PoseMoment | undefined) =>
	now?.invid.map(({ id, position, heading }) => ({ id, position, heading }));

describe('its words', () => {
	it('are on the viewer’s list, and no other word is one', () => {
		expect(COLONY_REPLAYS).toHaveLength(2 + BLIND.length * SIDES.length);
		expect(REPLAYS).toEqual(expect.arrayContaining([...COLONY_REPLAYS]));
		for (const what of COLONY_REPLAYS) expect(colonyShow(what), what).not.toBeNull();
		expect(colonyShow('replay:observe:quiet:16:3')).not.toBeNull();
		for (const what of [
			...['replay:observe', 'replay:observe:toString', 'replay:observe:quiet:0'],
			...[
				'replay:observe:blind:5',
				'replay:observe:quiet:17',
				'replay:observe:quiet:5:6',
				'replay:blind:bogus:x'
			],
			...['replay:blind:blast', 'replay:blind:blast:z', 'replay:blind:blast:x:5', 'scout:notice']
		])
			expect(colonyShow(what), what).toBeNull();
	});

	it('hold the whole five minutes in one link', () => {
		const spec = pickInvidPose('?invidpose=replay:observe:seen:5&poseat=290000')!;
		expect(spec.at).toBe(290_000);
		expect(tapeOf('replay:observe:seen:5')?.ticks).toBe(18_000);
	});
});

describe('five minutes with nobody there', () => {
	it('is Directed, showing nothing, without the word, and the colony with it, from one start', () => {
		const [today, colony] = ['', '&colony=reference'].map((more) =>
			tapeOf('replay:observe:quiet:5:2', more)
		);
		expect(colony?.at(0).mind).toBeDefined();
		expect(today?.at(0).mind).toBeUndefined();
		expect(bodies(colony!.at(0))).toEqual(bodies(today!.at(0)));
		for (const tape of [today!, colony!]) {
			const now = tape.at(120);
			expect(now.invid).toHaveLength(5);
			// Nobody to be after, and no post to say where a thing is.
			expect(now.quarry ?? null).toBeNull();
			expect(now.invid.some((s) => s.alert.sees || s.told)).toBe(false);
			for (const s of now.invid) {
				expect(s).not.toHaveProperty('senses');
				expect(s).not.toHaveProperty('attention');
			}
			// The eye keeps to the one asked for, however far off the rest are.
			expect(now.follow).toBe(2);
			const eye = poseEye(now, 'close', 3, 0)!.eye;
			const { x, z } = now.invid.find((s) => s.id === 2)!.position;
			expect(Math.hypot(eye.x - x, eye.z - z)).toBeLessThan(25);
		}
	}, 60_000);
});

describe('a blind pair', () => {
	it('has one of each, not always the same way round, and does not say which', () => {
		const first = new Set<string>();
		for (let seed = 1; seed <= 12; seed++)
			for (const script of BLIND) {
				const pair = SIDES.map((side) => playsOf(seed, script, side));
				expect([...pair].sort(), `${seed} ${script}`).toEqual(['directed', 'reference']);
				first.add(pair[0]!);
			}
		expect(first.size).toBe(2);
		const said = vi.spyOn(console, 'log');
		for (const side of SIDES) {
			const label = tapeOf(`replay:blind:order:${side}`)?.label;
			expect(label).toMatch(/order/);
			expect(label).not.toMatch(/directed|reference|colony|today/i);
		}
		expect(said).not.toHaveBeenCalled();
		said.mockRestore();
	}, 60_000);

	it('begins as one, whatever the page’s own words are, and goes on as two', () => {
		const pair = SIDES.map((side) => tapeOf(`replay:blind:blast:${side}`, '&colony=reference'));
		const [x, y] = pair;
		expect(x?.ticks ?? 0).toBeGreaterThan(1200);
		const on = x!.at(0).follow;
		expect(bodies(x!.at(0))).toEqual(bodies(y!.at(0)));
		expect(x!.at(0).follow).toBe(y!.at(0).follow);
		const colony = playsOf(5, 'blast', 'x') === 'reference' ? x! : y!;
		const other = colony === x ? y! : x!;
		const [seen, none] = [colony, other].map((tape) => moodsOf(tape, 300));
		expect([...none!]).toEqual([null]);
		// The one it was in sight of is startled, and the eye is on that one.
		expect([...seen!]).toEqual(expect.arrayContaining(['startled', 'uncertain']));
		const k = colony.at(0).invid.findIndex((s) => s.id === on);
		const its = Array.from({ length: 300 }, (_, t) => moods(colony.at(t))[k]);
		expect(its.slice(0, 60)).not.toContain('startled');
		expect(its).toContain('startled');
		// Both are one start still when it goes off.
		expect(bodies(x!.at(60))).toEqual(bodies(y!.at(60)));
		// The page's words are not its own: asked without them it is the very same.
		const plain = tapeOf('replay:blind:blast:x')!;
		expect(plain.at(300)).toEqual(x!.at(300));
	}, 90_000);

	it('shows a fall to those that look that way, on the colony’s side alone', () => {
		const sides = SIDES.map((side) => {
			const tape = tapeOf(`replay:blind:fall:${side}`);
			expect(tape).toBeDefined();
			return { plays: playsOf(5, 'fall', side), moods: moodsOf(tape!, 200) };
		});
		for (const { plays, moods: all } of sides)
			if (plays === 'directed') expect([...all]).toEqual([null]);
			else expect([...all].some((m) => m === 'startled' || m === 'uncertain')).toBe(true);
	}, 90_000);

	it('has the Soldier send them, and fall: the Scouts called, sent and lost on both sides', () => {
		const phases = SIDES.map((side) => {
			const tape = tapeOf(`replay:blind:order:${side}`);
			expect(tape).toBeDefined();
			const all = new Set<string>();
			for (let t = 0; t <= tape!.ticks; t++)
				for (const s of tape!.at(t).invid) if (!s.kind && s.told) all.add(s.told.phase);
			return [...all].sort();
		});
		expect(phases).toEqual([
			['call', 'go', 'lost'],
			['call', 'go', 'lost']
		]);
	}, 90_000);

	it('includes five-minute blind spectator pairs (seen, mixed, quiet) with no arm leak (#4070)', () => {
		for (const script of BLIND_SPECTATOR) {
			const [x, y] = SIDES.map((side) =>
				tapeOf(`replay:blind:${script}:${side}`, '&colony=reference')
			);
			expect(x?.ticks, script).toBe(18_000);
			expect(y?.ticks, script).toBe(18_000);
			expect(x!.label).not.toMatch(/directed|reference|colony|today/i);
			expect(y!.label).not.toMatch(/directed|reference|colony|today/i);
			expect(bodies(x!.at(0))).toEqual(bodies(y!.at(0)));
			expect(x!.at(0).quarry ?? null).toBeNull();
			expect(y!.at(0).quarry ?? null).toBeNull();
			const pair = SIDES.map((side) => playsOf(5, script, side));
			expect([...pair].sort(), script).toEqual(['directed', 'reference']);
			const refTape = pair[0] === 'reference' ? x! : y!;
			const dirTape = pair[0] === 'reference' ? y! : x!;
			expect(refTape.at(0).mind).toBeDefined();
			expect(dirTape.at(0).mind).toBeUndefined();
		}
		// Quiet control: no unfounded moods on either side over the first two seconds.
		for (const side of SIDES) {
			const tape = tapeOf(`replay:blind:quiet:${side}`)!;
			const all = moodsOf(tape, 120);
			for (const m of all) expect([null, undefined, 'quiet']).toContain(m);
		}
	}, 90_000);
});

it('plays the older replays by the page’s colony word too (#4065)', () => {
	expect(tapeOf('replay:swarm:gap:3', '&colony=reference')?.at(5).mind).toBeDefined();
	expect(tapeOf('replay:swarm:gap:3')?.at(5).mind).toBeUndefined();
	expect(tapeOf('replay:swarm:gap:3', '&colony=reference&swarm=c')?.at(5).mind).toBeUndefined();
}, 60_000);
