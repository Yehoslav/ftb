<script lang="ts">
	import type { PageProps } from './$types';
	import ProjectForm from '$lib/components/admin/ProjectForm.svelte';
	import ProjectContentManager from '$lib/components/admin/ProjectContentManager.svelte';

	let { data }: PageProps = $props();

	const project = $derived({
		id: data.row.id,
		slug: data.row.slug,
		type: data.row.type,
		titlu: data.row.titlu,
		categorie: data.row.categorie,
		descriere: data.row.descriere,
		imagine: data.row.imagine,
		culoare: data.row.culoare,
		domenii: data.row.domenii,
		website: data.row.website,
		proiectSlug: data.row.proiectSlug,
		proiectParinteSlug: data.row.proiectParinteSlug,
		an: data.row.an,
		perioada: data.row.perioada,
		finantator: data.row.finantator,
		activitati: data.row.activitati,
		beneficiari: data.row.beneficiari,
		voluntari: data.row.voluntari,
		parteneri: data.row.parteneri,
		galerie: data.row.galerie,
		statistici: data.row.statistici,
		materiale: data.row.materiale,
		stare: data.row.stare,
		registrationUrl: data.row.registrationUrl,
		status: data.row.status
	});
</script>

<svelte:head>
	<title>Editează: {data.row.titlu} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/proiecte" class="text-text-muted no-underline hover:text-oxford">Proiecte</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">{data.row.titlu}</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Editează proiectul</h1>

	{#key project.id}
		<ProjectForm {project} />
	{/key}

	{#key project.id}
		<ProjectContentManager projectSlug={project.slug} projectTitlu={project.titlu} />
	{/key}
</div>