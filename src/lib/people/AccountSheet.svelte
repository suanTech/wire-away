<script lang="ts">
	import { resolve } from '$app/paths';
	import type { ResolvedPathname } from '$app/types';
	import Button from '#lib/ui/Button.svelte';
	import MenuItem from '#lib/ui/MenuItem.svelte';
	import MenuList from '#lib/ui/MenuList.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';
	import Stack from '#lib/ui/Stack.svelte';
	import Text from '#lib/ui/Text.svelte';
	import type { People } from './types.ts';

	type Props = {
		user: { name: string; email: string };
		people: People | null;
		closeHref: ResolvedPathname;
	};

	let { user, people, closeHref }: Props = $props();

	function labelOf(value: People | null) {
		if (value?.state !== 'ready') {
			return null;
		}
		return value.role === 'approver' ? 'Approver' : 'Reviewer';
	}

	const roleLabel = $derived(labelOf(people));
</script>

<Sheet
	kicker={people?.state === 'ready' ? people.workshopName : 'Your workshop'}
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
				href={resolve('/?sheet=people')}
				count={people?.state === 'ready' ? people.members.length : undefined}
			>
				People in this workshop
			</MenuItem>
		</MenuList>
	</Stack>
</Sheet>
