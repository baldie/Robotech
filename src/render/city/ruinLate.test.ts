// A page that missed a building's events still draws what the run's record says
// of it (#3986): one that joined after them, and one whose tab was hidden.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it, vi } from 'vitest';
import { NO_TEARS } from '../../core/city/reliefRuin';
import { RUIN, RUIN_STAGES, type Hurt, type RuinEvent } from '../../core/city/ruin';
import type { Ruined, RuinStep } from '../../core/city/ruinSim';
import { record } from '../../core/net/mp/script.checks';
import { createSharedRoom } from '../../core/net/mp/sharedRoom.checks';
import { STAND_STILL } from '../../core/onfoot';
import { BLOCK, outside, standing } from '../../core/players/felled.checks';
import { afoot, calm, sim } from '../../core/players/stepWorld.checks';
import type { RuinSmoke } from '../../core/smoke/ruinSmoke';
import type { StageSmoke } from '../../core/smoke/stageSmoke';
import { CITY_LOOK } from './looks';
import { createRuinKit } from './ruinView';
import { createRuinStageView } from './ruinStageView';

/** The smoke pools the views make, to ask what smokes. */
const made = vi.hoisted(() => ({ ruin: [] as RuinSmoke[], stage: [] as StageSmoke[] }));
vi.mock('../../core/smoke/ruinSmoke', async (original) => {
	const real = await original<typeof import('../../core/smoke/ruinSmoke')>();
	return {
		...real,
		createRuinSmoke: (o: Parameters<typeof real.createRuinSmoke>[0]) => {
			const smoke = real.createRuinSmoke(o);
			made.ruin.push(smoke);
			return smoke;
		}
	};
});
vi.mock('../../core/smoke/stageSmoke', async (original) => {
	const real = await original<typeof import('../../core/smoke/stageSmoke')>();
	return {
		...real,
		createStageSmoke: (o: Parameters<typeof real.createStageSmoke>[0]) => {
			const smoke = real.createStageSmoke(o);
			made.stage.push(smoke);
			return smoke;
		}
	};
});

const { layout } = sim;
/** Buildings to harm: the felled block, and others that stand. */
const [A, B, C, D, E] = [
	BLOCK,
	...layout.buildings.flatMap((b, id) => (id !== BLOCK && !b.depot ? [id] : []))
] as [number, number, number, number, number];

/** When everything here fell, on the run's clock (s). */
const FELL = 100;
const LEG: Hurt = { hp: 1, level: 4, wound: true, lastLegAt: FELL - 12, hits: [] };
const RUMBLING: Hurt = { ...LEG, hp: 0, rumbleAt: FELL - RUIN.rumbleS };
const FALLING: Hurt = { ...RUMBLING, fallAt: FELL };
const DOWN: Hurt = { ...FALLING, settled: true };
const at = (level: number): Hurt => ({ hp: 50, level, hits: [] });

function page() {
	const scene = new Scene(new NullEngine());
	const sunk = { move: vi.fn() };
	const city = { sink: vi.fn(() => sunk), fell: vi.fn(), reset: vi.fn() };
	const part = () => ({ fell: vi.fn(), reset: vi.fn(), stand: vi.fn() });
	const goes = { shadows: part(), doors: part(), stores: part(), roofPlant: part(), props: part() };
	const glass = part();
	const relief = {
		...part(),
		wound: vi.fn(),
		rumble: vi.fn(),
		settle: vi.fn(),
		tore: vi.fn()
	};
	const prefabs = { ...part(), move: vi.fn(), settle: vi.fn() };
	const hung = { ...part(), move: vi.fn(), settle: vi.fn() };
	const acUnits = { ...part(), wound: vi.fn(), frame: vi.fn() };
	const kit = createRuinKit(scene, layout, CITY_LOOK, {
		lowPower: false,
		city,
		...goes,
		glass: glass as never,
		relief,
		prefabs,
		hung,
		acUnits: acUnits as never
	});
	const stages = createRuinStageView(scene, layout, CITY_LOOK, { lowPower: false });
	const smoke = made.ruin.at(-1)!;
	const calls = {
		wound: vi.spyOn(smoke, 'wound'),
		rumble: vi.spyOn(smoke, 'rumble'),
		fall: vi.spyOn(smoke, 'fall'),
		burn: vi.spyOn(smoke, 'burn')
	};
	let late: unknown;
	return {
		city,
		sunk,
		goes: { ...goes, glass, relief, prefabs, hung, acUnits },
		relief,
		acUnits,
		calls,
		stage: made.stage.at(-1)!,
		soot: () => {
			stages.draw();
			return stages.meshes[1]!.isVisible;
		},
		/** The buildings the last step found down already. */
		late: () => late,
		/** A step the page shows, as main.ts `stepCity` gives it to both. */
		step(ruined: Ruined | undefined, said: RuinStep | undefined, seconds: number) {
			late = kit.step(ruined, said, seconds * 1000);
			stages.step(seconds * 1000, said?.events ?? [], kit.ruins);
		}
	};
}
const ruined = (hurt: Record<number, Hurt>, torn: readonly number[] = []): Ruined => ({
	buildings: { hurt, pending: [] },
	tears: { ...NO_TEARS, torn },
	thrown: []
});
const said = (...events: RuinEvent[]): RuinStep => ({ events });

describe('a page that comes in after a building fell (#3986)', () => {
	it('draws its rubble, and nothing that stood on it, at its first step', () => {
		const p = page();
		p.step(ruined({ [A]: DOWN }), undefined, FELL + 60);
		expect(p.city.fell.mock.calls).toEqual([[A]]);
		for (const [name, part] of Object.entries(p.goes))
			expect(part.fell.mock.calls, name).toEqual([[A]]);
		expect(p.relief.settle).toHaveBeenCalledOnce();
		expect(p.goes.prefabs.settle.mock.calls).toEqual([[A]]);
		expect(p.goes.hung.settle.mock.calls).toEqual([[A]]);
		expect(p.late()).toEqual([A]);
		// Not brought down again before its eyes: no shell sinks.
		expect(p.city.sink).not.toHaveBeenCalled();
		p.step(ruined({ [A]: DOWN }), undefined, FELL + 60.02);
		expect(p.city.fell).toHaveBeenCalledOnce();
		expect(p.late()).toEqual([]);
	});

	it('its pile burns, then smokes, then is quiet, as on every other page', () => {
		const burning = page();
		burning.step(ruined({ [A]: DOWN }), undefined, FELL + 20);
		expect(burning.calls.burn).toHaveBeenCalledOnce();
		expect(burning.stage.has('heavy', A)).toBe(true);
		const quiet = page();
		quiet.step(ruined({ [A]: DOWN }), undefined, FELL + RUIN_STAGES.smokeS + 5);
		expect(quiet.city.fell.mock.calls).toEqual([[A]]);
		expect(quiet.calls.burn).not.toHaveBeenCalled();
		expect(quiet.stage.has('heavy', A)).toBe(false);
	});

	it('the piles that fell last keep the few fires, whatever their ids', () => {
		const p = page();
		const fell = (s: number): Hurt => ({ ...DOWN, fallAt: FELL + s });
		const all = { [A]: fell(4), [B]: fell(1), [C]: fell(5), [D]: fell(2), [E]: fell(3) };
		p.step(ruined(all), undefined, FELL + 20);
		const heavy = [A, B, C, D, E].filter((id) => p.stage.has('heavy', id));
		expect(heavy).toEqual([A, C, E]);
	});

	it('one still coming down is seen coming down, from where it is', () => {
		const p = page();
		p.step(ruined({ [A]: FALLING }), undefined, FELL + 2);
		expect(p.city.sink.mock.calls).toEqual([[A]]);
		expect(p.sunk.move).toHaveBeenCalledOnce();
		expect(p.city.fell).not.toHaveBeenCalled();
		p.step(ruined({ [A]: DOWN }), said({ kind: 'settle', building: A }), FELL + RUIN.sinkS);
		expect(p.city.fell.mock.calls).toEqual([[A]]);
	});

	it('hurt ones smoke, burn and are sooty by their stage', () => {
		const p = page();
		p.step(ruined({ [A]: at(1), [B]: at(2), [C]: at(3) }), undefined, FELL);
		const kinds = (id: number) =>
			(['light', 'heavy', 'fire'] as const).filter((k) => p.stage.has(k, id));
		expect([A, B, C].map(kinds)).toEqual([['light'], ['heavy'], ['heavy', 'fire']]);
		expect(p.soot()).toBe(false);
		const last = page();
		last.step(ruined({ [A]: LEG }), undefined, FELL);
		expect(last.stage.has('fire', A)).toBe(true);
		expect(last.soot()).toBe(true);
		expect(last.calls.wound).toHaveBeenCalledOnce();
		expect(last.relief.wound.mock.calls).toEqual([[A]]);
		expect(last.acUnits.wound).toHaveBeenCalledOnce();
		expect(last.calls.rumble).not.toHaveBeenCalled();
	});

	it('one about to come down sheds its dust', () => {
		const p = page();
		p.step(ruined({ [A]: RUMBLING }), undefined, FELL - 1);
		expect(p.calls.wound).toHaveBeenCalledOnce();
		expect(p.calls.rumble).toHaveBeenCalledOnce();
		expect(p.relief.rumble.mock.calls).toEqual([[A]]);
	});

	it('the torn shopfronts are torn', () => {
		const p = page();
		p.step(ruined({}, [3, 7]), undefined, FELL);
		expect(p.relief.tore.mock.calls).toEqual([[[3, 7]]]);
		p.step(ruined({}, [3, 7]), undefined, FELL + 0.02);
		expect(p.relief.tore).toHaveBeenCalledOnce();
	});
});

describe('a page whose tab was hidden while it happened (#3986)', () => {
	it('has the building down, its smoke, fire and soot gone, once it is back', () => {
		const p = page();
		p.step(
			ruined({ [A]: LEG }),
			said({ kind: 'stage', building: A, stage: 'lastLeg' }, { kind: 'wounded', building: A }),
			FELL - 12
		);
		expect(p.soot()).toBe(true);
		p.step(ruined({ [A]: DOWN }, [2]), undefined, FELL + 30);
		expect(p.city.fell.mock.calls).toEqual([[A]]);
		expect(p.stage.has('fire', A)).toBe(false);
		expect(p.stage.has('heavy', A)).toBe(true);
		expect(p.soot()).toBe(false);
		expect(p.relief.tore.mock.calls).toEqual([[[2]]]);
	});

	it('one it saw start down is rubble, and not sinking still', () => {
		const p = page();
		p.step(ruined({ [A]: FALLING }), said({ kind: 'fall', building: A }), FELL);
		p.step(ruined({ [A]: DOWN }), undefined, FELL + 30);
		expect(p.city.fell.mock.calls).toEqual([[A]]);
		expect(p.goes.doors.fell).toHaveBeenCalledOnce();
	});

	it('a light stage it saw is not left smoking under the last leg’s', () => {
		const p = page();
		p.step(ruined({ [A]: at(1) }), said({ kind: 'stage', building: A, stage: 'light' }), FELL - 40);
		p.step(ruined({ [A]: LEG }), undefined, FELL);
		expect(p.stage.has('light', A)).toBe(false);
		expect(p.stage.has('fire', A)).toBe(true);
	});

	it('a clock that never jumped is put right too, a moment later', () => {
		const p = page();
		p.step(ruined({}), undefined, FELL + 9.99);
		for (let s = 0; s < 4; s += 1 / 60) p.step(ruined({ [A]: DOWN }), undefined, FELL + 10 + s);
		expect(p.city.fell.mock.calls).toEqual([[A]]);
	});
});

describe('a page that hears of it all (#3986)', () => {
	it('waits for the word of a fall its own guess has first, and shows it once', () => {
		const p = page();
		p.step(ruined({ [A]: RUMBLING }), said({ kind: 'rumble', building: A }), FELL - 0.02);
		p.step(ruined({ [A]: FALLING }), undefined, FELL);
		p.step(ruined({ [A]: FALLING }), undefined, FELL + 0.2);
		expect(p.city.sink).not.toHaveBeenCalled();
		p.step(ruined({ [A]: FALLING }), said({ kind: 'fall', building: A }), FELL + 0.3);
		for (let s = 0.32; s < 3; s += 1 / 60) p.step(ruined({ [A]: FALLING }), undefined, FELL + s);
		expect(p.city.sink).toHaveBeenCalledOnce();
		expect(p.calls.fall).toHaveBeenCalledOnce();
	});
});

describe('in a hosted world (#3986)', () => {
	it('there from the start, hidden while it fell or in after it, each page has the building down', () => {
		const still = (tick: number) => record(tick, { foot: STAND_STILL });
		const first = standing(outside);
		const { clock } = first;
		const hurt: Hurt = { ...RUMBLING, lastLegAt: clock / 1000 - 11, rumbleAt: clock / 1000 };
		const late = 60 * Math.ceil(RUIN.rumbleS + RUIN.sinkS + 4);
		const h = createSharedRoom({
			players: 3,
			rules: calm,
			world: {
				start: () => ({
					...first,
					...afoot(calm),
					foot: first.foot,
					footBefore: first.foot,
					ruins: ruined({ [BLOCK]: hurt })
				})
			},
			late: { 2: late },
			script: (i, tick) => (i === 1 && tick >= 30 && tick < late ? null : still(tick))
		});
		h.run(late + 120);
		const falls = h.pages.map((p) => {
			const drawn = page();
			for (const s of p.heard) drawn.step(s.run.ruins, s.ruins, s.run.clock / 1000);
			expect(p.run!.ruins!.buildings.hurt[BLOCK]!.settled).toBe(true);
			return drawn.city.fell.mock.calls;
		});
		expect(falls).toEqual([[[BLOCK]], [[BLOCK]], [[BLOCK]]]);
	});
});
