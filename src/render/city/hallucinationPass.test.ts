import { describe, expect, it } from 'vitest';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { createBloom } from '../bloom';
import { BLOOMS } from '../bloom/looks';
import { createFilmPass } from './filmPass';
import { createHallucinationPass } from './hallucinationPass';

describe('createHallucinationPass (#3713)', () => {
	it('attaches last behind bloom and film only while active, and stays last across resize', () => {
		const engine = new NullEngine({
			renderWidth: 1920,
			renderHeight: 1080,
			textureSize: 512,
			deterministicLockstep: false,
			lockstepMaxSteps: 1
		});
		const scene = new Scene(engine);
		const camera = new FreeCamera('c', Vector3.Zero(), scene);
		const names = () => camera._postProcesses.filter((p) => !!p).map((p) => p!.name);

		createBloom(scene, camera, BLOOMS.b);
		const film = createFilmPass(scene, camera);
		film.show(true);
		const before = names();

		const pass = createHallucinationPass(scene, camera);
		expect(pass.active).toBe(false);
		expect(names()).toEqual(before);

		pass.frame(0.4, 5000, false);
		expect(pass.active).toBe(true);
		expect(names()).toEqual([...before, 'flower hallucination']);

		engine.setSize(3840, 2160);
		expect(names().at(-1)).toBe('flower hallucination');
		expect(names()).toHaveLength(before.length + 1);

		pass.frame(0, 6000, false);
		expect(pass.active).toBe(false);
		expect(names()).not.toContain('flower hallucination');
		scene.dispose();
	});
});
