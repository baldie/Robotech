/**
 * The ink impact frame (#263): for two frames on a hard hit the scene flips
 * to two tones, the lit shapes (the fighter, the hull) inked black on a hot
 * white-amber field, with brush focus lines closing in from the edges. The
 * cel-anime impact frame, drawn in the HUD's own ink and amber.
 *
 * A CSS filter on the canvas thresholds the scene (`body.impact`), and a DOM
 * overlay like the doors' flash (./ending.ts) heats it and draws the lines:
 * nothing to pay while it is hidden.
 * The look is in ../theme.css. core/feel/hitstop decides when it shows.
 */
export function createImpactFrame(parent: HTMLElement) {
	const frame = document.createElement('div');
	frame.id = 'impact-frame';
	frame.setAttribute('aria-hidden', 'true');
	for (const layer of ['heat', 'lines']) {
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
			parent.classList.toggle('impact', on);
		}
	};
}
