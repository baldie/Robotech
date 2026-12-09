import { describe, expect, it } from 'vitest';
import { INTRUDER_BEHAVIOUR } from './behaviour';
import {
	BEHAVIOUR_KEY,
	aiEditEnabled,
	clearBehaviour,
	exportBehaviour,
	loadBehaviour,
	parseBehaviour,
	parseBehaviourText,
	pickBehaviour,
	saveBehaviour,
	sameBehaviour,
	setCurveEnd,
	setInput,
	setWeight,
	shippedBehaviour
} from './behaviourEdit';
import { best, scoreActions, type Situation } from './utility';

const fighting: Situation = {
	distance: 300,
	threat: 0.1,
	health: 0.9,
	ammo: 0.9,
	allies: 0,
	cover: 0,
	foe: 1,
	can: { thrusters: true, flying: true, boss: false }
};

function memory() {
	const data = new Map<string, string>();
	return {
		getItem: (k: string) => data.get(k) ?? null,
		setItem: (k: string, v: string) => void data.set(k, v),
		removeItem: (k: string) => void data.delete(k)
	};
}

describe('editing the behaviour table', () => {
	it('starts as a copy equal to the shipped table', () => {
		const copy = shippedBehaviour();
		expect(copy).not.toBe(INTRUDER_BEHAVIOUR);
		expect(sameBehaviour(copy, INTRUDER_BEHAVIOUR)).toBe(true);
	});

	it('scores differently once a weight is edited, and attack at 0 is never chosen', () => {
		const before = scoreActions(INTRUDER_BEHAVIOUR, fighting);
		expect(best(before)).toBe('attack');
		const edited = setWeight(shippedBehaviour(), 'attack', 'main', 0);
		const after = scoreActions(edited, fighting);
		expect(after.attack).toBeLessThan(before.attack);
		expect(best(after)).not.toBe('attack');
	});

	it('edits the or clause on its own, and leaves the shipped table alone', () => {
		const edited = setWeight(shippedBehaviour(), 'attack', 'or', 0.25);
		expect(edited.attack.or?.weight).toBe(0.25);
		expect(edited.attack.weight).toBe(INTRUDER_BEHAVIOUR.attack.weight);
		expect(INTRUDER_BEHAVIOUR.attack.or?.weight).toBe(1);
	});

	it('clamps a weight and a curve end into range', () => {
		let b = setWeight(shippedBehaviour(), 'cover', 'main', 7);
		expect(b.cover.weight).toBe(1);
		b = setWeight(b, 'cover', 'main', -2);
		expect(b.cover.weight).toBe(0);
		b = setCurveEnd(b, 'cover', 'main', 0, 'to', 99);
		expect(b.cover.considerations[0]!.curve).toMatchObject({ kind: 'ramp', to: 1 });
		b = setCurveEnd(b, 'retreat', 'main', 1, 'from', 99999);
		expect(b.retreat.considerations[1]!.curve).toMatchObject({ from: 3000 });
	});

	it('refuses a non-number and keeps the table', () => {
		const b = shippedBehaviour();
		expect(setWeight(b, 'attack', 'main', NaN)).toBe(b);
		expect(setCurveEnd(b, 'attack', 'main', 0, 'to', NaN)).toBe(b);
	});

	it('keeps a ramp sloped and a bell in order', () => {
		let b = setCurveEnd(shippedBehaviour(), 'cover', 'main', 0, 'to', 0.3);
		expect(b.cover.considerations[0]!.curve).toMatchObject({ from: 0.3, to: 0.31 });
		b = setCurveEnd(shippedBehaviour(), 'flank', 'main', 1, 'low', 900);
		const bell = b.flank.considerations[1]!.curve;
		expect(bell.kind === 'bell' && bell.low < bell.peak && bell.peak < bell.high).toBe(true);
		expect(bell).toMatchObject({ low: 900 });
	});

	it('changing an input brings the curve into its range', () => {
		const b = setInput(shippedBehaviour(), 'approach', 'main', 1, 'health');
		expect(b.approach.considerations[1]!.input).toBe('health');
		expect(b.approach.considerations[1]!.curve).toMatchObject({ from: 1, to: 0.99 });
	});
});

describe('persistence and export', () => {
	it('round-trips through a store', () => {
		const store = memory();
		const edited = setWeight(shippedBehaviour(), 'flank', 'main', 0.4);
		saveBehaviour(store, edited);
		expect(sameBehaviour(loadBehaviour(store)!, edited)).toBe(true);
	});

	it('reset (clear) leaves the shipped table', () => {
		const store = memory();
		saveBehaviour(store, setWeight(shippedBehaviour(), 'flank', 'main', 0.4));
		clearBehaviour(store);
		expect(loadBehaviour(store)).toBeNull();
		expect(pickBehaviour('?aiedit=on', store)).toBe(INTRUDER_BEHAVIOUR);
	});

	it('export then import is the identity', () => {
		const edited = setCurveEnd(
			setWeight(shippedBehaviour(), 'attack', 'or', 0.5),
			'retreat',
			'main',
			1,
			'to',
			150
		);
		const parsed = parseBehaviourText(exportBehaviour(edited));
		expect(parsed.ok && sameBehaviour(parsed.behaviour, edited)).toBe(true);
		const shipped = parseBehaviourText(exportBehaviour(INTRUDER_BEHAVIOUR));
		expect(shipped.ok && sameBehaviour(shipped.behaviour, INTRUDER_BEHAVIOUR)).toBe(true);
	});

	it('rejects malformed imports with a message', () => {
		const withoutCover = { ...shippedBehaviour() } as Record<string, unknown>;
		delete withoutCover['cover'];
		const sample = shippedBehaviour() as unknown as Record<string, Record<string, unknown>>;
		const cases: unknown[] = [
			'{ nope',
			'[]',
			JSON.stringify(withoutCover),
			JSON.stringify({ ...sample, attack: { weight: 'x', considerations: [] } }),
			JSON.stringify({
				...sample,
				attack: {
					weight: 1,
					considerations: [{ input: 'mood', curve: { kind: 'ramp', from: 0, to: 1 } }]
				}
			}),
			JSON.stringify({
				...sample,
				attack: {
					weight: 1,
					considerations: [{ input: 'threat', curve: { kind: 'ramp', from: 0.5, to: 0.5 } }]
				}
			}),
			JSON.stringify({
				...sample,
				attack: {
					weight: 1,
					considerations: [
						{ input: 'distance', curve: { kind: 'bell', low: 300, peak: 100, high: 500 } }
					]
				}
			})
		];
		for (const text of cases) {
			const parsed = parseBehaviourText(text as string);
			expect(parsed.ok).toBe(false);
			if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(5);
		}
		expect(parseBehaviour(null).ok).toBe(false);
	});

	it('clamps out-of-range numbers on import instead of refusing', () => {
		const b = shippedBehaviour() as unknown as Record<string, { weight: number }>;
		const parsed = parseBehaviour({ ...b, attack: { ...b['attack']!, weight: 40 } });
		expect(parsed.ok && parsed.behaviour.attack.weight).toBe(1);
	});

	it('a corrupt stored table reads as nothing', () => {
		const store = memory();
		store.setItem(BEHAVIOUR_KEY, '{"attack":1}');
		expect(loadBehaviour(store)).toBeNull();
	});
});

describe('the toggle', () => {
	it('uses the shipped table with the editor off, even with edits stored', () => {
		const store = memory();
		saveBehaviour(store, setWeight(shippedBehaviour(), 'attack', 'main', 0));
		expect(pickBehaviour('', store)).toBe(INTRUDER_BEHAVIOUR);
		expect(pickBehaviour('?aiedit=off', store)).toBe(INTRUDER_BEHAVIOUR);
		expect(pickBehaviour('?aiedit=on', store).attack.weight).toBe(0);
		expect(aiEditEnabled('?aiedit=on')).toBe(true);
		expect(aiEditEnabled('')).toBe(false);
	});
});
