<script lang="ts">
	import TeamForm from '$lib/components/admin/TeamForm.svelte';
</script>

<svelte:head>
	<title>Membru nou — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/echipa" class="text-text-muted no-underline hover:text-oxford">Echipă</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">Membru nou</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Membru nou</h1>

	<TeamForm />
</div>