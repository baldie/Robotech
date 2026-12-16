import { describe, expect, it } from 'vitest';
import { EXPERIMENTS as VITE } from '../../src/core/experiments';
import { EXPERIMENTS, experimentPaths } from './experimentFiles';

describe('EXPERIMENTS for plain node (#1810)', () => {
	it("reads the same files as the game's import.meta.glob, into the same list", () => {
		expect(experimentPaths().length).toBe(VITE.length);
		expect(EXPERIMENTS).toEqual(VITE);
	});
});
