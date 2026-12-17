import { describe, expect, it } from 'vitest';
import { shieldLook, shieldTint, pickShieldTint } from '../collision/shield';
import { createHealth, DAMAGE, isDown, isSmoking, type Health } from './damage';
import {
	armFoe,
	EDGE_SHIELD,
	edgeShieldHits,
	FOE_SHIELDS,
	pickFoeShields,
	shieldLeft,
	shootShielded,
	type Shielded
} from './foeShield';

const tuning = FOE_SHIELDS.shield;
type Foe = Shielded & { readonly position: { x: number; y: number; z: number } };
const foe = (health: Health = createHealth('grunt')): Foe => ({
	health,
	position: { x: 0, y: 0, z: 0 }
});
const player = { x: 0, y: 0, z: -100 };

/** Fires `n` single hits of `damage`, `gapMs` apart from `startMs`: the foe after, and the totals. */
function volley(f: Foe, n: number, damage: number, startMs = 0, gapMs = 50) {
	let absorbed = 0;
	let hull = 0;
	const events: string[] = [];
	for (let i = 0; i < n; i++) {
		const shot = shootShielded(f, 1, damage, player, startMs + i * gapMs, tuning);
		f = shot.foe;
		absorbed += shot.absorbed;
		hull += shot.hull;
		events.push(...(shot.events as string[]));
	}
	return { foe: f, absorbed, hull, events };
}

describe('the shield tint (#796)', () => {
	it('reads blue, then yellow, then red as it drains', () => {
		expect(shieldTint(1)).toBe('blue');
		expect(shieldTint(0.8)).toBe('blue');
		expect(shieldTint(2 / 3)).toBe('blue');
		expect(shieldTint(4 / 6)).toBe('blue');
		expect(shieldTint(0.6)).toBe('yellow');
		expect(shieldTint(0.4)).toBe('yellow');
		expect(shieldTint(1 / 3)).toBe('yellow');
		expect(shieldTint(0.2)).toBe('red');
		expect(shieldTint(0)).toBe('red');
	});

	it('has ?shieldtint=off as its kill switch', () => {
		expect(pickShieldTint('')).toBe(true);
		expect(pickShieldTint('?shieldtint=on')).toBe(true);
		expect(pickShieldTint('?shieldtint=off')).toBe(false);
		expect(pickShieldTint('?shieldtint=0')).toBe(false);
	});
});

describe("the foes' shields (#796)", () => {
	it('ships on, with ?foeshields=off its kill switch', () => {
		expect(pickFoeShields('')).toBe(FOE_SHIELDS);
		expect(pickFoeShields('?foeshields=off')).toBeNull();
		expect(Object.values(FOE_SHIELDS.models).every(Boolean)).toBe(true);
	});

	it('carves the shield out of the hits-to-kill, never adds to them', () => {
		for (const tier of ['grunt', 'heavy', 'leader'] as const) {
			const bare = createHealth(tier);
			const armed = armFoe(foe(bare), FOE_SHIELDS);
			const capacity = armed.shield!.capacity!;
			expect(capacity + armed.health.max).toBe(bare.max);
			expect(armed.health.left).toBe(armed.health.max);
			expect(capacity).toBeCloseTo(bare.max * FOE_SHIELDS.share, 9);
			// Once armed it stays as it is.
			expect(armFoe(armed, FOE_SHIELDS)).toBe(armed);
		}
		expect(armFoe(foe(), FOE_SHIELDS).shield!.capacity).toBe(2);
		expect(armFoe(foe(), FOE_SHIELDS).health.max).toBe(4);
	});

	it('takes rounds on the shield first, then the hull: a grunt still pops to 48 rounds', () => {
		const armed = armFoe(foe(), FOE_SHIELDS);
		const shieldHits = volley(armed, 16, DAMAGE.round);
		expect(shieldHits.absorbed).toBe(16);
		expect(shieldHits.hull).toBe(0);
		expect(shieldHits.events).toEqual([]);
		expect(shieldHits.foe.health).toEqual(armed.health);
		expect(shieldLeft(shieldHits.foe.shield!, 16 * 50, tuning)).toBeCloseTo(0, 9);
		const rest = volley(shieldHits.foe, 32, DAMAGE.round, 16 * 50);
		expect(rest.absorbed).toBe(0);
		expect(rest.hull).toBe(32);
		expect(isDown(rest.foe.health)).toBe(true);
		expect(rest.events.at(-1)).toBe('killed');
		expect(rest.events.filter((e) => e === 'smoking')).toHaveLength(1);
	});

	it('passes what a missile has left over to the hull: a grunt still pops to two', () => {
		const armed = armFoe(foe(), FOE_SHIELDS);
		const first = shootShielded(armed, 1, DAMAGE.missile, player, 0, tuning);
		expect(first.absorbed).toBe(1);
		expect(first.hull).toBe(1);
		expect(first.foe.health.left).toBe(3);
		const second = shootShielded(first.foe, 1, DAMAGE.missile, player, 100, tuning);
		expect(second.events).toEqual(['killed']);
	});

	it('takes as many hits on a heavy and on the boss as before', () => {
		for (const [tier, missiles] of [
			['heavy', 6],
			['leader', 20]
		] as const) {
			const shot = volley(armFoe(foe(createHealth(tier)), FOE_SHIELDS), missiles, DAMAGE.missile);
			expect(isDown(shot.foe.health)).toBe(true);
			const short = volley(
				armFoe(foe(createHealth(tier)), FOE_SHIELDS),
				missiles - 1,
				DAMAGE.missile
			);
			expect(isDown(short.foe.health)).toBe(false);
		}
	});

	it('flares on the side the fire came from; a missile that breaks it flares in full', () => {
		const shot = shootShielded(armFoe(foe(), FOE_SHIELDS), 1, DAMAGE.missile, player, 0, tuning);
		const look = shieldLook(shot.foe.shield!, 0, tuning);
		expect(look.flare).toBeGreaterThan(0);
		expect(look.direction.z).toBeCloseTo(-1, 9);
		// The missile broke it: it flares in full, red, once.
		expect(look.flare).toBe(1);
		expect(shieldTint(look.charge)).toBe('red');
		expect(shieldLook(shot.foe.shield!, tuning.flareMs, tuning).shell).toBe(0);
		const round = shootShielded(armFoe(foe(), FOE_SHIELDS), 1, DAMAGE.round, player, 0, tuning);
		expect(shieldLook(round.foe.shield!, 0, tuning).flare).toBeLessThan(look.flare);
	});

	it('tints its flare blue, yellow, then red as rounds drain it', () => {
		let f = armFoe(foe(), FOE_SHIELDS);
		const tints: string[] = [];
		for (let i = 0; i < 15; i++) {
			f = shootShielded(f, 1, DAMAGE.round, player, i * 50, tuning).foe;
			const look = shieldLook(f.shield!, i * 50, tuning);
			const tint = shieldTint(look.charge);
			if (tints.at(-1) !== tint) tints.push(tint);
		}
		expect(tints).toEqual(['blue', 'yellow', 'red']);
	});

	it('refills once left alone, and any hit, shield or hull, restarts the wait', () => {
		const emptied = volley(armFoe(foe(), FOE_SHIELDS), 17, DAMAGE.round);
		expect(emptied.hull).toBe(1);
		const lastHit = 16 * 50;
		const s = emptied.foe.shield!;
		expect(shieldLeft(s, lastHit + tuning.regenDelayMs - 1, tuning)).toBe(0);
		expect(shieldLeft(s, lastHit + tuning.regenDelayMs + tuning.regenMs / 2, tuning)).toBeCloseTo(
			1,
			9
		);
		expect(shieldLeft(s, lastHit + tuning.regenDelayMs + tuning.regenMs, tuning)).toBe(2);
		// A hull hit with the shield down holds the refill all the same.
		const held = shootShielded(emptied.foe, 1, DAMAGE.round, player, lastHit + 2000, tuning).foe;
		expect(shieldLeft(held.shield!, lastHit + tuning.regenDelayMs + 100, tuning)).toBe(0);
		// ...and the refilled shield takes the next hits again.
		const back = shootShielded(
			held,
			1,
			DAMAGE.round,
			player,
			lastHit + 2000 + tuning.regenDelayMs + tuning.regenMs,
			tuning
		);
		expect(back.absorbed).toBe(1);
		expect(back.hull).toBe(0);
	});

	it('leaves a bare foe, and a foe already down, as they are', () => {
		const bare = foe();
		expect(shootShielded(bare, 3, DAMAGE.round, player, 0, tuning).foe).toBe(bare);
		const dead = armFoe(foe({ max: 6, left: 0 }), FOE_SHIELDS);
		const shot = shootShielded(dead, 3, DAMAGE.missile, player, 0, tuning);
		expect(shot.absorbed + shot.hull).toBe(0);
		expect(isSmoking(shot.foe.health)).toBe(false);
	});
});

describe('the endless climb’s shield step (#1953)', () => {
	const rau = (
		edge?: number,
		role: 'armour' | 'boss' | 'officer' | 'siege' | 'tactical' = 'armour'
	) => ({
		...foe(createHealth('heavy')),
		role,
		...(edge ? { edge } : {})
	});
	const cap = (f: Foe) => armFoe(f, FOE_SHIELDS).shield!.capacity!;

	it('arrives at edge 5 on the Raus and the boss, full by edge 10, never on the soft targets', () => {
		expect(cap(rau())).toBeCloseTo(6);
		expect(cap(rau(4))).toBeCloseTo(6);
		expect(cap(rau(5))).toBeGreaterThan(6);
		expect(cap(rau(10))).toBeCloseTo(6 + 18 * EDGE_SHIELD.share);
		expect(cap(rau(30))).toBeCloseTo(6 + 18 * EDGE_SHIELD.share);
		for (const role of ['officer', 'siege', 'tactical'] as const)
			expect(cap(rau(10, role))).toBeCloseTo(6);
		expect(edgeShieldHits(60, 'boss', 10, EDGE_SHIELD)).toBeCloseTo(15);
		// Not carved out of its hull: the hull is as an edgeless foe's.
		expect(armFoe(rau(10), FOE_SHIELDS).health.max).toBeCloseTo(12);
	});

	it('soaks hits before the hull, rounds and missiles alike, and refills after a calm few seconds', () => {
		let f = armFoe(rau(10), FOE_SHIELDS);
		const full = shieldLeft(f.shield!, 0, tuning);
		const shot = shootShielded(f, 1, DAMAGE.missile, player, 0, tuning);
		expect(shot.absorbed).toBe(1);
		expect(shot.hull).toBe(0);
		f = shot.foe;
		expect(shieldLeft(f.shield!, 10, tuning)).toBeCloseTo(full - DAMAGE.missile);
		const later = tuning.regenDelayMs + tuning.regenMs + 100;
		expect(shieldLeft(f.shield!, later, tuning)).toBeCloseTo(full);
	});

	it('?climb=off leaves it out', () => {
		expect(pickFoeShields('')!.edge).toBe(EDGE_SHIELD);
		expect(pickFoeShields('?climb=off')!.edge).toBeNull();
		expect(armFoe(rau(10), pickFoeShields('?climb=off')!).shield!.capacity).toBeCloseTo(6);
	});
});
