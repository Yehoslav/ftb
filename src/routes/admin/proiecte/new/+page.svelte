<script lang="ts">
	import ProjectForm from '$lib/components/admin/ProjectForm.svelte';
</script>

<svelte:head>
	<title>Proiect nou — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/proiecte" class="text-text-muted no-underline hover:text-oxford">Proiecte</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">Proiect nou</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Proiect nou</h1>

	<ProjectForm />
</div>