<script lang="ts">
	import type { PageProps } from './$types';
	import TeamForm from '$lib/components/admin/TeamForm.svelte';

	let { data }: PageProps = $props();

	const member = $derived({
		id: data.row.id,
		nume: data.row.nume,
		functii: data.row.functii,
		foto: data.row.foto,
		descriere: data.row.descriere,
		oras: data.row.oras,
		email: data.row.email,
		socials: data.row.socials,
		ordine: data.row.ordine
	});
</script>

<svelte:head>
	<title>Editează: {data.row.nume} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/echipa" class="text-text-muted no-underline hover:text-oxford">Echipă</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">{data.row.nume}</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Editează membrul</h1>

	{#key member.id}
		<TeamForm {member} />
	{/key}
</div>