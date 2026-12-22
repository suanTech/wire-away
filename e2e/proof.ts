import { test as base, expect as baseExpect } from '@playwright/test';
import { previewUrl, proofCapture, proofRun } from './env.ts';

let assertions = 0;

type Callable = (...args: unknown[]) => unknown;

function counted<Fn extends object>(fn: Fn, members: string[] = []): Fn {
	return new Proxy(fn, {
		apply(target, thisArg: unknown, args: unknown[]) {
			assertions++;
			return Reflect.apply(target as unknown as Callable, thisArg, args);
		},
		get(target, property, receiver: unknown) {
			const value: unknown = Reflect.get(target, property, receiver);
			return members.includes(String(property)) && typeof value === 'function'
				? counted(value)
				: value;
		}
	});
}

export const expect = counted(baseExpect, ['poll', 'soft']);

type Options = { allowConsole?: RegExp[] };

type Prove = (description: string, work: () => Promise<void>, options?: Options) => Promise<void>;

type Problem = { kind: 'console' | 'page' | 'request'; text: string };

const inertProtocols = new Set(['data:', 'blob:', 'about:', 'file:']);

function leavesApp(url: string) {
	const parsed = new URL(url);
	return !inertProtocols.has(parsed.protocol) && parsed.origin !== new URL(previewUrl).origin;
}

function unexpected(problems: Problem[], allowConsole: RegExp[]) {
	return problems
		.filter(
			(problem) =>
				problem.kind !== 'console' || !allowConsole.some((pattern) => pattern.test(problem.text))
		)
		.map((problem) => `${problem.kind}: ${problem.text}`);
}

export const test = base.extend<{ prove: Prove }>({
	prove: async ({ page, context }, use, info) => {
		const id = info.title.split(' ')[0] ?? info.title;
		const problems: Problem[] = [];
		await context.route('https://accounts.google.com/**', (route) => route.abort());
		page.on('pageerror', (error) => problems.push({ kind: 'page', text: error.message }));
		page.on('console', (message) => {
			if (message.type() === 'error') {
				problems.push({ kind: 'console', text: message.text() });
			}
		});
		page.on('request', (request) => {
			if (leavesApp(request.url())) {
				problems.push({ kind: 'request', text: request.url() });
			}
		});
		let steps = 0;
		await use(async (description, work, options = {}) => {
			await base.step(`${id} · ${description}`, async () => {
				assertions = 0;
				await work();
				baseExpect(
					assertions,
					'At least one assertion is required in each prove() step'
				).toBeGreaterThan(0);
				baseExpect(unexpected(problems.splice(0), options.allowConsole ?? [])).toEqual([]);
				steps++;
				if (!proofCapture) {
					return;
				}
				const name = `proof-${String(steps)}`;
				const body = await page.screenshot({ animations: 'disabled', scale: 'css' });
				await info.attach(name, { body, contentType: 'image/png' });
				const url = new URL(page.url());
				info.annotations.push({
					type: name,
					description: JSON.stringify({
						id,
						description,
						route: (url.pathname.split('/artifacts/').pop() ?? '') + url.search,
						viewport: page.viewportSize(),
						run: proofRun
					})
				});
			});
		});
		baseExpect(unexpected(problems, [])).toEqual([]);
		if (info.status === 'passed') {
			baseExpect(steps, 'At least one asserted step is required').toBeGreaterThan(0);
		}
	}
});
