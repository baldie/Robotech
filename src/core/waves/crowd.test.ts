/** A bigger fight for more players (#3034; multiplayer spec section 8.3). */
import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import { aliveMost, costOf, crowded } from './crowd';
import { createWaves, LINEUP, SLOTS, stepWaves, waveFoes, WAVES, type Waves } from './waves';

const breach = ceilingBreach(cityLayout(7));
const PLAYERS = [1, 2, 3, 4, 5, 6, 7, 8];
/** Wave `n` (1 the first) as single player's endless waves have it. */
const alone = (n: number) =>
	waveFoes(WAVES, n - 1, { ...createWaves(WAVES), endless: { seed: 7 } });
const down = (foe: Lead): Lead => ({ ...foe, health: { ...foe.health, left: 0 } });

describe('what a wave costs, by how many play (#3034)', () => {
	it('David’s three waves for 1 to 8 players: one gets exactly today’s, each more half as much again', () => {
		const table = LINEUP.map((wave) => PLAYERS.map((n) => costOf(crowded(wave, n))));
		// A pod 1, an officer 3, a Torrak 6; times 0.5 + 0.5 for each player, to the nearest pod.
		expect(table).toEqual([
			[1, 2, 2, 3, 3, 4, 4, 5],
			[5, 8, 10, 13, 15, 18, 20, 23],
			[8, 12, 16, 20, 24, 28, 32, 36]
		]);
		for (const wave of LINEUP) expect(crowded(wave, 1)).toEqual(wave);
	});

	it('the wave itself comes first, then more of its own kinds, and never a second boss', () => {
		for (let n = 1; n <= 22; n++) {
			const wave = alone(n);
			const more = crowded(wave, 4).slice(wave.length);
			expect(crowded(wave, 4).slice(0, wave.length), `wave ${n}`).toEqual(wave);
			expect(more.length, `wave ${n}`).toBeGreaterThan(0);
			expect(more.some((s) => s.role === 'boss')).toBe(false);
			for (const slot of more)
				expect([...wave.map((s) => s.role), 'tactical'], `wave ${n}`).toContain(slot.role);
			// As sharp as the wave they came with.
			for (const slot of more) expect(slot.edge).toBe(wave[0]!.edge);
		}
	});

	it('6 of them are in the city at once, 10 for five players or more, and never fewer than one player meets', () => {
		expect(PLAYERS.map((n) => aliveMost(LINEUP[2]!, n)).slice(1)).toEqual([
			6, 6, 6, 10, 10, 10, 10
		]);
		expect(aliveMost(alone(16), 2)).toBe(8);
		expect(aliveMost(alone(16), 1)).toBe(8);
	});
});

describe('a wave too big to be in at once (#3034)', () => {
	/** Wave 2 broken in with `players` in the world. */
	const broken = (players: number) =>
		stepWaves(
			{ ...createWaves(WAVES), phase: 'rumble', phaseMs: WAVES.rumbleMs },
			null,
			breach,
			STEP_MS,
			WAVES,
			undefined,
			{ players }
		);

	it('comes one for each that falls, and is cleared when the last of them is down', () => {
		let { waves, lead } = broken(8);
		const inCity = () => [lead, ...waves.escorts].filter((f) => f && f.health.left > 0).length;
		expect(inCity()).toBe(10);
		expect(waves.reserve).toMatchObject({ alive: 10 });
		const all = crowded(LINEUP[1]!, 8).length;
		expect(waves.reserve!.slots).toHaveLength(all - 10);
		for (let felled = 1; felled <= all; felled++) {
			expect(waves.phase, `${felled - 1} down`).toBe('fighting');
			// In the fight already, whoever is next to fall.
			waves = { ...waves, escorts: waves.escorts.map((f) => ({ ...f, drop: null })) };
			({ waves, lead } = stepWaves(waves, down(lead!), breach, STEP_MS, WAVES, undefined, {
				players: 8
			}));
			expect(inCity(), `${felled} down`).toBe(Math.min(10, all - felled));
		}
		expect(waves).toMatchObject({ phase: 'quiet', kills: all });
		expect(waves.reserve).toBeUndefined();
	});

	it('one player has none waiting, and two have the bigger wave at once while it fits', () => {
		expect([1, 2].map((n) => broken(n).waves.escorts.length + 1)).toEqual([3, 4]);
		expect(broken(1).waves).not.toHaveProperty('reserve');
	});
});

describe('the waves that go on by themselves (#3034)', () => {
	const ONWARD = { ...WAVES, onward: true as const };

	it('are endless from the first wave, David’s three as they are', () => {
		const waves = createWaves(ONWARD, 9);
		expect(waves).toEqual({ ...createWaves(WAVES), endless: { seed: 9 } });
		LINEUP.forEach((wave, i) => expect(waveFoes(ONWARD, i, waves)).toEqual(wave));
	});

	it('go from the third wave’s boss to the countdown and the fourth wave, with no Victory', () => {
		const third: Waves = { ...createWaves(ONWARD, 9), index: 2 };
		const boss = { ...broke(SLOTS.siege.role), health: { max: 36, left: 0 } };
		let out = stepWaves(third, boss, breach, STEP_MS, ONWARD);
		expect(out.events).toMatchObject({ cleared: 2, won: false });
		expect(out.waves.phase).toBe('quiet');
		for (let ms = 0; ms < WAVES.quietMs + WAVES.rumbleMs + 3 * STEP_MS; ms += STEP_MS)
			out = stepWaves(out.waves, out.lead, breach, STEP_MS, ONWARD);
		expect(out.waves).toMatchObject({ phase: 'fighting', index: 3 });
	});
	const broke = (role: Lead['role']): Lead => ({
		travelled: 0,
		position: breach.hole,
		before: breach.hole,
		orientation: { x: 0, y: 0, z: 0, w: 1 },
		moving: false,
		health: { max: 1, left: 1 },
		...(role ? { role } : {})
	});
});
