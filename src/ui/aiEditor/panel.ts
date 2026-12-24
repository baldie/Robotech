import {
	CURVE_KEYS,
	INPUTS,
	WEIGHT_RANGE,
	exportBehaviour,
	inputRange,
	parseBehaviourText,
	sameBehaviour,
	setCurveEnd,
	setInput,
	setWeight,
	type Clause
} from '../../core/ai/behaviourEdit';
import type { Behaviour, Rule, Scores } from '../../core/ai/utility';

/**
 * The AI behaviour editor (#286, behind Options > Experimental): a panel over
 * play for the intruder's five rules. A weight and each consideration's input
 * and curve ends are edited live; the live scores and the held action show
 * while it flies. It is a plain panel, not a modal: the game keeps running
 * behind it, which is the point.
 *
 * The look is the cockpit's (ui/theme.css, "AI behaviour editor"). Closed it is
 * `hidden`: no focus stop, no key, and the canvas keeps the keyboard.
 */
/**
 * One table the panel edits: the space intruder's five rules, or the city
 * intruder's four (#411). Each has its own actions, store and live brain.
 */
export interface AiSheet<A extends string = string> {
	/** What the picker calls it. */
	label: string;
	/** Its actions, in the scorer's order. */
	actions: readonly A[];
	/** The table in force when the page loaded. */
	initial: Behaviour<A>;
	/** A fresh copy of the shipped table. */
	shipped(): Behaviour<A>;
	/** An edit: fly with this table at once. */
	onChange(behaviour: Behaviour<A>): void;
	/** Store this table, or clear the store when null (Reset to shipped). */
	persist(behaviour: Behaviour<A> | null): void;
	/** What it is doing now, or null while it is not about. */
	brain(): { mode: string; action: A | null; scores: Scores<A> | null } | null;
	/** What the live view says while `brain` is null. */
	idle: string;
}

import {
	choices,
	GENERATION_LABEL,
	GENERATIONS,
	loadGeneration,
	type Generation,
	type Trial
} from '../../core/guide/regultLab';
import { labLines } from './labReadout';
import { explain, type Recorder } from './recorder';
export { recorder } from './recorder';
import { leadAlive, type Lead } from '../../core/guide/lead';
export interface AiEditorOptions {
	monitor?: { log: Recorder; foes(): readonly (Lead | null)[]; metadata(): object };
	/** The Regult on trial (#2100): what the menu asked for, what loaded, and the session's switch. */
	lab?: { asked: Generation; initial: Trial | null; set(trial: Trial | null): void };
	/** The tables, the first shown first. */
	sheets: readonly AiSheet[];
	/** Gives the keyboard back to play when the panel closes. */
	returnFocus(): void;
	/** Copies text to the clipboard; false when the page may not. */
	copy(text: string): Promise<boolean>;
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string) => {
	const node = document.createElement(tag);
	if (className) node.className = className;
	if (text !== undefined) node.textContent = text;
	return node;
};

const KEY_LABEL: Record<string, string> = {
	from: 'from',
	to: 'to',
	low: 'low',
	peak: 'peak',
	high: 'high'
};

export function mountAiEditor(options: AiEditorOptions) {
	let sheet = options.sheets[0]!;
	let table: Behaviour<string> = sheet.initial;
	let shipped: Behaviour<string> = sheet.shipped();
	/** Each sheet's table as edited this visit, so switching back keeps the edits. */
	const tables = new Map<AiSheet, Behaviour<string>>(options.sheets.map((s) => [s, s.initial]));

	const panel = el('aside');
	panel.id = 'ai-editor';
	panel.hidden = true;
	panel.setAttribute('aria-label', 'AI behaviour editor');
	const button = el('button', undefined, 'AI');
	button.type = 'button';
	button.id = 'ai-open';
	button.setAttribute('aria-controls', panel.id);
	button.setAttribute('aria-expanded', 'false');
	button.setAttribute('aria-keyshortcuts', 'I');

	const head = el('div', 'ai-head');
	head.append(el('h2', undefined, 'AI behaviour'));
	const close = el('button', undefined, 'Close');
	close.type = 'button';
	head.append(close);

	// Live view: one row per action, a bar for its score, the held one lit.
	const live = el('section', 'ai-live');
	live.setAttribute('aria-label', 'Live scores');
	const mode = el('p', 'ai-mode');
	mode.setAttribute('role', 'status');
	const liveRows = new Map<
		string,
		{ row: HTMLElement; bar: HTMLElement; value: HTMLOutputElement }
	>();
	function buildLive() {
		live.replaceChildren(mode);
		liveRows.clear();
		for (const action of sheet.actions) {
			const row = el('div', 'ai-score');
			const name = el('span', undefined, action);
			const track = el('span', 'ai-track');
			const bar = el('i');
			track.append(bar);
			const value = el('output', undefined, '-');
			row.append(name, track, value);
			live.append(row);
			liveRows.set(action, { row, bar, value });
		}
	}

	// Which intruder's table (#411): the space one's or the city one's.
	const picker = el('label', 'ai-field ai-sheet');
	picker.append(el('span', undefined, 'Intruder'));
	const pick = el('select');
	options.sheets.forEach((s, i) => {
		const option = el('option', undefined, s.label);
		option.value = String(i);
		pick.append(option);
	});
	picker.append(pick);
	picker.hidden = options.sheets.length < 2;
	function show(next: AiSheet) {
		tables.set(sheet, table);
		sheet = next;
		table = tables.get(sheet) ?? sheet.initial;
		shipped = sheet.shipped();
		pick.value = String(options.sheets.indexOf(sheet));
		text.value = '';
		say('');
		shown = '';
		buildLive();
		build();
		dirty();
	}
	pick.addEventListener('change', () => show(options.sheets[Number(pick.value)] ?? sheet));

	const rules = el('div', 'ai-rules');
	const notice = el('p', 'ai-notice');
	notice.setAttribute('role', 'status');
	const text = el('textarea');
	text.setAttribute('aria-label', 'Table as JSON: Export fills it, Import reads it');
	text.rows = 6;
	text.spellcheck = false;
	const actions = el('div', 'ai-actions');
	const exportButton = el('button', undefined, 'Export');
	const importButton = el('button', undefined, 'Import');
	const reset = el('button', undefined, 'Reset to shipped');
	for (const b of [exportButton, importButton, reset]) {
		b.type = 'button';
		actions.append(b);
	}
	const body = el('div', 'ai-body');
	panel.append(body);
	const experiment = el('div');
	const labField = el('label', 'ai-field');
	const labPick = el('select');
	for (const g of GENERATIONS) labPick.add(new Option(GENERATION_LABEL[g], g));
	labField.append(el('span', undefined, 'Regult AI'), labPick);
	const labNote = el('p', 'ai-notice');
	labNote.setAttribute('role', 'status');
	const detail = el('div');
	detail.style.whiteSpace = 'pre-line';
	let trial: Trial | null = options.lab?.initial ?? null;
	if (options.lab) {
		const lab = options.lab;
		const failed = (g: Generation) =>
			g !== 'rules' && !trial ? `${GENERATION_LABEL[g]} could not load. Playing by the rules.` : '';
		labPick.value = trial?.generation ?? 'rules';
		labNote.textContent = failed(lab.asked);
		experiment.append(labField, labNote, detail);
		// This visit only: the menu's pick comes back on reload.
		labPick.addEventListener('change', async () => {
			const asked = labPick.value as Generation;
			labPick.disabled = true;
			trial = await loadGeneration(asked);
			lab.set(trial);
			labPick.value = trial?.generation ?? 'rules';
			labNote.textContent = failed(asked);
			labPick.disabled = false;
		});
	}
	const monitor = options.monitor;
	const watch = el('section');
	const who = el('select');
	who.setAttribute('aria-label', 'Observed city enemy');
	const thought = el('div');
	thought.style.whiteSpace = 'pre-line';
	const dump = el('button', undefined, 'Export AI Log');
	dump.type = 'button';
	watch.append(who, thought, dump);
	who.addEventListener('change', () => {
		if (who.value) monitor?.log.select(Number(who.value));
	});
	dump.addEventListener('click', () => {
		if (!monitor) return;
		const log = monitor.log;
		const data = {
			schema: 1,
			scoreOrder: choices,
			...monitor.metadata(),
			enemy: log.id(),
			frames: log.history()
		};
		const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
		const link = el('a');
		link.href = url;
		link.download = 'ai-' + log.id() + '-' + Date.now() + '.json';
		link.click();
		setTimeout(() => URL.revokeObjectURL(url), 10000);
	});
	let roster = '';
	function refresh() {
		if (!monitor) return;
		watch.hidden = sheet !== options.sheets.at(-1);
		if (watch.hidden) return;
		const { log } = monitor;
		const foes = monitor.foes();
		const ids = foes.filter(leadAlive).filter((f) => f.roam && f.id !== undefined);
		const id = log.id();
		const active = log.selected(foes);
		const key = id + '|' + ids.map((f) => f.id).join(',');
		if (roster !== key) {
			roster = key;
			who.replaceChildren();
			if (!active)
				who.add(new Option(id === undefined ? 'Waiting for enemy' : '#' + id + ' · ended', ''));
			for (const f of ids)
				who.add(new Option('#' + f.id + ' · ' + (f.role ?? 'tactical'), String(f.id)));
			who.value = active ? String(id) : '';
		}
		const frame = log.latest();
		const message = frame
			? (active ? '' : 'Last sample\n') + explain(frame)
			: 'Waiting for a city enemy';
		if (thought.textContent !== message) thought.textContent = message;
		dump.disabled = !frame;
	}
	body.append(
		head,
		picker,
		...(monitor ? [watch] : []),
		...(options.lab ? [experiment] : []),
		live,
		rules,
		el('h3', undefined, 'Table'),
		text,
		actions,
		notice
	);

	function say(message: string) {
		notice.textContent = message;
	}

	function apply(next: Behaviour<string>) {
		if (next === table) return;
		table = next;
		sheet.onChange(table);
		sheet.persist(sameBehaviour(table, shipped) ? null : table);
		dirty();
	}

	const dirtyTag = el('span', 'ai-dirty');
	head.querySelector('h2')!.append(dirtyTag);
	function dirty() {
		dirtyTag.textContent = sameBehaviour(table, shipped) ? '' : ' (edited)';
	}

	function number(
		label: string,
		[min, max, step]: readonly [number, number, number],
		/** Read at the time of use: an edit leaves the field built, so a copy goes stale. */
		value: () => number,
		set: (n: number) => void
	) {
		const wrap = el('label', 'ai-field');
		wrap.append(el('span', undefined, label));
		const input = el('input');
		input.type = 'number';
		input.min = String(min);
		input.max = String(max);
		input.step = String(step);
		input.inputMode = 'decimal';
		input.value = String(value());
		input.addEventListener('change', () => {
			const n = input.valueAsNumber;
			if (Number.isFinite(n)) set(n);
			else input.value = String(value());
		});
		wrap.append(input);
		return { wrap, input };
	}

	/** Draws every rule's controls from `table`; edits rebuild only their own clause. */
	function build() {
		rules.replaceChildren();
		for (const action of sheet.actions) {
			const details = el('details');
			const summary = el('summary', undefined, action);
			const weightLabel = el('output', undefined, '');
			summary.append(weightLabel);
			details.append(summary);
			const clauses: [Clause, Rule][] = [['main', table[action]!]];
			if (table[action]!.or) clauses.push(['or', table[action]!.or!]);
			const fill = () => {
				const current = table[action]!;
				weightLabel.value = ` ${current.weight.toFixed(2)}`;
			};
			fill();
			for (const [clause] of clauses) details.append(clauseBox(action, clause, fill));
			rules.append(details);
		}
	}

	function clauseBox(action: string, clause: Clause, onEdit: () => void) {
		const box = el('div', 'ai-clause');
		const read = () => (clause === 'main' ? table[action]! : table[action]!.or!);
		if (clause === 'or') box.append(el('p', 'ai-or', 'or (the better of the two)'));
		const weight = number(
			'weight',
			WEIGHT_RANGE,
			() => read().weight,
			(n) => {
				apply(setWeight(table, action, clause, n));
				weight.input.value = String(read().weight);
				onEdit();
			}
		);
		box.append(weight.wrap);
		const considerations = el('div');
		box.append(considerations);
		const draw = () => {
			considerations.replaceChildren();
			read().considerations.forEach((c, index) => {
				const line = el('div', 'ai-consideration');
				const pick = el('select');
				pick.setAttribute('aria-label', `${action} consideration ${index + 1} input`);
				for (const input of INPUTS) {
					const option = el('option', undefined, input);
					option.value = input;
					option.selected = input === c.input;
					pick.append(option);
				}
				pick.addEventListener('change', () => {
					apply(setInput(table, action, clause, index, pick.value as (typeof INPUTS)[number]));
					draw();
				});
				line.append(pick, el('span', 'ai-kind', c.curve.kind));
				const ends = el('div', 'ai-ends');
				for (const key of CURVE_KEYS[c.curve.kind]) {
					const value = (c.curve as unknown as Record<string, number>)[key]!;
					const field = number(
						KEY_LABEL[key]!,
						inputRange(c.input),
						() => value,
						(n) => {
							apply(setCurveEnd(table, action, clause, index, key, n));
							draw();
						}
					);
					ends.append(field.wrap);
				}
				line.append(ends);
				considerations.append(line);
			});
		};
		draw();
		return box;
	}

	function setOpen(open: boolean) {
		if (!!panel.hidden !== open) return;
		panel.hidden = !open;
		button.setAttribute('aria-expanded', String(open));
		if (open) close.focus({ preventScroll: true });
		else options.returnFocus();
	}

	/** Opening on a sheet whose intruder is not about, when another's is: show that one. */
	function follow() {
		if (sheet.brain()) return;
		const about = options.sheets.find((s) => s.brain());
		if (about) show(about);
	}
	button.addEventListener('click', () => {
		if (panel.hidden) follow();
		setOpen(!!panel.hidden);
	});
	close.addEventListener('click', () => setOpen(false));
	// eslint-disable-next-line robotech/input-through-presses -- the debug AI editor panel's own Esc and hotkey, not the game
	panel.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			setOpen(false);
		}
	});
	// The hotkey: I, never while a field has the keyboard.
	// eslint-disable-next-line robotech/input-through-presses -- the debug AI editor panel's own Esc and hotkey, not the game
	window.addEventListener('keydown', (event) => {
		if (event.code !== 'KeyI' || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
			return;
		const target = event.target as HTMLElement | null;
		if (target && (target.closest('input, textarea, select') || target.isContentEditable)) return;
		if (document.querySelector('dialog[open]')) return;
		if (panel.hidden) follow();
		setOpen(!!panel.hidden);
	});

	exportButton.addEventListener('click', async () => {
		text.value = exportBehaviour(table);
		const copied = await options.copy(text.value);
		if (!copied) text.select();
		say(copied ? 'Copied the table as JSON.' : 'Select the text above and copy it.');
	});
	importButton.addEventListener('click', () => {
		const parsed = parseBehaviourText(text.value, sheet.actions);
		if (!parsed.ok) {
			say(`Not imported: ${parsed.error}. The current table is kept.`);
			return;
		}
		apply(parsed.behaviour);
		build();
		say('Imported. It is flying now.');
	});
	reset.addEventListener('click', () => {
		apply(sheet.shipped());
		build();
		sheet.persist(null);
		text.value = '';
		say('Back to the shipped table.');
	});

	let shown = '';
	const nav = document.querySelector('nav')!;
	nav.prepend(button);
	// Inside the page's <main> landmark (#1468), with the rest of the HUD.
	(document.querySelector('main') ?? document.body).append(panel);
	buildLive();
	build();
	dirty();

	return {
		/** Once per rendered frame: the live scores and the held action. */
		update() {
			if (panel.hidden) return;
			refresh();
			if (monitor) experiment.hidden = watch.hidden;
			if (options.lab && monitor) {
				const frame = monitor.log.latest();
				const lines = trial
					? labLines(
							trial,
							frame?.trace ?? null,
							frame?.gaveUp ?? null,
							frame?.ms ?? 0,
							frame?.evidence ?? null
						).join('\n')
					: '';
				if (detail.textContent !== lines) detail.textContent = lines;
			}
			const brain = sheet.brain();
			const scores = (brain?.scores ?? null) as Record<string, number> | null;
			const key = `${brain?.mode}|${brain?.action}|${sheet.actions.map((a) => scores?.[a]?.toFixed(2)).join()}`;
			if (key === shown) return;
			shown = key;
			mode.textContent = brain
				? `${monitor && !watch.hidden ? 'Baseline · ' : ''}${brain.mode}${brain.action ? `, holding ${brain.action}` : ''}`
				: sheet.idle;
			for (const [action, { row, bar, value }] of liveRows) {
				const score = scores?.[action] ?? 0;
				bar.style.width = `${Math.round(score * 100)}%`;
				value.value = scores ? score.toFixed(2) : '-';
				row.classList.toggle('held', brain?.action === action);
			}
		},
		get open() {
			return !panel.hidden;
		}
	};
}
