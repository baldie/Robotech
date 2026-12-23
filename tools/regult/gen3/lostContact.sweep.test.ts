// The slower cases of lostContact.test.ts, moved out of the edit loop (#2713).
import { describe, expect, it } from 'vitest';
import { BOSS_MOVES, createBoss } from '../../../src/core/foes/bossMoves';
import { labChecks, inAir, health, hurt, replay } from './lostContact.checks';

describe('The boss’s swarm and feet are not psychic (#2695)', () => {
	it('a lock she began before she lost you fires where she last had you', () => {
		const { shown, changed } = replay(
			(lead) => ({
				...lead,
				health: hurt,
				boss: {
					...createBoss(1, 0, inAir),
					bay: 'lock',
					bayMs: BOSS_MOVES.lockMs,
					locks: 1,
					lockedAt: lead.roam!.alert!.at
				}
			}),
			inAir,
			(last) => last.boss!.salvos > 0,
			true
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});

	it('her feet land, walk and hold the same wherever the machine hides', () => {
		const { shown, changed } = replay(
			(lead) => ({ ...lead, health, boss: { ...createBoss(1), feetMs: 200 } }),
			BOSS_MOVES,
			(last) => last.boss!.stride > 0
		);
		expect(changed).toEqual([]);
		expect(shown).toBeGreaterThan(3);
	});
});

describe('A foe that has lost you is not psychic (#2687)', () => {
	labChecks(['Gen 1']);
});
