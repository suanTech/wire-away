<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		tone?: 'default' | 'muted' | 'need';
		size?: 'xs' | 's' | 'm' | 'l';
		mono?: boolean;
		ring?: boolean;
		children: Snippet;
	};

	let { tone = 'default', size = 'l', mono = false, ring = false, children }: Props = $props();
</script>

<p class={[tone, size, { mono, withRing: ring }]}>
	{#if ring}<span class="ring"></span>{/if}
	<span>{@render children()}</span>
</p>

<style>
	p {
		margin: 0;
	}
	.default {
		color: var(--ink);
	}
	.muted {
		color: var(--pencil);
	}
	.need {
		color: var(--need);
	}
	.xs {
		font-size: 12px;
		line-height: 1.6;
	}
	.s {
		font-size: 13px;
	}
	.m {
		font-size: 14px;
	}
	.l {
		font-size: 15px;
	}
	.mono {
		font-family: var(--f-mono);
	}
	.withRing {
		display: flex;
		gap: 8px;
	}
	.ring {
		display: inline-block;
		width: 9px;
		height: 9px;
		border-radius: 50%;
		border: 2px solid var(--amber);
		flex: none;
		margin-top: 4px;
	}
</style>
