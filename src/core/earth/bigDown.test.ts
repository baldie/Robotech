import { describe, expect, it } from 'vitest';
import { hands } from '../players/hands.checks';
import { stepRun, type Run } from '../run';
import { enforcerAt } from './enforcer';
import { begin, patchOf, rulesFor, world } from './flowers.checks';
import { royalAt } from './royal';
import { scoutAt, type Scout } from './scout';
import { at } from './scout.checks';
import { soldierAt } from './soldier';
import { trooperAt } from './trooper';

const RULES = rulesFor('&bigger=waves');
const { x, z } = patchOf('street');
const far = at(x + 40, z + 40);

const KINDS: Record<string, () => Scout> = {
	scout: () => scoutAt(world, far, 0, 50),
	soldier: () => soldierAt(world, far, 0, 50),
	trooper: () => trooperAt(world, far, 0, 50, true),
	enforcer: () => enforcerAt(world, far, 0, 50),
	pink: () => royalAt(world, far, 0, 50, 12, 'pink'),
	green: () => royalAt(world, far, 0, 50, 12, 'green')
};

/** Shot to nothing: what the next second tells of it. */
function killed(s: Scout) {
	let run: Run = { ...begin(RULES), scouts: [{ ...s, health: { ...s.health, left: 0 } }] };
	const told = [];
	for (let k = 0; k < 60; k++) {
		const step = stepRun(run, hands(), RULES);
		if (step.scouts?.down || step.scouts?.bigDown) told.push(step.scouts);
		run = step.run;
	}
	return told;
}

describe('which of the fallen were big (#3956)', () => {
	it.each(['enforcer', 'pink', 'green'])('%s: told once, where it went down', (kind) => {
		const told = killed(KINDS[kind]!());
		expect(told).toHaveLength(1);
		expect(told[0]!.bigDown).toEqual(told[0]!.down);
		expect(told[0]!.down).toHaveLength(1);
	});

	it.each(['scout', 'soldier', 'trooper'])('%s: goes down, and is not one', (kind) => {
		const told = killed(KINDS[kind]!());
		expect(told).toHaveLength(1);
		expect(told[0]!.down).toHaveLength(1);
		expect(told[0]!.bigDown).toBeUndefined();
	});
});

describe('which of the fallen were an Enforcer (#4295)', () => {
	it('enforcer: told as one, so its blast keeps its size', () => {
		const told = killed(KINDS['enforcer']!());
		expect(told[0]!.enforcerDown).toEqual(told[0]!.down);
	});

	it.each(['scout', 'soldier', 'trooper', 'pink', 'green'])('%s: is not one', (kind) => {
		const told = killed(KINDS[kind]!());
		expect(told).toHaveLength(1);
		expect(told[0]!.enforcerDown).toBeUndefined();
	});
});
