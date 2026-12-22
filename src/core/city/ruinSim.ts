/**
 * The buildings that come down, in the run (#2425; multiplayer spec section
 * 10, phase 4a item 3). Typed stubs for ruinSim.test.ts: nothing falls yet.
 */
import type { FootSurroundings } from '../onfoot/exit';
import type { FootWorld } from '../onfoot/world';
import type { Run, RunRules, RunStep } from '../run';
import type { Vec3 } from '../math';
import type { Pickup } from './protoculture';
import type { TearState } from './reliefRuin';
import { pickRuins, Ruins, type RuinEvent, type RuinState } from './ruin';
import type { CitySim } from './simCity';

/** The buildings this run (#2425): plain data by building id, serialisable. */
export interface Ruined {
	/** Each building's harm and its fall. */
	readonly buildings: RuinState;
	/** The shopfronts torn (#1291). */
	readonly tears: TearState;
	/** The protoculture the falls threw out onto the rubble (#531), taken or not. */
	readonly thrown: readonly Pickup[];
}

/** What the buildings did this step. */
export interface RuinStep {
	readonly events?: readonly RuinEvent[];
	readonly torn?: readonly number[];
}

export class RuinSim {
	readonly ruins: Ruins;
	constructor(readonly sim: Pick<CitySim, 'layout' | 'world' | 'stores'>) {
		this.ruins = new Ruins(sim.layout);
	}
	stand(_ruined: Ruined | undefined, _clock: number): void {}
	step(_was: Run, step: RunStep, _rules: RunRules): RunStep {
		return step;
	}
	readonly fallen = (_id: number): boolean => false;
	open(world: FootSurroundings, _feet: Vec3): FootSurroundings {
		return world;
	}
	standing(world: FootWorld): FootWorld {
		return world;
	}
}

export function cityRuins(sim: CitySim, search: string): RuinSim | null {
	return pickRuins(search) ? new RuinSim(sim) : null;
}
