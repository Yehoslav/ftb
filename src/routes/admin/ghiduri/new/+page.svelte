<script lang="ts">
	import GuideForm from '$lib/components/admin/GuideForm.svelte';
</script>

<svelte:head>
	<title>Ghid nou — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/ghiduri" class="text-text-muted no-underline hover:text-oxford">Ghiduri</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">Ghid nou</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Ghid nou</h1>

	<GuideForm />
</div>