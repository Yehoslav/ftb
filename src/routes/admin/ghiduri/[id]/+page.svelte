<script lang="ts">
	import type { PageProps } from './$types';
	import GuideForm from '$lib/components/admin/GuideForm.svelte';

	let { data }: PageProps = $props();

	const page = $derived({
		id: data.row.id,
		slug: data.row.slug,
		title: data.row.title,
		content: data.row.content,
		description: data.row.description,
		image: data.row.image,
		categorie: data.row.categorie,
		volatility: data.row.volatility,
		menuOrder: data.row.menuOrder,
		status: data.row.status
	});
</script>

<svelte:head>
	<title>Editează: {data.row.title} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/ghiduri" class="text-text-muted no-underline hover:text-oxford">Ghiduri</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">{data.row.title}</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Editează ghidul</h1>

	{#key page.id}
		<GuideForm {page} />
	{/key}
</div>