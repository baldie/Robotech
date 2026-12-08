/**
 * The ink impact frame (#263): for two frames on a hard hit the scene flips
 * to two tones, the lit shapes (the fighter, the hull) inked black on a hot
 * white-amber field, with brush focus lines closing in from the edges. The
 * cel-anime impact frame, drawn in the HUD's own ink and amber.
 *
 * A DOM overlay over the canvas, like the doors' flash (./ending.ts): a
 * backdrop filter thresholds the scene, so it costs nothing while hidden.
 * The look is in ../theme.css. core/feel/hitstop decides when it shows.
 */
export function createImpactFrame(parent: HTMLElement) {
	const frame = document.createElement('div');
	frame.id = 'impact-frame';
	frame.setAttribute('aria-hidden', 'true');
	for (const layer of ['ink', 'heat', 'lines']) {
		const part = document.createElement('div');
		part.className = layer;
		frame.append(part);
	}
	parent.append(frame);
	let shown = false;
	return {
		show(on: boolean) {
			if (on === shown) return;
			shown = on;
			frame.classList.toggle('on', on);
		}
	};
}
