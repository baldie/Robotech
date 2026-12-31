// The pose viewer's controls (#4054): what stands there, from where, how fast, and the
// moment. A debug panel over the page, made only by the viewer, and never in a capture with
// no HUD. What it is set to is said back as a link.
import { POSE_MOST, POSE_SPEEDS, POSE_VIEWS, type PoseSpec, type PoseView } from './poseLink';

export interface PanelActs {
	/** Something else to show, from its start. */
	show(change: Partial<PoseSpec>): void;
	/** The same, seen otherwise. */
	tune(change: Partial<Pick<PoseSpec, 'speed' | 'view'>>): void;
	/** Holds it at `ms`; and plays on from there. */
	hold(ms: number): void;
	play(): void;
	/** Holds it `ticks` on from now. */
	step(ticks: number): void;
}
export interface PosePanel {
	say(now: {
		readonly ms: number;
		readonly long: number;
		readonly playing: boolean;
		readonly label: string;
		readonly link: string;
	}): void;
	dispose(): void;
}
export interface Choice {
	readonly value: string;
	readonly label: string;
	readonly group: string;
}

const CSS =
	'position:fixed;left:8px;bottom:8px;z-index:9999;max-width:min(720px,calc(100vw - 16px));padding:8px;display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:rgba(12,14,20,.86);color:#eee;font:13px system-ui,sans-serif;border-radius:6px;pointer-events:auto;cursor:default';

export function createPosePanel(
	spec: PoseSpec,
	choices: readonly Choice[],
	acts: PanelActs
): PosePanel {
	const root = document.createElement('section');
	root.setAttribute('aria-label', 'Invid pose viewer');
	root.dataset['invidPoses'] = '';
	root.style.cssText = CSS;
	// Its clicks and keys are its own: none fires a gun or takes the pointer.
	for (const type of [
		'pointerdown',
		'mousedown',
		'click',
		'touchstart',
		'keydown',
		'keyup',
		'wheel'
	])
		root.addEventListener(type, (e) => e.stopPropagation(), { passive: true });

	const labelled = <T extends HTMLElement>(name: string, control: T): T => {
		const label = document.createElement('label');
		label.append(`${name} `, control);
		root.append(label);
		return control;
	};
	const select = (
		name: string,
		options: readonly Choice[],
		value: string,
		pick: (v: string) => void
	) => {
		const el = labelled(name, document.createElement('select'));
		const groups = new Map<string, HTMLElement>();
		for (const o of options) {
			let into: HTMLElement = el;
			if (o.group) {
				if (!groups.has(o.group)) {
					const group = document.createElement('optgroup');
					group.label = o.group;
					groups.set(o.group, group);
					el.append(group);
				}
				into = groups.get(o.group)!;
			}
			into.append(new Option(o.label, o.value));
		}
		// A replay the link gave its own numbers is on no list.
		if (!options.some((o) => o.value === value)) el.append(new Option(value, value));
		el.value = value;
		el.addEventListener('change', () => pick(el.value));
		return el;
	};
	const flat = (values: readonly (string | number)[]): Choice[] =>
		values.map((v) => ({ value: `${v}`, label: `${v}`, group: '' }));

	const none = { value: '', label: 'nothing', group: '' };
	const both = () => [first.value, second.value].filter(Boolean);
	const first = select('Show', choices, spec.show[0]!, () => acts.show({ show: both() }));
	const second = select('beside', [none, ...choices], spec.show[1] ?? '', () =>
		acts.show({ show: both(), walks: !second.value })
	);
	select('how many', flat([1, 2, 4, 8, 12, POSE_MOST]), `${spec.count}`, (v) =>
		acts.show({ count: Number(v) })
	);
	select('from', flat(POSE_VIEWS), spec.view, (v) => acts.tune({ view: v as PoseView }));
	select('speed', flat(POSE_SPEEDS), `${spec.speed}`, (v) => acts.tune({ speed: Number(v) }));

	const button = (text: string, name: string, act: () => void) => {
		const el = document.createElement('button');
		el.type = 'button';
		el.textContent = text;
		el.setAttribute('aria-label', name);
		el.addEventListener('click', act);
		root.append(el);
		return el;
	};
	button('◂', 'One tick back', () => acts.step(-1));
	let playing = false;
	const go = button('Pause', 'Play or pause', () => (playing ? acts.step(0) : acts.play()));
	button('▸', 'One tick on', () => acts.step(1));
	const bar = labelled('at', document.createElement('input'));
	bar.type = 'range';
	bar.min = '0';
	bar.step = 'any';
	bar.style.width = '220px';
	bar.addEventListener('input', () => acts.hold(Number(bar.value)));
	const time = document.createElement('output');
	const link = document.createElement('a');
	link.textContent = 'link';
	link.style.color = '#9cf';
	root.append(time, link);
	document.body.append(root);

	return {
		say(now) {
			playing = now.playing;
			go.textContent = playing ? 'Pause' : 'Play';
			bar.max = `${now.long}`;
			bar.value = `${now.ms}`;
			time.textContent = `${(now.ms / 1000).toFixed(2)} of ${(now.long / 1000).toFixed(2)} s · ${now.label}`;
			if (link.getAttribute('href') !== now.link) link.href = now.link;
		},
		dispose: () => root.remove()
	};
}
