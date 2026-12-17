<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>Sign in to Wire Away</h1>

{#if data.problem === 'no-access'}
	<p>That Google account has no access. Ask your workshop admin for an invite.</p>
{:else if data.problem === 'retry'}
	<p>Sign-in did not finish. Please try again.</p>
{/if}

<form method="POST">
	<button type="submit">Sign in with Google</button>
</form>
