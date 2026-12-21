<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import Button from '#lib/ui/Button.svelte';
	import MenuItem from '#lib/ui/MenuItem.svelte';
	import MenuList from '#lib/ui/MenuList.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import Stack from '#lib/ui/Stack.svelte';
	import Text from '#lib/ui/Text.svelte';
	import type { WorkshopMembers } from './types.ts';

	type Props = {
		user: { name: string; email: string };
		workshop: WorkshopMembers | null;
		closeHref: ResolvedPathname;
	};

	let { user, workshop, closeHref }: Props = $props();

	function labelOf(value: WorkshopMembers | null) {
		if (value?.state !== 'ready') {
			return null;
		}
		return value.role === 'approver' ? 'Approver' : 'Reviewer';
	}

	const roleLabel = $derived(labelOf(workshop));
</script>

<Sheet
	kicker={workshop?.state === 'ready' ? workshop.workshopName : 'Your workshop'}
	title={user.name}
	{closeHref}
>
	{#snippet footer()}
		<form method="POST" action="/?/signOut">
			<Button type="submit" variant="ghost" block>Sign out</Button>
		</form>
	{/snippet}
	<Stack gap="s">
		<Text tone="muted" size="m">{user.email}{roleLabel ? ` · ${roleLabel}` : ''}</Text>
		<MenuList>
			<MenuItem
				href={resolve('/?sheet=members')}
				count={workshop?.state === 'ready' ? workshop.members.length : undefined}
			>
				Members in this workshop
			</MenuItem>
		</MenuList>
	</Stack>
</Sheet>
