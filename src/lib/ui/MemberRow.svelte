<script lang="ts">
	import Avatar from './Avatar.svelte';
	import { initialsOf } from './initials.ts';
	import Pill from './Pill.svelte';

	type Props = {
		name: string;
		email: string;
		role: 'reviewer' | 'approver';
	};

	let { name, email, role }: Props = $props();
</script>

<div class="row">
	<Avatar initials={initialsOf(name, email)} label={name} size="l" />
	<div class="who">
		<b>{name}</b>
		{email}
	</div>
	<Pill tone={role === 'approver' ? 'wait' : 'quiet'}>
		{role === 'approver' ? 'Approver' : 'Reviewer'}
	</Pill>
</div>

<style>
	.row {
		display: flex;
		gap: 10px;
		align-items: center;
		padding: 10px 0;
		border-bottom: 1px solid var(--line);
	}
	.who {
		flex: 1;
		min-width: 0;
		font-size: 13px;
		overflow-wrap: anywhere;
	}
	b {
		display: block;
		font-weight: 500;
		font-size: 14px;
	}
</style>
