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
	bossBarrage,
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
	withRauSwitch,
	withSuits,
	pickSdFoes,
	withSdFoesSwitch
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

	it('brings Torrak siege walkers (#1836) into every endless wave, 2 from wave 9 (#1953), none with ?siege=off', () => {
		for (let k = 1; k <= 30; k++) {
			expect(endlessLineup(k, 5).filter((s) => s.role === 'siege')).toHaveLength(k < 6 ? 1 : 2);
			expect(endlessLineup(k, 5, ENDLESS, false).some((s) => s.role === 'siege')).toBe(false);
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
		for (let k = 1; k <= 12; k++) {
			for (const s of endlessLineup(k, 5)) expect(s.ace === true).toBe(s.role === 'boss');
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
			// Wave 4 and 5 (k 1, 2) one, wave 6 on (k 3) two, wave 11 on (k 8, #1953) three; every endless wave has escorts enough.
			expect(mixed.filter((s) => s.role === 'armour').length).toBe(k < 3 ? 1 : k < 8 ? 2 : 3);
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

describe('the Male Power Armor (#2047)', () => {
	it("wears one of wave 2's two pods, the last, never the lead's or wave 1's intruder", () => {
		expect(withSuits(LINEUP[0]!, 0)).toEqual(LINEUP[0]);
		const slots = withSuits(LINEUP[1]!, 1);
		expect(slots.map((s) => [s.role, s.look])).toEqual([
			['officer', undefined],
			['tactical', undefined],
			['tactical', 'battlesuit']
		]);
		// A look only: as many foes, as tough.
		expect(waveStrength(slots)).toBe(waveStrength(LINEUP[1]!));
		expect(withSuits([SLOTS.tactical], 5)).toEqual([SLOTS.tactical]);
	});

	it('takes every other pod escort from the back, and nothing but pods', () => {
		const pods = [SLOTS.tactical, SLOTS.tactical, SLOTS.tactical, SLOTS.officer, SLOTS.tactical];
		expect(withSuits(pods, 4).map((s) => s.look ?? s.role)).toEqual([
			'tactical',
			'battlesuit',
			'tactical',
			'officer',
			'battlesuit'
		]);
		expect(withSuits(LINEUP[2]!, 2)).toEqual(LINEUP[2]);
	});

	it('keeps every endless wave its count, its roles and its strength', () => {
		for (let k = 1; k <= 20; k++) {
			const plain = withRau(endlessLineup(k, 11), LINEUP.length - 1 + k);
			const suited = withSuits(plain, LINEUP.length - 1 + k);
			expect(suited.map((s) => s.role)).toEqual(plain.map((s) => s.role));
			expect(waveStrength(suited)).toBe(waveStrength(plain));
		}
	});

	it('carries its look onto the foe it drops', () => {
		const slot = withSuits(LINEUP[1]!, 1)[2]!;
		expect(dropFoe(slot, 2, breach, 0, WAVES).look).toBe('battlesuit');
		expect(dropFoe(SLOTS.tactical, 1, breach, 0, WAVES).look).toBeUndefined();
	});

	it('?sdfoes=off is the kill switch: the waves as before', () => {
		expect(pickSdFoes('')).toBe(true);
		expect(pickSdFoes('?sdfoes=on')).toBe(true);
		expect(pickSdFoes('?sdfoes=off')).toBe(false);
		const off = withSdFoesSwitch(WAVES, '?sdfoes=off')!;
		expect(off.sdfoes).toBe(false);
		expect(withSdFoesSwitch(WAVES, '')).toBe(WAVES);
		expect(withSdFoesSwitch(null, '?sdfoes=off')).toBeNull();
		const waves = createWaves(WAVES);
		expect(waveFoes(off, 1, waves)).toEqual(LINEUP[1]);
		// Read with the waves' own words, as the run's rules read them.
		expect(pickWaves('?sdfoes=off')!.sdfoes).toBe(false);
		expect(pickWaves('?siege=off&sdfoes=off')).toMatchObject({ siege: false, sdfoes: false });
		expect(pickWaves('')).toBe(WAVES);
		expect(waveFoes(WAVES, 1, waves)[2]!.look).toBe('battlesuit');
	});
});

describe('endless climb v2 (#1953)', () => {
	const wave = (k: number) => LINEUP.length + k;
	const foes = (k: number, seed = 5) => withRau(endlessLineup(k, seed), wave(k) - 1);
	const count = (k: number, role: string) => foes(k).filter((s) => s.role === role).length;

	it('a boss leads every endless wave', () => {
		for (let k = 1; k <= 40; k++) {
			const slots = foes(k);
			expect(slots[0]!.role).toBe('boss');
			expect(slots.filter((s) => s.role === 'boss')).toHaveLength(1);
			expect(slots.length).toBeLessThanOrEqual(ENDLESS.cap);
		}
	});

	it('flies green Raus 1 from wave 3, 2 from wave 6, 3 from wave 11, inside the cap', () => {
		expect([0, 1, 2, 4, 5, 9, 10, 30].map((i) => rauCount(i))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
		for (let k = 1; k <= 40; k++) {
			const n = wave(k);
			expect(count(k, 'armour')).toBe(n < 6 ? 1 : n < 11 ? 2 : 3);
			expect(count(k, 'siege')).toBe(n < 9 ? 1 : 2);
		}
	});

	it('grows the boss’s barrage a salvo every third endless wave, up to 4', () => {
		expect([1, 2, 3, 5, 6, 8, 9, 12, 40].map((k) => bossBarrage(k))).toEqual([
			1, 1, 2, 2, 3, 3, 4, 4, 4
		]);
		expect(endlessLineup(1, 5)[0]!.bay).toBeUndefined();
		expect(endlessLineup(9, 5)[0]!.bay).toBe(4);
		expect(
			endlessLineup(9, 5)
				.slice(1)
				.every((s) => s.bay === undefined)
		).toBe(true);
		expect(dropFoe(endlessLineup(6, 5)[0]!, 0, breach, 0, WAVES).bay).toBe(3);
	});

	it('keeps the plateau and the edge as they were: one number on the slot', () => {
		expect(plateauOf()).toBe(11);
		expect(edgeOf(11)).toBe(0);
		expect(edgeOf(12)).toBe(1);
		expect(pickWaves('?endlessboss=fifth')).toEqual(pickWaves(''));
	});
});

describe('one boss an endless wave (#2010)', () => {
	it('leads every endless wave with exactly one boss, the ace, over a long climb', () => {
		for (const seed of [1, 7, 99])
			for (let k = 1; k <= 40; k++) {
				const slots = endlessLineup(k, seed);
				expect(slots.filter((s) => s.role === 'boss')).toHaveLength(1);
				expect(slots[0]).toMatchObject({ role: 'boss', ace: true });
			}
	});
});

describe('gradual enemy arrivals (#2200)', () => {
	const gradual = () => pickWaves('?arrivals=gradual')!;
	const endless = (seed = 7): Waves => ({
		index: 2,
		phase: 'fighting',
		phaseMs: 0,
		escorts: [],
		endless: { seed }
	});
	const foesAt = (waveNum: number, seed = 7, tuning = gradual()) =>
		waveFoes(tuning, waveNum - 1, endless(seed));

	it('ships behind ?arrivals=gradual, defaulting to Today', () => {
		expect(pickWaves('')).toBe(WAVES);
		expect(pickWaves('?arrivals=today')).toBe(WAVES);
		expect(pickWaves('?arrivals=gradual')?.gradual).toBe(true);
	});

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
		expect(foesAt(12)).toEqual([
			{ ...SLOTS.boss, ace: true },
			SLOTS.tactical,
			SLOTS.tactical
		]);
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
