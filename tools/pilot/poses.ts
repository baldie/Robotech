/**
 * Writes copies of the rigged pilot (#649) standing in the on-foot rig's
 * poses, for a look at the skin outside the game: each joint node turned as
 * src/core/onfoot/pilotRig poses it, the hips lifted to keep a foot on the
 * floor, exactly as render/city/pilotView does it.
 *
 *   npx tsx tools/pilot/poses.ts <out dir> [model.glb]
 *
 * Any glTF viewer (or Blender's importer) then shows the posed skin.
 */
import { NodeIO } from '@gltf-transform/core';
import { mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import {
	PILOT_JOINTS,
	PILOT_REST,
	pilotBody,
	type PilotBodyInput
} from '../../src/core/onfoot/pilotRig';
import { OUTPUT } from './rig';

/** The rig's poses worth a look: name, and the body's input. */
export const POSES: readonly (readonly [string, PilotBodyInput])[] = [
	['rest', { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 }],
	['idle', { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0 }],
	...[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map(
		(s) =>
			[
				`walk_${s}`,
				{ stride: s, gait: 0.25, crouch: 0, air: 0, vy: 0, moving: 1, pace: 1.3 }
			] as const
	),
	...[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map(
		(s) =>
			[`run_${s}`, { stride: s, gait: 1, crouch: 0, air: 0, vy: 0, moving: 1, pace: 5.2 }] as const
	),
	// A sprint's gait is a jog's; only the lean from the hips (#659) tells them apart.
	...[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map(
		(s) =>
			[
				`sprint_${s}`,
				{ stride: s, gait: 1, crouch: 0, air: 0, vy: 0, moving: 1, pace: 8.5 }
			] as const
	),
	['kneel', { stride: 0, gait: 0, crouch: 1, air: 0, vy: 0, moving: 0 }],
	...[0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75].map(
		(s) => [`crouch_${s}`, { stride: s, gait: 0.3, crouch: 1, air: 0, vy: 0, moving: 1 }] as const
	),
	['jump', { stride: 0, gait: 0.5, crouch: 0, air: 1, vy: 4, moving: 1 }],
	['fall', { stride: 0, gait: 0.5, crouch: 0, air: 1, vy: -4, moving: 1 }],
	// The suit's radar button (#1158): the right fist on the left cuff, standing and walking.
	['suit_button', { stride: 0, gait: 0, crouch: 0, air: 0, vy: 0, moving: 0, press: 1 }],
	[
		'suit_button_walk',
		{ stride: 0.5, gait: 0.25, crouch: 0, air: 0, vy: 0, moving: 1, pace: 1.3, press: 1 }
	]
];

if (
	process.argv[1] &&
	import.meta.url === new URL(`file:///${resolve(process.argv[1]).replace(/\\/g, '/')}`).href
) {
	const out = resolve(process.argv[2] ?? 'poses');
	const model = resolve(process.argv[3] ?? OUTPUT);
	await mkdir(out, { recursive: true });
	const io = new NodeIO();
	for (const [name, input] of POSES) {
		const doc = await io.read(model);
		const body = pilotBody(input);
		for (const node of doc.getRoot().listNodes()) {
			const j = node.getName() as (typeof PILOT_JOINTS)[number];
			if (!PILOT_JOINTS.includes(j) || name === 'rest') continue;
			const q = body.joints[j];
			node.setRotation(q ? [q.x, q.y, q.z, q.w] : [0, 0, 0, 1]);
			if (j === 'hips') {
				const r = PILOT_REST.hips.at;
				node.setTranslation([r.x + body.lift.x, r.y + body.lift.y, r.z + body.lift.z]);
			}
		}
		await io.write(join(out, `${name}.glb`), doc);
	}
	console.log(`poses: ${POSES.length} -> ${out}`);
}
