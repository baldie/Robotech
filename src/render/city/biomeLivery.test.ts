// The local pilot wears its own seat colour (#2343): in multiplayer the other
// players saw a green pilot's helmet stripe green (#1737) while the pilot who
// chose green saw it red, because the city made its foot stage, and so the
// local pilot view, with no livery: red, the default.
import { describe, expect, it, vi } from 'vitest';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { defaultGrazeTuning } from '../../core/collision/graze';
import { PILOT } from '../../core/onfoot/pilot';
import { loadCityBiome } from './biome';
import type { FootStageOptions } from './footStage';

const asked: (FootStageOptions | undefined)[] = [];
vi.mock('./footStage', async (original) => {
	const real = await original<typeof import('./footStage')>();
	return {
		...real,
		createFootStage: (...args: Parameters<typeof real.createFootStage>) => {
			asked.push(args[6]);
			return real.createFootStage(...args);
		}
	};
});

describe("the city's foot stage takes the local pilot's livery (#2343)", () => {
	it('hands the livery asked for to the foot stage, and red when none is asked', () => {
		const scene = new Scene(new NullEngine());
		const city = loadCityBiome(scene, '?cityseed=3', { lowPower: true, graze: defaultGrazeTuning });
		expect(city.foot).toBeTruthy();
		city.foot!.stage(PILOT, 'green').dispose();
		expect(asked.at(-1)?.livery).toBe('green');
		city.foot!.stage(PILOT, { hue: 180 }).dispose();
		expect(asked.at(-1)?.livery).toEqual({ hue: 180 });
		city.foot!.stage(PILOT).dispose();
		expect(asked.at(-1)?.livery ?? 'red').toBe('red');
		scene.dispose();
	});
});
