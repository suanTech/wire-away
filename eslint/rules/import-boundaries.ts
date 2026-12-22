import type { Rule } from 'eslint';
import path from 'node:path';

type Options = {
	drivers?: string[];
	driverMessage?: string;
	db?: { allow: string[]; message: string };
	store?: { allowTypeImports: boolean };
	wiring?: boolean;
	testOnly?: boolean;
	isolated?: { allow: string[] };
};

type TypedNode = { importKind?: string; exportKind?: string };

const serverRoot = 'src/lib/server';
const sourceExtension = /\.(?:d\.ts|[cm]?[jt]s|svelte)$/;

function matchesPackage(specifier: string, patterns: string[]) {
	return patterns.some((pattern) => {
		if (pattern.endsWith('/*')) {
			return specifier.startsWith(pattern.slice(0, -1));
		}
		if (pattern.endsWith('-*')) {
			return specifier.startsWith(pattern.slice(0, -1));
		}
		return specifier === pattern;
	});
}

function resolveTarget(specifier: string, filename: string, cwd: string) {
	let absolute: string | null = null;
	if (specifier.startsWith('.')) {
		absolute = path.resolve(path.dirname(filename), specifier);
	} else if (specifier.startsWith('#lib/') || specifier.startsWith('$lib/')) {
		absolute = path.resolve(cwd, 'src/lib', specifier.slice('#lib/'.length));
	}
	if (absolute === null) {
		return null;
	}
	const relative = path.relative(cwd, absolute).split(path.sep).join('/');
	const stripped = relative.replace(sourceExtension, '');
	return stripped.endsWith('/index') ? stripped.slice(0, -'/index'.length) : stripped;
}

function classify(target: string) {
	const inServer = target === serverRoot || target.startsWith(`${serverRoot}/`);
	if (inServer && (target === `${serverRoot}/db` || target.startsWith(`${serverRoot}/db/`))) {
		return {
			kind: 'db' as const,
			stem: target === `${serverRoot}/db` ? 'index' : path.posix.basename(target)
		};
	}
	if (path.posix.basename(target) === 'store') {
		return { kind: 'store' as const };
	}
	if (inServer && target.slice(serverRoot.length + 1).split('/').length <= 1) {
		return { kind: 'wiring' as const };
	}
	return null;
}

function layerViolation(options: Options, target: string, isType: boolean) {
	const found = classify(target);
	switch (found?.kind) {
		case 'db':
			return options.db && !options.db.allow.includes(found.stem) ? options.db.message : null;
		case 'store':
			return options.store && !(options.store.allowTypeImports && isType)
				? 'Call a service instead of a store.'
				: null;
		case 'wiring':
			return options.wiring
				? "Services take dependencies as arguments; don't import wiring."
				: null;
		case undefined:
			return null;
	}
}

const testHelperFile = /(?:^|\/)test-[^/]*\.[jt]s$|\.e2e\.ts$/;
const sessionCookie = 'e2e/session-cookie';

function isTestTarget(target: string, allowTestHelpers: boolean) {
	const base = path.posix.basename(target);
	return (
		target.startsWith('e2e/') ||
		(!allowTestHelpers && /^test-/.test(base)) ||
		/\.(?:spec|cases|e2e)$/.test(base)
	);
}

function testOnlyViolation(options: Options, target: string, filename: string) {
	if (!options.testOnly) {
		return null;
	}
	const helper = testHelperFile.test(filename);
	if ((helper && target === sessionCookie) || !isTestTarget(target, helper)) {
		return null;
	}
	return 'Test code and the e2e harness may not be imported by app code.';
}

function isolatedViolation(options: Options, specifier: string, target: string | null) {
	const isolated = options.isolated;
	if (!isolated) {
		return null;
	}
	const reachesApp = /^\$(?:app|env)\//.test(specifier) || target?.startsWith('src/') === true;
	if (!reachesApp || (target !== null && isolated.allow.includes(target))) {
		return null;
	}
	return 'The e2e harness talks to the app through the browser, not through its code.';
}

function violation(options: Options, specifier: string, isType: boolean, file: [string, string]) {
	if (options.drivers && matchesPackage(specifier, options.drivers)) {
		return options.driverMessage ?? 'This package is reserved for the database layer.';
	}
	const target = resolveTarget(specifier, file[0], file[1]);
	const isolated = isolatedViolation(options, specifier, target);
	if (isolated || target === null) {
		return isolated;
	}
	return testOnlyViolation(options, target, file[0]) ?? layerViolation(options, target, isType);
}

const rule: Rule.RuleModule = {
	meta: {
		type: 'problem',
		schema: [{ type: 'object' }],
		messages: { banned: '{{ message }}' }
	},
	create(context) {
		const options = (context.options[0] ?? {}) as Options;
		const check = (
			node: Rule.Node,
			source: { value?: unknown } | null | undefined,
			isType: boolean
		) => {
			if (typeof source?.value !== 'string') {
				return;
			}
			const message = violation(options, source.value, isType, [context.filename, context.cwd]);
			if (message) {
				context.report({ node, messageId: 'banned', data: { message } });
			}
		};
		return {
			ImportDeclaration: (node) => {
				check(node, node.source, (node as TypedNode).importKind === 'type');
			},
			ExportNamedDeclaration: (node) => {
				check(node, node.source, (node as TypedNode).exportKind === 'type');
			},
			ExportAllDeclaration: (node) => {
				check(node, node.source, (node as TypedNode).exportKind === 'type');
			}
		};
	}
};

export default rule;
