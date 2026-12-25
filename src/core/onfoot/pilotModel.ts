/**
 * Which model the pilot on foot is drawn with (#649). David's own pilot, made
 * with TRELLIS and rigged to the on-foot rig's joints, is standard; `?pilot=old`
 * is the kill switch that brings back #421's, should the new one break. Both
 * take the same poses (./pilotRig): only the look differs.
 *
 * On Earth the pilot wears CVR-3 armour (#2911): the rider that came with
 * David's Cyclone, on the same rig. `?pilot=trellis` is that one's kill switch
 * (view), and `?pilot=old` still wins everywhere.
 */
export type PilotModel = 'trellis' | 'old' | 'cvr3';

/** `aboard`: in the SDF-1's city, not the Earth town. */
export function pickPilotModel(search: string, aboard = true): PilotModel {
	const raw = new URLSearchParams(search).get('pilot')?.trim().toLowerCase();
	if (raw === 'old') return 'old';
	return aboard || raw === 'trellis' ? 'trellis' : 'cvr3';
}
