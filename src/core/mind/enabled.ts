/**
 * Learned enemies' switch (#627, standard since #733): on unless `?learned=off`,
 * the debug kill switch that brings back the hand-written rules. Its own module
 * so main.ts can read it without pulling the mind (core/mind/learned) into the
 * main chunk.
 */
export function learnedEnabled(search: string): boolean {
	return !off(search, 'learned');
}

/**
 * The Regult on the Glaug's mind (#898, standard): David, 2026-12-11, "we
 * need to get the basic battle pod to use the advanced AI similar to the
 * Glaug". On, the tactical battle pod is driven by the rules roam
 * (guide/roam: the utility brain, its behaviour tree, the street graph, its
 * ears and eyes) that drives the officer's pod, on its own legs, hop and
 * guns. `?regultai=off` is the kill switch: the learned mind (#627) drives it
 * again, as before.
 */
export function regultAiEnabled(search: string): boolean {
	return !off(search, 'regultai');
}

/**
 * Whether the learned mind drives any foe (#627, #898): only with the Regult
 * back on it (`?regultai=off`) and learned enemies not switched off. main.ts
 * loads the mind's chunk and weights only then.
 */
export function learnedDrives(search: string): boolean {
	return learnedEnabled(search) && !regultAiEnabled(search);
}

function off(search: string, word: string): boolean {
	const raw = new URLSearchParams(search).get(word)?.trim().toLowerCase();
	// eslint-disable-next-line robotech/kill-switch-tag -- predates #1434: whether this switch is sim or view is not yet checked
	return raw === 'off' || raw === '0' || raw === 'false';
}
