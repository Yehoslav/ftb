<script lang="ts">
	import type { PageProps } from './$types';
	import EventForm from '$lib/components/admin/EventForm.svelte';

	let { data }: PageProps = $props();

	const event = $derived({
		id: data.row.id,
		slug: data.row.slug,
		title: data.row.title,
		date: data.row.date,
		dateEnd: data.row.dateEnd,
		location: data.row.location,
		description: data.row.description,
		content: data.row.content,
		image: data.row.image,
		duration: data.row.duration,
		financedByLabel: data.row.financedByLabel,
		financedByUrl: data.row.financedByUrl,
		activities: data.row.activities,
		stats: data.row.stats,
		gallery: data.row.gallery,
		email: data.row.email,
		phone: data.row.phone,
		registrationUrl: data.row.registrationUrl,
		status: data.row.status
	});
</script>

<svelte:head>
	<title>Editează: {data.row.title} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/evenimente" class="text-text-muted no-underline hover:text-oxford">Evenimente</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">{data.row.title}</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Editează evenimentul</h1>

	{#key event.id}
		<EventForm {event} />
	{/key}
</div>