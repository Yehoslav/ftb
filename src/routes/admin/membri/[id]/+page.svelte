<script lang="ts">
	import type { PageProps } from './$types';
	import MemberForm from '$lib/components/admin/MemberForm.svelte';

	let { data }: PageProps = $props();

	const member = $derived({
		id: data.row.id,
		abreviere: data.row.abreviere,
		nume: data.row.nume,
		numeJuridic: data.row.numeJuridic,
		oras: data.row.oras,
		judet: data.row.judet,
		adresa: data.row.adresa,
		dataInfiintarii: data.row.dataInfiintarii,
		presedinte: data.row.presedinte,
		telefon: data.row.telefon,
		email: data.row.email,
		logo: data.row.logo,
		socialLinks: data.row.socialLinks,
		categorii: data.row.categorii,
		ordine: data.row.ordine
	});
</script>

<svelte:head>
	<title>Editează: {data.row.abreviere} — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-6xl">
	<nav aria-label="Cale" class="mb-4 text-sm">
		<a href="/admin/membri" class="text-text-muted no-underline hover:text-oxford">Organizații membre</a>
		<span class="mx-2 text-text-muted" aria-hidden="true">/</span>
		<span class="font-medium text-text">{data.row.abreviere}</span>
	</nav>

	<h1 class="mb-6 text-2xl font-bold text-oxford">Editează organizația</h1>

	{#key member.id}
		<MemberForm {member} />
	{/key}
</div>