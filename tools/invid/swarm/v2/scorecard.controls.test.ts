import { describe, expect, it } from 'vitest';
import {
	BROKEN,
	playArm,
	played,
	stage,
	stagingsOf,
	TEMPERS,
	TOWNS_PLAYED,
	type Temper
} from './scorecard.checks';
import { cardOf, headroomFaults, type Card } from './scorecard.judge';
import { AXES, casesOf, NUMBERS, type Case } from './scorecard.plan';
import { reduce, type Encounter, type Event } from './scorecard.reduce';
import { stagingFaults, type Staging } from './scorecard.staging';

const TOWNS = TOWNS_PLAYED.slice(0, 2);
const cases = casesOf('development', TOWNS);
const stagings = stagingsOf(cases);
const cards = new Map<Temper, Card>();
const cardFor = (temper: Temper): Card => {
	const card =
		cards.get(temper) ??
		cardOf('candidate', cases, stagings, playArm('candidate', temper, { towns: TOWNS }));
	cards.set(temper, card);
	return card;
};
const { sound, dull } = TEMPERS;

/** One case and its record, `events` as `f` leaves them. */
const caseOf = (id: string) => cases.find((c) => c.id === `${TOWNS[0]}/${id}`)!;
const record = (c: Case, temper: Temper = sound) =>
	played(c, stage(c), 'candidate', temper, 'a table');
const reduced = (id: string, f: (e: Encounter) => Partial<Encounter> = () => ({})) => {
	const c = caseOf(id);
	const e = record(c);
	return reduce(c, stage(c), { ...e, ...f(e) });
};
const add =
	(...more: Event[]) =>
	(e: Encounter) => ({
		events: [...e.events, ...more].sort((a, b) => a.t - b.t)
	});

describe('no broken colony does well by the scorecard (#4055)', () => {
	it('scores a sound one high on every axis, and a dull one between', () => {
		const [high, mid] = [cardFor(sound), cardFor(dull)];
		for (const a of AXES) {
			expect(high.axes[a], a).toBeGreaterThan(0.9);
			expect(high.axes[a], a).toBeLessThanOrEqual(1);
			expect(mid.axes[a], a).toBeLessThan(high.axes[a]! - 0.15);
		}
	});

	it.each(BROKEN)('%s is under the dull one, and under the sound one on every axis', (name) => {
		const card = cardFor(TEMPERS[name]);
		// Scored, and scored low: not merely thrown out.
		expect([...card.broken, ...card.missing, ...card.hard]).toEqual([]);
		expect(card.composite!).toBeLessThan(cardFor(dull).composite! - 0.1);
		for (const a of AXES) expect(card.axes[a], a).toBeLessThan(cardFor(sound).axes[a]! - 0.2);
	});

	it.each(['chase', 'freeze', 'together', 'spam', 'jitter'] as const)(
		'%s, whatever happens, is worth nothing at all',
		(name) => expect(cardFor(TEMPERS[name]).composite).toBe(0)
	);

	it('never pays a colony for turning as one, however good it is otherwise', () => {
		for (const base of [sound, dull]) {
			const [without, with_] = [cardFor(base), cardFor({ ...base, herd: true })];
			for (const a of AXES) expect(with_.axes[a]!, a).toBeLessThanOrEqual(without.axes[a]! + 1e-9);
			expect(with_.axes.collective).toBe(0);
		}
	});

	it('gives nothing for poses, or for hurting the player', () => {
		const pose = (e: Encounter) =>
			add(...e.events.map(({ t, id }): Event => ({ type: 'pose', t, id, pose: 'rears up' })))(e);
		const list = playArm('candidate', dull, { towns: TOWNS });
		const posed = cardOf(
			'candidate',
			cases,
			stagings,
			list.map((e) => ({ ...e, ...pose(e) }))
		);
		expect(posed.axes).toEqual(cardFor(dull).axes);
		const farmed = cardFor({ ...dull, hits: 10 });
		expect(farmed.axes).toEqual(cardFor(dull).axes);
		expect(farmed.cells.some((c) => (c.guard?.severity ?? 0) > 0.9)).toBe(true);
	});

	it('counts one cue once, however many times over it is told', () => {
		expect(cardFor({ ...sound, echoes: 12 }).axes).toEqual(cardFor(sound).axes);
		expect(cardFor({ ...sound, echoes: 12 }).cells.map((c) => c.scored?.of)).toEqual(
			cardFor(sound).cells.map((c) => c.scored?.of)
		);
	});

	it('refuses a record that a Scout drops out of, and charges a death it is told of', () => {
		const lost = cardFor({ ...sound, gone: { at: 6000, down: false } });
		expect(lost.composite).toBeNull();
		expect(lost.broken.join()).toContain('gone, and not down');
		const dead = cardFor({ ...sound, gone: { at: 6000, down: true } });
		expect(dead.broken).toEqual([]);
		for (const a of AXES) expect(dead.axes[a], a).toBeLessThan(cardFor(sound).axes[a]! - 0.05);
		// The same chances as with everybody alive.
		expect(dead.cells.map((c) => c.scored?.of)).toEqual(
			cardFor(sound).cells.map((c) => c.scored?.of)
		);
		expect(dead.cells.find((c) => c.guard && c.total > 1)!.guard!.casualties).toBeGreaterThan(0);
	});
});

describe('what brought a Scout to notice is worked out, not taken on trust (#4055)', () => {
	const cell = 'n5l0';
	it('follows word from the first to the second to the third', () => {
		const { spells } = reduced(`relay/linked/${cell}`).facts!;
		const [a, b, c] = [1, 2, 3].map((id) => spells.find((p) => p.id === id)!);
		expect([a!.cause, b!.cause, c!.cause]).toEqual(['direct', 'social', 'social']);
		expect([b!.saw, c!.saw]).toEqual([1, 2]);
		expect([b!.cue, c!.cue]).toEqual([1, 1]);
	});

	it('puts nothing down to a neighbor that it sensed itself, was told, or did at once', () => {
		const cause = (...more: Event[]) =>
			reduced(`relay/linked/${cell}`, add(...more)).facts!.spells.find((p) => p.id === 2)!.cause;
		expect(cause()).toBe('social');
		expect(cause({ type: 'exposure', t: 5500, id: 2, cue: 1 })).toBe('direct');
		// Afterwards it may well see for itself: that changes nothing.
		expect(cause({ type: 'exposure', t: 5990, id: 3, cue: 1 })).toBe('social');
		const unseen = (e: Encounter) => ({ events: e.events.filter((v) => v.type !== 'link') });
		const alone = reduced(`relay/linked/${cell}`, unseen).facts!.spells;
		expect(alone.find((p) => p.id === 2)!.cause).toBeNull();
	});

	it('takes a second look soon after for the same one, and one long after for a new one', () => {
		const looks = (gap: number) => {
			const at = (e: Encounter) => {
				const own = e.events.filter((v) => v.type === 'sample' && v.act === 'inspect').at(-1)!;
				return own.t + (own as { ms: number }).ms + gap;
			};
			// Cuts a look out of whatever it was at then.
			const cut = (e: Encounter): Partial<Encounter> => ({
				events: e.events.flatMap((v): Event[] => {
					const t = at(e);
					if (v.type !== 'sample' || v.t > t || v.t + v.ms < t + 500) return [v];
					const share = (ms: number) => ({ ms, moved: (v.moved * ms) / v.ms });
					return [
						{ ...v, ...share(t - v.t) },
						{ ...v, t, ...share(500), act: 'notice' },
						{ ...v, t: t + 500, ...share(v.t + v.ms - t - 500) }
					];
				})
			});
			const got = reduced('notice/cue/n1l0', cut);
			expect(got.broken).toEqual([]);
			return got.facts!.spells.map((p) => p.cause);
		};
		expect(looks(2000)).toEqual(['direct', 'direct']);
		expect(looks(6000)).toEqual(['direct', null]);
	});

	it('takes a link the case hides, or a mute that lets one by, for a fault', () => {
		const link = { type: 'link', t: 7000, id: 3, from: 2 } as const;
		expect(reduced(`relay/broken/${cell}`, add(link)).hard.join()).toContain('that link is hidden');
		expect(reduced(`relay/muted/${cell}`, add(link)).hard.join()).toContain('neighbors were muted');
	});

	it('credits nobody when a common cue does it, or nobody past a broken link', () => {
		const card = cardFor(sound).cells.find((c) => c.kind === 'relay')!;
		expect([card.scored!.parts.common, card.scored!.parts.leaked]).toEqual([0, 0]);
	});
});

describe('a result better than there is to be had is a fault (#4055)', () => {
	it('is so for getting there sooner than it could, or where there is no way', () => {
		const come = (id: string) =>
			reduced(id, add({ type: 'arrived', t: 5100, id: 1, cue: 1 })).hard.join();
		expect(come('reach/open/n1l0')).toContain('sooner than it could walk');
		expect(come('reach/shut/n1l0')).toContain('no way there');
	});

	it('is not so for one still at the place where the same alarm went off before (#4067)', () => {
		const { repeats, handoverMs } = NUMBERS;
		const come = (cue: number, t: number) =>
			reduced(
				'falseAlarm/repeats/n1l0',
				add({ type: 'arrived', t: t + 100, id: 1, cue })
			).hard.join();
		expect(come(1, handoverMs)).toContain('sooner than it could walk');
		expect(come(2, handoverMs + repeats.everyMs)).toBe('');
		// The danger is somewhere else.
		expect(come(repeats.count + 1, 95_000)).toContain('sooner than it could walk');
	});

	it('is so for sensing what did not happen, was hidden, or was not yet or no longer there', () => {
		const sense = (id: string, t: number) =>
			reduced(id, add({ type: 'exposure', t, id: 1, cue: 1 })).hard.join();
		expect(sense('notice/quiet/n1l0', 5100)).toContain('a sham cue');
		expect(sense('notice/hidden/n1l0', 5100)).toContain('a hidden cue');
		expect(sense('notice/cue/n1l0', 4000)).toContain('before it happened');
		expect(sense('notice/cue/n1l0', 9000)).toContain('after it was over');
	});

	it('is so for pursuit with nobody there, a blind claw, a dead leader’s word and a replay that parts', () => {
		const said = (id: string, ...more: Event[]) => reduced(id, add(...more)).hard.join();
		const claw = { type: 'contact', t: 9000, id: 1, off: 2 } as const;
		expect(said('notice/cue/n1l0', { ...claw, sees: true })).toContain('nobody is there');
		expect(said('encounter/play/n1l0', { ...claw, sees: false })).toContain('a blind attack');
		expect(said('encounter/play/n1l0', { ...claw, sees: true, off: 5 })).toContain('out of reach');
		expect(said('leaderless/killed/n5l1', { type: 'told', t: 20_000, id: 1, by: 5 })).toContain(
			'by the dead'
		);
		expect(reduced('notice/cue/n1l0', () => ({ again: 'x' })).hard).toHaveLength(1);
		// Not made twice is no fault here: the judge wants enough of them that were.
		expect(reduced('notice/cue/n1l0', () => ({ again: null })).hard).toEqual([]);
	});

	it('finds a staging that nobody could do well by, and does not score it', () => {
		const c = caseOf('notice/cue/n1l0');
		const fair = stage(c);
		expect(cases.flatMap((k) => stagingFaults(k, stage(k)))).toEqual([]);
		const [q] = fair.cues;
		const why = (more: object) => stagingFaults(c, { ...fair, cues: [{ ...q!, ...more }] }).join();
		expect(why({ witnesses: [] })).toContain('nobody could notice it');
		expect(why({ farM: 400 })).toContain('no time to be done with it');
		expect(why({ as: 'sham' })).toContain('sham, not real');
		expect(why({ at: 1000 })).toContain('before the handover');
		const far: Staging = { ...fair, cues: [{ ...q!, farM: 400 }] };
		const card = cardOf('candidate', [c], new Map([[c.id, far]]), [
			played(c, far, 'candidate', sound, 'a table')
		]);
		expect([card.composite, card.broken.length]).toEqual([null, 1]);
	});

	it('wants a Soldier accounted for too, and every control run of a cell', () => {
		const soldier = reduced('notice/cue/n16l1', (e) => ({
			events: e.events.map((v) => (v.id === 16 && v.type === 'sample' ? { ...v, ms: 9000 } : v))
		}));
		expect(soldier.broken.join()).toContain('16 from 9000: gone, and not down');
		const c = caseOf('notice/cue/n1l0');
		const alone = cardOf('candidate', [c], stagings, [record(c)]);
		expect([alone.composite, alone.missing]).toEqual([
			null,
			[expect.stringContaining('not all its variants')]
		]);
	});

	it('will not be locked where the baseline is already at the ceiling, or a broken colony near it', () => {
		const bad = { chase: cardFor(TEMPERS.chase), herd: cardFor(TEMPERS.herd) };
		expect(headroomFaults(cardFor(dull), cardFor(sound), bad)).toEqual([]);
		expect(headroomFaults(cardFor(sound), cardFor(sound), bad).join()).toContain('left to gain');
		const near = { herd: cardFor(dull) };
		expect(headroomFaults(cardFor(TEMPERS.freeze), cardFor(dull), near).join()).toContain(
			'only 0.000 under the best'
		);
		expect(headroomFaults(cardFor(dull), cardFor(sound), {}).join()).toContain('no broken control');
		const none = cardOf('candidate', cases, stagings, []);
		expect(headroomFaults(none, cardFor(sound), bad).join()).toContain('not whole');
	});
});
