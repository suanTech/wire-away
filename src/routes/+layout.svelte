<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import favicon from '#lib/assets/favicon.svg';
	import AccountSheet from '#lib/members/AccountSheet.svelte';
	import MembersSheet from '#lib/members/MembersSheet.svelte';
	import Avatar from '#lib/ui/Avatar.svelte';
	import { initialsOf } from '#lib/ui/initials.ts';
	import Theme from '#lib/ui/Theme.svelte';
	import TopBar from '#lib/ui/TopBar.svelte';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();

	const sheet = $derived(page.url.searchParams.get('sheet'));
	const closeHref = resolve('/');
</script>

<Theme />

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if data.user}
	<TopBar>
		<Avatar
			initials={initialsOf(data.user.name, data.user.email)}
			label="Account"
			href={resolve('/?sheet=account')}
		/>
	</TopBar>
{/if}

{@render children()}

{#if data.user && sheet === 'account'}
	<AccountSheet user={data.user} workshop={data.workshop} {closeHref} />
{:else if data.user && sheet === 'members'}
	<MembersSheet workshop={data.workshop} form={page.form} {closeHref} />
{/if}
