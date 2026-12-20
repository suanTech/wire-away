import type { Rule } from 'eslint';

const messages = {
	attribute: 'Styling lives in src/lib/ui. Use a component prop instead of class or style.',
	block: 'Styling lives in src/lib/ui. Put <style> blocks in a ui component.',
	stylesheet: 'Styling lives in src/lib/ui. Load stylesheets from a ui component.',
	spread: 'Spreading onto a plain HTML element can smuggle in class or style.',
	access: 'Styling lives in src/lib/ui. Do not touch .style, .className or .classList.'
};

const stylesheetImport = /\.(?:css|scss|sass|less|pcss)(?:[?#].*)?$|[?&]inline(?:&|$)/;
const stylesheetPackage = /^@fontsource(?:-variable)?\//;
const styleMembers = new Set(['style', 'className', 'classList']);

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

function staticText(node: Loose) {
	if (!Array.isArray(node.value)) {
		return '';
	}
	return (node.value as { type: string; value?: string }[])
		.map((part) => (part.type === 'SvelteLiteral' ? (part.value ?? '') : ''))
		.join('');
}

function isStylesheetLink(element: Loose) {
	if (typeof element.name !== 'object' || element.name.name !== 'link') {
		return false;
	}
	return (element.startTag?.attributes ?? []).some(
		(attribute) =>
			attribute.type === 'SvelteAttribute' &&
			attribute.key?.name === 'rel' &&
			staticText(attribute).toLowerCase().split(/\s+/).includes('stylesheet')
	);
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
				if (node.key?.name === 'class' || node.key?.name === 'style') {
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
				if (isStylesheetLink(node)) {
					report(node, 'stylesheet');
				}
			},
			SvelteSpreadAttribute(node: Loose) {
				if (node.parent?.parent?.kind === 'html') {
					report(node, 'spread');
				}
			},
			ImportDeclaration: checkSource,
			ExportAllDeclaration: checkSource,
			ExportNamedDeclaration: checkSource,
			MemberExpression(node: Member) {
				const { property } = node;
				const named = property.type === 'Identifier' && !node.computed ? property.name : undefined;
				const literal =
					property.type === 'Literal' && node.computed ? String(property.value) : undefined;
				if (styleMembers.has(named ?? literal ?? '')) {
					report(node, 'access');
				}
			}
		};
		return visitors as unknown as Rule.RuleListener;
	}
};

export default rule;
