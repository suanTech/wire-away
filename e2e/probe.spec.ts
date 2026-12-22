import { expect, test } from './proof.ts';

test('PROBE-1 deliberately wrong heading', async ({ page, prove }) => {
	await page.goto('/sign-in');
	await prove('Deliberately incorrect heading', async () => {
		await expect(page.getByRole('heading', { level: 1 }), 'KNOWN_BAD_PROBE').toHaveText(
			'KNOWN_BAD_PROBE'
		);
	});
});

test('PROBE-2 a step that asserts nothing', async ({ page, prove }) => {
	await prove('Looks at the page without asserting', async () => {
		await page.goto('/sign-in');
	});
});

test('PROBE-3 a request that leaves the app', async ({ page, prove }) => {
	await page.goto('/sign-in');
	await prove('Fetches from another origin', async () => {
		await page.evaluate(() => fetch('https://probe.example.test/leak').catch(() => undefined));
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	});
});

test('PROBE-4 a console error', async ({ page, prove }) => {
	await page.goto('/sign-in');
	await prove('Loads a missing resource', async () => {
		await page.evaluate(() => fetch('/api/auth/probe-missing'));
		await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
	});
});
