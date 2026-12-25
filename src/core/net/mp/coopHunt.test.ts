/**
 * Whom an Intruder is after, on every page (#3031; multiplayer spec section 10,
 * phase 5): two scripted players in one room, over a pipe.
 */
import { describe, expect, it } from 'vitest';
import { spot } from '../../foes/footStomp.checks';
import { tellOf } from '../../guide/lead';
import { guardianAt, watcher } from '../../players/hunted.checks';
import { deathless } from '../../players/stepWorld.checks';
import { machineOf, playerIdOf } from '../../players/world';
import { coopRules } from './hostedWorld';
import { record } from './script.checks';
import { createSharedRoom, type SharedOptions } from './sharedRoom.checks';

const RULES = coopRules(deathless);
/** Ada far down the street it faces, Ben close by. */
const WHERE = [spot(230, 0), spot(60, 0)];

function room(script: SharedOptions['script'], over: Partial<SharedOptions> = {}) {
	let seated = 0;
	const h = createSharedRoom({
		rules: RULES,
		pipe: { delay: 50 },
		world: { start: () => guardianAt(watcher(RULES), WHERE[seated++]!, RULES) },
		script,
		...over
	});
	const [ada, ben] = h.pages.map((p) => playerIdOf(p.mp.token!));
	const names = new Map([
		[ada, 'ada'],
		[ben, 'ben']
	]);
	const name = (id: string | null | undefined) => names.get(id ?? '') ?? null;
	return {
		...h,
		ada: ada!,
		ben: ben!,
		/** Whom it is after: as the server has it, then as each page was told. */
		after: () => [
			name(h.inside.world!.lead!.hunt?.after),
			...h.pages.map((p) => name(p.run && p.run.lead && tellOf(p.run.lead)?.after))
		]
	};
}

describe('whom it is after, on both pages (#3031)', () => {
	it('the one close by; then the one who shoots it', () => {
		const h = room((i, t) => record(t, { fire: i === 0 && t > 90 }));
		h.run(90);
		expect(h.after()).toEqual(['ben', 'ben', 'ben']);
		h.run(60);
		expect(h.after()).toEqual(['ada', 'ada', 'ada']);
		// Nobody was told a thing of its mind but that.
		for (const p of h.pages) {
			expect(p.wrong).toBe(0);
			expect(p.run!.lead).not.toHaveProperty('hunt');
			expect(p.run).not.toHaveProperty('worldNoise');
		}
	});

	it('a player who drops in the fight is left alone, and nothing hurts them', () => {
		// Ben's page goes silent; the room holds his seat.
		const h = room((i, t) => (i === 1 && t > 90 ? null : record(t)), { alive: false });
		h.run(90);
		expect(h.after()[0]).toBe('ben');
		h.run(300);
		const { world } = h.inside;
		expect(world!.players[h.ben], 'his seat is held').toBeDefined();
		expect(world!.lead!.hunt!.after).toBe(h.ada);
		const was = machineOf(world!, h.ben).shield.strength;
		h.run(120);
		expect(machineOf(h.inside.world!, h.ben).shield.strength).toBe(was);
	});
});
