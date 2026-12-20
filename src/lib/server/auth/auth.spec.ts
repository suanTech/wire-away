import { openTestDb } from '#lib/server/db/test-db.ts';
import { describeSignIn } from './sign-in.cases';

describeSignIn('invite-only Google sign-in on PGlite', () => openTestDb(), false);
