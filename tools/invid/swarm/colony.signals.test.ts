// Orders in the real Earth town, as whoever gives and gets them shows them (#4060): delivered and muted, a leader shot, a higher rank, and the same thing seen and not.
import { describe, expect, it } from 'vitest';
import { withColony } from '../../../src/core/earth/colony';
import { signalOf } from '../../../src/core/earth/colony/signals';
import { ORDERS } from '../../../src/core/earth/invidOrders';
import { SOLDIER } from '../../../src/core/earth/soldier';
import { STEP_MS } from '../../../src/core/loop';
import { stepRun, type RunStep } from '../../../src/core/run';
import {
	beginSignals,
	ELSEWHERE,
	playSignals,
	SCENES,
	shownOf,
	WHO,
	type SignalSceneName
} from './colony.signals';
import { HANDS } from './v2/colony.scene';

const FOLLOWERS = [WHO.scout, WHO.far, WHO.trooper, WHO.enforcer];
const played = new Map<SignalSceneName, RunStep[]>();
const play = (name: SignalSceneName): RunStep[] => {
	if (!played.has(name)) played.set(name, playSignals(SCENES[name]));
	return played.get(name)!;
};
const shown = (name: SignalSceneName, id: number) => shownOf(play(name)).filter((s) => s.id === id);
const kinds = (name: SignalSceneName, id: number) => shown(name, id).map((s) => s.shows);
const at = (step: RunStep, id: number) => step.run.scouts!.find((s) => s.id === id)!;
const RAISED = Math.round(SOLDIER.point.raiseMs / STEP_MS);

describe('an order that reaches them, and one that does not (#4060)', () => {
	it('is called, listened to, pointed and gone by, each kind on the same tick', () => {
		expect(kinds('delivered', WHO.soldier)).toEqual(['calls', 'points']);
		const [calls, points] = shown('delivered', WHO.soldier);
		expect(points!.from - calls!.from).toBeGreaterThanOrEqual(RAISED);
		for (const id of FOLLOWERS) {
			const [called, sent, ...rest] = shown('delivered', id);
			expect([called!.shows, sent!.shows, rest]).toEqual(['called', 'sent', []]);
			expect([called!.from, sent!.from]).toEqual([calls!.from, points!.from]);
			// Its body comes round to its caller while the arm is still up.
			expect(called!.faced! - called!.from).toBeLessThan(RAISED);
		}
	});

	it('muted, the Soldier does the very same, in plain view, and nobody does a thing about it', () => {
		const [live, mute] = [play('delivered'), play('muted')];
		const arms = (steps: readonly RunStep[]) => steps.map((s) => signalOf(at(s, WHO.soldier)));
		expect(arms(mute)).toEqual(arms(live));
		for (const { run, orders = [] } of mute) {
			for (const s of run.scouts!.filter((o) => FOLLOWERS.includes(o.id as 1))) {
				expect(s.told).toBeUndefined();
				expect(s.alert).toMatchObject({ state: 'unaware', at: null });
				expect(signalOf(s)).toBeNull();
			}
			expect(orders.every((o) => !o.received.length)).toBe(true);
		}
		// It was seen to point all the same: a Scout beside it had it before its eyes.
		const saw = mute.filter((s) => {
			const [me, chief] = [at(s, WHO.scout), at(s, WHO.soldier)];
			const way = Math.atan2(chief.position.x - me.position.x, chief.position.z - me.position.z);
			return signalOf(chief) && Math.abs(Math.sin((way - me.heading) / 2)) < 0.4;
		});
		expect(saw.length).toBeGreaterThan(5);
	});

	it('goes on the very tick it does with no mind kept at all: nothing waits for a gesture', () => {
		const ordered = (steps: readonly RunStep[]) =>
			steps.map((s) => (s.orders ?? []).map((o) => [o.kind, o.received.map((r) => r.id)]));
		const { rules, run: first } = beginSignals(SCENES.delivered);
		const { colony: _, ...scouts } = rules.scouts!;
		void _;
		const plain: RunStep[] = [];
		let run = first;
		for (let t = 0; t < 120; t++) {
			const step = stepRun(run, HANDS, withColony({ ...rules, scouts }));
			plain.push(step);
			run = step.run;
		}
		expect(ordered(plain)).toEqual(ordered(play('delivered').slice(0, 120)));
		const told = (steps: readonly RunStep[]) => steps.map((s) => s.run.scouts!.map((o) => o.told));
		expect(told(plain)).toEqual(told(play('delivered').slice(0, 120)));
	});
});

describe('with its leader shot (#4060)', () => {
	it.each([
		['mid-call', ['called', 'lost']],
		['after-order', ['called', 'sent', 'lost']]
	] as const)('%s: they stand and look about for as long as ever, and are free', (name, all) => {
		for (const id of FOLLOWERS) {
			expect(kinds(name, id)).toEqual(all);
			const { from, to } = shown(name, id).at(-1)!;
			expect((to - from + 1) * STEP_MS).toBeCloseTo(ORDERS.lostMs, -2);
			expect(at(play(name).at(-1)!, id).told).toBeUndefined();
		}
		// What it had not said yet is never said.
		const gave = play(name).some((s) => s.orders?.some((o) => o.kind === 'give'));
		expect(gave).toBe(name === 'after-order');
	});
});

describe('with somebody higher over them (#4060)', () => {
	it('they turn to where the Royal sends them, and the Soldier’s arm coming down moves nobody', () => {
		for (const id of FOLLOWERS) {
			const [called, sent, ...rest] = shown('overruled', id);
			expect([called!.by, sent!.by, rest]).toEqual([WHO.soldier, WHO.royal, []]);
			expect(at(play('overruled').at(-1)!, id).told!.at).toEqual(ELSEWHERE);
		}
		// It did point, once, and later than that.
		const point = shown('overruled', WHO.soldier).find((s) => s.shows === 'points')!;
		expect(point.from).toBeGreaterThan(shown('overruled', WHO.scout)[1]!.from);
	});
});

describe('the same thing seen, and not (#4060)', () => {
	it('each kind that has a line to it looks that way, and none without one', () => {
		const steps = play('seen');
		const looks = shownOf(steps);
		expect(looks.map((s) => s.kind)).toEqual(
			expect.arrayContaining(['scout', 'shockTrooper', 'enforcer', 'soldier', 'royalCommand'])
		);
		for (const s of looks) {
			// Down the street, where the smoke is.
			if (s.bearing !== undefined) expect(Math.abs(s.bearing - Math.PI / 2)).toBeLessThan(0.4);
			expect(s.by).toBeUndefined();
		}
		expect(shownOf(play('hidden'))).toEqual([]);
		// Neither is an order, nor a lead on anybody.
		for (const { run } of [...steps, ...play('hidden')])
			for (const s of run.scouts!) expect([s.told, s.alert.state]).toEqual([undefined, 'unaware']);
	});
});
