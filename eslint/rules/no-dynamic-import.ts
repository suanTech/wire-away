import type { Rule } from 'eslint';

const message =
	'Use static imports so the import boundaries can see them. No import(), require() or createRequire.';

const rule: Rule.RuleModule = {
	meta: { type: 'problem', schema: [], messages: { dynamic: message } },
	create(context) {
		const report = (node: Rule.Node) => {
			context.report({ node, messageId: 'dynamic' });
		};
		return {
			ImportExpression: report,
			CallExpression(node) {
				const { callee } = node;
				if (callee.type === 'Identifier' && ['require', 'createRequire'].includes(callee.name)) {
					report(node);
				}
				if (
					callee.type === 'MemberExpression' &&
					callee.property.type === 'Identifier' &&
					['getBuiltinModule', 'createRequire'].includes(callee.property.name)
				) {
					report(node);
				}
			},
			ImportDeclaration(node) {
				if (node.source.value === 'module' || node.source.value === 'node:module') {
					report(node);
				}
			},
			MemberExpression(node) {
				if (
					node.object.type === 'MetaProperty' &&
					node.property.type === 'Identifier' &&
					node.property.name === 'resolve'
				) {
					report(node);
				}
			}
		};
	}
};

export default rule;
