import type { Rule } from 'eslint';
import type ts from 'typescript';

type Services = {
	program: ts.Program | null;
	esTreeNodeToTSNodeMap: { get: (node: unknown) => ts.Node | undefined };
};

type TypeNode = { type: string };
type WithAnnotation = { typeAnnotation: TypeNode };
type WithArguments = { typeArguments?: { params: TypeNode[] } };

const brandPrefix = '__@actorBrand';

function hasBrand(checker: ts.TypeChecker, type: ts.Type): boolean {
	if (type.isUnion()) {
		return type.types.some((member) => hasBrand(checker, member));
	}
	return checker
		.getPropertiesOfType(type)
		.some((property) => property.getName().startsWith(brandPrefix));
}

const rule: Rule.RuleModule = {
	meta: {
		type: 'problem',
		schema: [],
		messages: { cast: 'Get an Actor from requireActor(locals), not a type assertion.' }
	},
	create(context) {
		const services = context.sourceCode.parserServices as Services | undefined;
		const checker = services?.program?.getTypeChecker();
		if (!services || !checker) {
			return {};
		}
		const isActor = (typeNode: TypeNode) => {
			const tsNode = services.esTreeNodeToTSNodeMap.get(typeNode);
			return (
				tsNode !== undefined &&
				hasBrand(checker, checker.getTypeFromTypeNode(tsNode as ts.TypeNode))
			);
		};
		const checkAnnotation = (node: WithAnnotation & Rule.Node) => {
			if (isActor(node.typeAnnotation)) {
				context.report({ node, messageId: 'cast' });
			}
		};
		const checkArguments = (node: WithArguments & Rule.Node) => {
			if (node.typeArguments?.params.some(isActor)) {
				context.report({ node, messageId: 'cast' });
			}
		};
		return {
			TSAsExpression: checkAnnotation,
			TSTypeAssertion: checkAnnotation,
			TSSatisfiesExpression: checkAnnotation,
			CallExpression: checkArguments,
			NewExpression: checkArguments
		} as unknown as Rule.RuleListener;
	}
};

export default rule;
