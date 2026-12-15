/**
 * The binding loop rules as ESLint rules (#1434). CLAUDE.md, "Loop features:
 * state in core, render only reads", states them; before this only one of them
 * (no Babylon import in src/core) was linted. Each rule here is the clearest
 * syntactic pattern that catches a break without false positives, and says
 * what it does not catch. `loop-rules.test.ts` shows each firing on a bad
 * sample and quiet on a good one; `eslint.config.js` says where each applies.
 *
 * Plain `.mjs`, no loader, so `eslint.config.js` imports it directly.
 *
 * An existing break that could not be fixed without changing behaviour is
 * allowed in place: `// eslint-disable-next-line robotech/<rule> -- <reason>`.
 */

/** @typedef {import('eslint').Rule.RuleModule} RuleModule */
/** @typedef {import('eslint').Rule.RuleContext} RuleContext */

/** The global objects a browser global can be reached through. */
const GLOBAL_HOSTS = new Set(['window', 'globalThis', 'self']);

/**
 * The global variable references a file makes, unresolved to any local:
 * `{ name, identifier }` for each. Shadowed names (a parameter called `Math`)
 * never appear.
 * @param {RuleContext} context
 * @param {import('estree').Program} program
 */
function globalReferences(context, program) {
	const scope = context.sourceCode.getScope(program);
	/** @type {{ name: string, identifier: import('estree').Identifier }[]} */
	const out = [];
	/** @param {import('eslint').Scope.Reference} ref */
	const add = (ref) => {
		if (ref.resolved && ref.resolved.defs.length > 0) return;
		out.push({ name: ref.identifier.name, identifier: /** @type {any} */ (ref.identifier) });
	};
	for (const ref of scope.through) add(ref);
	// `globalScope.through` misses names ESLint knows as globals (via
	// `languageOptions.globals`): those resolve to an implicit variable with no defs.
	for (const variable of scope.variables) {
		if (variable.defs.length > 0) continue;
		for (const ref of variable.references) add(ref);
	}
	return out;
}

/**
 * The member a global reference is the object of: `Math` in `Math.random`
 * gives `random`; `window` in `window.performance` gives `performance`.
 * @param {any} identifier
 * @returns {{ name: string, node: any } | null}
 */
function memberOf(identifier) {
	const parent = identifier.parent;
	if (!parent || parent.type !== 'MemberExpression' || parent.object !== identifier) return null;
	const name = propertyName(parent);
	return name === null ? null : { name, node: parent };
}

/**
 * A member expression's property name when it is static: `a.b` and `a['b']`.
 * @param {any} member
 * @returns {string | null}
 */
function propertyName(member) {
	if (!member.computed && member.property.type === 'Identifier') return member.property.name;
	if (
		member.computed &&
		member.property.type === 'Literal' &&
		typeof member.property.value === 'string'
	)
		return member.property.value;
	return null;
}

/**
 * Wall-clock and unseeded sources, by global object then member. Each value is
 * what to use instead, for the message.
 */
const WALL_CLOCK = {
	Math: { random: '`seeded()` (core/random), on a stream of the run seed' },
	performance: { now: 'the sim clock (`run.clock`, stepped by `stepRun`)' },
	Date: { now: 'the sim clock (`run.clock`, stepped by `stepRun`)' }
};
/** Globals that are wrong to reach at all from core. */
const WALL_CLOCK_GLOBALS = {
	requestAnimationFrame: 'the fixed 60 Hz tick (`core/loop.ts`, `stepRun`)',
	cancelAnimationFrame: 'the fixed 60 Hz tick (`core/loop.ts`, `stepRun`)'
};

/**
 * Rule 1: no `Math.random`, `performance.now`, `Date.now` or
 * `requestAnimationFrame` in `src/core`. Catches a call and a bare reference
 * (`fresh = Math.random` as a default), directly or through `window.` /
 * `globalThis.` / `self.`. Does not catch `new Date()`, `crypto.getRandomValues`,
 * a clock passed in from render code (that is the right shape), or a value
 * smuggled in under another name by a file outside `src/core`, or a destructured
 * member (`const { now } = performance`, `const { random } = Math`).
 * @type {RuleModule}
 */
const noWallClock = {
	meta: {
		type: 'problem',
		docs: {
			description: 'Core is stepped on the sim clock and seeded(): no wall clock or Math.random'
		},
		messages: {
			banned:
				'`{{what}}` in src/core: gameplay state is timed by the sim clock and drawn from seeded(). Use {{instead}} (CLAUDE.md, "Loop features").'
		},
		schema: []
	},
	create(context) {
		/**
		 * @param {string} host
		 * @param {string} member
		 * @param {any} node
		 */
		const check = (host, member, node) => {
			const instead = /** @type {Record<string, Record<string, string>>} */ (WALL_CLOCK)[host]?.[
				member
			];
			if (instead)
				context.report({ node, messageId: 'banned', data: { what: `${host}.${member}`, instead } });
		};
		return {
			'Program:exit'(program) {
				for (const { name, identifier } of globalReferences(context, program)) {
					if (name in WALL_CLOCK_GLOBALS) {
						context.report({
							node: identifier,
							messageId: 'banned',
							data: { what: name, instead: /** @type {any} */ (WALL_CLOCK_GLOBALS)[name] }
						});
						continue;
					}
					const first = memberOf(identifier);
					if (!first) continue;
					if (name in WALL_CLOCK) {
						check(name, first.name, first.node);
					} else if (GLOBAL_HOSTS.has(name)) {
						if (first.name in WALL_CLOCK_GLOBALS) {
							context.report({
								node: first.node,
								messageId: 'banned',
								data: {
									what: `${name}.${first.name}`,
									instead: /** @type {any} */ (WALL_CLOCK_GLOBALS)[first.name]
								}
							});
							continue;
						}
						const second = memberOf(first.node);
						if (second && first.name in WALL_CLOCK) check(first.name, second.name, second.node);
					}
				}
			}
		};
	}
};

/** A kill-switch tag: the word `sim` or `view` in backticks. */
const TAG = /`(sim|view)`/;

/** @param {any} node */
const isFunction = (node) =>
	node.type === 'FunctionDeclaration' ||
	node.type === 'FunctionExpression' ||
	node.type === 'ArrowFunctionExpression';

/**
 * Whether a node reads a URL word: a `.get(...)` call or `new URLSearchParams`
 * somewhere inside it.
 * @param {any} root
 * @param {import('eslint').SourceCode} sourceCode
 */
function readsUrlWord(root, sourceCode) {
	let found = false;
	/** @param {any} node */
	const walk = (node) => {
		if (found || !node || typeof node.type !== 'string') return;
		if (
			node.type === 'NewExpression' &&
			node.callee.type === 'Identifier' &&
			node.callee.name === 'URLSearchParams'
		)
			found = true;
		else if (
			node.type === 'CallExpression' &&
			node.callee.type === 'MemberExpression' &&
			propertyName(node.callee) === 'get'
		)
			found = true;
		if (found) return;
		for (const key of sourceCode.visitorKeys[node.type] ?? []) {
			const child = node[key];
			if (Array.isArray(child)) child.forEach(walk);
			else walk(child);
		}
	};
	walk(root);
	return found;
}

/**
 * Rule 2: every kill-switch picker carries a `sim` or `view` tag in a comment
 * above it. A picker here is a comparison with the word `'off'` (`=== 'off'`,
 * `!== 'off'`) inside a function that reads a URL word (a `.get(...)` call or
 * `new URLSearchParams`), the shape every `?x=off` reader takes. The tag may be
 * in a comment above the comparison's statement or above any statement around
 * it, up to and including the enclosing function's own declaration (its JSDoc).
 * Reported once per picker. Does not catch a picker that compares with another
 * word (`=== '0'`, `includes(...)`, a `Set` of off words) or keeps the read and
 * the comparison in different functions, or the EXPERIMENTS entries, whose
 * pickers live where the word is read.
 * @type {RuleModule}
 */
const killSwitchTag = {
	meta: {
		type: 'problem',
		docs: {
			description: 'Every kill-switch picker is tagged `sim` or `view` in the comment above it'
		},
		messages: {
			untagged:
				'This `?x=off` kill-switch picker has no `sim` or `view` tag. Say in the comment above it, in backticks, whether it changes the rules (`sim`) or only looks (`view`) (CLAUDE.md, "Loop features").'
		},
		schema: []
	},
	create(context) {
		const sourceCode = context.sourceCode;
		/** Pickers already reported or passed, so each is judged once. */
		const seen = new Set();
		/** @param {any} node */
		const tagged = (node) => sourceCode.getCommentsBefore(node).some((c) => TAG.test(c.value));
		return {
			/** @param {any} node */
			BinaryExpression(node) {
				if (node.operator !== '===' && node.operator !== '!==') return;
				const isOff = (/** @type {any} */ side) => side.type === 'Literal' && side.value === 'off';
				if (!isOff(node.left) && !isOff(node.right)) return;
				const ancestors = sourceCode.getAncestors(node);
				const fnIndex = ancestors.findLastIndex(isFunction);
				const scopeNode = fnIndex >= 0 ? ancestors[fnIndex] : (ancestors[1] ?? node);
				if (!readsUrlWord(scopeNode, sourceCode)) return;
				// The picker's key: its function, else its top-level statement.
				const key = fnIndex >= 0 ? scopeNode : (ancestors[1] ?? node);
				if (seen.has(key)) return;
				// Look from the comparison out to the function's declaration.
				const stop = fnIndex >= 0 ? Math.max(0, fnIndex - 3) : 1;
				let ok = false;
				for (let i = ancestors.length - 1; i >= stop && !ok; i--) {
					const a = ancestors[i];
					if (a.type === 'Program') break;
					ok = tagged(a);
				}
				ok ||= tagged(node);
				seen.add(key);
				if (!ok) context.report({ node, messageId: 'untagged' });
			}
		};
	}
};

/**
 * The name a member chain's root object goes by, and every name along it
 * before the last: `step.run.pilot.hull` gives ['step', 'run', 'pilot'].
 * @param {any} member
 */
function chainNames(member) {
	/** @type {string[]} */
	const names = [];
	let node = member.object;
	while (node) {
		if (node.type === 'ChainExpression') node = node.expression;
		else if (node.type === 'TSNonNullExpression' || node.type === 'TSAsExpression')
			node = node.expression;
		else if (node.type === 'MemberExpression') {
			const name = propertyName(node);
			if (name !== null) names.push(name);
			node = node.object;
		} else {
			if (node.type === 'Identifier') names.push(node.name);
			break;
		}
	}
	return names;
}

/**
 * Rule 3: render code never writes into `run`. Flags an assignment, `++`/`--`
 * or `delete` whose target is a member reached through something called `run`
 * (`run.pilot.hull = 0`, `step.run.clock++`, `delete run.foes[id]`).
 * Rebinding the variable itself (`run = step.run`, as main.ts does with each
 * step's result) is fine. Does not catch: a core record reached under another
 * name (`const pilot = run.pilot; pilot.hull = 0`), a write through a call
 * (`Object.assign(run, …)`, `run.foes.push(…)`, `run.map.set(…)`), or a write
 * to a core record that never passed through `run`. Catching those needs type
 * information (which value is typed from core state), which this lint does not
 * load, to keep `npm run lint` fast.
 * @type {RuleModule}
 */
const noRunWrites = {
	meta: {
		type: 'problem',
		docs: { description: 'Render code only reads `run`; core state is stepped only by stepRun' },
		messages: {
			write:
				'Render code writes into `run` here. Gameplay state is changed only by `stepRun` on the fixed tick: send an input or react to a RunStep event instead (CLAUDE.md, "Loop features").'
		},
		schema: []
	},
	create(context) {
		/** @param {any} target @param {any} node */
		const check = (target, node) => {
			while (target.type === 'TSNonNullExpression' || target.type === 'ChainExpression')
				target = target.expression;
			if (target.type !== 'MemberExpression') return;
			if (chainNames(target).includes('run')) context.report({ node, messageId: 'write' });
		};
		return {
			/** @param {any} node */
			AssignmentExpression(node) {
				check(node.left, node);
			},
			/** @param {any} node */
			UpdateExpression(node) {
				check(node.argument, node);
			},
			/** @param {any} node */
			UnaryExpression(node) {
				if (node.operator === 'delete') check(node.argument, node);
			}
		};
	}
};

const KEY_EVENTS = new Set(['keydown', 'keyup', 'keypress']);

/**
 * Rule 4: input reaches the game only through the input module, sampled into
 * the input record (`PRESSES`, `sampleInput`). Flags, outside the files the
 * config exempts: `addEventListener('keydown' | 'keyup' | 'keypress', …)` with
 * the type written as a literal, an `onkeydown`/`onkeyup`/`onkeypress`
 * assignment, and any reach for `navigator.getGamepads`. Does not catch: a key
 * event type held in a variable or a list (`for (const type of ['click',
 * 'keydown'])`, the audio unlocks do this), pointer or touch input, or Babylon's
 * own keyboard observables.
 * @type {RuleModule}
 */
const inputThroughPresses = {
	meta: {
		type: 'problem',
		docs: {
			description: 'Keyboard and gamepad input is read only by the input module, into PRESSES'
		},
		messages: {
			listener:
				'A `{{what}}` listener outside the input module. Game input is read by render/devices/flightInput and reaches the sim as the input record: add a press to `PRESSES` (core/net/messages) instead (CLAUDE.md, "Loop features").',
			gamepads:
				'`navigator.getGamepads` outside the input module. The pad is polled by render/devices/flightInput into the input record: add a press to `PRESSES` (core/net/messages) instead.'
		},
		schema: []
	},
	create(context) {
		return {
			/** @param {any} node */
			CallExpression(node) {
				const callee =
					node.callee.type === 'ChainExpression' ? node.callee.expression : node.callee;
				const name =
					callee.type === 'MemberExpression'
						? propertyName(callee)
						: callee.type === 'Identifier'
							? callee.name
							: null;
				if (name !== 'addEventListener') return;
				const type = node.arguments[0];
				if (
					type?.type === 'Literal' &&
					typeof type.value === 'string' &&
					KEY_EVENTS.has(type.value)
				)
					context.report({ node, messageId: 'listener', data: { what: type.value } });
			},
			/** @param {any} node */
			AssignmentExpression(node) {
				if (node.left.type !== 'MemberExpression') return;
				const name = propertyName(node.left);
				if (name && name.startsWith('on') && KEY_EVENTS.has(name.slice(2)))
					context.report({ node, messageId: 'listener', data: { what: name.slice(2) } });
			},
			/** @param {any} node */
			MemberExpression(node) {
				if (propertyName(node) !== 'getGamepads') return;
				let object = node.object;
				if (object.type === 'MemberExpression' && propertyName(object) === 'navigator')
					object = { type: 'Identifier', name: 'navigator' };
				if (object.type === 'Identifier' && object.name === 'navigator')
					context.report({ node, messageId: 'gamepads' });
			}
		};
	}
};

/** The plugin, as `robotech/<rule>` in `eslint.config.js`. */
export default {
	// Bump the version on any edit: ESLint's cache (ci:fast runs `--cache`) keys on it.
	meta: { name: 'robotech-loop-rules', version: '1.0.1' },
	rules: {
		'no-wall-clock': noWallClock,
		'kill-switch-tag': killSwitchTag,
		'no-run-writes': noRunWrites,
		'input-through-presses': inputThroughPresses
	}
};
