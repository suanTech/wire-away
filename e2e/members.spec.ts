import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import type { SeededWorkshop } from './db/seed.ts';
import { expect, mailTo, test } from './fixtures.ts';

const dialogOf = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name });

const originOf = (page: Page) => new URL(page.url()).origin;

const newAddress = () => `new-${randomUUID()}@example.test`;

const lastTextOf = (page: Page, email: string, others: string[]) =>
	page.evaluate(
		([target, rest]) => {
			const rows = [...document.querySelectorAll('*')].filter(
				(element) =>
					element.textContent.includes(target) &&
					!rest.some((other) => element.textContent.includes(other))
			);
			const row = rows.reduce((widest, element) =>
				element.textContent.length > widest.textContent.length ? element : widest
			);
			const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
			let last = '';
			for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
				const text = (node.textContent ?? '').trim();
				last = text === '' ? last : text;
			}
			return last;
		},
		[email, others] as const
	);

async function roleLabelsBySeed(page: Page, mine: SeededWorkshop) {
	const everyone = [mine.approver, mine.reviewer, mine.invite].map((entry) => entry.email);
	const labelOf = (email: string) =>
		lastTextOf(
			page,
			email,
			everyone.filter((other) => other !== email)
		);
	return {
		byRole: {
			[mine.approver.role]: await labelOf(mine.approver.email),
			[mine.reviewer.role]: await labelOf(mine.reviewer.email)
		},
		invited: await labelOf(mine.invite.email)
	};
}

type ActionResult = { type: string; status: number };

async function postInvite(page: Page, address: string) {
	const response = await page.request.post('/?sheet=members&/invite', {
		form: { email: address, role: 'reviewer' },
		headers: {
			origin: originOf(page),
			accept: 'application/json',
			'x-sveltekit-action': 'true'
		}
	});
	return { http: response.status(), result: (await response.json()) as ActionResult };
}

async function invite(page: Page, address: string) {
	const dialog = dialogOf(page, 'Members');
	await dialog.getByLabel('Email').fill(address);
	await dialog.getByLabel('Role').selectOption('reviewer');
	await dialog.getByRole('button', { name: 'Send invite' }).click();
}

test('MEMBERS-1 approver sees members and pending invites', async ({ page, prove, seed }) => {
	const mine = await seed();
	const other = await seed({ cast: 'second' });
	await mine.signIn(mine.approver);
	await page.goto('/');
	await page.getByRole('link', { name: 'Account' }).click();
	await prove('The account sheet shows the approver and the member count', async () => {
		const dialog = dialogOf(page, mine.approver.name);
		await expect(dialog).toContainText(mine.approver.email);
		await expect(dialog.getByRole('link', { name: /^Members in this workshop/ })).toContainText(
			'2'
		);
	});
	await page.getByRole('link', { name: /^Members in this workshop/ }).click();
	await prove('The Members sheet lists everyone and the pending invite', async () => {
		await expect(page).toHaveURL(/sheet=members/);
		const dialog = dialogOf(page, 'Members');
		await expect(dialog).toContainText(mine.workshop.name);
		for (const person of [mine.approver, mine.reviewer]) {
			await expect(dialog).toContainText(person.name);
			await expect(dialog).toContainText(person.email);
		}
		await expect(dialog).toContainText(mine.invite.email);
		await expect(dialog).toContainText(mine.invite.createdAt.toISOString().slice(0, 10));
	});
	await prove(
		'Each member and the pending invite carry the role they were seeded with',
		async () => {
			const { byRole, invited } = await roleLabelsBySeed(page, mine);
			const [first, second] = Object.values(byRole);
			expect(first).not.toBe('');
			expect(first).not.toBe(second);
			const other = Object.keys(byRole).find((role) => role !== mine.invite.role) ?? '';
			expect(invited).toBe(byRole[mine.invite.role]);
			expect(invited).not.toBe(byRole[other]);
		}
	);
	await prove('Nothing from the other workshop is on the page', async () => {
		const text = await page.evaluate(() => document.body.innerText);
		for (const hidden of [
			other.workshop.name,
			other.approver.name,
			other.reviewer.name,
			other.approver.email,
			other.reviewer.email,
			other.invite.email
		]) {
			expect(text).not.toContain(hidden);
		}
	});
});

test('MEMBERS-3 reviewer sees no invites and cannot invite', async ({ page, prove, seed }) => {
	const mine = await seed();
	await mine.signIn(mine.reviewer);
	await page.goto('/?sheet=members');
	await prove('The reviewer sees members but no pending invites or form', async () => {
		const dialog = dialogOf(page, 'Members');
		await expect(dialog).toContainText(mine.approver.email);
		await expect(dialog).toContainText(mine.reviewer.email);
		await expect(dialog).not.toContainText(mine.invite.email);
		await expect(dialog.getByLabel('Email')).toHaveCount(0);
		await expect(dialog.getByRole('button', { name: 'Send invite' })).toHaveCount(0);
	});
	const target = newAddress();
	await prove(
		'The invite action refuses a reviewer as a failed action, not a CSRF block',
		async () => {
			const { result } = await postInvite(page, target);
			expect(result.type).toBe('failure');
			expect(result.status).toBe(403);
			expect(mailTo(target)()).toHaveLength(0);
		}
	);
	await mine.signIn(mine.approver);
	const accepted = newAddress();
	await prove('The same request from an approver is accepted and mails the address', async () => {
		const { http, result } = await postInvite(page, accepted);
		expect(http).toBe(200);
		expect(result.type).toBe('success');
		await expect.poll(mailTo(accepted)).toHaveLength(1);
	});
});

test('MEMBERS-2 approver invites a reviewer', async ({ page, prove, seed }) => {
	const mine = await seed();
	await mine.signIn(mine.approver);
	await page.goto('/?sheet=members');
	const address = newAddress();
	await invite(page, address);
	await prove('The sheet confirms the invite for that address', async () => {
		await expect(dialogOf(page, 'Members').getByRole('status')).toContainText(address);
	});
	await page.goto('/?sheet=members');
	await prove('The address is still waiting to join after a reload', async () => {
		await expect(dialogOf(page, 'Members')).toContainText(address);
		await expect(dialogOf(page, 'Members')).toContainText(mine.invite.email);
	});
	await prove('Exactly one email went to that address, with a plain sign-in link', async () => {
		await expect.poll(mailTo(address)).toHaveLength(1);
		const [mail] = mailTo(address)();
		expect(mail?.subject).toContain(mine.workshop.name);
		const link = `${originOf(page)}/sign-in`;
		expect(mail?.text).toContain(link);
		expect(mail?.text).not.toMatch(new RegExp(`${link}[?#]`));
		expect(mail?.text).not.toMatch(/token/i);
	});
});

test.describe('without JavaScript', () => {
	test.use({ javaScriptEnabled: false });

	test('MEMBERS-4 sheets and invites work without JavaScript', async ({ page, prove, seed }) => {
		const mine = await seed();
		await mine.signIn(mine.approver);
		await page.goto('/');
		await page.getByRole('link', { name: 'Account' }).click();
		await prove('The account sheet opens', async () => {
			await expect(page).toHaveURL(/sheet=account/);
			await expect(dialogOf(page, mine.approver.name)).toBeVisible();
		});
		await page.getByRole('link', { name: /^Members in this workshop/ }).click();
		await prove('The Members sheet opens', async () => {
			await expect(page).toHaveURL(/sheet=members/);
			await expect(dialogOf(page, 'Members')).toBeVisible();
		});
		const address = newAddress();
		await invite(page, address);
		await prove('The invite is confirmed for that address and the email is captured', async () => {
			await expect(dialogOf(page, 'Members').getByRole('status')).toContainText(address);
			await expect.poll(mailTo(address)).toHaveLength(1);
		});
		await dialogOf(page, 'Members').getByRole('link', { name: 'Close' }).click();
		await prove('Closing the sheet returns home with no dialog', async () => {
			await expect(page).toHaveURL(/\/$/);
			await expect(page.getByRole('dialog')).toHaveCount(0);
		});
	});
});
