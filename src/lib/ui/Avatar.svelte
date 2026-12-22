<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	type Props = {
		initials: string;
		label: string;
		href?: ResolvedPathname;
		size?: 'm' | 'l';
	};

	let { initials, label, href, size = 'm' }: Props = $props();
</script>

{#if href !== undefined}
	<a {href} aria-label={label} class={size}>{initials}</a>
{:else}
	<span class={size} aria-hidden="true">{initials}</span>
{/if}

<style>
	a,
	span {
		width: 32px;
		height: 32px;
		border-radius: 50%;
		background: var(--ink);
		color: var(--paper);
		display: grid;
		place-items: center;
		font: 600 12px var(--f-text);
		text-decoration: none;
		flex: none;
	}
	.l {
		width: 36px;
		height: 36px;
	}
</style>
