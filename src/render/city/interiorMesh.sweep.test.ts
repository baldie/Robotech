import { describe } from 'vitest';
import { interiorMeshChecks } from './interiorMesh.checks';

// Every building of several cities (#1384): the exhaustive case behind interiorMesh.test.ts's sample.
describe('interior meshes, every building', () => {
	interiorMeshChecks([1, 2, 3, 7], (city) => city.buildings.map((_, id) => id));
});
