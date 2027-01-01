// The sign over the Invid the Regis is in (#3916): one thin ring of pale light over its
// head, for as long as she has it, so it can be told from the rest without sound. It
// changes nothing: who she is in is core's (core/earth/regis), drawn between steps.
//
// The ring, its size and its colour are a guess (colour-lighting), not yet seen by David.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder';
import type { Scene } from '@babylonjs/core/scene';
import { ENFORCER_SIZE } from '../../core/earth/enforcerBody';
import type { RegisLine } from '../../core/earth/regis';
import {
	ROYAL_SIZE,
	SCOUT,
	scoutUp,
	SOLDIER_SIZE,
	TROOPER_SIZE,
	type Scout
} from '../../core/earth/scout';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';
import { FLIGHT } from './royalMoves';

const LOOK = {
	/** Over its head, and across, by whose head it is (m): a Scout rears up under it. */
	over: { scout: 1, soldier: 0.35, shockTrooper: 0.35, enforcer: 0.35, royalCommand: 0.45 },
	wide: { scout: 1.1, soldier: 0.8, shockTrooper: 2.2, enforcer: 2.8, royalCommand: 2.4 },
	/** How thick, of how wide. */
	thick: 0.07,
	colour: [0.8, 0.62, 1],
	alpha: 0.9,
	/** It comes, and fades out where it was, in this long, and breathes this slowly and this much. */
	easeMs: 300,
	breathMs: 1800,
	breath: 0.05
} as const;
const HIGH = {
	scout: SCOUT.size.y,
	soldier: SOLDIER_SIZE.y,
	shockTrooper: TROOPER_SIZE.y,
	enforcer: ENFORCER_SIZE.y,
	royalCommand: ROYAL_SIZE.y
} as const;

export interface RegisView {
	/** The sign over the one of `invid` that `line` is spoken through, `alpha` of the way through the step. `clock`: the effects' own (ms). */
	frame(
		invid: readonly Scout[],
		line: RegisLine | null | undefined,
		alpha: number,
		clock: number
	): void;
	dispose(): void;
}

export function createRegisView(scene: Scene): RegisView {
	const paint = new StandardMaterial('Regis sign', scene);
	paint.diffuseColor = Color3.Black();
	paint.specularColor = Color3.Black();
	paint.emissiveColor = new Color3(...LOOK.colour);
	paint.disableLighting = true;
	paint.disableDepthWrite = true;
	paint.alphaMode = Constants.ALPHA_COMBINE;
	paint.alpha = LOOK.alpha;
	const ring = CreateTorus(
		'Regis sign',
		{ diameter: 1, thickness: LOOK.thick, tessellation: 32 },
		scene
	);
	ring.material = paint;
	ring.renderingGroupId = WORLD_GROUP;
	ring.isPickable = false;
	ring.setEnabled(false);
	noShadow([ring], 'vfx');
	// Built now, so the first line builds no shader.
	void paint.forceCompilationAsync(ring).catch(() => undefined);
	let last: number | null = null;
	let on = 0;
	return {
		frame(invid, line, alpha, clock) {
			const ms = last === null ? 0 : Math.min(250, Math.max(0, clock - last));
			last = clock;
			const s = line ? invid.find((o) => o.id === line.who) : undefined;
			const held = !!s && scoutUp(s);
			on = held ? Math.min(1, on + ms / LOOK.easeMs) : Math.max(0, on - ms / LOOK.easeMs);
			if (ring.isEnabled(false) !== on > 0) ring.setEnabled(on > 0);
			if (s && held) {
				const kind = (s.kind ?? 'scout') as keyof typeof HIGH;
				const { position: a } = s.before;
				const { position: b } = s;
				// A hovering Royal Command Battloid hangs `FLIGHT.high` under its core position (royalView).
				const hangs = s.royal && s.flight ? FLIGHT.high : 0;
				ring.position.set(
					a.x + (b.x - a.x) * alpha,
					a.y + (b.y - a.y) * alpha - hangs + HIGH[kind] + LOOK.over[kind],
					a.z + (b.z - a.z) * alpha
				);
				const beat = 1 + LOOK.breath * Math.sin((clock / LOOK.breathMs) * 2 * Math.PI);
				ring.scaling.setAll(LOOK.wide[kind] * beat);
			}
			paint.alpha = LOOK.alpha * on;
		},
		dispose() {
			ring.dispose();
			paint.dispose();
		}
	};
}
