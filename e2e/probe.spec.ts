import { expect, test } from './proof.ts';

test('PROBE-1 deliberately wrong heading', async ({ page, prove }) => {
	await page.goto('/sign-in');
	await prove('Deliberately incorrect heading', async () => {
		await expect(page.getByRole('heading', { level: 1 }), 'KNOWN_BAD_PROBE').toHaveText(
			'KNOWN_BAD_PROBE'
		);
	});
});
