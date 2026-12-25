// The sandstorm as it is drawn (#2899): always there, and thick enough to hide the turn.
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ShaderMaterial } from '@babylonjs/core/Materials/shaderMaterial';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import type { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { outwards, RINGS } from '../../core/earth/land';
import { STORM } from '../../core/earth/storm';
import { cityHaze } from '../city/hazePlugin';
import { cityLookOf, HAZE_UNIFORMS, setCityAir, setHaze } from '../city/haze';
import type { CityLook } from '../city/looks';
import { TOWN_LIGHT } from '../city/townLight';
import { pickCityAir } from '../city/cityAir';
import { BACKDROP_GROUP } from '../groups';
import { shadowOptOut } from '../shadowPolicy';
import { createStormView } from './storm';
import { STORM_TALL, stormAir } from './stormAir';

const CLEAR = TOWN_LIGHT.hazeRange;
/** The eye rides this far off the player at the most (drive/camera, onfoot/camera). */
const BOOM = 8;
const along = (out: number) => stormAir(0, out, CLEAR);

function town() {
	const engine = new NullEngine();
	const scene = new Scene(engine);
	setCityAir(scene, pickCityAir('', false), null, TOWN_LIGHT);
	const look = cityLookOf(scene);
	/** A material of the town's own, as setHaze leaves it. */
	const hazed = (name: string) => {
		const m = new ShaderMaterial(
			name,
			scene,
			{ vertexSource: 'void main() {}', fragmentSource: 'void main() {}' },
			{ attributes: ['position'], uniforms: [...HAZE_UNIFORMS] }
		);
		setHaze(m);
		return m;
	};
	const range = (m: ShaderMaterial) =>
		(m as unknown as { _vectors3: Record<string, Vector3> })._vectors3['hazeRange']!;
	const door = cityHaze(new StandardMaterial('a door', scene));
	const plugin = () =>
		(door.pluginManager!.getPlugin('CityHaze') as unknown as { look: Pick<CityLook, 'hazeRange'> })
			.look;
	return { engine, scene, look, hazed, range, plugin };
}

describe('the sandstorm drawn (#2899)', () => {
	it('closes in smoothly, far things first, and leaves the open ground clear', () => {
		for (const out of [0, 200, STORM.from - 1]) {
			expect(along(out)).toEqual({ dust: 0, range: CLEAR, veil: 0 });
		}
		let last = along(STORM.from);
		for (let out = STORM.from; out <= STORM.turn; out += 1) {
			const now = along(out);
			expect(now.range[1]).toBeLessThanOrEqual(last.range[1]);
			expect(now.range[2]).toBeGreaterThanOrEqual(last.range[2]);
			// Never a step you would see.
			expect(now.veil - last.veil).toBeLessThan(0.08);
			expect(now.dust - last.dust).toBeLessThan(0.08);
			last = now;
		}
		// The town is gone long before anything near is.
		const half = along((STORM.from + STORM.blind) / 2);
		expect(half.range[1]).toBeLessThan(150);
		expect(half.veil).toBeLessThan(0.35);
	});

	it('hides everything there is, wherever the eye is, whenever it turns someone', () => {
		for (let out = STORM.turn - STORM.back - BOOM; out <= STORM.turn + BOOM; out += 0.5) {
			expect(outwards(0, out)).toBe(out);
			expect(along(out).veil).toBe(1);
		}
		expect(STORM.turn - STORM.back - BOOM).toBeGreaterThan(STORM.blind);
	});

	it('stands along the whole horizon from the middle of town, tall, behind everything', () => {
		const { engine, scene } = town();
		const { wall } = createStormView(scene, true);
		expect(wall).not.toBeNull();
		const at = wall!.getVerticesData('position')!;
		const seen = new Set<number>();
		for (let i = 0; i < at.length; i += 3) {
			const [x, y, z] = [at[i]!, at[i + 1]!, at[i + 2]!];
			// Past where anyone's eye can get.
			expect(outwards(x, z)).toBeGreaterThan(STORM.turn + BOOM);
			if (y > 1) seen.add(Math.floor(((Math.atan2(x, z) + Math.PI) / (2 * Math.PI)) * 24) % 24);
		}
		expect(seen.size).toBe(24);
		// Over ten degrees up from the middle of town, even where it is furthest.
		const up = (Math.atan(STORM_TALL / (STORM.wall + RINGS.spine)) * 180) / Math.PI;
		expect(up).toBeGreaterThan(10);
		expect(wall!.renderingGroupId).toBe(BACKDROP_GROUP);
		expect(wall!.alwaysSelectAsActiveMesh).toBe(true);
		expect(shadowOptOut(wall!)?.reason).toBe('sky');
		engine.dispose();
	});

	it('thickens the air of everything the town hazes, and gives it back on the way out', () => {
		const { engine, scene, look, hazed, range, plugin } = town();
		const view = createStormView(scene, false);
		const wall = hazed('a wall');
		view.frame({ x: 0, z: STORM.blind }, 16);
		expect(range(wall).y).toBeLessThan(20);
		expect(plugin().hazeRange[1]).toBeLessThan(20);
		// Made while in the thick of it: hazed the same.
		const late = hazed('a wreck');
		view.frame({ x: 0, z: STORM.blind }, 16);
		expect(range(late).y).toBeLessThan(20);
		// One layer in front of the eye, whatever the device, and nothing at all in the clear.
		expect(view.veil!.isEnabled()).toBe(true);
		view.frame({ x: 0, z: 0 }, 16);
		for (const m of [wall, late]) expect(range(m).asArray()).toEqual([...look.hazeRange]);
		expect(plugin().hazeRange).toEqual(look.hazeRange);
		expect(view.veil!.isEnabled()).toBe(false);
		engine.dispose();
	});
});
