// The opening frame's rays and where they hit the default Earth, shared by
// looks.test.ts (the haze, from code alone) and looks.bake.test.ts (land and
// sea, from the source map, an LFS file the edit loop never reads, #814).
import { introCamera, createIntro } from '../../core/intro/launch';
import { normalize, type Vec3 } from '../vec3';
import { DEFAULT_EARTH, earthFrame, EARTHS, traceEarth, type EarthLook } from './looks';

export interface OpeningFrame {
	look: EarthLook;
	frame: ReturnType<typeof earthFrame>;
	/** One ray per cell of a 64 x 36 grid over the frame. */
	frameRays: Vec3[];
	/** The rays that hit the globe, with the surface normal each one hits. */
	hits: { ray: Vec3; n: Vec3 }[];
}

/** The opening frame, as scene.ts frames it: 0.83 rad of vertical field, 16:9. */
export function openingFrame(): OpeningFrame {
	const view = introCamera(createIntro())!;
	const eye: Vec3 = [view.eye.x, view.eye.y, view.eye.z];
	const forward = normalize([
		view.target.x - eye[0],
		view.target.y - eye[1],
		view.target.z - eye[2]
	]);
	const right = normalize([forward[2], 0, -forward[0]]);
	const up: Vec3 = [
		forward[1] * right[2] - forward[2] * right[1],
		forward[2] * right[0] - forward[0] * right[2],
		forward[0] * right[1] - forward[1] * right[0]
	];
	const tanY = Math.tan(0.83 / 2),
		tanX = tanY * (16 / 9);
	const frameRays: Vec3[] = [];
	for (let j = 0; j < 36; j++) {
		for (let i = 0; i < 64; i++) {
			const x = ((i + 0.5) / 64) * 2 - 1,
				y = ((j + 0.5) / 36) * 2 - 1;
			frameRays.push(
				normalize(
					[0, 1, 2].map(
						(k) => forward[k]! + right[k]! * x * tanX + up[k]! * y * tanY
					) as unknown as Vec3
				)
			);
		}
	}
	const look = EARTHS[DEFAULT_EARTH]!;
	const frame = earthFrame(look);
	const hits = frameRays
		.map((ray) => ({ ray, n: traceEarth(look, ray) }))
		.filter((h): h is { ray: Vec3; n: Vec3 } => h.n !== null);
	return { look, frame, frameRays, hits };
}
