import { openSeedDb, seedSession, seedWorkshop, type SeededWorkshop } from './db/seed.ts';
import { e2eDatabaseUrl, e2eSecret, previewUrl } from './env.ts';
import { expect, test as proof } from './proof.ts';
import { signedSessionCookieValue } from './session-cookie.ts';

export { expect };

type Person = SeededWorkshop['approver'];

type Seeded = SeededWorkshop & { signIn: (person: Person) => Promise<void> };

type Fixtures = {
	seed: (options?: { longNames?: boolean }) => Promise<Seeded>;
};

export const test = proof.extend<Fixtures>({
	seed: async ({ context }, use) => {
		const { db, close } = openSeedDb(e2eDatabaseUrl);
		const signIn = async (person: Person) => {
			const token = await seedSession(db, person.id);
			await context.addCookies([
				{
					name: 'better-auth.session_token',
					value: signedSessionCookieValue(token, e2eSecret),
					url: previewUrl,
					httpOnly: true,
					sameSite: 'Lax'
				}
			]);
		};
		await use(async (options) => ({ ...(await seedWorkshop(db, options)), signIn }));
		await close();
	}
});
