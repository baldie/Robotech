/**
 * Babylon draws rendering groups in ascending order and clears depth before
 * each one, so nothing in a later group is depth-tested against an earlier
 * one (#68 review). The backdrop — sky and distant battle — sits on a shell
 * around the camera at 4.4-6 km: depth-tested against the world, it covered
 * the SDF-1 once the camera was that far from it. In its own earlier group it
 * can only ever be behind, while ships still hide stars inside the group.
 *
 * The backdrop has to be the lower group, and groups start at 0, so the world
 * cannot keep Babylon's default: each place that makes a world mesh (scene.ts,
 * mission.ts, graze.ts) puts it in WORLD_GROUP as it makes it. Not through
 * scene.onNewMeshAddedObservable: Babylon notifies that a timeout later, after
 * a mesh may already have drawn a frame in the wrong group. scene.test.ts
 * fails if a world mesh is left in the backdrop group.
 */
export const BACKDROP_GROUP = 0;
export const WORLD_GROUP = 1;
/** The painted sky's mesh, by name (sky/daySky): the sandstorm (sky/storm) closes over it. */
export const DAY_SKY = 'day sky';
/**
 * A lift's car riding its shaft (#634), with its doors, the box over them and
 * the buttons: drawn after the world, its depth cleared, so the floors' slabs
 * the car passes through never show inside it. The camera is in the shut car
 * while anything is in here, so the car covers everything the world drew.
 */
export const CAR_GROUP = 2;

/**
 * Puts a loaded model's meshes in WORLD_GROUP. Source meshes go first, then
 * instances: a glTF node that reuses a mesh loads as an InstancedMesh, whose
 * renderingGroupId is its source's, and setting it to anything else logs
 * "setting renderingGroupId of an instanced mesh has no effect" (#89). Tagging
 * sources first means an instance only ever sees the value it already has, so
 * the import order of the result's meshes does not matter.
 */
export function tagWorld(meshes: readonly { renderingGroupId: number; getClassName(): string }[]) {
	const instance = (mesh: (typeof meshes)[number]) => mesh.getClassName() === 'InstancedMesh';
	for (const mesh of meshes) if (!instance(mesh)) mesh.renderingGroupId = WORLD_GROUP;
	for (const mesh of meshes) if (instance(mesh)) mesh.renderingGroupId = WORLD_GROUP;
}
