import type { Drift } from '../../core/net/predict';

/** How far the page's prediction and its server have been apart (#2432), for the HUD and the crash log. */
export function driftLine({ desyncs, worst }: Pick<Drift, 'desyncs' | 'worst'>): string {
	if (!desyncs) return 'desync 0';
	const cm = (worst.metres * 100).toFixed(1);
	return `desync ${desyncs} · worst ${cm} cm, ${(worst.radians * 1000).toFixed(1)} mrad`;
}

/** Says `line` beside the frame rate, and on the page for the crash log (src/ui/crash/catcher). */
export function showDrift(root: Document, line: string) {
	if (root.body.dataset['desync'] === line) return;
	root.body.dataset['desync'] = line;
	let el = root.getElementById('desync');
	if (!el) {
		el = root.createElement('span');
		el.id = 'desync';
		el.className = 'label';
		root.getElementById('fps')?.append(el);
	}
	el.textContent = line;
}
