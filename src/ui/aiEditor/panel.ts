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
	shippedBehaviour,
	type Clause
} from '../../core/ai/behaviourEdit';
import {
	ACTIONS,
	type Action,
	type Behaviour,
	type Rule,
	type Scores
} from '../../core/ai/utility';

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
export interface AiEditorOptions {
	/** The table in force when the page loaded. */
	initial: Behaviour;
	/** An edit: fly with this table at once. */
	onChange(behaviour: Behaviour): void;
	/** Store this table, or clear the store when null (Reset to shipped). */
	persist(behaviour: Behaviour | null): void;
	/** What the intruder is doing now, or null before it flies. */
	brain(): { mode: string; action: Action | null; scores: Scores | null } | null;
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
	let table = options.initial;
	const shipped = shippedBehaviour();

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
		Action,
		{ row: HTMLElement; bar: HTMLElement; value: HTMLOutputElement }
	>();
	for (const action of ACTIONS) {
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
	live.prepend(mode);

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
	body.append(head, live, rules, el('h3', undefined, 'Table'), text, actions, notice);

	function say(message: string) {
		notice.textContent = message;
	}

	function apply(next: Behaviour) {
		if (next === table) return;
		table = next;
		options.onChange(table);
		options.persist(sameBehaviour(table, shipped) ? null : table);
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
		value: number,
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
		input.value = String(value);
		input.addEventListener('change', () => {
			const n = input.valueAsNumber;
			if (Number.isFinite(n)) set(n);
			else input.value = String(value);
		});
		wrap.append(input);
		return { wrap, input };
	}

	/** Draws every rule's controls from `table`; edits rebuild only their own clause. */
	function build() {
		rules.replaceChildren();
		for (const action of ACTIONS) {
			const details = el('details');
			const summary = el('summary', undefined, action);
			const weightLabel = el('output', undefined, '');
			summary.append(weightLabel);
			details.append(summary);
			const clauses: [Clause, Rule][] = [['main', table[action]]];
			if (table[action].or) clauses.push(['or', table[action].or!]);
			const fill = () => {
				const current = table[action];
				weightLabel.value = ` ${current.weight.toFixed(2)}`;
			};
			fill();
			for (const [clause] of clauses) details.append(clauseBox(action, clause, fill));
			rules.append(details);
		}
	}

	function clauseBox(action: Action, clause: Clause, onEdit: () => void) {
		const box = el('div', 'ai-clause');
		const read = () => (clause === 'main' ? table[action] : table[action].or!);
		if (clause === 'or') box.append(el('p', 'ai-or', 'or (the better of the two)'));
		const weight = number('weight', WEIGHT_RANGE, read().weight, (n) => {
			apply(setWeight(table, action, clause, n));
			weight.input.value = String(read().weight);
			onEdit();
		});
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
					const field = number(KEY_LABEL[key]!, inputRange(c.input), value, (n) => {
						apply(setCurveEnd(table, action, clause, index, key, n));
						draw();
					});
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

	button.addEventListener('click', () => setOpen(!!panel.hidden));
	close.addEventListener('click', () => setOpen(false));
	panel.addEventListener('keydown', (event) => {
		if (event.key === 'Escape') {
			event.stopPropagation();
			setOpen(false);
		}
	});
	// The hotkey: I, never while a field has the keyboard.
	window.addEventListener('keydown', (event) => {
		if (event.code !== 'KeyI' || event.repeat || event.ctrlKey || event.metaKey || event.altKey)
			return;
		const target = event.target as HTMLElement | null;
		if (target && (target.closest('input, textarea, select') || target.isContentEditable)) return;
		if (document.querySelector('dialog[open]')) return;
		setOpen(!!panel.hidden);
	});

	exportButton.addEventListener('click', async () => {
		text.value = exportBehaviour(table);
		const copied = await options.copy(text.value);
		if (!copied) text.select();
		say(copied ? 'Copied the table as JSON.' : 'Select the text above and copy it.');
	});
	importButton.addEventListener('click', () => {
		const parsed = parseBehaviourText(text.value);
		if (!parsed.ok) {
			say(`Not imported: ${parsed.error}. The current table is kept.`);
			return;
		}
		apply(parsed.behaviour);
		build();
		say('Imported. It is flying now.');
	});
	reset.addEventListener('click', () => {
		apply(shippedBehaviour());
		build();
		options.persist(null);
		text.value = '';
		say('Back to the shipped table.');
	});

	const nav = document.querySelector('nav')!;
	nav.prepend(button);
	document.body.append(panel);
	build();
	dirty();

	let shown = '';
	return {
		/** Once per rendered frame: the live scores and the held action. */
		update() {
			if (panel.hidden) return;
			const brain = options.brain();
			const scores = brain?.scores ?? null;
			const key = `${brain?.mode}|${brain?.action}|${ACTIONS.map((a) => scores?.[a].toFixed(2)).join()}`;
			if (key === shown) return;
			shown = key;
			mode.textContent = brain
				? `${brain.mode}${brain.action ? `, holding ${brain.action}` : ''}`
				: 'The intruder is not flying yet';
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
