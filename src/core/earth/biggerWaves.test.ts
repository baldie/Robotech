// Earth's endless waves with the bigger Invid as a whole (#3414): Soldier (#3424), Shock Trooper (#3425),
// and Enforcer (#3426) entering in order, scaling cleanly past the cap, and staying inside the Earth board's limits.
import { describe, expect, it } from 'vitest';
import { TIERS } from '../combat/damage';
import { buildCityRules } from '../net/cityRules';
import { startRun } from '../net/start';
import { placePilot } from '../onfoot/placePilot';
import { code, hands } from '../players/hands.checks';
import { applyHit, endlessRun, quitRun, stepRun, type Run, type RunRules } from '../run';
import { killsMost, postRefusal, rankOnBoard, type ScorePost } from '../score/board';
import { scoreOf } from '../score/score';
import { LINEUP } from '../waves/waves';
import { ENFORCER, enforcerAt } from './enforcer';
import { HUES } from './royal';
import { invidHull, SCOUT_EDGE, scoutAt, scoutUp, withEdge, type Scout } from './scout';
import { dataOf, townOf } from './scout.checks';
import { SOLDIER, soldierAt } from './soldier';
import { TROOPER, trooperAt } from './trooper';
import {
	blackCount,
	CAP_OUT,
	CAP_ROYALS,
	EARTH_WAVES,
	enforcerCount,
	greenCount,
	invidCount,
	invidEdge,
	pinkCount,
	soldierCount,
	trooperCount
} from './waveCounts';

const OPEN = '&saddlegun=off';
const { sim, world } = townOf(5, OPEN);
const rulesFor = (words: string): RunRules =>
	buildCityRules(dataOf(5, `${OPEN}${words}`), code, { sim });
const begin = (r: RunRules, draw = 0): Run =>
	startRun(r, { from: 'deck', speed: 0, stages: [], draw });
const STILL = hands();
const READY = hands({ ready: () => true });

const kindOf = (s: Scout) => s.kind ?? 'scout';

function killWave(run: Run, r: RunRules): Run {
	let now = run;
	for (let round = 0; round < 10 && now.waves?.phase === 'fighting'; round++) {
		for (const s of now.scouts ?? []) {
			if (!scoutUp(s)) continue;
			// Hit with enough damage to drop even heavily scaled endless hulls in one blow.
			now = applyHit(
				now,
				{
					victim: { kind: 'scout', id: s.id },
					damage: Math.max(TIERS.leader * 10, s.health.max * 4)
				},
				r
			).run;
		}
		// Step until reserves drop in or every wreck finishes falling and the wave clears into quiet/won.
		for (let t = 0; t < 60 * 15 && now.waves?.phase === 'fighting'; t++) {
			now = stepRun(now, STILL, r).run;
			if ((now.scouts ?? []).some((s) => !s.guest && scoutUp(s))) break;
		}
	}
	return now;
}

describe("Earth's endless waves with all bigger Invid (#3414)", () => {
	it('has every wave as the table counts it, without a bigger word, and every Invid of it alive past the hull-scaling threshold (#4358)', () => {
		expect([soldierCount(2), trooperCount(3), enforcerCount(5)]).toEqual([1, 2, 1]);
		for (let wave = 1; wave <= 20; wave++) {
			const idx = wave - 1;
			const r = rulesFor(`&at=chase&wave=${wave}`);
			const run = begin(r);
			const all = run.scouts ?? [];
			const queued = run.waves?.invidReserve?.queue.length ?? 0;
			expect(all.length + queued, `wave ${wave} total count`).toBe(invidCount(idx));
			expect(all.length, `wave ${wave} out at once`).toBeLessThanOrEqual(CAP_OUT);
			expect(
				all.filter((s) => s.kind === 'royalCommand').length,
				`wave ${wave} royals out at once`
			).toBeLessThanOrEqual(CAP_ROYALS);
			expect(new Set(all.map((s) => s.id)).size, `wave ${wave} unique ids`).toBe(all.length);
			expect(
				all.filter((s) => s.kind === 'soldier'),
				`wave ${wave} soldiers`
			).toHaveLength(soldierCount(idx));
			expect(
				all.filter((s) => s.kind === 'shockTrooper'),
				`wave ${wave} troopers`
			).toHaveLength(trooperCount(idx));
			expect(
				all.filter((s) => s.kind === 'enforcer'),
				`wave ${wave} enforcers`
			).toHaveLength(enforcerCount(idx));
			expect(
				all.filter((s) => s.royal?.hue === 'pink'),
				`wave ${wave} pink`
			).toHaveLength(pinkCount(idx));
			expect(
				all.filter((s) => s.royal?.hue === 'green'),
				`wave ${wave} green`
			).toHaveLength(greenCount(idx));
			expect(
				all.filter((s) => s.royal?.hue === 'black').length +
					(run.waves?.invidReserve?.queue.filter((e) => e === 'black').length ?? 0),
				`wave ${wave} black`
			).toBe(blackCount(idx));
			// Every spawned Invid spawns alive; Royal Command Battloids climb from wave 17 (#4360), ground Invid stay base.
			const edge = invidEdge(idx);
			for (const s of all) {
				expect(scoutUp(s), `wave ${wave} ${kindOf(s)} alive`).toBe(true);
				expect(s.health.max, `wave ${wave} ${kindOf(s)} max hp`).toBeGreaterThan(0);
				expect(s.health.left, `wave ${wave} ${kindOf(s)} full hp`).toBe(s.health.max);
				if (edge > 0 && s.royal) {
					expect(s.health.max, `wave ${wave} ${s.royal.hue} scaled`).toBeGreaterThan(
						HUES[s.royal.hue].health
					);
				}
				if (s.trooper) {
					expect(s.trooper.health, `wave ${wave} trooper tracked hp`).toBe(s.health.left);
				}
			}
		}
	});

	it('scales fractional Soldier health smoothly past hullFrom without rounding to zero or jumping abruptly', () => {
		expect(invidHull(SOLDIER.health, 0)).toBe(SOLDIER.health);
		expect(invidHull(SOLDIER.health, SCOUT_EDGE.hullFrom - 1)).toBe(SOLDIER.health);
		const at5 = invidHull(SOLDIER.health, SCOUT_EDGE.hullFrom);
		const at6 = invidHull(SOLDIER.health, SCOUT_EDGE.hullFrom + 1);
		const at8 = invidHull(SOLDIER.health, SCOUT_EDGE.hullFrom + 3);
		expect(at5).toBeCloseTo(SOLDIER.health * 1.1, 4);
		expect(at6).toBeCloseTo(SOLDIER.health * 1.2, 4);
		expect(at8).toBeCloseTo(SOLDIER.health * 1.4, 4);
		// Integer tiers remain rounded integers as before.
		expect(invidHull(TIERS.grunt, SCOUT_EDGE.hullFrom)).toBe(7);
		expect(invidHull(TROOPER.health, SCOUT_EDGE.hullFrom)).toBe(13);
		expect(invidHull(ENFORCER.health, SCOUT_EDGE.hullFrom)).toBe(86);
		// Shock Trooper record keeps its tracked health in sync when edged.
		const edgedTrooper = withEdge(trooperAt(world, { x: 0, z: 420 }, 0, 1), SCOUT_EDGE.hullFrom);
		expect(edgedTrooper.health.max).toBe(13);
		expect(edgedTrooper.trooper!.health).toBe(13);
	});

	it('scores every bigger Invid above a Scout, and tougher types above softer ones', () => {
		const ms = 20_000;
		const r = rulesFor('&at=chase&wave=9');
		const base = placePilot(begin(r), r, { x: 0, y: 0, z: 560 }, 0);
		const scoreOne = (foe: Scout) => {
			const staged: Run = {
				...base,
				waves: { ...base.waves!, kills: 0, scouts: 0, worth: 0 },
				scouts: [foe]
			};
			const hit = applyHit(
				staged,
				{ victim: { kind: 'scout', id: foe.id }, damage: foe.health.max * 4 },
				r
			).run;
			const after = stepRun(hit, STILL, r).run;
			const w = after.waves!;
			return {
				kills: w.kills ?? 0,
				scouts: w.scouts ?? 0,
				worth: w.worth ?? 0,
				score: scoreOf({ kills: w.kills ?? 0, scouts: w.scouts ?? 0, worth: w.worth ?? 0, ms })
			};
		};
		const scout = scoreOne(scoutAt(world, { x: 0, z: 0 }, 0, 1));
		const soldier = scoreOne(soldierAt(world, { x: 0, z: 0 }, 0, 2));
		const trooper = scoreOne(trooperAt(world, { x: 0, z: 420 }, 0, 3));
		const enforcer = scoreOne(enforcerAt(world, { x: 0, z: 0 }, 0, 4));
		expect(scout).toMatchObject({ kills: 1, scouts: 1, worth: TIERS.grunt });
		expect(soldier).toMatchObject({ kills: 1, scouts: 0, worth: TIERS.grunt });
		expect(trooper).toMatchObject({ kills: 1, scouts: 0, worth: TROOPER.health });
		expect(enforcer).toMatchObject({ kills: 1, scouts: 0, worth: ENFORCER.health });
		expect(soldier.score).toBeGreaterThan(scout.score);
		expect(trooper.score).toBeGreaterThan(soldier.score);
		expect(enforcer.score).toBeGreaterThan(trooper.score);
	});

	it('plays through wave 20 (the heaviest, with Soldier, Shock Troopers, Enforcer and both Royal Command Battloids) by default and produces a RunOver accepted by the Earth score board (#3745, #4358)', () => {
		const r = rulesFor('&at=chase');
		const city = {
			kills: LINEUP.flat().length,
			worth: LINEUP.flat().length * TIERS.grunt,
			ms: 240_000
		};
		let run = startRun(r, { from: 'deck', speed: 0, stages: [], draw: 0, carried: city });
		run = placePilot(run, r, { x: 0, y: 0, z: 560 }, 0);
		// Clear waves 1..20 (Victory -> endless after wave 8, all kinds together in every third from wave 11).
		for (let wave = 1; wave <= 20; wave++) {
			expect(run.waves!.index, `wave ${wave} index`).toBe(wave - 1);
			if (wave === 20) {
				const kinds = new Set((run.scouts ?? []).map((s) => s.kind ?? 'scout'));
				expect(kinds).toEqual(new Set(['royalCommand']));
				expect((run.scouts ?? []).filter((s) => s.royal?.hue === 'pink')).toHaveLength(1);
				expect((run.scouts ?? []).filter((s) => s.royal?.hue === 'green')).toHaveLength(1);
				expect((run.scouts ?? []).filter((s) => s.royal?.hue === 'black')).toHaveLength(2);
			}
			run = killWave(run, r);
			if (wave === EARTH_WAVES) {
				expect(run.waves!.phase).toBe('won');
				run = endlessRun(run);
			}
			expect(run.waves!.phase, `wave ${wave} cleared`).toBe('quiet');
			if (wave < 20) {
				run = stepRun(run, READY, r).run;
				run = stepRun(run, STILL, r).run;
				expect(run.waves!.phase, `wave ${wave + 1} fighting`).toBe('fighting');
			}
		}
		// Advance clock enough for realistic pace, then end the endless run and submit to the Earth board.
		const over = stepRun(quitRun({ ...run, clock: Math.max(run.clock, 900_000) }), STILL, r).over!;
		expect(over).toBeDefined();
		expect(over.wave).toBe(20);
		expect(over.kills).toBe(killsMost(20, 'earth'));
		const post: ScorePost = {
			name: 'Rand',
			kills: over.kills,
			scouts: over.scouts,
			worth: over.worth,
			ms: over.ms,
			wave: over.wave,
			build: '#3745'
		};
		expect(postRefusal(post, 'earth')).toBeNull();
		// One extra bigger-Invid kill (fewer Scouts, same total) or one extra total kill is refused.
		expect(postRefusal({ ...post, scouts: post.scouts! - 1 }, 'earth')).toBe('kills');
		expect(
			postRefusal({ ...post, kills: post.kills + 1, worth: post.worth + TIERS.grunt }, 'earth')
		).toBe('kills');
		const ranked = rankOnBoard([], {
			id: 'w20',
			name: post.name,
			score: scoreOf(post),
			kills: post.kills,
			ms: Math.round(post.ms),
			wave: post.wave,
			date: '2026-12-29T00:00:00.000Z',
			build: post.build
		});
		expect(ranked.rank).toBe(1);
		expect(ranked.entries[0]!.score).toBe(over.score);
	}, 30_000);
});
