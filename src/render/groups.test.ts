import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Logger } from '@babylonjs/core/Misc/logger';
import { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder';
import '@babylonjs/core/Meshes/instancedMesh';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BACKDROP_GROUP, tagWorld, WORLD_GROUP } from './groups';

describe('tagWorld', () => {
	afterEach(() => vi.restoreAllMocks());

	it('puts sources and instances in the world group without the instanced-mesh warning, whatever the order (#89)', () => {
		const engine = new NullEngine();
		const scene = new Scene(engine);
		const source = CreateBox('source', {}, scene);
		const instance = source.createInstance('instance');
		expect(source.renderingGroupId).toBe(BACKDROP_GROUP);
		const warn = vi.spyOn(Logger, 'Warn');
		tagWorld([instance, source]);
		expect(warn).not.toHaveBeenCalled();
		expect(source.renderingGroupId).toBe(WORLD_GROUP);
		expect(instance.renderingGroupId).toBe(WORLD_GROUP);
		scene.dispose();
		engine.dispose();
	});
});
