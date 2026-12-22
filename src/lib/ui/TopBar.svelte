<script lang="ts">
	import { resolve } from '$app/paths';
	import type { Snippet } from 'svelte';
	import Logo from './Logo.svelte';

	let { children }: { children: Snippet } = $props();
</script>

<header>
	<div class="row">
		<a href={resolve('/')} class="home" aria-label="Wire Away home">
			<span class="full"><Logo size="s" /></span>
			<span class="mark"><Logo variant="mark" size="s" /></span>
		</a>
		<div class="end">{@render children()}</div>
	</div>
</header>

<style>
	header {
		position: sticky;
		top: 0;
		z-index: 20;
		background: color-mix(in srgb, var(--paper) 86%, transparent);
		backdrop-filter: blur(10px);
		-webkit-backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--line);
	}
	.row {
		height: var(--top);
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 14px 0 4px;
		max-width: 1280px;
		margin: 0 auto;
	}
	.home {
		display: flex;
		align-items: center;
		padding: 0 10px;
		height: 44px;
		color: var(--ink);
	}
	.full {
		display: none;
	}
	.end {
		margin-left: auto;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	@media (min-width: 640px) {
		.full {
			display: block;
		}
		.mark {
			display: none;
		}
	}
</style>
