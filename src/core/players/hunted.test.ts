/** The Intruders hunt and hurt every player of a world (#3031; multiplayer spec section 7.5). */
import { describe, expect, it } from 'vitest';
import { lockWarned } from '../body/foes';
import { foeEvents } from '../body/report';
import type { BodyEvent } from '../body/events';
import { createBoss } from '../foes/bossMoves';
import { spot } from '../foes/footStomp.checks';
import { createAlert } from '../guide/alert';
import { command, createTactic } from '../guide/tactics';
import { gunner, SMALL } from '../net/mp/coop.checks';
import { startRun } from '../net/start';
import { viewOf } from '../net/view';
import { spareUp, stepPlayer, stepRun, type Around, type Run } from '../run';
import { RAID } from '../waves/raid';
import { heardBy } from './events';
import { guardianAt, wait, watcher, worldOf } from './hunted.checks';
import { afoot, deathless, hands, rules } from './stepWorld.checks';
import { aroundOf, stepWorld, type World } from './world';

const AHEAD = 0;
const BEHIND = Math.PI;
const HELD = new Set(['ben']);
const arriving = () => startRun(rules, { from: 'arrival', speed: 150, stages: [] });
const missing = (run: Run): Run => ({
	...run,
	death: { ...run.death, mia: { atMs: 0, afoot: false, at: run.craft.position, from: null } }
});
const after = (world: World) => world.lead!.hunt?.after;

describe('whom the foes can go for (#3031)', () => {
	it('everybody on foot or in a machine, a parked one with them; nobody missing; the arriving and the held are safe', () => {
		const foe = watcher();
		const parked = afoot(rules);
		const world = worldOf({
			ada: parked,
			ben: guardianAt(foe, spot(60, AHEAD)),
			cat: arriving(),
			dan: missing(guardianAt(foe, spot(80, AHEAD))),
			eve: guardianAt(foe, spot(100, AHEAD))
		});
		const found = new Map(aroundOf(world, rules, new Set(['eve'])).map((a) => [a.id, a]));
		expect([...found.keys()].sort()).toEqual(['ada', 'ben', 'cat', 'eve']);
		expect([...found.values()].filter((a) => a.safe).map((a) => a.id)).toEqual(['cat', 'eve']);
		expect(found.get('ada')!.quarry).toMatchObject({
			afoot: true,
			position: parked.foot!.position,
			parked: { x: parked.craft.position.x, z: parked.craft.position.z }
		});
		expect(found.get('ben')!.quarry).toMatchObject({
			afoot: false,
			position: { ...spot(60, AHEAD), y: 7.9 }
		});
	});

	it('it goes for the one it sees, whoever steps first', () => {
		const foe = watcher();
		const [back, front] = [spot(150, BEHIND), spot(80, AHEAD)];
		const last = (a: typeof back, b: typeof back) =>
			after(wait(worldOf({ ada: guardianAt(foe, a), ben: guardianAt(foe, b) }), 60).world);
		expect([last(back, front), last(front, back)]).toEqual(['ben', 'ada']);
	});

	it('a player who drops out is a target no more, and one again once they are back', () => {
		const foe = watcher();
		const start = worldOf({
			ada: guardianAt(foe, spot(200, AHEAD)),
			ben: guardianAt(foe, spot(60, AHEAD))
		});
		const on = wait(start, 60).world;
		expect(after(on)).toBe('ben');
		const out = wait(on, 60, deathless, HELD).world;
		expect(after(out)).toBe('ada');
		expect(after(wait(out, 120).world)).toBe('ben');
	});

	it('each player has a racket of their own, and what the foes do is one list', () => {
		const foe = watcher();
		const { world, steps } = wait(
			worldOf({
				ada: guardianAt(foe, spot(150, BEHIND)),
				ben: guardianAt(foe, spot(60, AHEAD))
			}),
			400
		);
		for (const id of ['ada', 'ben']) {
			const noise = world.players[id]!.noise!;
			const machine = Object.values(world.machines).find((m) => m.owner === id)!;
			expect(noise[0]!.at).toEqual(machine.craft.position);
			expect(noise.some((n) => n.world)).toBe(false);
		}
		const guns = steps.flatMap((s) => s.world.worldNoise ?? []);
		expect(guns.some((n) => n.world?.kind === 'guns')).toBe(true);
	});
});

describe('their fire hurts whoever it reaches (#3031)', () => {
	const strength = (world: World, id: string) =>
		Object.values(world.machines).find((m) => m.owner === id)!.shield.strength;
	const worn = (world: World, id: string) => {
		const m = Object.values(world.machines).find((each) => each.owner === id)!;
		return m.shield.hitAt !== null || m.hull.hits > 0;
	};

	/** The tick its fire first reaches `id`, and the world before it. Its first bursts miss (guide/roam `firstMiss`). */
	const tillHurt = (world: World, id: string) => {
		for (let t = 0; t < 700; t++) {
			const out = stepWorld(world, {}, rules);
			if (worn(out.world, id)) return { ...out, before: world };
			world = out.world;
		}
		return expect.fail(`${id} is never hurt by its fire`);
	};

	it.each([
		['ben', ['ada', 'ben']],
		['ada', ['ben', 'ada']]
	])('%s before its guns, the other behind it: they take it, the other nothing', (front, order) => {
		const foe = watcher(rules);
		const seat = (id: string) =>
			guardianAt(foe, id === front ? spot(70, AHEAD) : spot(180, BEHIND), rules);
		const world = worldOf(Object.fromEntries(order.map((id) => [id, seat(id)])));
		const hurt = tillHurt(world, front);
		const other = order.find((id) => id !== front)!;
		expect(worn(hurt.world, other)).toBe(false);
		expect(hurt.events.filter((e) => e.kind === 'shield')).toMatchObject([
			{ who: { player: front } }
		]);
	});

	/** A round through `at`, from beside it. */
	const through = (at: { x: number; y: number; z: number }) => ({
		shots: [
			{
				from: { ...at, x: at.x - 20 },
				to: { ...at, x: at.x + 20 },
				travelMs: 30,
				lands: 'world' as const,
				kind: 'pulse' as const
			}
		],
		blasts: []
	});
	const taken = (run: Run, fire = through(run.craft.position)) => {
		const step = stepPlayer({ ...run, you: 'ben' }, hands(), rules, undefined, fire);
		return step.run.shield.hitAt !== null;
	};

	it('one who has the stick is hit; one on the way in is not, till control is theirs', () => {
		const stood = guardianAt(watcher(rules), spot(70, AHEAD), rules);
		const way = arriving();
		const handover: Run = { ...way, arrival: { ...way.arrival!, phase: 'handover', phaseMs: 0 } };
		const flying: Run = { ...way, arrival: { ...way.arrival!, phase: 'flight', phaseMs: 0 } };
		expect([stood, way, handover, flying].map((run) => taken(run))).toEqual([
			true,
			false,
			false,
			true
		]);
	});

	it('one whose seat is held cannot be hit: the same fire, and nothing is worn', () => {
		const foe = watcher(rules);
		const world = worldOf({
			ada: guardianAt(foe, spot(180, BEHIND), rules),
			ben: guardianAt(foe, spot(70, AHEAD), rules)
		});
		// It has ben before its guns, its next round on him, and then he drops.
		const now = tillHurt(world, 'ben').before;
		const before = strength(now, 'ben');
		const held = wait(now, 120, rules, HELD).world;
		expect(worn(held, 'ben')).toBe(false);
		expect(strength(held, 'ben')).toBe(before);
	});

	it('a parked Veritech fired on is its own player’s to hear of', () => {
		const run = { ...afoot(rules), you: 'ben' };
		const fire = { shots: [], blasts: [], parked: ['ben'] };
		const [mine, theirs] = ['ben', 'cat'].map((you) =>
			stepPlayer({ ...run, you }, hands(), rules, undefined, fire)
		);
		expect(mine!.parked).toMatchObject({ fired: true, hit: false });
		expect(mine!.run.hangar!.firedAt).toBe(mine!.run.clock);
		expect(theirs!.parked).toBeUndefined();
	});
});

describe('a warning is for the player it is about (#3031)', () => {
	const foe = watcher();
	const hunting = (id: string, state: 'unaware' | 'spotted') => ({
		...foe,
		role: 'boss' as const,
		boss: createBoss(1),
		hunt: { after: id, blindMs: 0, minds: {} },
		roam: { ...foe.roam!, alert: { ...createAlert(), state } }
	});
	const heard = (me: string, events: readonly BodyEvent[]) =>
		(heardBy(me, { run: {} as Run, events }).events ?? []).map((e) => e.kind);

	it('an alert says whom it has found: again when it turns to somebody it knew of', () => {
		const found = foeEvents(hunting('ada', 'unaware'), hunting('ada', 'spotted'), 0, null, 16);
		expect(found).toContainEqual(expect.objectContaining({ kind: 'alert', player: 'ada' }));
		const turned = foeEvents(hunting('ada', 'spotted'), hunting('ben', 'spotted'), 0, null, 16);
		const alerts = turned.filter((e) => e.kind === 'alert');
		expect(alerts).toMatchObject([{ level: 'spotted', player: 'ben' }]);
		expect([heard('ada', alerts), heard('ben', alerts)]).toEqual([[], ['alert']]);
	});

	it('so does a boss’s lock, and only that page hears it', () => {
		const was = hunting('ben', 'spotted');
		const boss = { ...was.boss, bay: 'lock' as const, locks: 1, lockedAt: { x: 0, y: 0, z: 0 } };
		const locks = foeEvents(was, { ...was, boss }, 0, null, 16).filter((e) => e.kind === 'lock');
		expect(locks).toMatchObject([{ player: 'ben' }]);
		expect([heard('ada', locks), heard('ben', locks)]).toEqual([[], ['lock']]);
	});

	it('and only that page sounds her warning while she holds it (#3105)', () => {
		const was = hunting('ben', 'spotted');
		const world = worldOf({ ada: gunner(0), ben: gunner(0) });
		const lead = { ...was, boss: { ...was.boss, bay: 'lock' as const, locks: 1 } };
		// As each page has it: the server's view of the world for that player.
		const warned = (id: string) => lockWarned(viewOf({ ...world, lead }, id, rules));
		expect([warned('ada'), warned('ben')]).toEqual([false, true]);
	});
});

describe('an officer’s callout (#3031)', () => {
	it('tells a pod after somebody else where its own quarry is, and leaves it its own', () => {
		const at = { x: 5, y: 0, z: 6 };
		const officer = watcher();
		const calling = { ...createTactic(), calling: at };
		const caller = {
			...officer,
			hunt: { after: 'ada', blindMs: 0, minds: {} },
			roam: { ...officer.roam!, alert: createAlert(), tactic: calling }
		};
		const own = { ...createAlert(), state: 'heard' as const, at: spot(90, AHEAD) };
		const pod = {
			...officer,
			id: 2,
			role: 'tactical' as const,
			hunt: { after: 'ben', blindMs: 0, minds: {} },
			roam: { ...officer.roam!, alert: own }
		};
		const [, told] = command([caller, pod], deathless.roam!.world);
		expect(told!.roam!.alert).toEqual(own);
		expect(told!.hunt).toMatchObject({ after: 'ben', minds: { ada: { state: 'heard', at } } });
	});
});

describe('nobody is landed on (#3031)', () => {
	const flat = (a: { x: number; z: number }, b: { x: number; z: number }) =>
		Math.hypot(a.x - b.x, a.z - b.z);

	it('a wave touches down well away from every player', () => {
		const foe = watcher();
		const quiet = guardianAt(foe, spot(60, AHEAD));
		const about = (seed: number): Run => ({
			...quiet,
			raid: { ...quiet.raid!, seed },
			lead: { ...foe, health: { ...foe.health, left: 0 }, tallied: true },
			waves: { index: 0, phase: 'rumble', phaseMs: 1e6, escorts: [] }
		});
		const landing = (world: World) => wait(world, 2).world.lead!.drop!.to;
		for (const seed of [3, 4, 5]) {
			const where = landing(worldOf({ ada: about(seed) }));
			const ben = { ...about(seed), craft: { ...quiet.craft, position: { ...where, y: 7.9 } } };
			const now = landing(worldOf({ ada: about(seed), ben }));
			expect(flat(now, where)).toBeGreaterThanOrEqual(RAID.player);
		}
	});

	it('a spare comes up its bay well away from the others', () => {
		const street = { ...rules, spacy: null };
		const run = afoot(street);
		const bay = (around: readonly Around[]) =>
			spareUp(
				{ ...run, you: 'ada', others: { onFoot: [], racks: [], around } },
				run.craft.position,
				street
			)!.hangar!.bay!.at;
		const alone = bay([]);
		const quarry = { position: alone, afoot: true, forward: null };
		expect(flat(bay([{ id: 'ben', quarry }]), alone)).toBeGreaterThanOrEqual(200);
	});
});

describe('the route’s lead (#3031)', () => {
	it('waits for nobody while one of them is near', () => {
		const lead = { ...gunner(0).lead!, travelled: 0, health: { max: 6, left: 6 } };
		const at = (metres: number): Run => {
			const run = gunner(0);
			const position = { ...lead.position, x: lead.position.x - 200 + metres };
			const craft = { ...run.craft, position };
			return { ...run, lead: { ...lead, position }, craft, craftBefore: craft };
		};
		const far = { ...at(1500), lead: at(0).lead };
		const gone = (world: World) => stepWorld(world, {}, SMALL).world.lead!.travelled;
		expect(gone(worldOf({ ada: far }))).toBe(0);
		expect(gone(worldOf({ ada: far, ben: at(0) }))).toBeGreaterThan(1);
	});
});

describe('a player alone (#3031)', () => {
	it('is not chosen: no foe of theirs weighs anybody, and the world’s sounds are still one list', () => {
		let run = guardianAt(watcher(), spot(60, AHEAD));
		let guns = false;
		for (let t = 0; t < 400; t++) {
			run = stepRun(run, hands(), deathless).run;
			guns ||= !!run.worldNoise?.some((n) => n.world?.kind === 'guns');
		}
		expect(run.lead).not.toHaveProperty('hunt');
		expect(guns).toBe(true);
	});
});
