<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import type { LayoutProps } from './$types';

	let { children, data }: LayoutProps = $props();
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

{#if data.user}
	<form method="POST" action="/?/signOut">
		<span>{data.user.email}</span>
		<button type="submit">Sign out</button>
	</form>
{/if}

{@render children()}
