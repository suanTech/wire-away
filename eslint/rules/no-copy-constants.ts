import type { Rule, Scope } from 'eslint';

const matchers = new Set([
	'toHaveText',
	'toContainText',
	'toHaveTitle',
	'toHaveAccessibleName',
	'toBe',
	'toEqual',
	'toStrictEqual',
	'toContain',
	'toMatch'
]);

type Initializer = Extract<Scope.Definition, { type: 'Variable' }>['node']['init'];

function isCopy(value: Initializer) {
	if (value === null || value === undefined) {
		return false;
	}
	if (value.type === 'Literal') {
		if (typeof value.value === 'string') {
			return /\s/.test(value.value);
		}
		return 'regex' in value && /\s|\\s/.test(value.regex.pattern);
	}
	return (
		value.type === 'TemplateLiteral' &&
		value.expressions.length === 0 &&
		/\s/.test(value.quasis[0]?.value.cooked ?? '')
	);
}

function variableFor(scope: Scope.Scope | null, name: string) {
	for (let current = scope; current !== null; current = current.upper) {
		const found = current.set.get(name);
		if (found !== undefined) {
			return found;
		}
	}
	return undefined;
}

const rule: Rule.RuleModule = {
	meta: {
		type: 'problem',
		schema: [],
		messages: {
			copy: 'Assert seeded values, runtime comparisons or short tokens, not copy held in a constant.'
		}
	},
	create(context) {
		return {
			CallExpression(node) {
				const { callee } = node;
				const [argument] = node.arguments;
				if (
					callee.type !== 'MemberExpression' ||
					callee.property.type !== 'Identifier' ||
					!matchers.has(callee.property.name) ||
					argument?.type !== 'Identifier'
				) {
					return;
				}
				const variable = variableFor(context.sourceCode.getScope(node), argument.name);
				const definition = variable?.defs[0];
				if (
					definition?.type === 'Variable' &&
					definition.parent.kind === 'const' &&
					isCopy(definition.node.init)
				) {
					context.report({ node: argument, messageId: 'copy' });
				}
			}
		};
	}
};

export default rule;
