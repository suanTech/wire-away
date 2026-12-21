<script lang="ts">
	import { enhance } from '$app/forms';
	import type { SubmitFunction } from '$app/forms';
	import type { ResolvedPathname } from '$app/types';
	import Button from '#lib/ui/Button.svelte';
	import Field from '#lib/ui/Field.svelte';
	import MemberRow from '#lib/ui/MemberRow.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import Pill from '#lib/ui/Pill.svelte';
	import Row from '#lib/ui/Row.svelte';
	import Select from '#lib/ui/Select.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import Stack from '#lib/ui/Stack.svelte';
	import Text from '#lib/ui/Text.svelte';
	import { inviteOutcome, readInviteForm } from './invite-form.ts';
	import type { WorkshopMembers } from './types.ts';

	type Props = { workshop: WorkshopMembers | null; form: unknown; closeHref: ResolvedPathname };

	let { workshop, form, closeHref }: Props = $props();

	const result = $derived(readInviteForm(form));
	const outcome = $derived(inviteOutcome(result));

	const roles = [
		{ value: 'reviewer', label: 'Reviewer' },
		{ value: 'approver', label: 'Approver' }
	];

	const keepFieldsOnFailure: SubmitFunction =
		() =>
		async ({ result: submitted, update }) => {
			const failed =
				submitted.type === 'success' && readInviteForm(submitted.data).email === 'failed';
			await update({ reset: !failed });
		};
</script>

<Sheet
	kicker={workshop?.state === 'ready' ? workshop.workshopName : 'Your workshop'}
	title="Members"
	{closeHref}
>
	<Stack gap="m">
		{#if workshop?.state === 'ready'}
			<Text tone="muted" size="m">
				Reviewers check parts and send lists for approval. Approvers can also approve and invite
				people. A workshop can have more than one approver.
			</Text>
			<div>
				{#each workshop.members as member (member.email)}
					<MemberRow name={member.name} email={member.email} role={member.role} />
				{/each}
			</div>
			{#if workshop.role === 'approver'}
				<Stack gap="xs">
					<Text tone="muted" size="xs" mono>Waiting to join ({workshop.pending.length})</Text>
					{#each workshop.pending as invite (invite.email)}
						<Row justify="between" wrap>
							<Stack gap="xs">
								<Text size="m">{invite.email}</Text>
								<Text tone="muted" size="xs" mono>Invited {invite.invited}</Text>
							</Stack>
							<Pill tone="quiet">{invite.role === 'approver' ? 'Approver' : 'Reviewer'}</Pill>
						</Row>
					{/each}
				</Stack>
				<form method="POST" action="/?sheet=members&/invite" use:enhance={keepFieldsOnFailure}>
					<Stack gap="m">
						<Text tone="muted" size="xs" mono>Invite someone</Text>
						<Field
							name="email"
							label="Email"
							type="email"
							autocomplete="off"
							required
							value={result.values?.['email'] ?? ''}
							error={result.errors?.['email']}
						/>
						<Select
							name="role"
							label="Role"
							options={roles}
							value={result.values?.['role'] ?? 'reviewer'}
							error={result.errors?.['role']}
						/>
						{#if outcome}
							<Notice tone={outcome.tone}>{outcome.text}</Notice>
						{/if}
						<Button type="submit" variant="primary" block>Send invite</Button>
					</Stack>
				</form>
			{/if}
		{:else if workshop?.state === 'many'}
			<Notice tone="need">You belong to more than one workshop, which isn't supported yet.</Notice>
		{:else}
			<Notice tone="info">You're not in a workshop yet.</Notice>
		{/if}
	</Stack>
</Sheet>
