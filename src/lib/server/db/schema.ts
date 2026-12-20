import {
	bigint,
	boolean,
	check,
	foreignKey,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	unique,
	uniqueIndex,
	uuid,
	type AnyPgColumn
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const id = () => uuid('id').primaryKey().defaultRandom();
const createdAt = () => timestamp('created_at', { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
	timestamp('updated_at', { withTimezone: true })
		.notNull()
		.defaultNow()
		.$onUpdate(() => new Date());

const boxInRange = (box: AnyPgColumn) => sql`(
	${box} is null or case
		when jsonb_typeof(${box}) = 'object'
			and jsonb_typeof(${box} -> 'x') = 'number' and jsonb_typeof(${box} -> 'y') = 'number'
			and jsonb_typeof(${box} -> 'w') = 'number' and jsonb_typeof(${box} -> 'h') = 'number'
		then (
			(${box} ->> 'x')::numeric between 0 and 1
			and (${box} ->> 'y')::numeric between 0 and 1
			and (${box} ->> 'w')::numeric > 0 and (${box} ->> 'w')::numeric <= 1
			and (${box} ->> 'h')::numeric > 0 and (${box} ->> 'h')::numeric <= 1
		)
		else false
	end
)`;

export const workshops = pgTable(
	'workshops',
	{
		id: id(),
		name: text('name').notNull(),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('workshops_name_normalized_key').on(sql`lower(btrim(${t.name}))`)]
);

export const users = pgTable(
	'users',
	{
		id: id(),
		email: text('email').notNull(),
		name: text('name').notNull(),
		emailVerified: boolean('email_verified').notNull().default(false),
		image: text('image'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		uniqueIndex('users_email_lower_key').on(sql`lower(${t.email})`),
		check('users_email_lowercase', sql`${t.email} = lower(${t.email})`)
	]
);

export const sessions = pgTable(
	'sessions',
	{
		id: id(),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		token: text('token').notNull().unique(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		ipAddress: text('ip_address'),
		userAgent: text('user_agent'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [index('sessions_user_id_idx').on(t.userId)]
);

export const accounts = pgTable(
	'accounts',
	{
		id: id(),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		providerId: text('provider_id').notNull(),
		accountId: text('account_id').notNull(),
		accessToken: text('access_token'),
		refreshToken: text('refresh_token'),
		idToken: text('id_token'),
		accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true }),
		refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true }),
		scope: text('scope'),
		password: text('password'),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		unique('accounts_provider_id_account_id_key').on(t.providerId, t.accountId),
		uniqueIndex('accounts_user_id_key').on(t.userId)
	]
);

export const verifications = pgTable(
	'verifications',
	{
		id: id(),
		identifier: text('identifier').notNull(),
		value: text('value').notNull(),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [index('verifications_identifier_idx').on(t.identifier)]
);

export const role = pgEnum('role', ['reviewer', 'approver']);

export const invites = pgTable(
	'invites',
	{
		id: id(),
		workshopId: uuid('workshop_id')
			.notNull()
			.references(() => workshops.id, { onDelete: 'cascade' }),
		email: text('email').notNull(),
		role: role('role').notNull(),
		createdAt: createdAt(),
		acceptedAt: timestamp('accepted_at', { withTimezone: true })
	},
	(t) => [
		uniqueIndex('invites_workshop_id_email_pending_key')
			.on(t.workshopId, t.email)
			.where(sql`${t.acceptedAt} is null`),
		index('invites_email_idx').on(t.email),
		check('invites_email_lowercase', sql`${t.email} = lower(${t.email})`),
		check('invites_email_not_blank', sql`${t.email} ~ '[^[:space:]]'`)
	]
);

export const memberships = pgTable(
	'memberships',
	{
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		workshopId: uuid('workshop_id')
			.notNull()
			.references(() => workshops.id, { onDelete: 'cascade' }),
		role: role('role').notNull(),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.workshopId] }),
		index('memberships_workshop_id_idx').on(t.workshopId)
	]
);

export const jobs = pgTable(
	'jobs',
	{
		id: id(),
		workshopId: uuid('workshop_id')
			.notNull()
			.references(() => workshops.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		customer: text('customer'),
		createdAt: createdAt()
	},
	(t) => [index('jobs_workshop_id_idx').on(t.workshopId)]
);

export const assets = pgTable(
	'assets',
	{
		id: id(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		filename: text('filename').notNull(),
		contentType: text('content_type').notNull(),
		byteSize: bigint('byte_size', { mode: 'number' }).notNull(),
		storageKey: text('storage_key').notNull().unique(),
		createdAt: createdAt()
	},
	(t) => [
		unique('assets_id_job_id_key').on(t.id, t.jobId),
		index('assets_job_id_idx').on(t.jobId),
		check('assets_byte_size_nonneg', sql`${t.byteSize} >= 0`)
	]
);

export const pages = pgTable(
	'pages',
	{
		id: id(),
		assetId: uuid('asset_id').notNull(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		pageNumber: integer('page_number').notNull(),
		width: integer('width'),
		height: integer('height'),
		storageKey: text('storage_key').notNull()
	},
	(t) => [
		unique('pages_asset_id_page_number_key').on(t.assetId, t.pageNumber),
		unique('pages_id_job_id_key').on(t.id, t.jobId),
		foreignKey({
			name: 'pages_asset_job_fkey',
			columns: [t.assetId, t.jobId],
			foreignColumns: [assets.id, assets.jobId]
		}).onDelete('cascade'),
		index('pages_job_id_idx').on(t.jobId),
		check('pages_page_number_min', sql`${t.pageNumber} >= 1`)
	]
);

export const runStatus = pgEnum('run_status', [
	'queued',
	'running',
	'completed',
	'partial',
	'failed'
]);

export const analysisRuns = pgTable(
	'analysis_runs',
	{
		id: id(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		status: runStatus('status').notNull().default('queued'),
		pagesTotal: integer('pages_total').notNull().default(0),
		pagesDone: integer('pages_done').notNull().default(0),
		model: text('model'),
		error: text('error'),
		startedAt: timestamp('started_at', { withTimezone: true }),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		createdAt: createdAt()
	},
	(t) => [
		unique('analysis_runs_id_job_id_key').on(t.id, t.jobId),
		index('analysis_runs_job_id_created_at_idx').on(t.jobId, t.createdAt),
		check('analysis_runs_pages_done_range', sql`${t.pagesDone} between 0 and ${t.pagesTotal}`)
	]
);

export type Box = { x: number; y: number; w: number; h: number };

export const aiParts = pgTable(
	'ai_parts',
	{
		id: id(),
		runId: uuid('run_id').notNull(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		pageId: uuid('page_id').notNull(),
		tag: text('tag'),
		kind: text('kind').notNull(),
		description: text('description').notNull(),
		specs: jsonb('specs').$type<Record<string, string | null>>().notNull().default({}),
		box: jsonb('box').$type<Box>(),
		createdAt: createdAt()
	},
	(t) => [
		unique('ai_parts_id_job_id_key').on(t.id, t.jobId),
		foreignKey({
			name: 'ai_parts_run_job_fkey',
			columns: [t.runId, t.jobId],
			foreignColumns: [analysisRuns.id, analysisRuns.jobId]
		}).onDelete('cascade'),
		foreignKey({
			name: 'ai_parts_page_job_fkey',
			columns: [t.pageId, t.jobId],
			foreignColumns: [pages.id, pages.jobId]
		}).onDelete('cascade'),
		index('ai_parts_job_id_idx').on(t.jobId),
		index('ai_parts_page_id_idx').on(t.pageId),
		check('ai_parts_box_range', boxInRange(t.box))
	]
);

export const decisionAction = pgEnum('decision_action', ['confirm', 'correct', 'add', 'remove']);

// WHY: keyed by job + tag (or by box for untagged parts), never by ai_part id: decisions are permanent and must outlive AI runs, which are deleted and re-created
export const partDecisions = pgTable(
	'part_decisions',
	{
		id: id(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		tag: text('tag'),
		aiPartId: uuid('ai_part_id'),
		pageId: uuid('page_id'),
		box: jsonb('box').$type<Box>(),
		aiSnapshot: jsonb('ai_snapshot').$type<Record<string, unknown>>(),
		payload: jsonb('payload').$type<Record<string, unknown>>(),
		action: decisionAction('action').notNull(),
		field: text('field'),
		value: text('value'),
		reason: text('reason'),
		decidedBy: uuid('decided_by')
			.notNull()
			.references(() => users.id),
		createdAt: createdAt()
	},
	(t) => [
		foreignKey({
			name: 'part_decisions_ai_part_job_fkey',
			columns: [t.aiPartId, t.jobId],
			foreignColumns: [aiParts.id, aiParts.jobId]
		}),
		foreignKey({
			name: 'part_decisions_page_job_fkey',
			columns: [t.pageId, t.jobId],
			foreignColumns: [pages.id, pages.jobId]
		}),
		index('part_decisions_ai_part_id_idx').on(t.aiPartId),
		index('part_decisions_job_id_tag_idx').on(t.jobId, t.tag),
		check(
			'part_decisions_locatable',
			sql`coalesce(${t.tag} ~ '[^[:space:]]', false) or ${t.box} is not null`
		),
		check('part_decisions_box_range', boxInRange(t.box)),
		check(
			'part_decisions_snapshot_required',
			sql`${t.action} not in ('confirm', 'correct', 'remove') or ${t.aiSnapshot} is not null`
		),
		check(
			'part_decisions_correct_needs_field_value',
			sql`${t.action} <> 'correct' or (coalesce(${t.field} ~ '[^[:space:]]', false) and coalesce(${t.value} ~ '[^[:space:]]', false))`
		),
		check(
			'part_decisions_add_needs_payload',
			sql`${t.action} <> 'add' or ${t.payload} is not null`
		),
		check(
			'part_decisions_no_field_value_on_confirm_remove',
			sql`${t.action} not in ('confirm', 'remove') or (${t.field} is null and ${t.value} is null)`
		)
	]
);

export const listVersions = pgTable(
	'list_versions',
	{
		id: id(),
		jobId: uuid('job_id')
			.notNull()
			.references(() => jobs.id, { onDelete: 'cascade' }),
		version: integer('version').notNull(),
		approvedBy: uuid('approved_by').references(() => users.id),
		approvedAt: timestamp('approved_at', { withTimezone: true }),
		createdAt: createdAt()
	},
	(t) => [
		unique('list_versions_job_id_version_key').on(t.jobId, t.version),
		check('list_versions_version_min', sql`${t.version} >= 1`),
		check('list_versions_approval_pair', sql`(${t.approvedBy} is null) = (${t.approvedAt} is null)`)
	]
);

export const listItems = pgTable(
	'list_items',
	{
		id: id(),
		listVersionId: uuid('list_version_id')
			.notNull()
			.references(() => listVersions.id, { onDelete: 'cascade' }),
		position: integer('position').notNull(),
		description: text('description').notNull(),
		spec: text('spec'),
		quantity: integer('quantity').notNull(),
		sourceTags: text('source_tags')
			.array()
			.notNull()
			.default(sql`'{}'::text[]`)
	},
	(t) => [
		unique('list_items_list_version_id_position_key').on(t.listVersionId, t.position),
		check('list_items_quantity_positive', sql`${t.quantity} > 0`)
	]
);
