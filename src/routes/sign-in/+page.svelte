<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<h1>Sign in to Wire Away</h1>

{#if data.failed}
	<p>That Google account has no access. Ask your workshop admin for an invite.</p>
{/if}

<form method="POST">
	<button type="submit">Sign in with Google</button>
</form>
