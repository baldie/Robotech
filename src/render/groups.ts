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
