// The dark marks a Cyclone's tyres leave on the road as it slides round
// (#3587, core/drive/brakeSlide): short lengths laid end to end under each wheel
// while core says it slides, on the paving alone (on sand it raises dust,
// ./dustView). One mesh, one draw call; past its pool the oldest go first.
//
// Render only reads.
import { Constants } from '@babylonjs/core/Engines/constants';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Matrix, Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import '@babylonjs/core/Meshes/thinInstanceMesh';
import { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData';
import type { Scene } from '@babylonjs/core/scene';
import type { CityLayout } from '../../core/city/layout';
import { CYCLONE_AXLES, type Drive } from '../../core/drive';
import type { Vec3 } from '../../core/math';
import { onStreet } from '../../core/smoke/dustTrails';
import { coplanar } from '../coplanar';
import { WORLD_GROUP } from '../groups';
import { noShadow } from '../shadowPolicy';

/** Its look: a guess (taste: materials), not yet seen by David. */
const MARK = {
	/** Lengths held, two tyres' together: about three slides from flat out, or one. */
	most: { desktop: 256, lowPower: 96 },
	/** Each at least this long (m), and this wide. */
	length: 0.35,
	width: 0.11,
	alpha: 0.55,
	/** Slower than this (m/s) it leaves none. */
	from: 1,
	/** Further than this (m) between two frames is a jump, not a slide. */
	jump: 4,
	/** Over the road (m). */
	lift: 0.015
} as const;
const WHEELS = [CYCLONE_AXLES.front.ahead, CYCLONE_AXLES.rear.ahead] as const;

export interface TyreMarks {
	readonly meshes: readonly Mesh[];
	/** How many lengths of it lie on the road. */
	readonly laid: number;
	/** This frame: `rider` where the player's own is drawn. */
	frame(
		drive: Drive | null | undefined,
		rider: { readonly position: Vec3; readonly facing: number } | null
	): void;
	/** A new run: none. */
	reset(): void;
	dispose(): void;
}

export function createTyreMarks(
	scene: Scene,
	layout: Pick<CityLayout, 'streets'>,
	{ lowPower }: { lowPower: boolean }
): TyreMarks {
	const most = lowPower ? MARK.most.lowPower : MARK.most.desktop;
	const mesh = new Mesh('Tyre marks', scene);
	const data = new VertexData();
	data.positions = [-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5];
	data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
	data.indices = [0, 2, 1, 0, 3, 2];
	data.applyToMesh(mesh, false);
	const material = new StandardMaterial('Tyre marks', scene);
	material.disableLighting = true;
	material.emissiveColor = new Color3(0.02, 0.02, 0.025);
	material.alpha = MARK.alpha;
	material.alphaMode = Constants.ALPHA_COMBINE;
	material.backFaceCulling = false;
	material.disableDepthWrite = true;
	coplanar(material, 'tyreMark');
	mesh.material = material;
	mesh.renderingGroupId = WORLD_GROUP;
	mesh.isPickable = false;
	mesh.alwaysSelectAsActiveMesh = true;
	noShadow([mesh], 'vfx');
	const at = new Float32Array(most * 16);
	mesh.thinInstanceSetBuffer('matrix', at, 16, false);

	let laid = 0;
	let next = 0;
	/** Where each tyre's last length ended. Null: it is not marking. */
	const ends: (Vec3 | null)[] = WHEELS.map(() => null);
	const show = () => {
		mesh.thinInstanceCount = laid;
		mesh.setEnabled(laid > 0);
	};
	show();
	const [size, mid, turn, matrix] = [new Vector3(), new Vector3(), new Quaternion(), new Matrix()];
	const lay = (a: Vec3, b: Vec3, long: number) => {
		// A hair over its length, so a curve has no gaps and no dark joints.
		size.set(MARK.width, 1, long + MARK.width / 8);
		mid.set((a.x + b.x) / 2, (a.y + b.y) / 2 + MARK.lift, (a.z + b.z) / 2);
		Quaternion.RotationYawPitchRollToRef(Math.atan2(b.x - a.x, b.z - a.z), 0, 0, turn);
		Matrix.ComposeToRef(size, turn, mid, matrix);
		matrix.copyToArray(at, next * 16);
		next = (next + 1) % most;
		laid = Math.min(most, laid + 1);
	};

	return {
		meshes: [mesh],
		get laid() {
			return laid;
		},
		frame(drive, rider) {
			const slides =
				!!drive?.slide &&
				!drive.slide.grips &&
				!drive.air &&
				Math.hypot(drive.vx, drive.vz) > MARK.from;
			let more = false;
			WHEELS.forEach((ahead, i) => {
				if (!slides || !rider) {
					ends[i] = null;
					return;
				}
				const { position: p, facing } = rider;
				const spot = {
					x: p.x + Math.sin(facing) * ahead,
					y: p.y,
					z: p.z + Math.cos(facing) * ahead
				};
				const was = ends[i];
				const gone = was ? Math.hypot(spot.x - was.x, spot.z - was.z) : 0;
				if (!onStreet(layout, spot)) ends[i] = null;
				else if (!was || gone > MARK.jump) ends[i] = spot;
				else if (gone >= MARK.length) {
					lay(was, spot, gone);
					ends[i] = spot;
					more = true;
				}
			});
			if (!more) return;
			mesh.thinInstanceBufferUpdated('matrix');
			show();
		},
		reset() {
			laid = next = 0;
			ends.fill(null);
			show();
		},
		dispose() {
			mesh.dispose();
			material.dispose();
		}
	};
}
