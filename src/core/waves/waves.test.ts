import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { isDown, TIERS } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import {
	canGoAgain,
	createWaves,
	dropFoe,
	engaged,
	firstTier,
	LINEUP,
	msSinceVictory,
	pickWaves,
	SLOTS,
	stepDrop,
	stepWaves,
	victorious,
	WAVES,
	type Waves
} from './waves';
import { cityLayout } from '../city/city.fixtures';

const breach = ceilingBreach(cityLayout(7));
const down = (lead: Lead): Lead => ({ ...lead, health: { ...lead.health, left: 0 } });

/** Steps the waves `ms` on with no foe hit. */
function wait(waves: Waves, lead: Lead | null, ms: number) {
	const events = [];
	for (let t = 0; t < ms; t += STEP_MS) {
		const out = stepWaves(waves, lead, breach, STEP_MS, WAVES);
		waves = out.waves;
		lead = out.lead;
		events.push(out.events);
	}
	return { waves, lead, events };
}

describe('the waves (#447)', () => {
	it("is David's lineup: one tactical pod, then an officer's with two, then the boss with two officers", () => {
		expect(LINEUP.map((wave) => wave.map((slot) => slot.role))).toEqual([
			['tactical'],
			['officer', 'tactical', 'tactical'],
			['boss', 'officer', 'officer']
		]);
		// The boss keeps the leader tier; the pods are far below it, the officer's the stronger.
		expect(SLOTS.boss.tier).toBe('leader');
		expect(TIERS[SLOTS.tactical.tier]).toBeLessThan(TIERS[SLOTS.officer.tier]);
		expect(TIERS[SLOTS.officer.tier]).toBeLessThan(TIERS[SLOTS.boss.tier]);
		expect(firstTier(WAVES)).toBe('grunt');
	});

	it('is on by default (#545); ?waves=off is the kill switch', () => {
		expect(pickWaves('')).toBe(WAVES);
		expect(pickWaves('?waves=on')).toBe(WAVES);
		expect(pickWaves('?waves=off')).toBeNull();
		expect(pickWaves('?waves=0')).toBeNull();
	});

	it('holds the wave while any foe in it stands, and hands a fallen lead on to an escort', () => {
		const foes = LINEUP[1]!.map((slot, k) => dropFoe(slot, k, breach, 0, WAVES));
		const waves: Waves = { ...createWaves(), index: 1, escorts: foes.slice(1) };
		const out = stepWaves(waves, down(foes[0]!), breach, STEP_MS, WAVES);
		expect(out.waves.phase).toBe('fighting');
		expect(out.lead).toBe(foes[1]);
		expect(out.waves.escorts).toEqual([foes[2]]);
		expect(out.events.cleared).toBeNull();
	});

	it('clears a wave once every foe is down, then the quiet, the rumble, and the breach', () => {
		const lead = dropFoe(SLOTS.tactical, 0, breach, 0, WAVES);
		const cleared = stepWaves(createWaves(), down(lead), breach, STEP_MS, WAVES);
		expect(cleared.events.cleared).toBe(0);
		expect(cleared.waves.phase).toBe('quiet');

		const quiet = wait(cleared.waves, cleared.lead, WAVES.quietMs - 2 * STEP_MS);
		expect(quiet.waves.phase).toBe('quiet');
		const rumble = wait(quiet.waves, quiet.lead, 3 * STEP_MS);
		expect(rumble.waves.phase).toBe('rumble');
		expect(rumble.events.filter((e) => e.rumble)).toHaveLength(1);

		const broke = wait(rumble.waves, rumble.lead, WAVES.rumbleMs + STEP_MS);
		expect(broke.waves.phase).toBe('fighting');
		expect(broke.waves.index).toBe(1);
		expect(broke.events.filter((e) => e.breach === 1)).toHaveLength(1);
		// The officer's pod leads, the two tactical pods behind it.
		expect(broke.lead!.role).toBe('officer');
		expect(broke.waves.escorts.map((e) => e.role)).toEqual(['tactical', 'tactical']);
	});

	it('wins once the last wave is down, and freezes on the stamp a beat later', () => {
		const boss = dropFoe(SLOTS.boss, 0, breach, 0, WAVES);
		const last: Waves = { ...createWaves(), index: LINEUP.length - 1 };
		const won = stepWaves(last, down(boss), breach, STEP_MS, WAVES);
		expect(won.events).toMatchObject({ cleared: 2, won: true });
		expect(won.waves.phase).toBe('won');
		expect(victorious(won.waves, WAVES)).toBe(false);
		const later = wait(won.waves, won.lead, WAVES.victoryMs);
		expect(victorious(later.waves, WAVES)).toBe(true);
		expect(canGoAgain(later.waves, WAVES)).toBe(false);
		const ready = wait(later.waves, later.lead, WAVES.promptMs + STEP_MS);
		expect(msSinceVictory(ready.waves, WAVES)).toBeGreaterThanOrEqual(WAVES.promptMs);
		expect(canGoAgain(ready.waves, WAVES)).toBe(true);
	});

	it('takes a lineup from data: one slot a wave and two waves is a short run', () => {
		const short = { ...WAVES, lineup: [[SLOTS.tactical], [SLOTS.boss]] };
		const lead = dropFoe(SLOTS.tactical, 0, breach, 0, short);
		let { waves, lead: next } = stepWaves(createWaves(), down(lead), breach, STEP_MS, short);
		for (let t = 0; t < short.quietMs + short.rumbleMs + 2 * STEP_MS; t += STEP_MS)
			({ waves, lead: next } = stepWaves(waves, next, breach, STEP_MS, short));
		expect(waves.index).toBe(1);
		expect(next!.role).toBe('boss');
		expect(waves.escorts).toEqual([]);
		const won = stepWaves(waves, down(next!), breach, STEP_MS, short);
		expect(won.events.won).toBe(true);
	});
});

describe('a foe breaking in through the ceiling (#447)', () => {
	it('waits above the plate, out of the fight, then falls through the hole and levels out', () => {
		let foe = dropFoe(SLOTS.officer, 1, breach, 500, WAVES);
		expect(foe.position.y).toBeGreaterThan(breach.hole.y);
		expect(engaged(foe)).toBe(false);
		let ms = 0;
		while (foe.drop && foe.drop.delayMs > 0) {
			foe = stepDrop(foe, STEP_MS, WAVES);
			ms += STEP_MS;
		}
		expect(ms).toBeGreaterThanOrEqual(500 - STEP_MS);
		expect(engaged(foe)).toBe(true);
		let falling = 0;
		while (foe.drop && falling < 60 * 20) {
			foe = stepDrop(foe, STEP_MS, WAVES);
			falling++;
		}
		expect(foe.drop).toBeNull();
		expect(foe.position.y).toBeCloseTo(WAVES.settle, 5);
		// A few seconds through the hole: a "here they come", not a wait.
		expect(falling * STEP_MS).toBeLessThan(8000);
		expect(falling * STEP_MS).toBeGreaterThan(2000);
		expect(isDown(foe.health)).toBe(false);
	});

	it('stands each foe of a wave on its own line, so they do not stack', () => {
		const foes = LINEUP[2]!.map((slot, k) => dropFoe(slot, k, breach, 0, WAVES));
		for (let a = 0; a < foes.length; a++)
			for (let b = a + 1; b < foes.length; b++) {
				const pa = foes[a]!.drop!.to;
				const pb = foes[b]!.drop!.to;
				expect(Math.hypot(pa.x - pb.x, pa.z - pb.z)).toBeGreaterThan(15);
			}
	});
});

describe('opening on a later wave (#447, capture and debug)', () => {
	it('reads ?wave=2 or 3 with the waves on, and opens rumbling before it', () => {
		expect(pickWaves('?wave=3')!.start).toBe(2);
		expect(pickWaves('?wave=1')).toBe(WAVES);
		expect(pickWaves('?wave=9')).toBe(WAVES);
		expect(pickWaves('?waves=off&wave=3')).toBeNull();
		expect(createWaves({ ...WAVES, start: 2 })).toMatchObject({ index: 1, phase: 'rumble' });
		expect(createWaves(WAVES)).toMatchObject({ index: 0, phase: 'fighting' });
	});
});
