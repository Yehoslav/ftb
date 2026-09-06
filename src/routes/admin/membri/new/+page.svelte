<script lang="ts">
	import MemberForm from '$lib/components/admin/MemberForm.svelte';
</script>

<svelte:head>
	<title>Organizație nouă — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/membri" class="text-text-muted no-underline hover:text-oxford">Organizații membre</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">Organizație nouă</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Organizație nouă</h1>

	<MemberForm />
</div>