import type { Rule } from 'eslint';

type Loc = NonNullable<ReturnType<Rule.RuleContext['sourceCode']['getAllComments']>[number]['loc']>;
type MarkupNode = { value?: string; range: [number, number]; loc: Loc };

const RULE_LIST = String.raw`[\w@/.-]+(?:\s*,\s*[\w@/.-]+)*`;
const DISABLE = new RegExp(
	String.raw`^\s*eslint-(disable|disable-line|disable-next-line|enable)(?:\s+(${RULE_LIST}))?\s*$`
);
const REASON_SPLIT = /\s--(?:\s|$)/;
const ESLINT_CONFIG = /^\s*eslint\s+[\w@/.-]+\s*:/;
const GLOBALS = /^\s*(?:globals?|exported)\s+\S/;
const TS_EXPECT = /^\s*@ts-expect-error\b/;
const TS_CHECK = /^\s*@ts-(?:check|nocheck)\s*$/;
const TRIPLE_SLASH = /^\/\s*<reference\s+(?:path|types|lib|no-default-lib)\b.*\/>\s*$/;
const PRETTIER_IGNORE = /^\s*prettier-ignore\s*$/;
const SVELTE_IGNORE = /^\s*svelte-ignore\s+\S/;
const COVERAGE_IGNORE = /^\s*(?:v8|c8) ignore\s+\S/;
const VITEST_ENV = /^\s*@vitest-environment\s+\S/;
const WHY = /^WHY:\s*\S/;
const CONFIG_FILE = /\.config\.(?:js|mjs|cjs)$/;
const TYPE_TAG = /^@type\s*(?=\{)/;
const IMPORT_TAG = /^@import\s+\S[\s\S]*$/;
const OTHER_TAG = /\n\s*@\w/;

const hasWhy = (text: string) => WHY.test(text.replace(/^[\s*]+/, ''));

function isEslintDirective(text: string, isBlock: boolean) {
	const head = text.split(REASON_SPLIT)[0] ?? '';
	const match = DISABLE.exec(head);
	if (match) {
		const fileLevel = match[1] === 'disable' || match[1] === 'enable';
		if (fileLevel && !isBlock) {
			return false;
		}
		const rules = (match[2] ?? '').split(',').map((r) => r.trim());
		return !rules.includes('local/no-comments');
	}
	return isBlock && (ESLINT_CONFIG.test(text) || GLOBALS.test(text));
}

function endsWithBalancedBraces(text: string) {
	let depth = 0;
	for (let i = 0; i < text.length; i++) {
		if (text[i] === '{') {
			depth++;
		} else if (text[i] === '}') {
			depth--;
		}
		if (depth === 0 && i < text.length - 1) {
			return false;
		}
		if (depth < 0) {
			return false;
		}
	}
	return depth === 0;
}

function isSingleTypeTag(text: string) {
	const body = text
		.replace(/^\*/, '')
		.replace(/\n\s*\*/g, '\n')
		.trim();
	if (OTHER_TAG.test(body)) {
		return false;
	}
	if (IMPORT_TAG.test(body)) {
		return true;
	}
	const match = TYPE_TAG.exec(body);
	return match !== null && endsWithBalancedBraces(body.slice(match[0].length));
}

const ALLOWED_PATTERNS = [
	TS_EXPECT,
	TS_CHECK,
	PRETTIER_IGNORE,
	SVELTE_IGNORE,
	COVERAGE_IGNORE,
	VITEST_ENV
];

function isAllowedScriptComment(
	comment: { type: string; value: string },
	isConfigFile: boolean
): boolean {
	const { type, value } = comment;
	if (type === 'Shebang') {
		return true;
	}
	const isBlock = type === 'Block';
	if (isEslintDirective(value, isBlock) || ALLOWED_PATTERNS.some((p) => p.test(value))) {
		return true;
	}
	if (!isBlock && TRIPLE_SLASH.test(value)) {
		return true;
	}
	if (isBlock && isConfigFile && isSingleTypeTag(value)) {
		return true;
	}
	return hasWhy(value);
}

const rule: Rule.RuleModule = {
	meta: {
		type: 'suggestion',
		schema: [],
		messages: {
			noComment: 'Remove this comment, or start it with WHY: if it is truly necessary.'
		}
	},
	create(context) {
		const source = context.sourceCode;
		const isConfigFile = CONFIG_FILE.test(context.filename);
		return {
			'Program:exit'() {
				for (const comment of source.getAllComments()) {
					if (isAllowedScriptComment(comment, isConfigFile)) {
						continue;
					}
					if (comment.loc) {
						context.report({ loc: comment.loc, messageId: 'noComment' });
					}
				}
			},
			SvelteHTMLComment(node: MarkupNode) {
				const text = node.value ?? '';
				if (hasWhy(text) || PRETTIER_IGNORE.test(text) || SVELTE_IGNORE.test(text)) {
					return;
				}
				context.report({ loc: node.loc, messageId: 'noComment' });
			},
			SvelteStyleElement(node: MarkupNode) {
				const text = source.getText().slice(node.range[0], node.range[1]);
				for (const match of text.matchAll(/\/\*([\s\S]*?)\*\//g)) {
					const inner = match[1] ?? '';
					if (hasWhy(inner) || PRETTIER_IGNORE.test(inner)) {
						continue;
					}
					const start = source.getLocFromIndex(node.range[0] + match.index);
					const end = source.getLocFromIndex(node.range[0] + match.index + match[0].length);
					context.report({ loc: { start, end }, messageId: 'noComment' });
				}
			}
		};
	}
};

export default rule;
