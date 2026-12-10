/**
 * Which model the pilot on foot is drawn with (#649). David's own pilot, made
 * with TRELLIS and rigged to the on-foot rig's joints, is standard; `?pilot=old`
 * is the kill switch that brings back #421's, should the new one break. Both
 * take the same poses (./pilotRig): only the look differs.
 */
export type PilotModel = 'trellis' | 'old';

export function pickPilotModel(search: string): PilotModel {
	const raw = new URLSearchParams(search).get('pilot')?.trim().toLowerCase();
	return raw === 'old' ? 'old' : 'trellis';
}
