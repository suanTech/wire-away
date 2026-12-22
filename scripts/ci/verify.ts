import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { audit, summarize, writeReport, type AuditedRow, type Row } from './verify-report.ts';
import { selfRejections } from './verify-rejections.ts';
import { mailRecord, runSha, serverEnv } from './verify-server.ts';

type Results = { status: string; rows: Row[]; errors: string[] };

type Suite = Awaited<ReturnType<typeof playwright>>;

type Phase = { name: string; ok: boolean; detail: string };

type Run = {
	token: string;
	sha: string;
	root: string;
	capture: boolean;
	map: Record<string, string>;
	phases: Phase[];
	problems: string[];
	origin: string;
	mailFile: string;
	app?: Suite;
};

const harnessIds = ['HARNESS-1', 'HARNESS-2'];
const nonAppSpecs = ['probe.spec.ts', 'report.spec.ts'];

function loadCriteria() {
	const issues = JSON.parse(fs.readFileSync('e2e/criteria.json', 'utf8')) as Record<
		string,
		Record<string, string>
	>;
	const map: Record<string, string> = {};
	for (const [issue, criteria] of Object.entries(issues)) {
		for (const id of Object.keys(criteria)) {
			if (map[id] !== undefined) {
				throw new Error(`Duplicate criterion ${id}`);
			}
			map[id] = issue;
		}
	}
	return map;
}

function without(map: Record<string, string>, ids: string[]) {
	return Object.fromEntries(Object.entries(map).filter(([id]) => !ids.includes(id)));
}

function only(map: Record<string, string>, ids: string[]) {
	return Object.fromEntries(ids.map((id) => [id, map[id] ?? 'unmapped']));
}

async function record(run: Run, name: string, action: () => Promise<string> | string) {
	try {
		const detail = await action();
		run.phases.push({ name, ok: true, detail });
		process.stdout.write(`ok  ${name}: ${detail}\n`);
	} catch (error) {
		const detail = error instanceof Error ? error.message : String(error);
		run.phases.push({ name, ok: false, detail });
		run.problems.push(`${name}: ${detail}`);
		process.stdout.write(`FAIL ${name}: ${detail}\n`);
	}
}

function node(args: string[], env: Record<string, string>) {
	execFileSync(process.execPath, args, { stdio: 'inherit', env });
}

function checkBuilds() {
	const env = { PATH: process.env.PATH ?? '' };
	for (const dir of ['build', 'build-e2e']) {
		if (!fs.existsSync(dir)) {
			throw new Error(`${dir}/ is missing. Run pnpm verify, which builds both.`);
		}
	}
	node(['scripts/ci/build-clean.ts', 'build'], env);
	node(['scripts/ci/build-clean.ts', 'build-e2e', '--expect', 'mail_captured'], env);
	return 'build/ is clean and build-e2e/ carries the capture hook';
}

function freePort() {
	return new Promise<number>((resolve, reject) => {
		const probe = net.createServer();
		probe.once('error', reject);
		probe.listen(0, '127.0.0.1', () => {
			const address = probe.address();
			const port = typeof address === 'object' && address !== null ? address.port : 0;
			probe.close(() => {
				resolve(port);
			});
		});
	});
}

function pipeServer(child: ChildProcess, run: Run) {
	const log = fs.createWriteStream(path.join(run.root, 'server.log'));
	let buffered = '';
	child.stdout?.on('data', (chunk: Buffer) => {
		log.write(chunk);
		const lines = (buffered + chunk.toString('utf8')).split('\n');
		buffered = lines.pop() ?? '';
		for (const line of lines) {
			const mail = mailRecord(line);
			if (mail !== undefined) {
				fs.appendFileSync(run.mailFile, `${mail}\n`);
			}
		}
	});
	child.stderr?.on('data', (chunk: Buffer) => log.write(chunk));
}

async function waitForServer(origin: string, child: ChildProcess) {
	const deadline = Date.now() + 20_000;
	while (Date.now() < deadline && child.exitCode === null) {
		const ready = await fetch(`${origin}/sign-in`).then(
			(response) => response.status === 200,
			() => false
		);
		if (ready) {
			return true;
		}
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	return false;
}

async function startServer(run: Run) {
	for (const attempt of [1, 2]) {
		const port = await freePort();
		const env = serverEnv(port, process.env.PATH ?? '');
		const child = spawn(process.execPath, ['build-e2e/index.js'], {
			env,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		pipeServer(child, run);
		if (await waitForServer(env.ORIGIN, child)) {
			run.origin = env.ORIGIN;
			return child;
		}
		child.kill('SIGTERM');
		if (attempt === 2) {
			throw new Error('The e2e server did not answer GET /sign-in within 20 s. See server.log.');
		}
	}
	throw new Error('unreachable');
}

async function stopServer(child: ChildProcess | undefined) {
	if (child === undefined || child.exitCode !== null) {
		return;
	}
	const exited = new Promise((resolve) => child.once('exit', resolve));
	child.kill('SIGTERM');
	const outcome = { killed: false };
	const forced = setTimeout(() => {
		outcome.killed = true;
		child.kill('SIGKILL');
	}, 5000);
	await exited;
	clearTimeout(forced);
	process.stdout.write(`Server stopped on ${outcome.killed ? 'SIGKILL fallback' : 'SIGTERM'}\n`);
}

function readResults(dir: string): Results {
	const file = path.join(dir, 'results.json');
	if (!fs.existsSync(file)) {
		return { status: 'failed', rows: [], errors: ['Playwright wrote no results.json'] };
	}
	return JSON.parse(fs.readFileSync(file, 'utf8')) as Results;
}

async function playwright(
	run: Run,
	name: string,
	files: string[],
	expected: Record<string, string>
) {
	const dir = path.join(run.root, name);
	fs.mkdirSync(dir, { recursive: true });
	const env: Record<string, string> = {
		...Object.fromEntries(
			Object.entries(process.env).filter(
				(entry): entry is [string, string] => entry[1] !== undefined && entry[0] !== 'GH_TOKEN'
			)
		),
		PROOF_MAP: JSON.stringify(expected),
		PROOF_DIR: dir,
		PROOF_RUN: run.token,
		PROOF_CAPTURE: run.capture ? '1' : '0',
		PREVIEW_URL: run.origin,
		E2E_MAIL_FILE: run.mailFile
	};
	const child = spawn(
		process.execPath,
		[
			'node_modules/@playwright/test/cli.js',
			'test',
			...files,
			name === 'probe'
				? '--reporter=./e2e/harness/reporter.ts'
				: '--reporter=list,./e2e/harness/reporter.ts',
			`--output=${path.join(dir, 'raw')}`
		],
		{ stdio: 'inherit', env }
	);
	const code = await new Promise<number>((resolve) => {
		child.on('exit', (status) => {
			resolve(status ?? 1);
		});
	});
	fs.rmSync(path.join(dir, 'raw'), { recursive: true, force: true });
	const data = readResults(dir);
	return {
		code,
		data,
		dir,
		review: audit(expected, data.rows, { dir, run: run.token, capture: run.capture })
	};
}

function appSpecs() {
	return fs
		.readdirSync('e2e')
		.filter((name) => name.endsWith('.spec.ts') && !nonAppSpecs.includes(name));
}

async function appSuite(run: Run) {
	const expected = without(run.map, harnessIds);
	if (Object.keys(expected).length === 0 || appSpecs().length === 0) {
		throw new Error('No journeys: e2e/criteria.json or e2e/*.spec.ts has nothing to run');
	}
	const suite = await playwright(run, 'app', appSpecs(), expected);
	run.app = suite;
	if (run.capture) {
		writeReport(suite.dir, suite.review, run.token, 'Wire Away browser evidence');
	}
	const failed =
		suite.code !== 0 || suite.review.problems.length > 0 || suite.data.errors.length > 0;
	if (failed) {
		throw new Error(
			[...suite.review.problems, ...suite.data.errors].join(' | ') || 'Playwright exited non-zero'
		);
	}
	return suite;
}

const probes: Record<string, string> = {
	'PROBE-1': 'KNOWN_BAD_PROBE',
	'PROBE-2': 'At least one assertion is required',
	'PROBE-3': 'request: https://probe.example.test/leak',
	'PROBE-4': 'console: Failed to load resource'
};

async function probeSuite(run: Run) {
	const suite = await playwright(
		run,
		'probe',
		['probe.spec.ts'],
		Object.fromEntries(Object.keys(probes).map((id) => [id, 'fixture']))
	);
	if (run.capture) {
		writeReport(suite.dir, suite.review, run.token, 'Negative control');
	}
	const rows = suite.data.rows;
	const proper =
		suite.code === 1 &&
		rows.length === 3 * Object.keys(probes).length &&
		rows.every(
			(row) =>
				row.status === 'failed' &&
				(row.error ?? '').includes(probes[row.id] ?? '\u0000') &&
				(!run.capture ||
					(row.files.some((file) => file.filename.endsWith('.zip')) &&
						row.files.some((file) => file.filename.endsWith('.png'))))
		);
	if (!proper) {
		throw new Error(
			`The probe did not fail as designed: exit ${String(suite.code)}, ${String(rows.length)} rows`
		);
	}
	return `${String(Object.keys(probes).length)} probes failed as expected in 3 of 3 projects`;
}

function finalAudit(run: Run, app: Row[], report: Row[]) {
	const prefixed = (rows: Row[], dir: string) =>
		rows.map((row) => ({
			...row,
			files: row.files.map((file) => ({ ...file, filename: path.join(dir, file.filename) }))
		}));
	const result = audit(run.map, [...prefixed(app, 'app'), ...prefixed(report, 'report')], {
		dir: run.root,
		run: run.token,
		capture: true
	});
	writeReport(run.root, result, run.token, 'Wire Away acceptance report');
	if (result.problems.length > 0) {
		throw new Error(result.problems.join(' | '));
	}
	return result.rows;
}

async function evidencePhases(run: Run) {
	const app = run.app;
	const appExpected = without(run.map, harnessIds);
	await record(run, 'self-rejections', () =>
		selfRejections(app?.data.rows ?? [], appExpected, {
			dir: path.join(run.root, 'app'),
			run: run.token,
			capture: run.capture
		})
	);
	await record(run, 'probe', () => probeSuite(run));
	if (!run.capture || app === undefined) {
		return undefined;
	}
	let report: Row[] = [];
	await record(run, 'report suite', async () => {
		const suite = await playwright(run, 'report', ['report.spec.ts'], only(run.map, harnessIds));
		report = suite.data.rows;
		writeReport(suite.dir, suite.review, run.token, 'Harness checks');
		if (suite.code !== 0 || suite.review.problems.length > 0) {
			throw new Error(suite.review.problems.join(' | ') || 'Playwright exited non-zero');
		}
		return `${String(report.length)} harness checks passed`;
	});
	let rows: AuditedRow[] | undefined;
	await record(run, 'final audit', () => {
		rows = finalAudit(run, app.data.rows, report);
		return `${String(rows.length)} criterion rows verified`;
	});
	return rows;
}

function writeSummary(run: Run, rows: AuditedRow[], appRows: AuditedRow[]) {
	const ok = run.problems.length === 0;
	const probe = run.phases.find((phase) => phase.name === 'probe');
	const summary = {
		ok,
		run: run.token,
		sha: run.sha,
		capture: run.capture,
		phases: run.phases,
		problems: run.problems,
		...summarize(rows.length > 0 ? rows : appRows),
		probe: { failedAsExpected: probe?.ok === true }
	};
	fs.writeFileSync(path.join(run.root, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);
	if (!fs.existsSync(path.join(run.root, 'index.html'))) {
		const links = ['app', 'probe', 'report']
			.filter((name) => fs.existsSync(path.join(run.root, name, 'index.html')))
			.map((name) => `<p><a href="${name}/index.html">${name}</a></p>`);
		fs.writeFileSync(
			path.join(run.root, 'index.html'),
			`<h1>Verification incomplete</h1>See the terminal for errors.${links.join('')}`
		);
	}
	return ok;
}

async function main() {
	const sha = runSha(
		process.env,
		execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
	);
	const runDir = `${process.env.GITHUB_RUN_ID ?? 'local'}-${randomUUID()}`;
	const root = path.resolve('artifacts', sha, runDir);
	fs.mkdirSync(root, { recursive: true });
	const mailFile = path.join(root, 'mail.jsonl');
	fs.writeFileSync(mailFile, '');
	const run: Run = {
		token: `${sha}/${runDir}`,
		sha,
		root,
		capture: process.env.CI === undefined || process.env.GITHUB_EVENT_NAME === 'pull_request',
		map: {},
		phases: [],
		problems: [],
		origin: '',
		mailFile
	};
	let server: ChildProcess | undefined;
	let rows: AuditedRow[] = [];
	try {
		await record(run, 'criteria', () => {
			run.map = loadCriteria();
			return `${String(Object.keys(run.map).length)} criteria`;
		});
		await record(run, 'build check', checkBuilds);
		await record(run, 'database reset', () => {
			node(['e2e/db/reset.ts'], { PATH: process.env.PATH ?? '' });
			return 'wireaway_e2e recreated and migrated';
		});
		await record(run, 'server', async () => {
			server = await startServer(run);
			return `listening on ${run.origin}`;
		});
		if (server !== undefined) {
			await record(run, 'app suite', async () => {
				const suite = await appSuite(run);
				return `${String(suite.data.rows.length)} journey runs passed`;
			});
			rows = (await evidencePhases(run)) ?? [];
		}
	} finally {
		await stopServer(server);
		const ok = writeSummary(run, rows, run.app?.review.rows ?? []);
		process.stdout.write(
			`Report: ${path.join(root, 'index.html')}\nSummary: ${path.join(root, 'summary.json')}\n`
		);
		process.exitCode = ok ? 0 : 1;
	}
}

if (import.meta.main) {
	await main();
}
