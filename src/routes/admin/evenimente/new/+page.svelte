<script lang="ts">
	import EventForm from '$lib/components/admin/EventForm.svelte';
</script>

<svelte:head>
	<title>Eveniment nou — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/evenimente" class="text-text-muted no-underline hover:text-oxford">Evenimente</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">Eveniment nou</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Eveniment nou</h1>

	<EventForm />
</div>