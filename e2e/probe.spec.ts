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
