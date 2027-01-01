// Endless climb on Earth (#4360), written first: Scouts trade up into stronger Invid until
// wave 16+ is all Royal Command Battloids (4 out at once, back to back from the sky),
// Battloids climb from wave 17 with undiminished warnings, Scouts stay fodder, co-op scales
// by half a wave per extra player, and board / music / Regis move with it.
import { describe, expect, it } from 'vitest';
import { invidThreat, MUSIC_MOMENT_IDLE, stepMusicMoment } from '../audio/musicMoment';
import { TIERS } from '../combat/damage';
import { STEP_MS } from '../loop';
import { coopRules } from '../net/mp/hostedWorld';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { createWorld, joinWorld, seatOf, stepWorld, withSeat, type World } from '../players/world';
import { applyHit, stepRun, type Run, type RunInput, type RunRules } from '../run';
import { killsMost, postRefusal, type ScorePost } from '../score/board';
import { LINEUP } from '../waves/waves';
import { ENFORCER } from './enforcer';
import {
	begin,
	hidden,
	killAll,
	play,
	READY,
	rulesFor,
	STILL,
	up,
	world
} from './invidWaves.checks';
import { pickOpening } from './invidWaves';
import { chosen, holds, QUIET, spoken, type Regis } from './regis';
import { HIVE } from './hive';
import { HUES, ROYAL, royalAt, type RoyalHue } from './royal';
import { watch } from './royal.checks';
import { scoutUp, type Scout } from './scout';
import { at } from './scout.checks';
import { skyRules, skyRun } from './skyfall.checks';
import { SOLDIER } from './soldier';
import { TROOPER } from './trooper';
import { invidCount } from './waveCounts';

const climbing = rulesFor('&at=chase&wave=9');
/** The rules `?wave=` gives for `wave`, in one town for all of them: building a town each is most of a test's time. */
const onWave = (wave: number): RunRules => ({
	...climbing,
	invid: { ...climbing.invid!, opening: pickOpening(`?wave=${wave}`) }
});

const kindKey = (s: Scout): string => s.royal?.hue ?? s.kind ?? 'scout';

function tallyKinds(scouts: readonly Scout[]): Record<string, number> {
	const out: Record<string, number> = {};
	for (const s of scouts) {
		const k = kindKey(s);
		out[k] = (out[k] ?? 0) + 1;
	}
	return out;
}

/** Kills every living wave Invid in `run` until the wave clears into quiet/won, returning every spawned Invid seen. */
function clearWaveWithReserves(
	start: Run,
	r: RunRules
): { readonly run: Run; readonly seen: readonly Scout[] } {
	let run = start;
	const seen = new Map<number, Scout>();
	for (const s of run.scouts ?? []) if (!s.guest) seen.set(s.id, s);
	for (let round = 0; round < 10 && run.waves?.phase === 'fighting'; round++) {
		for (const s of run.scouts ?? []) {
			if (s.guest || !scoutUp(s)) continue;
			seen.set(s.id, s);
			run = applyHit(
				run,
				{
					victim: { kind: 'scout', id: s.id },
					damage: Math.max(TIERS.leader * 10, s.health.max * 4)
				},
				r
			).run;
		}
		for (let t = 0; t < 60 && run.waves?.phase === 'fighting'; t++) {
			run = stepRun(run, STILL, r).run;
			for (const s of run.scouts ?? []) if (!s.guest && !seen.has(s.id)) seen.set(s.id, s);
			if (up(run).some((s) => !s.guest)) break;
		}
	}
	return { run, seen: [...seen.values()] };
}

/** Expected full roster for waves 9..17 from #4360's table. */
const ENDLESS_TABLE: Readonly<Record<number, Record<string, number>>> = {
	9: { scout: 12, soldier: 1, shockTrooper: 1, enforcer: 1, black: 1 },
	10: { scout: 10, soldier: 2, shockTrooper: 2, enforcer: 1, black: 1 },
	11: { scout: 8, soldier: 2, shockTrooper: 3, enforcer: 1, pink: 1, green: 1 },
	12: { scout: 6, soldier: 2, shockTrooper: 3, enforcer: 2, black: 2 },
	13: { scout: 4, soldier: 2, shockTrooper: 3, enforcer: 2, black: 3 },
	14: { scout: 2, soldier: 1, shockTrooper: 3, enforcer: 2, pink: 1, green: 1, black: 2 },
	15: { shockTrooper: 2, enforcer: 2, black: 6 },
	16: { pink: 1, green: 1, black: 8 },
	17: { pink: 1, green: 1, black: 8 }
};

describe('Earth endless climb table (#4360)', () => {
	it('sends waves 9 to 17 as in the table when opened with Start on Wave # (?wave=N)', () => {
		for (const [waveStr, expected] of Object.entries(ENDLESS_TABLE)) {
			const wave = Number(waveStr);
			const r = onWave(wave);
			const start = placePilot(begin(r), r, { x: 0, y: 0, z: 560 }, 0);
			const { run, seen } = clearWaveWithReserves(start, r);
			expect(run.waves!.phase, `wave ${wave} cleared`).toBe('quiet');
			expect(tallyKinds(seen), `wave ${wave} roster`).toEqual(expected);
			const total = Object.values(expected).reduce((a, b) => a + b, 0);
			expect(invidCount(wave - 1), `wave ${wave} invidCount`).toBe(total);
		}
	}, 30_000);

	it('in wave 16 holds at 4 Battloids out at once and sends a 5th only when one has fallen, never a second Sera or Corg', () => {
		const r = rulesFor('&at=chase&wave=16');
		let run = placePilot(begin(r), r, { x: 0, y: 0, z: 560 }, 0);
		// Initial 4 out at once: pink, green, and 2 black.
		expect(up(run)).toHaveLength(4);
		expect(tallyKinds(up(run))).toEqual({ pink: 1, green: 1, black: 2 });
		// Stepping with all 4 alive never sends a 5th.
		run = play(run, 2, STILL, () => {}, r);
		expect(up(run)).toHaveLength(4);
		expect(run.scouts!.length).toBe(4);
		// Kill one Battloid -> a 5th (black) comes down from the sky.
		const target = up(run).find((s) => s.royal?.hue === 'black')!;
		run = applyHit(
			run,
			{ victim: { kind: 'scout', id: target.id }, damage: target.health.max * 2 },
			r
		).run;
		run = play(run, 0.1, STILL, () => {}, r);
		expect(up(run)).toHaveLength(4);
		expect(run.scouts!.length).toBe(5);
		const fifth = run.scouts![4]!;
		expect(fifth.royal?.hue).toBe('black');
		expect(fifth.position.y).toBeGreaterThan(40);
		// Clear the remaining Battloids one by one: never more than 4 up, never 2 pink or 2 green.
		for (let i = 0; i < 9; i++) {
			const victim = up(run)[0]!;
			run = applyHit(
				run,
				{ victim: { kind: 'scout', id: victim.id }, damage: victim.health.max * 2 },
				r
			).run;
			run = play(run, 0.1, STILL, () => {}, r);
			const alive = up(run);
			expect(alive.length).toBeLessThanOrEqual(4);
			expect(alive.filter((s) => s.royal?.hue === 'pink').length).toBeLessThanOrEqual(1);
			expect(alive.filter((s) => s.royal?.hue === 'green').length).toBeLessThanOrEqual(1);
		}
		expect(run.waves!.phase).toBe('quiet');
		expect(run.waves!.kills).toBe(10);
	});

	it('with a hive (#4365), sends the wave and its reserve out by the crown of it', () => {
		const r = skyRules(5, '&alphahives=on&wave=16&death=off');
		const ours = (run: Run) => up(run).filter((s) => !s.guest);
		const atCrown = ({ position: p }: Scout) => {
			expect([p.x, p.z]).toEqual([r.hive!.at.x, r.hive!.at.z]);
			expect(p.y).toBeGreaterThanOrEqual(HIVE.launch.up);
		};
		let run = skyRun(r);
		expect(ours(run)).toHaveLength(4);
		ours(run).forEach(atCrown);
		run = play(run, 3, STILL, () => {}, r);
		const first = ours(run).map((s) => s.id);
		const shot = ours(run)[0]!;
		const hit = { victim: { kind: 'scout', id: shot.id }, damage: shot.health.max * 2 } as const;
		run = applyHit(run, hit, r).run;
		let next: Scout | undefined;
		for (let t = 0; t < 10 && !next; t++) {
			run = stepRun(run, STILL, r).run;
			next = ours(run).find((s) => !first.includes(s.id));
		}
		atCrown(next!);
	});

	it('switches from the new climb to the old flat endless mix and Scout edge with ?earthendless=old (sim)', () => {
		const climbed = begin(rulesFor('&at=chase&wave=10'));
		expect(tallyKinds(up(climbed))).toEqual(ENDLESS_TABLE[10]);
		expect(up(climbed).every((s) => !s.edge)).toBe(true);
		const r = rulesFor('&at=chase&wave=10&earthendless=old');
		const start = begin(r);
		expect(tallyKinds(up(start))).toEqual({
			scout: 10,
			soldier: 2,
			shockTrooper: 3,
			enforcer: 1
		});
		expect(up(start).every((s) => s.edge === 1)).toBe(true);
	});
});

describe('Battloid scaling from wave 17 and Scouts staying fodder (#4360)', () => {
	it('a Scout in wave 14 or wave 15 (?bigger=off) is the same Scout as in wave 2, and ground Invid never scale', () => {
		const w2 = begin(rulesFor('&at=chase&wave=2'));
		const w14 = begin(rulesFor('&at=chase&wave=14'));
		const w15Scouts = begin(rulesFor('&at=chase&wave=15&bigger=off'));
		const scout2 = up(w2).find((s) => !s.kind)!;
		const scout14 = up(w14).find((s) => !s.kind)!;
		const scout15 = up(w15Scouts).find((s) => !s.kind)!;
		for (const s of [scout14, scout15]) {
			expect(s.edge ?? 0).toBe(0);
			expect(s.health.max).toBe(scout2.health.max);
			expect(s.health.max).toBe(TIERS.grunt);
		}
		// Ground Invid in wave 14 keep base health (no endless hull scaling).
		expect(up(w14).find((s) => s.kind === 'soldier')!.health.max).toBe(SOLDIER.health);
		expect(up(w14).find((s) => s.kind === 'shockTrooper')!.health.max).toBe(TROOPER.health);
		expect(up(w14).find((s) => s.kind === 'enforcer')!.health.max).toBe(ENFORCER.health);
	});

	it('makes Battloids 10% tougher per wave from wave 17 on, with no ceiling', () => {
		const hpOf = (wave: number, hue: RoyalHue) => {
			const found = up(begin(onWave(wave))).find((s) => s.royal?.hue === hue);
			expect(found, `wave ${wave} ${hue}`).toBeDefined();
			return found!.health.max;
		};
		expect([hpOf(16, 'pink'), hpOf(16, 'green'), hpOf(16, 'black')]).toEqual([60, 60, 40]);
		expect([hpOf(17, 'pink'), hpOf(17, 'green'), hpOf(17, 'black')]).toEqual([66, 66, 44]);
		expect([hpOf(18, 'pink'), hpOf(18, 'green'), hpOf(18, 'black')]).toEqual([72, 72, 48]);
		expect([hpOf(20, 'pink'), hpOf(20, 'green'), hpOf(20, 'black')]).toEqual([84, 84, 56]);
		expect(hpOf(30, 'black')).toBe(Math.round(40 * (1 + 0.1 * 14)));
	});

	it('cuts wait between Battloid attacks by 5% per wave from wave 17 down to a 60% floor while keeping shot warnings unchanged', () => {
		const HERE = at(0, 0);
		const measureGun = (wave: number, hue: RoyalHue) => {
			const spawned = up(begin(onWave(wave))).find((s) => s.royal?.hue === hue);
			expect(spawned, `wave ${wave} ${hue}`).toBeDefined();
			const placed: Scout = {
				...royalAt(world, { x: -30, z: 0 }, Math.PI / 2, 7, 3, hue),
				...(spawned!.edge ? { edge: spawned!.edge } : {})
			};
			const gunOnly: Scout = {
				...placed,
				royal: { ...placed.royal!, rest: { point: 0, gun: 0, pods: 1e9 } }
			};
			const { steps } = watch(gunOnly, world, 15, () => HERE);
			const warns = steps.filter((s) => s.warns);
			const fires = steps.filter((s) => s.fires);
			expect(fires.length, `wave ${wave} ${hue} fires twice`).toBeGreaterThanOrEqual(2);
			const warnMs = fires[0]!.ms - warns[0]!.ms;
			const restMs = warns[1]!.ms - fires[0]!.ms - ROYAL.gun.afterMs;
			return { warnMs, restMs };
		};
		const measurePods = (wave: number, hue: RoyalHue) => {
			const spawned = up(begin(onWave(wave))).find((s) => s.royal?.hue === hue);
			expect(spawned, `wave ${wave} ${hue}`).toBeDefined();
			const placed: Scout = {
				...royalAt(world, { x: -30, z: 0 }, Math.PI / 2, 7, 3, hue),
				...(spawned!.edge ? { edge: spawned!.edge } : {})
			};
			const podsOnly: Scout = {
				...placed,
				royal: { ...placed.royal!, rest: { point: 0, gun: 1e9, pods: 0 } }
			};
			const { steps } = watch(podsOnly, world, 30, () => HERE);
			const opened = steps.filter((s) => s.warns && s.scout.royal?.act?.kind === 'pods');
			const launched = steps.filter((s) => s.launches);
			expect(opened.length, `wave ${wave} ${hue} pods open twice`).toBeGreaterThanOrEqual(2);
			const firstOpen = opened[0]!;
			const firstLaunch = launched.find((s) => s.ms > firstOpen.ms)!;
			const openWarnMs = firstLaunch.ms - firstOpen.ms;
			const { openMs, everyMs, shutMs } = ROYAL.missiles;
			const loadMs =
				firstOpen.scout.royal!.rest.pods - openMs - HUES[hue].missiles * everyMs - shutMs;
			return { openWarnMs, loadMs };
		};

		const g16 = measureGun(16, 'black');
		const g17 = measureGun(17, 'black');
		const g24 = measureGun(24, 'black');
		const g30 = measureGun(30, 'black');
		// Warning before a shot NEVER gets shorter.
		expect(Math.abs(g16.warnMs - HUES.black.warnMs)).toBeLessThan(2 * STEP_MS);
		expect(Math.abs(g17.warnMs - HUES.black.warnMs)).toBeLessThan(2 * STEP_MS);
		expect(Math.abs(g24.warnMs - HUES.black.warnMs)).toBeLessThan(2 * STEP_MS);
		expect(Math.abs(g30.warnMs - HUES.black.warnMs)).toBeLessThan(2 * STEP_MS);
		// Wait between gun shots drops by 5% at wave 17 and floors at 60% by wave 24.
		expect(g17.restMs).toBeLessThan(g16.restMs - 40);
		expect(Math.abs(g24.restMs - ROYAL.gun.restMs * 0.6)).toBeLessThan(3 * STEP_MS);
		expect(Math.abs(g30.restMs - g24.restMs)).toBeLessThan(2 * STEP_MS);

		const p16 = measurePods(16, 'green');
		const p17 = measurePods(17, 'green');
		const p24 = measurePods(24, 'green');
		const p30 = measurePods(30, 'green');
		// Pod opening warning NEVER gets shorter.
		expect(Math.abs(p16.openWarnMs - ROYAL.missiles.openMs)).toBeLessThan(2 * STEP_MS);
		expect(Math.abs(p30.openWarnMs - ROYAL.missiles.openMs)).toBeLessThan(2 * STEP_MS);
		// Load wait between missile swarms drops 5% per wave down to 60% floor.
		expect(p16.loadMs).toBe(HUES.green.loadMs);
		expect(p17.loadMs).toBe(Math.round(HUES.green.loadMs * 0.95));
		expect(p24.loadMs).toBe(Math.round(HUES.green.loadMs * 0.6));
		expect(p30.loadMs).toBe(Math.round(HUES.green.loadMs * 0.6));
	});
});

describe('Co-op Earth wave scaling (#4360)', () => {
	it('adds half a wave per extra player, keeps <=16 out at once, allows +1 Battloid per extra player up to 6, and never spawns a second Corg or Sera', () => {
		const r15 = coopRules(rulesFor('&at=chase&wave=15'));
		const s15 = () => hidden(startRun(r15, { from: 'deck', speed: 0, stages: [] }));
		// 2 players advancing from wave 15 lull into wave 16: wave 16 solo is 10 -> 2 players is 15 (pink, green, 13 black), 5 out at once.
		const rLull = coopRules(rulesFor('&at=chase&wave=16'));
		const base16 = () => hidden(startRun(rLull, { from: 'deck', speed: 0, stages: [] }));
		// Start on wave 15 with 2 players, clear it, and enter wave 16 so arrivals runs with 2 players!
		let w2: World = joinWorld(createWorld(s15(), 'ada'), 'ben', s15());
		const step2 = (input: RunInput) => {
			w2 = stepWorld(w2, { ada: input, ben: input }, r15).world;
		};
		// Clear wave 15 completely.
		for (let round = 0; round < 5 && w2.waves!.phase === 'fighting'; round++) {
			w2 = withSeat(w2, 'ada', killAll(seatOf(w2, 'ada')));
			for (let t = 0; t < 10 && w2.waves!.phase === 'fighting'; t++) step2(STILL);
		}
		expect(w2.waves!.phase).toBe('quiet');
		for (let t = 0; t < 6 && w2.waves!.phase === 'quiet'; t++) step2(READY);
		expect(w2.waves).toMatchObject({ index: 15, phase: 'fighting' });
		// 2 players on wave 16: 5 Battloids out at once (pink, green, 3 black), 15 total when cleared.
		expect(up(seatOf(w2, 'ada'))).toHaveLength(5);
		expect(tallyKinds(up(seatOf(w2, 'ada')))).toEqual({ pink: 1, green: 1, black: 3 });

		// 3 players on wave 16: 6 Battloids out at once (cap 6), never 2 pink or 2 green.
		let w3: World = joinWorld(
			joinWorld(createWorld(base16(), 'ada'), 'ben', base16()),
			'cal',
			base16()
		);
		const step3 = (input: RunInput) => {
			w3 = stepWorld(w3, { ada: input, ben: input, cal: input }, rLull).world;
		};
		for (let round = 0; round < 6 && w3.waves!.phase === 'fighting'; round++) {
			w3 = withSeat(w3, 'ada', killAll(seatOf(w3, 'ada')));
			for (let t = 0; t < 10 && w3.waves!.phase === 'fighting'; t++) step3(STILL);
		}
		for (let t = 0; t < 6 && w3.waves!.phase === 'quiet'; t++) step3(READY);
		// Now on wave 17 with 3 players: 2x solo (20 Battloids), 6 out at once (pink, green, 4 black).
		expect(w3.waves).toMatchObject({ index: 16, phase: 'fighting' });
		expect(up(seatOf(w3, 'ada'))).toHaveLength(6);
		expect(tallyKinds(up(seatOf(w3, 'ada')))).toEqual({ pink: 1, green: 1, black: 4 });
	}, 20_000);
});

describe('Score board, music, and Regis move with #4360', () => {
	it('accepts an honest wave 16 Earth run (including black Battloids) on the score board and refuses one over', () => {
		const city = LINEUP.flat().length;
		// Waves 1..8: 74 total (64 scouts, 10 bigger).
		// Waves 9..16: 16+16+16+15+14+12+10+10 = 109 total (42 scouts, 67 bigger).
		const earthTotal = 74 + 109;
		const earthScouts = 64 + 42;
		const kills = city + earthTotal;
		expect(killsMost(16, 'earth')).toBe(kills);
		const honest: ScorePost = {
			name: 'Rand',
			kills,
			scouts: earthScouts,
			worth: kills * TIERS.grunt * 3,
			ms: kills * 5_000,
			wave: 16,
			build: '#4360'
		};
		expect(postRefusal(honest, 'earth')).toBeNull();
		expect(postRefusal({ ...honest, scouts: earthScouts - 1 }, 'earth')).toBe('kills');
		expect(
			postRefusal({ ...honest, kills: kills + 1, worth: honest.worth + TIERS.grunt }, 'earth')
		).toBe('kills');
	});

	it('weights black Battloids below Corg/Sera in music danger and scales wave 17+ Battloids', () => {
		const black = royalAt(world, { x: 20, z: 0 }, 0, 1, 10, 'black');
		const green = royalAt(world, { x: 25, z: 0 }, 0, 2, 10, 'green');
		expect(invidThreat(black)).toBeLessThan(invidThreat(green));
		expect(invidThreat(black)).toBeGreaterThanOrEqual(4);
		expect(invidThreat({ ...black, edge: 5 })).toBeGreaterThan(invidThreat(black));
		// Two black Battloids known around the player trigger earthDanger.
		const lullRules = rulesFor('&at=chase&wave=lull');
		const base = placePilot(begin(lullRules), lullRules, { x: 0, y: 0, z: 0 }, 0);
		const pair = [
			royalAt(world, { x: 24, z: 0 }, 0, 10, 10, 'black'),
			royalAt(world, { x: 24, z: 8 }, 0, 11, 10, 'black')
		];
		const step = stepRun({ ...base, scouts: pair }, STILL, lullRules);
		const m = stepMusicMoment(MUSIC_MOMENT_IDLE, {
			biome: 'earth',
			run: step.run,
			step,
			rules: lullRules
		});
		expect(m.active).toBe('earthDanger');
	});

	it('lets the Regis speak through a black Royal Command Battloid late on, but still never Sera or Corg', () => {
		const ear = at(0, 0);
		const pink = royalAt(world, { x: -20, z: 0 }, 0, 1, 8, 'pink');
		const green = royalAt(world, { x: -20, z: 6 }, 0, 2, 8, 'green');
		const black = royalAt(world, { x: -20, z: -6 }, 0, 3, 8, 'black');
		// Never pink or green alone.
		expect(chosen({ sort: 0.5, which: 0.5 }, [pink, green], [ear])).toBeNull();
		// Black is chosen when no ground Invid are around.
		const picked = chosen({ sort: 0.5, which: 0.5 }, [pink, green, black], [ear]);
		expect(picked?.id).toBe(black.id);
		// Holds the black Battloid still in the air while she speaks.
		const ready: Regis = { ...QUIET, quietMs: 0, restMs: 0 };
		const out = spoken(ready, {
			was: [black],
			now: [{ ...black, alert: { ...black.alert, state: 'spotted', at: ear, sees: true } }],
			down: [],
			ears: [ear],
			wave: { index: 15, fighting: true, seed: 7 }
		});
		expect(out.regis.speaks?.who).toBe(black.id);
		const held = holds(black, out.regis.speaks, [black], world);
		expect(held).not.toBeNull();
		expect(held!.scout.speed).toBe(0);
		expect(held!.scout.royal!.v).toEqual({ x: 0, y: 0, z: 0 });
	});
});
