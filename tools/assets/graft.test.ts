import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { PILOT_NODES, GLASS_NODE } from '../../src/render/cockpit';

interface Doc {
	nodes: { name: string; translation?: number[]; children?: number[]; mesh?: number }[];
	animations: { name: string; channels: { target: { node: number; path: string } }[] }[];
	meshes: { primitives: unknown[] }[];
}
const ROOT = resolve(fileURLToPath(import.meta.url), '../../..');
const at = (path: string) => join(ROOT, 'public/assets', path);
const read = (path: string) => JSON.parse(readFileSync(at(`${path}/scene.gltf`), 'utf8')) as Doc;

/** The New Veritech is today's with other bodies on it (#4282): whatever moves one moves the other. */
describe.each(['battloid', 'battloid-lite'])('the committed new-veritech %s', (variant) => {
	const doc = read(`new-veritech/${variant}`);
	const today = read('vermillion/battloid');

	it('has every pivot of today’s, in the same place', () => {
		const pivots = (d: Doc) => {
			const root = d.nodes.find((n) => n.name === 'AssetRoot')!;
			return Object.fromEntries(
				root
					.children!.map((i) => d.nodes[i]!)
					.filter((n) => /^(Transform:|Gear)/.test(n.name))
					.map((n) => [n.name, (n.translation ?? [0, 0, 0]).map((x) => Number(x.toFixed(4)))])
			);
		};
		expect(pivots(doc)).toEqual(pivots(today));
	});

	it('has today’s clip, moving the same parts', () => {
		const moved = (d: Doc) =>
			d.animations[0]!.channels.map(
				(c) => `${d.nodes[c.target.node]!.name} ${c.target.path}`
			).sort();
		expect(doc.animations[0]!.name).toBe(today.animations[0]!.name);
		expect(moved(doc)).toEqual(moved(today));
	});

	it('brings today’s pilot, canopy glass, gun and missiles, but none of its hull', () => {
		const names = new Set(doc.nodes.map((n) => n.name));
		for (const n of [...PILOT_NODES, GLASS_NODE]) expect(names).toContain(n);
		const under = (re: RegExp) => doc.nodes.find((n) => re.test(n.name))!.children ?? [];
		expect(under(/GUN_Bone/).length).toBeGreaterThan(0);
		expect(under(/Wing\.R\./).length).toBeGreaterThan(1);
		expect(under(/BrakeFlaps\.R/)).toHaveLength(0);
	});

	it('draws fewer parts than today’s lite one', () => {
		const draws = (d: Doc) =>
			d.nodes.reduce((n, x) => n + (x.mesh === undefined ? 0 : d.meshes[x.mesh]!.primitives.length), 0); // prettier-ignore
		expect(draws(doc)).toBeLessThan(draws(read('vermillion/battloid-lite')));
	});

	it('credits the makers of its parts', () => {
		const credit = readFileSync(at(`new-veritech/${variant}/license-parts.txt`), 'utf8');
		for (const maker of ['CANDYBARS', 'Southern Mountain', 'Crusty Bread'])
			expect(credit).toContain(maker);
	});
});
