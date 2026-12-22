<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import type { Snippet } from 'svelte';

	type Props = {
		href: ResolvedPathname;
		count?: number | undefined;
		children: Snippet;
	};

	let { href, count, children }: Props = $props();
</script>

<li>
	<a {href}>
		{@render children()}
		<span class="count">{count}</span>
		<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
	</a>
</li>

<style>
	li {
		border-bottom: 1px solid var(--line);
	}
	a {
		width: 100%;
		min-height: 52px;
		display: flex;
		align-items: center;
		gap: 12px;
		font-size: 15px;
		padding: 0 2px;
		text-decoration: none;
	}
	.count {
		margin-left: auto;
		color: var(--pencil);
		font-size: 14px;
	}
	svg {
		width: 18px;
		height: 18px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.8;
		stroke-linecap: round;
		stroke-linejoin: round;
		flex: none;
	}
</style>
