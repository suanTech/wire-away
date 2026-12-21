<script lang="ts">
	import EmptyState from '#lib/ui/EmptyState.svelte';
	import Heading from '#lib/ui/Heading.svelte';
	import Page from '#lib/ui/Page.svelte';
	import Stack from '#lib/ui/Stack.svelte';
</script>

<svelte:head>
	<title>Jobs · Wire Away</title>
</svelte:head>

<Page>
	<Stack gap="l">
		<Heading size="l">Jobs</Heading>
		<EmptyState title="No jobs yet">Jobs will show up here once they exist.</EmptyState>
	</Stack>
</Page>
