import { describe, expect, it } from 'vitest';
import { createBrain, defaultBrainTuning, stepBrain, type Brain } from './brain';
import { selector, sequence, condition, act, utility, type Node } from './tree';
import type { Action, Scores, Situation } from './utility';

const STEP = 1000 / 60;
const situation: Situation = {
	distance: 300,
	threat: 0,
	health: 1,
	ammo: 1,
	allies: 0,
	foe: 1,
	cover: 0,
	can: { thrusters: true, flying: true, boss: false }
};

/** A tree whose engage branch scores from a table the test controls. */
function treeOf(scores: () => Scores): Node {
	return selector(
		sequence(
			condition((ctx) => ctx.situation.distance > 700),
			act('patrol', null)
		),
		utility('engage', () => scores())
	);
}

const flat = (over: Partial<Scores>): Scores => ({
	approach: 0.1,
	flank: 0.1,
	retreat: 0.1,
	attack: 0.1,
	cover: 0.1,
	...over
});

function run(brain: Brain, tree: Node, ms: number, sense = () => situation, urgent?: Action) {
	const actions: (string | null)[] = [];
	for (let t = 0; t < ms; t += STEP) {
		brain = stepBrain(brain, STEP, sense, tree, defaultBrainTuning, undefined, urgent);
		actions.push(brain.action);
	}
	return { brain, actions };
}

const switches = (actions: readonly (string | null)[]) =>
	actions.filter((a, i) => i > 0 && a !== actions[i - 1]).length;

describe('the brain', () => {
	it('decides on its first step and takes the best score', () => {
		const { brain } = run(
			createBrain(0),
			treeOf(() => flat({ attack: 0.9 })),
			STEP
		);
		expect(brain.mode).toBe('engage');
		expect(brain.action).toBe('attack');
	});

	it('decides at about 10 Hz, not every step', () => {
		let senses = 0;
		run(
			createBrain(0),
			treeOf(() => flat({ attack: 0.9 })),
			1000,
			() => {
				senses++;
				return situation;
			}
		);
		expect(senses).toBeGreaterThanOrEqual(9);
		expect(senses).toBeLessThanOrEqual(11);
	});

	it('staggers enemies so they do not all decide on the same step', () => {
		const tree = treeOf(() => flat({ attack: 0.9 }));
		const ticks = (stagger: number) => {
			const at: number[] = [];
			let brain = createBrain(stagger);
			for (let i = 0; i < 12; i++) {
				const next = stepBrain(brain, STEP, () => situation, tree, defaultBrainTuning);
				if (next.decisions !== brain.decisions) at.push(i);
				brain = next;
			}
			return at;
		};
		expect(ticks(0)).not.toEqual(ticks(0.5));
	});

	it('is deterministic: the same inputs give the same decisions', () => {
		let i = 0;
		const wobble = () => flat({ attack: 0.5 + 0.3 * Math.sin(i++ / 3), flank: 0.6 });
		const a = run(createBrain(0.3), treeOf(wobble), 5000).actions;
		i = 0;
		const b = run(createBrain(0.3), treeOf(wobble), 5000).actions;
		expect(a).toEqual(b);
	});

	it('does not jitter between two moves on a near-tie', () => {
		// Two actions trade the lead by a hair on every decision.
		let flip = false;
		const nearTie = () => {
			flip = !flip;
			return flat({ attack: flip ? 0.61 : 0.6, flank: flip ? 0.6 : 0.61 });
		};
		const { actions } = run(createBrain(0), treeOf(nearTie), 10_000);
		expect(switches(actions)).toBe(0);
	});

	it('commits to a move for its hold time even when a better one appears', () => {
		let t = 0;
		const scores = () => (t < 100 ? flat({ attack: 0.9 }) : flat({ flank: 0.95, attack: 0.3 }));
		let brain = createBrain(0);
		const tree = treeOf(scores);
		const seen: (string | null)[] = [];
		for (; t < 3000; t += STEP) {
			brain = stepBrain(brain, STEP, () => situation, tree, defaultBrainTuning);
			seen.push(brain.action);
		}
		const firstFlank = seen.indexOf('flank') * STEP;
		expect(seen[0]).toBe('attack');
		expect(firstFlank).toBeGreaterThanOrEqual(defaultBrainTuning.holdMs);
		// ... and then it does switch, once the situation has materially changed.
		expect(seen.at(-1)).toBe('flank');
	});

	it('takes an urgent move on the best score alone, after the hold, and does not flip back (#2940)', () => {
		let scores = flat({ attack: 0.9 });
		const tree = treeOf(() => scores);
		const start = run(createBrain(0), tree, STEP).brain;
		scores = flat({ attack: 0.9, retreat: 0.95 });
		const calm = run(start, tree, 4000);
		expect(calm.brain.action).toBe('attack');
		const { brain, actions } = run(start, tree, 4000, undefined, 'retreat');
		expect(brain.action).toBe('retreat');
		expect(actions.indexOf('retreat') * STEP).toBeGreaterThan(defaultBrainTuning.holdMs - 100);
		scores = flat({ attack: 0.95, retreat: 0.9 });
		expect(run(brain, tree, 4000, undefined, 'retreat').brain.action).toBe('retreat');
	});

	it('commits harder when it is a boss', () => {
		let t = 0;
		const scores = () => (t < 100 ? flat({ attack: 0.9 }) : flat({ flank: 0.95, attack: 0.3 }));
		const boss = { ...situation, can: { ...situation.can, boss: true } };
		const firstSwitch = (sense: () => Situation) => {
			let brain = createBrain(0);
			const tree = treeOf(scores);
			for (t = 0; t < 10_000; t += STEP) {
				brain = stepBrain(brain, STEP, sense, tree, defaultBrainTuning);
				if (brain.action === 'flank') return t;
			}
			return Infinity;
		};
		expect(firstSwitch(() => boss)).toBeGreaterThan(firstSwitch(() => situation));
	});

	it('lets the outer priorities override a commitment at once', () => {
		let far = false;
		const sense = () => (far ? { ...situation, distance: 900 } : situation);
		let brain = createBrain(0);
		const tree = treeOf(() => flat({ attack: 0.9 }));
		brain = stepBrain(brain, STEP, sense, tree, defaultBrainTuning);
		expect(brain.action).toBe('attack');
		far = true;
		for (let t = 0; t < 150; t += STEP) {
			brain = stepBrain(brain, STEP, sense, tree, defaultBrainTuning);
		}
		expect(brain.mode).toBe('patrol');
		expect(brain.action).toBeNull();
	});
});
