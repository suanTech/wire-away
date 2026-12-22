export const e2eDatabaseUrl = 'postgres://wireaway:wireaway@127.0.0.1:54329/wireaway_e2e';

export const e2eSecret = 'e2e-only-secret-not-for-production-0000';

export const previewUrl = process.env.PREVIEW_URL ?? '';

export const proofDir = process.env.PROOF_DIR ?? '';

export const proofRun = process.env.PROOF_RUN ?? '';

export const proofCapture = process.env.PROOF_CAPTURE === '1';

export const proofMap = JSON.parse(process.env.PROOF_MAP ?? '{}') as Record<string, string>;

export const mailFile = process.env.E2E_MAIL_FILE ?? '';
