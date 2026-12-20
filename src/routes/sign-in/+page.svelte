<script lang="ts">
	import Button from '#lib/ui/Button.svelte';
	import Heading from '#lib/ui/Heading.svelte';
	import Logo from '#lib/ui/Logo.svelte';
	import Notice from '#lib/ui/Notice.svelte';
	import SignInCard from '#lib/ui/SignInCard.svelte';
	import Stack from '#lib/ui/Stack.svelte';
	import Text from '#lib/ui/Text.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign in · Wire Away</title>
</svelte:head>

<SignInCard>
	<Stack gap="l">
		<Logo />
		<Stack gap="s">
			<Heading size="xl">Sign in to your workshop</Heading>
			<Text tone="muted">Use the Google account your invite was sent to.</Text>
		</Stack>
		<form method="POST">
			<Button variant="google" type="submit">
				<svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
					<path
						fill="#4285F4"
						d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62z"
					/>
					<path
						fill="#34A853"
						d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z"
					/>
					<path
						fill="#FBBC05"
						d="M3.97 10.72A5.4 5.4 0 0 1 3.68 9c0-.6.1-1.18.29-1.72V4.95H.96A9 9 0 0 0 0 9c0 1.45.35 2.83.96 4.05l3.01-2.33z"
					/>
					<path
						fill="#EA4335"
						d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z"
					/>
				</svg>
				Continue with Google
			</Button>
		</form>
		{#if data.problem === 'no-access'}
			<Notice tone="need" title="No access yet.">
				That Google account isn't invited to a workshop. Ask your admin to invite this address, or
				sign in with your work account.
			</Notice>
		{:else if data.problem === 'retry'}
			<Notice tone="need">Sign-in did not finish. Please try again.</Notice>
		{/if}
		<Text tone="muted" size="xs" mono ring>
			Invite-only. No passwords, and no company data is shown until your invite matches.
		</Text>
	</Stack>
</SignInCard>
