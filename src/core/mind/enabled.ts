/**
 * Learned enemies' switch (#627, standard since #733): on unless `?learned=off`,
 * the debug kill switch that brings back the hand-written rules. Its own module
 * so main.ts can read it without pulling the mind (core/mind/learned) into the
 * main chunk.
 */
export function learnedEnabled(search: string): boolean {
	const raw = new URLSearchParams(search).get('learned')?.trim().toLowerCase();
	return !(raw === 'off' || raw === '0' || raw === 'false');
}
