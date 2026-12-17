import { describe, expect, it } from 'vitest';
import { ceilingBreach } from '../arrival/ceiling';
import { cityLayout } from '../city/layout';
import { isDown, TIERS } from '../combat/damage';
import type { Lead } from '../guide/lead';
import { STEP_MS } from '../loop';
import {
	canGoAgain,
	canGoEndless,
	createWaves,
	bossWave,
	BUDGET,
	edgeOf,
	ENDLESS,
	endlessLineup,
	HULL,
	plateauOf,
	slotHits,
	goEndless,
	waveSlots,
	waveStrength,
	dropFoe,
	engaged,
	firstTier,
	LINEUP,
	msSinceVictory,
	pickBosses,
	pickWaves,
	SLOTS,
	stepDrop,
	stepWaves,
	victorious,
	WAVES,
	type Waves,
	withRau,
	waveFoes,
	rauCount,
	pickRau,
	withRauSwitch
} from './waves';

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
		expect([lead, ...waves.escorts].map((f) => f!.role)).toEqual(
			withRau(endlessLineup(1, 7), 3).map((s) => s.role)
		);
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

	it('brings one Torrak siege walker (#1836) into every endless wave, none with ?siege=off', () => {
		for (let k = 1; k <= 30; k++) {
			expect(endlessLineup(k, 5).filter((s) => s.role === 'siege')).toHaveLength(1);
			expect(endlessLineup(k, 5, ENDLESS, 'every', false).some((s) => s.role === 'siege')).toBe(
				false
			);
		}
		expect(LINEUP.flat().some((s) => s.role === 'siege')).toBe(false);
		expect(pickWaves('?siege=off')?.siege).toBe(false);
		expect(pickWaves('')?.siege).toBeUndefined();
	});

	it('wave N+1 is never easier than wave N, from the boss wave on', () => {
		let last = waveStrength(LINEUP[2]!);
		let count = LINEUP[2]!.length;
		for (let k = 1; k <= 80; k++) {
			const slots = endlessLineup(k, 1234);
			expect(waveStrength(slots)).toBeGreaterThanOrEqual(last);
			expect(slots.length).toBeGreaterThanOrEqual(count);
			expect(slots.length).toBeLessThanOrEqual(ENDLESS.cap);
			last = waveStrength(slots);
			count = slots.length;
		}
		// It does climb: more foes first, then a tougher mix.
		expect(endlessLineup(4, 1).length).toBeGreaterThan(endlessLineup(1, 1).length);
		expect(waveStrength(endlessLineup(20, 1))).toBeGreaterThan(waveStrength(endlessLineup(5, 1)));
	});

	it("the endless boss is a Quadrono ace, the lineup's Miriya is not (#1831)", () => {
		for (const bosses of ['every', 'fifth'] as const) {
			for (let k = 1; k <= 12; k++) {
				for (const s of endlessLineup(k, 5, ENDLESS, bosses))
					expect(s.ace === true).toBe(s.role === 'boss');
			}
		}
		expect(LINEUP[2]![0]!.ace).toBeUndefined();
	});

	it('keeps climbing past wave 14 (#1824): every wave a level of edge sharper, and tougher without a ceiling', () => {
		// Wave 14 (k = 11) is the plateau: eight foes, all officers but the boss.
		expect(plateauOf()).toBe(11);
		expect(endlessLineup(11, 3).every((s) => s.role !== 'tactical' && !s.edge)).toBe(true);
		let lastEdge = 0;
		let last = waveStrength(endlessLineup(11, 3));
		for (let k = 12; k <= 200; k++) {
			const slots = endlessLineup(k, 3);
			const edge = slots[0]!.edge ?? 0;
			// Every foe of the wave carries the wave's edge, one more than the last wave's.
			expect(slots.every((s) => s.edge === edge)).toBe(true);
			expect(edge).toBe(lastEdge + 1);
			expect(waveStrength(slots)).toBeGreaterThanOrEqual(last);
			lastEdge = edge;
			last = waveStrength(slots);
		}
		// Hulls rise from HULL.from on, and never stop.
		const at = (k: number) => waveStrength(endlessLineup(k, 3));
		expect(at(11 + HULL.from)).toBeGreaterThan(at(11 + HULL.from - 1));
		expect(at(200)).toBeGreaterThan(at(100));
		// The lead stays the toughest: the boss's hull rises with the rest.
		const hp = endlessLineup(60, 3).map(slotHits);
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
		for (let k = 1; k <= 30; k++) {
			const slots = endlessLineup(k, 99);
			const hp = slots.map((s) => TIERS[s.tier]);
			expect(hp[0]).toBe(Math.max(...hp));
			expect(slots.filter((s) => s.role === 'boss').length).toBeLessThanOrEqual(1);
		}
	});

	it('the same seed gives the same waves; the seed only changes the order', () => {
		for (let k = 1; k <= 12; k++) {
			expect(endlessLineup(k, 42)).toEqual(endlessLineup(k, 42));
			expect(waveStrength(endlessLineup(k, 42))).toBe(waveStrength(endlessLineup(k, 43)));
		}
		const orders = new Set(
			Array.from({ length: 8 }, (_, s) =>
				endlessLineup(8, s)
					.map((x) => x.role)
					.join()
			)
		);
		expect(orders.size).toBeGreaterThan(1);
	});

	it('reads the lineup past the third wave only in endless', () => {
		expect(waveSlots(WAVES, 3, won)).toEqual([]);
		expect(waveSlots(WAVES, 3, { ...won, endless: { seed: 5 } })).toEqual(endlessLineup(1, 5));
		expect(waveSlots(WAVES, 1, { ...won, endless: { seed: 5 } })).toBe(LINEUP[1]);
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
	it('flies from wave 3, one escort, two from wave 6', () => {
		expect([0, 1, 2, 3, 4, 5, 9].map((i) => rauCount(i))).toEqual([0, 0, 1, 1, 1, 2, 2]);
	});

	it("takes an officer's place in wave 3, never the boss's, so the wave is as many and as tough", () => {
		const slots = withRau(LINEUP[2]!, 2);
		expect(slots.map((s) => s.role)).toEqual(['boss', 'officer', 'armour']);
		expect(waveStrength(slots)).toBe(waveStrength(LINEUP[2]!));
		expect(withRau(LINEUP[0]!, 0)).toEqual(LINEUP[0]);
		expect(withRau(LINEUP[1]!, 1)).toEqual(LINEUP[1]);
	});

	it("takes pods' places when no officer is left, and never the lead's", () => {
		const pods = [SLOTS.tactical, SLOTS.tactical, SLOTS.tactical];
		expect(withRau(pods, 6).map((s) => s.role)).toEqual(['tactical', 'armour', 'armour']);
		expect(withRau([SLOTS.officer], 6)).toEqual([SLOTS.officer]);
	});

	it('keeps every endless wave its count, under the cap, with its boss', () => {
		for (let k = 1; k <= 20; k++) {
			const plain = endlessLineup(k, 11);
			const mixed = withRau(plain, LINEUP.length - 1 + k);
			expect(mixed.length).toBe(plain.length);
			// Wave 4 and 5 (k 1, 2) one, wave 6 on (k 3) two; every endless wave has escorts enough.
			expect(mixed.filter((s) => s.role === 'armour').length).toBe(k < 3 ? 1 : 2);
			expect(mixed[0]!.role).toBe('boss');
		}
	});

	it('keeps anything else a slot carries', () => {
		const sharp = { ...SLOTS.officer, edge: 3 } as typeof SLOTS.officer;
		expect(withRau([SLOTS.boss, sharp], 5)[1]).toEqual({ ...SLOTS.armour, edge: 3 });
	});

	it('?rau=off is the kill switch: the waves as before', () => {
		expect(pickRau('')).toBe(true);
		expect(pickRau('?rau=off')).toBe(false);
		const off = withRauSwitch(WAVES, '?rau=off')!;
		expect(off.rau).toBe(false);
		expect(withRauSwitch(WAVES, '')).toBe(WAVES);
		expect(withRauSwitch(null, '?rau=off')).toBeNull();
		const waves = createWaves(WAVES);
		expect(waveFoes(off, 2, waves)).toEqual(LINEUP[2]);
		expect(waveFoes(WAVES, 2, waves).map((s) => s.role)).toEqual(['boss', 'officer', 'armour']);
	});
});

describe("endless, spec §8.3's boss every fifth wave (#1824, ?endlessboss=fifth)", () => {
	const fifth = (k: number, seed = 5) => endlessLineup(k, seed, ENDLESS, 'fifth');
	const wave = (k: number) => LINEUP.length + k;

	it('has the boss on waves 5, 10, 15 only, and leads every wave with its toughest', () => {
		for (let k = 1; k <= 40; k++) {
			const slots = fifth(k);
			const bosses = slots.filter((s) => s.role === 'boss').length;
			expect(bosses).toBe(wave(k) % BUDGET.bossEvery === 0 ? 1 : 0);
			expect(bossWave(k, 'fifth')).toBe(bosses === 1);
			expect(bossWave(k)).toBe(true);
			const hp = slots.map(slotHits);
			expect(hp[0]).toBe(Math.max(...hp));
			expect(slots.length).toBeLessThanOrEqual(ENDLESS.cap);
		}
	});

	it('buys each wave from its budget: wave 4 harder than wave 3, wave 5 the boss and four officers', () => {
		const roles = (k: number) =>
			fifth(k)
				.map((s) => s.role)
				.sort()
				.join();
		expect(waveStrength(fifth(1))).toBeGreaterThan(waveStrength(LINEUP[2]!));
		expect(roles(2)).toBe('boss,officer,officer,officer,officer');
		expect(roles(3)).toBe(Array(8).fill('officer').join());
		expect(plateauOf(ENDLESS, 'fifth')).toBe(3);
	});

	it('climbs within each kind: a boss wave over the last, a plain wave over the last, and past the plateau every wave sharper', () => {
		let boss = 0;
		let plain = waveStrength(LINEUP[2]!);
		for (let k = 1; k <= 120; k++) {
			const slots = fifth(k);
			const s = waveStrength(slots);
			if (bossWave(k, 'fifth')) {
				expect(s).toBeGreaterThan(boss);
				boss = s;
			} else {
				expect(s).toBeGreaterThanOrEqual(plain);
				plain = s;
			}
			expect(slots[0]!.edge ?? 0).toBe(edgeOf(k, ENDLESS, 'fifth'));
		}
		expect(edgeOf(4, ENDLESS, 'fifth')).toBe(1);
	});

	it('is the same for the same seed, and only the order changes with it', () => {
		for (let k = 1; k <= 12; k++) {
			expect(fifth(k, 42)).toEqual(fifth(k, 42));
			expect(waveStrength(fifth(k, 42))).toBe(waveStrength(fifth(k, 43)));
		}
	});

	it('reads ?endlessboss=fifth into the tuning, and today’s every wave otherwise', () => {
		expect(pickBosses('')).toBe('every');
		expect(pickBosses('?endlessboss=fifth')).toBe('fifth');
		expect(pickWaves('?endlessboss=fifth')!.bosses).toBe('fifth');
		expect(pickWaves('?endlessboss=fifth&wave=endless')!).toMatchObject({
			bosses: 'fifth',
			endless: true
		});
		expect(pickWaves('')!.bosses).toBeUndefined();
		const t = pickWaves('?endlessboss=fifth')!;
		const w: Waves = { index: 2, phase: 'won', phaseMs: 0, escorts: [], endless: { seed: 5 } };
		expect(waveSlots(t, 4, w)).toEqual(fifth(2));
		expect(waveSlots(WAVES, 4, w)).toEqual(endlessLineup(2, 5));
	});
});
