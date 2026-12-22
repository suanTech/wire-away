import type { Rule } from 'eslint';

const messages = {
	attribute: 'Styling lives in src/lib/ui. Use a component prop instead of class or style.',
	block: 'Styling lives in src/lib/ui. Put <style> blocks in a ui component.',
	stylesheet: 'Styling lives in src/lib/ui. Load stylesheets from a ui component.',
	spread: 'Spreading onto a plain HTML element can smuggle in class or style.',
	access:
		'Styling lives in src/lib/ui. Do not touch .style, .className, .classList or style sheets.'
};

const stylesheetImport = /\.(?:css|scss|sass|less|pcss)(?:[?#].*)?$|[?&]inline(?:&|$)/;
const stylesheetPackage = /^@fontsource(?:-variable)?\//;
const styleMembers = new Set([
	'style',
	'className',
	'classList',
	'adoptedStyleSheets',
	'attributeStyleMap'
]);

type Loose = {
	type: string;
	name?: string | { name?: string };
	kind?: string;
	key?: { name?: string };
	value?: unknown;
	parent?: Loose;
	startTag?: { attributes: Loose[] };
	source?: { value?: unknown } | null;
};

type Member = {
	property: { type: string; name?: string; value?: unknown };
	computed: boolean;
};

function isStylesheetSource(value: unknown) {
	return (
		typeof value === 'string' && (stylesheetImport.test(value) || stylesheetPackage.test(value))
	);
}

function attributeName(node: Loose) {
	return node.key?.name?.toLowerCase();
}

function isLiteral(node: Loose) {
	return (
		node.type === 'SvelteAttribute' &&
		Array.isArray(node.value) &&
		(node.value as { type: string }[]).every((part) => part.type === 'SvelteLiteral')
	);
}

function staticText(node: Loose) {
	return (node.value as { value?: string }[]).map((part) => part.value ?? '').join('');
}

function isUnsafeLink(element: Loose) {
	if (typeof element.name !== 'object' || element.name.name?.toLowerCase() !== 'link') {
		return false;
	}
	const attributes = element.startTag?.attributes ?? [];
	return attributes.some((attribute) => {
		if (attribute.type === 'SvelteSpreadAttribute') {
			return true;
		}
		const name = attributeName(attribute);
		if (name === 'as') {
			return !isLiteral(attribute) || staticText(attribute).toLowerCase().trim() === 'style';
		}
		if (name !== 'rel') {
			return false;
		}
		return (
			!isLiteral(attribute) ||
			staticText(attribute).toLowerCase().split(/\s+/).includes('stylesheet')
		);
	});
}

function isSvelteElement(element: Loose | undefined) {
	return typeof element?.name === 'object' && element.name.name === 'svelte:element';
}

type Call = {
	callee: { type: string; property?: Member['property'] };
	arguments: { type: string; value?: unknown }[];
};

function setsStyleAttribute(node: Call) {
	const { callee } = node;
	const { property } = callee;
	if (callee.type !== 'MemberExpression' || property?.type !== 'Identifier') {
		return false;
	}
	const method = property.name;
	if (method !== 'setAttribute' && method !== 'setAttributeNS') {
		return false;
	}
	const nameArgument = node.arguments[method === 'setAttribute' ? 0 : 1];
	if (nameArgument?.type !== 'Literal' || typeof nameArgument.value !== 'string') {
		return true;
	}
	return ['class', 'style'].includes(nameArgument.value.toLowerCase());
}

type KeyNode = Member['property'] & {
	expressions?: unknown[];
	quasis?: { value: { cooked?: string } }[];
};

function plainTemplate(property: KeyNode) {
	if (property.type !== 'TemplateLiteral' || property.expressions?.length !== 0) {
		return undefined;
	}
	return property.quasis?.[0]?.value.cooked;
}

function keyName(property: KeyNode, computed: boolean) {
	const named = property.type === 'Identifier' && !computed ? property.name : undefined;
	const literal =
		property.type === 'Literal' && typeof property.value === 'string' ? property.value : undefined;
	return styleMembers.has(named ?? literal ?? plainTemplate(property) ?? '');
}

const styleMarkup = /<\s*(?:style|link)\b/i;

function textOf(node: {
	type: string;
	value?: unknown;
	quasis?: { value: { cooked?: string } }[];
}) {
	if (node.type === 'Literal' && typeof node.value === 'string') {
		return node.value;
	}
	if (node.type === 'TemplateLiteral') {
		return (node.quasis ?? []).map((quasi) => quasi.value.cooked ?? '').join('');
	}
	return '';
}

type Arg = { type: string; value?: unknown; quasis?: { value: { cooked?: string } }[] };

function createsStyleElement(node: Call & { callee: { property?: { name?: string } } }) {
	const method = node.callee.property?.name;
	if (method === 'createElement' || method === 'createElementNS') {
		const nameArgument = node.arguments[method === 'createElement' ? 0 : 1] as Arg | undefined;
		return ['style', 'link'].includes(nameArgument ? textOf(nameArgument).toLowerCase() : '');
	}
	if (method === 'insertAdjacentHTML' || method === 'write' || method === 'writeln') {
		return node.arguments.some((argument) => styleMarkup.test(textOf(argument)));
	}
	return false;
}

type ObjectArgument = {
	type: string;
	properties?: { key?: Member['property']; computed?: boolean }[];
};

function assignsStyleKeys(node: {
	callee: { object?: { name?: string }; property?: { name?: string } };
	arguments: ObjectArgument[];
}) {
	const { callee } = node;
	if (callee.object?.name !== 'Object' || callee.property?.name !== 'assign') {
		return false;
	}
	return node.arguments.some(
		(argument) =>
			argument.type === 'ObjectExpression' &&
			(argument.properties ?? []).some(
				(property) => property.key && keyName(property.key, property.computed ?? false)
			)
	);
}

function accessVisitors(report: (node: unknown, id: 'access') => void) {
	return {
		CallExpression(node: Call) {
			if (setsStyleAttribute(node) || createsStyleElement(node) || assignsStyleKeys(node)) {
				report(node, 'access');
			}
		},
		AssignmentExpression(node: {
			left: { type: string; property?: Member['property'] };
			right: Arg;
		}) {
			const name = node.left.type === 'MemberExpression' ? node.left.property?.name : undefined;
			if ((name === 'innerHTML' || name === 'outerHTML') && styleMarkup.test(textOf(node.right))) {
				report(node, 'access');
			}
		},
		NewExpression(node: { callee: { type: string; name?: string } }) {
			if (node.callee.type === 'Identifier' && node.callee.name === 'CSSStyleSheet') {
				report(node, 'access');
			}
		},
		Property(node: { key: Member['property']; computed: boolean; parent?: { type: string } }) {
			if (node.parent?.type === 'ObjectPattern' && keyName(node.key, node.computed)) {
				report(node, 'access');
			}
		},
		MemberExpression(node: Member) {
			if (keyName(node.property, node.computed)) {
				report(node, 'access');
			}
		}
	};
}

const rule: Rule.RuleModule = {
	meta: { type: 'problem', schema: [], messages },
	create(context) {
		const report = (node: unknown, messageId: keyof typeof messages) => {
			context.report({ node: node as Rule.Node, messageId });
		};
		const checkSource = (node: Loose) => {
			if (isStylesheetSource(node.source?.value)) {
				report(node, 'stylesheet');
			}
		};
		const visitors = {
			SvelteAttribute(node: Loose) {
				const name = attributeName(node);
				if (name === 'class' || name === 'style') {
					report(node, 'attribute');
				}
			},
			SvelteDirective(node: Loose) {
				if (node.kind === 'Class') {
					report(node, 'attribute');
				}
			},
			SvelteStyleDirective(node: Loose) {
				report(node, 'attribute');
			},
			SvelteStyleElement(node: Loose) {
				report(node, 'block');
			},
			SvelteElement(node: Loose) {
				if (isUnsafeLink(node)) {
					report(node, 'stylesheet');
				}
				if (typeof node.name === 'object' && node.name.name?.toLowerCase() === 'style') {
					report(node, 'block');
				}
			},
			SvelteSpreadAttribute(node: Loose) {
				if (node.parent?.parent?.kind === 'html' || isSvelteElement(node.parent?.parent)) {
					report(node, 'spread');
				}
			},
			ImportDeclaration: checkSource,
			ExportAllDeclaration: checkSource,
			ExportNamedDeclaration: checkSource,
			...accessVisitors(report)
		};
		return visitors as unknown as Rule.RuleListener;
	}
};

export default rule;
