import type { Page } from '@playwright/test';
import { expect, test } from './fixtures.ts';

const refused = 'refused-person@example.test';

const backgroundOf = (page: Page) =>
	page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);

const bodyTextOf = (page: Page) => page.evaluate(() => document.body.innerText);

const formsOf = (page: Page) =>
	page.evaluate(() =>
		[...document.forms].map((form) => ({
			method: form.method,
			buttons: form.querySelectorAll('button').length
		}))
	);

const loadedFamilies = (page: Page) =>
	page.evaluate(async () => {
		await document.fonts.ready;
		return [...document.fonts]
			.filter((face) => face.status === 'loaded')
			.map((face) => face.family);
	});

test('SIGNIN-1 sign-in page', async ({ page, prove, seed }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.goto('/sign-in');
	let light = '';
	await prove('Light mode shows the logo, one heading and a working form', async () => {
		await expect(page.getByRole('img', { name: 'Wire Away' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		const button = page.getByRole('button', { name: 'Continue with Google' });
		await expect(button).toBeEnabled();
		expect(await formsOf(page)).toEqual([{ method: 'post', buttons: 1 }]);
		await expect(page.getByRole('link')).toHaveCount(0);
		expect((await loadedFamilies(page)).join(' ')).toContain('IBM Plex');
		light = await backgroundOf(page);
	});
	await page.emulateMedia({ colorScheme: 'dark' });
	await prove('Dark mode keeps the same elements and changes the page background', async () => {
		await expect(page.getByRole('img', { name: 'Wire Away' })).toBeVisible();
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeEnabled();
		expect(await backgroundOf(page)).not.toBe(light);
	});
	const { approver, signIn } = await seed();
	await signIn(approver);
	await page.goto('/sign-in');
	await prove('A signed-in approver is sent to the home page', async () => {
		await expect(page).toHaveURL(/\/$/);
	});
});

test('SIGNIN-2 refused sign-in', async ({ page, prove }) => {
	const alertText = async () => (await page.getByRole('alert').innerText()).trim();
	await page.goto(`/sign-in?error=unable_to_create_user&email=${refused}`);
	let refusal = '';
	await prove('A refused sign-in shows an alert without any address', async () => {
		await expect(page.getByRole('alert')).toBeVisible();
		refusal = await alertText();
		expect(await bodyTextOf(page)).not.toContain(refused);
		expect(await bodyTextOf(page)).not.toContain('@');
		expect(await page.title()).not.toContain('@');
	});
	await page.goto(`/sign-in?error=account_not_linked&email=${refused}`);
	await prove('Another refusal code shows the same alert and no address', async () => {
		await expect(page.getByRole('alert')).toBeVisible();
		expect(await alertText()).toBe(refusal);
		expect(await bodyTextOf(page)).not.toContain('@');
	});
	await page.goto('/sign-in?error=something_else');
	await prove('An unknown error shows a different alert', async () => {
		await expect(page.getByRole('alert')).toBeVisible();
		expect(await alertText()).not.toBe(refusal);
	});
});
