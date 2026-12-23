import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { isDown, TIERS } from '../combat/damage';
import { armFoe, FOE_SHIELDS } from '../combat/foeShield';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import {
	canGoAgain,
	canGoEndless,
	createWaves,
	ENDLESS,
	HULL,
	slotHits,
	goEndless,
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
	type Slot,
	type Waves,
	waveFoes,
	pickRau,
	withRauSwitch
} from './waves';

const breach = ceilingBreach(cityLayout(7));
/** How tough a wave is: the hits it takes to bring every foe of it down. */
const strength = (slots: readonly Slot[]) => slots.reduce((sum, s) => sum + slotHits(s), 0);
/** Endless waves under `seed`, for reading `waveFoes` past the third. */
const endlessAt = (seed: number): Waves => ({
	index: 2,
	phase: 'fighting',
	phaseMs: 0,
	escorts: [],
	endless: { seed }
});
/** Wave `n`'s foes (1 the first) under `seed`. */
const foesAt = (n: number, seed = 7, tuning = WAVES) => waveFoes(tuning, n - 1, endlessAt(seed));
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
	it('is the gradual arrivals’ first three (#2252): a pod, an officer with two, a Torrak with two', () => {
		expect(LINEUP.map((wave) => wave.map((slot) => slot.role))).toEqual([
			['tactical'],
			['officer', 'tactical', 'tactical'],
			['siege', 'tactical', 'tactical']
		]);
		for (let i = 0; i < LINEUP.length; i++)
			expect(waveFoes(WAVES, i, createWaves(WAVES))).toEqual(LINEUP[i]);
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

	it('runs as many waves as the lineup has: two waves is a short run', () => {
		const short = { ...WAVES, lineup: [[SLOTS.tactical], [SLOTS.boss]] };
		const lead = dropFoe(SLOTS.tactical, 0, breach, 0, short);
		let { waves, lead: next } = stepWaves(createWaves(), down(lead), breach, STEP_MS, short);
		for (let t = 0; t < short.quietMs + short.rumbleMs + 2 * STEP_MS; t += STEP_MS)
			({ waves, lead: next } = stepWaves(waves, next, breach, STEP_MS, short));
		expect(waves.index).toBe(1);
		const won = stepWaves(
			{ ...waves, escorts: waves.escorts.map(down) },
			down(next!),
			breach,
			STEP_MS,
			short
		);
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

describe('endless waves (#1590)', () => {
	const won: Waves = { index: 2, phase: 'won', phaseMs: 0, escorts: [] };
	const stamped: Waves = { ...won, phaseMs: WAVES.victoryMs + WAVES.promptMs };

	it('is offered once the victory stamp is down, and never before it or mid-run', () => {
		expect(canGoEndless(stamped, WAVES)).toBe(true);
		expect(canGoEndless(won, WAVES)).toBe(false);
		expect(canGoEndless({ ...stamped, phase: 'fighting' }, WAVES)).toBe(false);
		expect(canGoEndless(null, WAVES)).toBe(false);
		expect(goEndless({ ...stamped, phase: 'quiet' }, 1)).toBeNull();
	});

	it('going endless takes the quiet after the boss, then the next wave breaks in, never a second victory', () => {
		let waves = goEndless(stamped, 7)!;
		expect(waves).toMatchObject({ index: 2, phase: 'quiet', phaseMs: 0, endless: { seed: 7 } });
		expect(victorious(waves, WAVES)).toBe(false);
		let lead: Lead | null = null;
		const out = wait(waves, lead, WAVES.quietMs + WAVES.rumbleMs + 100);
		waves = out.waves;
		lead = out.lead;
		expect(waves.index).toBe(3);
		expect(waves.phase).toBe('fighting');
		expect([lead, ...waves.escorts].map((f) => f!.role)).toEqual(foesAt(4, 7).map((s) => s.role));
		// Every foe of it down: the quiet again, not victory.
		const cleared = stepWaves(
			{ ...waves, escorts: waves.escorts.map(down) },
			down(lead!),
			breach,
			STEP_MS,
			WAVES
		);
		expect(cleared.waves.phase).toBe('quiet');
		expect(cleared.events.won).toBe(false);
		expect(cleared.events.cleared).toBe(3);
	});

	it('brings Torrak siege walkers (#1836) from wave 3, none with ?siege=off', () => {
		const off = pickWaves('?siege=off')!;
		expect(off.siege).toBe(false);
		expect(pickWaves('')?.siege).toBeUndefined();
		for (let w = 1; w <= 30; w++) {
			expect(foesAt(w).some((s) => s.role === 'siege')).toBe(
				w >= 3 && w !== 6 && w !== 9 && w !== 12 && w !== 15
			);
			expect(foesAt(w, 7, off).some((s) => s.role === 'siege')).toBe(false);
			expect(foesAt(w, 7, off)).toHaveLength(foesAt(w).length);
		}
	});

	it('keeps climbing past wave 15 (#1824): every wave a level of edge sharper, and tougher without a ceiling', () => {
		expect(foesAt(15).every((s) => !s.edge)).toBe(true);
		let last = strength(foesAt(15, 3));
		for (let w = 16; w <= 200; w++) {
			const slots = foesAt(w, 3);
			// Every foe of the wave carries the wave's edge.
			expect(slots.every((s) => s.edge === w - 15)).toBe(true);
			expect(strength(slots)).toBeGreaterThanOrEqual(last);
			last = strength(slots);
		}
		// Hulls rise from HULL.from on, and never stop.
		const at = (w: number) => strength(foesAt(w, 3));
		expect(at(15 + HULL.from)).toBeGreaterThan(at(15 + HULL.from - 1));
		expect(at(200)).toBeGreaterThan(at(100));
		// The lead stays the toughest: the boss's hull rises with the rest.
		const hp = foesAt(60, 3).map(slotHits);
		expect(hp[0]).toBe(Math.max(...hp));
	});

	it('gives each foe its slot’s edge and hull (#1824)', () => {
		const slot = { ...SLOTS.officer, edge: 20 };
		const foe = dropFoe(slot, 1, breach, 0, WAVES);
		expect(foe.edge).toBe(20);
		expect(foe.health.max).toBe(slotHits(slot));
		expect(foe.health.max).toBeGreaterThan(TIERS.heavy);
		expect(dropFoe(SLOTS.officer, 1, breach, 0, WAVES).edge).toBeUndefined();
	});

	it('leads with its toughest foe, and one boss at most (Miriya is one pilot)', () => {
		for (let w = 1; w <= 30; w++) {
			const slots = foesAt(w, 99);
			const hp = slots.map((s) => TIERS[s.tier]);
			expect(hp[0]).toBe(Math.max(...hp));
			expect(slots.filter((s) => s.role === 'boss').length).toBeLessThanOrEqual(1);
		}
	});

	it('the same seed gives the same waves; the seed only changes the order', () => {
		const sorted = (slots: readonly Slot[]) => slots.map((x) => x.role).sort();
		for (let w = 1; w <= 20; w++) {
			expect(foesAt(w, 42)).toEqual(foesAt(w, 42));
			expect(sorted(foesAt(w, 42))).toEqual(sorted(foesAt(w, 43)));
			expect(foesAt(w, 42)[0]).toEqual(foesAt(w, 43)[0]);
		}
		const orders = new Set(
			Array.from({ length: 8 }, (_, s) =>
				foesAt(8, s)
					.map((x) => x.role)
					.join()
			)
		);
		expect(orders.size).toBeGreaterThan(1);
	});

	it('reads the waves past the third only in endless', () => {
		expect(waveFoes(WAVES, 3, won)).toEqual([]);
		expect(waveFoes(WAVES, 3, { ...won, endless: { seed: 5 } })).toEqual(foesAt(4, 5));
		expect(foesAt(4, 5).length).toBeGreaterThan(0);
	});

	it('counts every foe brought down once, the lead too', () => {
		// The last escort still waiting to break in, so a fallen lead has no one to hand on to.
		const foes = LINEUP[1]!.map((slot, k) => dropFoe(slot, k, breach, k === 2 ? 1e9 : 0, WAVES));
		let waves: Waves = { index: 1, phase: 'fighting', phaseMs: 0, escorts: foes.slice(1) };
		let lead: Lead | null = foes[0]!;
		// An escort down, then the lead: each counted the step it falls.
		let out = stepWaves(
			{ ...waves, escorts: [down(waves.escorts[0]!), waves.escorts[1]!] },
			lead,
			breach,
			STEP_MS,
			WAVES
		);
		expect(out.waves.kills).toBe(1);
		out = stepWaves(out.waves, down(out.lead!), breach, STEP_MS, WAVES);
		expect(out.waves.kills).toBe(2);
		// The fallen lead lingers a step or more if the next escort is not in the fight yet: never counted twice.
		waves = out.waves;
		lead = out.lead;
		for (let i = 0; i < 5; i++) {
			const next = stepWaves(waves, lead, breach, STEP_MS, WAVES);
			waves = next.waves;
			lead = next.lead;
		}
		expect(waves.kills).toBe(2);
	});

	it("adds each foe brought down to the run's worth by how tough it is (#1589): its hits to kill", () => {
		const foes = LINEUP[1]!.map((slot, k) => dropFoe(slot, k, breach, k === 2 ? 1e9 : 0, WAVES));
		const waves: Waves = { index: 1, phase: 'fighting', phaseMs: 0, escorts: foes.slice(1) };
		let out = stepWaves(
			{ ...waves, escorts: [down(waves.escorts[0]!), waves.escorts[1]!] },
			foes[0]!,
			breach,
			STEP_MS,
			WAVES
		);
		const first = waves.escorts[0]!.health.max;
		expect(out.waves.worth).toBe(first);
		out = stepWaves(out.waves, down(out.lead!), breach, STEP_MS, WAVES);
		expect(out.waves.worth).toBe(first + foes[0]!.health.max);
		// A step on with the fallen lead still lingering: never counted twice.
		out = stepWaves(out.waves, out.lead, breach, STEP_MS, WAVES);
		expect(out.waves.worth).toBe(first + foes[0]!.health.max);
	});

	it('counts a shielded foe at its full hits to kill, lead or escort, whatever its role (#2709)', () => {
		// Every slot the lineup and the endless waves past the plateau send, the edge shield's too.
		const slots = [...LINEUP.flat(), ...foesAt(20), ...foesAt(45)];
		for (const slot of slots) {
			const foe = dropFoe(slot, 0, breach, 0, WAVES);
			const armed = armFoe(foe, FOE_SHIELDS);
			expect(armed.health.max).toBeLessThan(foe.health.max);
			const fighting: Waves = { index: 1, phase: 'fighting', phaseMs: 0, escorts: [] };
			const lead = stepWaves(fighting, down(armed), breach, STEP_MS, WAVES);
			expect(lead.waves.worth, slot.role).toBe(foe.health.max);
			const escort = stepWaves(
				{ ...fighting, escorts: [down(armed)] },
				foe,
				breach,
				STEP_MS,
				WAVES
			);
			expect(escort.waves.worth, slot.role).toBe(foe.health.max);
		}
	});

	it('reads ?wave=endless for capture: the run opens on the first endless wave', () => {
		const t = pickWaves('?wave=endless')!;
		expect(t.endless).toBe(true);
		expect(createWaves(t, 9)).toMatchObject({
			index: LINEUP.length - 1,
			phase: 'rumble',
			endless: { seed: 9 }
		});
		// `?wave=won`: the boss just down, the stamp to come.
		expect(createWaves(pickWaves('?wave=won')!)).toMatchObject({ index: 2, phase: 'won' });
	});
});

describe('the green Queadluun-Rau (#1834)', () => {
	it('?rau=off is the kill switch: an officer in each Rau’s place', () => {
		expect(pickRau('')).toBe(true);
		expect(pickRau('?rau=off')).toBe(false);
		const off = withRauSwitch(WAVES, '?rau=off')!;
		expect(off.rau).toBe(false);
		expect(withRauSwitch(WAVES, '')).toBe(WAVES);
		expect(withRauSwitch(null, '?rau=off')).toBeNull();
		expect(foesAt(9).every((s) => s.role === 'armour')).toBe(true);
		for (let w = 1; w <= 30; w++) {
			expect(foesAt(w, 7, off).some((s) => s.role === 'armour')).toBe(false);
			expect(foesAt(w, 7, off)).toHaveLength(foesAt(w).length);
		}
	});
});

describe('the Male Power Armor (#2047, always on since #2251)', () => {
	it('is a tactical pod’s role and tier in its look, and the foe it drops carries the look', () => {
		const slot = foesAt(6)[0]!;
		expect(slot).toEqual({ ...SLOTS.tactical, look: 'battlesuit' });
		expect(dropFoe(slot, 0, breach, 0, WAVES).look).toBe('battlesuit');
		expect(dropFoe(SLOTS.tactical, 1, breach, 0, WAVES).look).toBeUndefined();
	});
});

describe('gradual enemy arrivals (#2200, the only schedule since #2252)', () => {
	it('introduces each enemy type on its spotlight wave and never earlier', () => {
		// Wave 1: Regult only
		expect(foesAt(1)).toEqual([SLOTS.tactical]);
		// Wave 2: Glaug leading two Regults (no Male Power Armor yet)
		expect(foesAt(2)).toEqual([SLOTS.officer, SLOTS.tactical, SLOTS.tactical]);
		// Wave 3: Torrak leading two Regults (the 3-wave run's boss)
		expect(foesAt(3)).toEqual([SLOTS.siege, SLOTS.tactical, SLOTS.tactical]);
		// Wave 6: Male Power Armor spotlight (3-4 of them on their own)
		const w6 = foesAt(6);
		expect(w6.length).toBeGreaterThanOrEqual(3);
		expect(w6.length).toBeLessThanOrEqual(4);
		expect(w6.every((s) => s.role === 'tactical' && s.look === 'battlesuit')).toBe(true);
		// Wave 9: Green Queadluun-Rau spotlight (2-3 of them on their own)
		const w9 = foesAt(9);
		expect(w9.length).toBeGreaterThanOrEqual(2);
		expect(w9.length).toBeLessThanOrEqual(3);
		expect(w9.every((s) => s.role === 'armour')).toBe(true);
		// Wave 12: Blue ace spotlight (leads with two pods)
		expect(foesAt(12)).toEqual([{ ...SLOTS.boss, ace: true }, SLOTS.tactical, SLOTS.tactical]);
		// Wave 15: Red Miriya finale (leads with two green Raus)
		const w15 = foesAt(15);
		expect(w15).toHaveLength(3);
		expect(w15[0]).toMatchObject({ role: 'boss' });
		expect(w15[0]!.ace).toBeUndefined();
		expect(w15.slice(1).every((s) => s.role === 'armour')).toBe(true);

		// No type appears before its arrival wave
		for (let w = 1; w <= 15; w++) {
			const foes = foesAt(w);
			if (w < 3) expect(foes.some((s) => s.role === 'siege')).toBe(false);
			if (w < 6) expect(foes.some((s) => s.look === 'battlesuit')).toBe(false);
			if (w < 9) expect(foes.some((s) => s.role === 'armour')).toBe(false);
			if (w < 12) expect(foes.some((s) => s.role === 'boss')).toBe(false);
			if (w < 15) expect(foes.some((s) => s.role === 'boss' && !s.ace)).toBe(false);
		}
	});

	it('keeps the 8-foe cap, boss leadership from 12, red Miriya every 3rd wave from 15, and edge from 16', () => {
		for (let w = 1; w <= 30; w++) {
			const foes = foesAt(w, 13);
			expect(foes.length).toBeLessThanOrEqual(ENDLESS.cap);
			expect(foes.filter((s) => s.role === 'armour').length).toBeLessThanOrEqual(3);
			expect(foes.filter((s) => s.role === 'siege').length).toBeLessThanOrEqual(2);
			if (w >= 12) {
				expect(foes.filter((s) => s.role === 'boss')).toHaveLength(1);
				expect(foes[0]!.role).toBe('boss');
				if (w >= 15 && (w - 15) % 3 === 0) {
					expect(foes[0]!.ace).toBeUndefined();
				} else {
					expect(foes[0]!.ace).toBe(true);
				}
			}
			// Edge 1 starts at wave 16 (first wave after red Miriya's arrival wave)
			const expectedEdge = w >= 16 ? w - 15 : undefined;
			expect(foes.every((s) => s.edge === expectedEdge)).toBe(true);
		}
		// Boss barrage grows from wave 12
		expect(foesAt(12)[0]!.bay).toBeUndefined();
		expect(foesAt(15)[0]!.bay).toBe(2);
		expect(foesAt(18)[0]!.bay).toBe(3);
		expect(foesAt(21)[0]!.bay).toBe(4);
	});
});
