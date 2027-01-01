// The dark marks a sliding Cyclone's tyres leave on the road (#3587).
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { afterEach, beforeEach, expect, it } from 'vitest';
import type { Drive } from '../../core/drive';
import { townLayout } from '../../core/earth/town';
import { overlayKindOf } from '../coplanar';
import { shadowOptOut } from '../shadowPolicy';
import { createTyreMarks, type TyreMarks } from './tyreMarkView';

let engine: NullEngine;
let scene: Scene;
const TOWN = townLayout(5);
const ROAD = TOWN.streets.find((s) => s.axis === 'x')!;
beforeEach(() => {
	engine = new NullEngine();
	scene = new Scene(engine);
});
afterEach(() => engine.dispose());

const make = (lowPower = false) => createTyreMarks(scene, TOWN, { lowPower });
/** Slid `metres` along x from `from` (default: the paved road's middle), side on. */
function slid(
	marks: TyreMarks,
	over: Partial<Drive> = {},
	z = ROAD.at,
	metres = 8,
	from = (ROAD.from + ROAD.to) / 2
) {
	const drive = { cls: 'cyclone', vx: 20, vz: 0, slide: { side: 1, left: 1 }, ...over } as Drive;
	for (let m = 0; m <= metres; m += 0.2)
		marks.frame(drive, { position: { x: from + m, y: 0, z }, facing: 0 });
	return marks;
}

it('lies under both tyres on the road, one mesh, drawn over the paint and casting nothing', () => {
	const marks = slid(make());
	const [mesh] = marks.meshes;
	expect(marks.meshes).toHaveLength(1);
	// Two tyres, 8 m each.
	expect(marks.laid).toBeGreaterThan(20);
	expect(mesh!.thinInstanceCount).toBe(marks.laid);
	expect(overlayKindOf(mesh!.material)).toBe('tyreMark');
	expect(shadowOptOut(mesh!)?.reason).toBe('vfx');
});

it('is laid by a slide on a paved road alone: none riding, gripping again, in the air, on a dirt street or on the sand', () => {
	expect(slid(make()).laid).toBeGreaterThan(0);
	const none: [Partial<Drive>, number, number?][] = [
		[{ slide: undefined } as unknown as Partial<Drive>, ROAD.at],
		[{ slide: { side: 1, left: 1, grips: true } }, ROAD.at],
		[{ air: true }, ROAD.at],
		[{}, ROAD.at, ROAD.from + 10],
		[{}, ROAD.at + 400]
	];
	for (const [over, z, from] of none) expect(slid(make(), over, z, 8, from).laid).toBe(0);
});

it('never holds more than its pool, the oldest going first, and a new run has none', () => {
	const marks = make(true);
	const once = slid(marks).laid;
	for (let n = 0; n < 12; n++) slid(marks);
	expect(marks.laid).toBeGreaterThan(once);
	const full = marks.laid;
	slid(marks);
	expect(marks.laid).toBe(full);
	marks.reset();
	expect(marks.laid).toBe(0);
	expect(marks.meshes[0]!.isEnabled()).toBe(false);
});
