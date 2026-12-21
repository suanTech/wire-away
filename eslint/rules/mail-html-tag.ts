import type { Rule, Scope } from 'eslint';

const markup = /<[a-zA-Z/]/;
const htmlModule = /(?:^|\/)html\.(?:ts|js)$/;

type Node = Rule.Node & { parent: Rule.Node };

function findVariable(scope: Scope.Scope | null, name: string) {
	for (let current = scope; current; current = current.upper) {
		const variable = current.set.get(name);
		if (variable) {
			return variable;
		}
	}
	return undefined;
}

function isImportedHtml(variable: Scope.Variable | undefined) {
	const definition = variable?.defs[0];
	if (definition?.type !== 'ImportBinding') {
		return false;
	}
	const specifier = definition.node as {
		type: string;
		imported?: { name?: string };
		parent?: { source?: { value?: unknown } };
	};
	const source = specifier.parent?.source?.value;
	return (
		specifier.type === 'ImportSpecifier' &&
		specifier.imported?.name === 'html' &&
		typeof source === 'string' &&
		htmlModule.test(source)
	);
}

const rule: Rule.RuleModule = {
	meta: {
		type: 'problem',
		schema: [],
		messages: { raw: 'Write HTML only inside the html tag imported from the mail html module.' }
	},
	create(context) {
		const insideHtmlTag = (element: Node) => {
			const literal = element.parent as Node;
			const tagged = literal.parent as unknown as {
				type: string;
				quasi?: unknown;
				tag?: { type: string; name?: string };
			};
			if (tagged.type !== 'TaggedTemplateExpression' || tagged.quasi !== literal) {
				return false;
			}
			if (tagged.tag?.type !== 'Identifier' || tagged.tag.name === undefined) {
				return false;
			}
			return isImportedHtml(findVariable(context.sourceCode.getScope(literal), tagged.tag.name));
		};
		return {
			Literal(node) {
				if (typeof node.value === 'string' && markup.test(node.value)) {
					context.report({ node, messageId: 'raw' });
				}
			},
			TemplateElement(node) {
				if (markup.test(node.value.cooked ?? node.value.raw) && !insideHtmlTag(node)) {
					context.report({ node, messageId: 'raw' });
				}
			}
		};
	}
};

export default rule;
