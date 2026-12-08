<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import FunctiiEditor from './FunctiiEditor.svelte';
	import ImagePicker from './ImagePicker.svelte';
	import LabelValueListEditor from './LabelValueListEditor.svelte';

	interface TeamData {
		id?: number;
		nume: string;
		functii: Array<{ functie: string; categorie: 'birou' | 'extinsa' }>;
		descriere?: string | null;
		oras?: string | null;
		email?: string | null;
		foto?: string | null;
		socials?: Array<{ label: string; url: string }>;
		ordine: number;
	}

	interface Props {
		member?: TeamData;
	}

	let { member }: Props = $props();

	const isNew = $derived(!member?.id);

	let nume = $state(member?.nume ?? '');
	let functii = $state<Array<{ functie: string; categorie: 'birou' | 'extinsa' }>>(
		member?.functii ?? []
	);
	let foto = $state(member?.foto ?? '');
	let descriere = $state(member?.descriere ?? '');
	let oras = $state(member?.oras ?? '');
	let email = $state(member?.email ?? '');
	let socials = $state<Array<{ label: string; value: string }>>(
		(member?.socials ?? []).map((s) => ({ label: s.label, value: s.url }))
	);
	let ordine = $state<number>(member?.ordine ?? 0);

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);

	async function loadMaxOrdine() {
		const resp = await fetch('/api/admin/content/team?limit=100');
		if (!resp.ok) return;
		const data = (await resp.json()) as { items: Array<{ ordine: number }> };
		if (data.items.length > 0) {
			ordine = Math.max(...data.items.map((i) => i.ordine)) + 1;
		} else {
			ordine = 0;
		}
	}

	onMount(() => {
		if (isNew) void loadMaxOrdine();
	});

	const inputClass =
		'w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford';

	const clean = (v: string) => v.trim() || null;

	async function save() {
		error = '';
		saved = false;
		if (!nume.trim()) {
			error = 'Numele este obligatoriu.';
			return;
		}
		if (!functii.some((f) => f.functie.trim())) {
			error = 'Adaugă cel puțin o funcție.';
			return;
		}
		saving = true;
		try {
			const body = {
				nume: nume.trim(),
				functii: functii
					.filter((f) => f.functie.trim())
					.map((f) => ({ functie: f.functie.trim(), categorie: f.categorie })),
				foto: foto || null,
				descriere: clean(descriere),
				oras: clean(oras),
				email: clean(email),
				socials: socials
				.filter((s) => s.label.trim() && s.value.trim())
				.map((s) => ({ label: s.label.trim(), url: s.value.trim() })),
				ordine
			};
			const resp = isNew
				? await fetch('/api/admin/content/team', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/team/${member!.id}`, {
						method: 'PUT',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					});

			if (!resp.ok) {
				const data = (await resp.json().catch(() => ({}))) as { error?: string; issues?: unknown };
				error = data.error ?? (data.issues ? 'Date invalide.' : `Salvarea a eșuat (${resp.status}).`);
				return;
			}

			const row = (await resp.json()) as { id: number };
			if (isNew) {
				await goto(`/admin/echipa/${row.id}`, { replaceState: true });
			} else {
				saved = true;
				setTimeout(() => (saved = false), 2500);
			}
		} catch (err) {
			error = err instanceof Error ? err.message : 'Eroare la salvare.';
		} finally {
			saving = false;
		}
	}
</script>

<form
	onsubmit={(e) => {
		e.preventDefault();
		save();
	}}
	class="space-y-6"
	aria-label={isNew ? 'Formular membru nou' : 'Formular editare membru'}
>
	{#if error}
		<p class="rounded-lg bg-cerry/10 px-4 py-3 text-sm text-cerry" role="alert">{error}</p>
	{/if}
	{#if saved}
		<p class="rounded-lg bg-blue/10 px-4 py-3 text-sm text-blue" role="status">Salvat ✓</p>
	{/if}

	<div class="grid gap-6 lg:grid-cols-3">
		<div class="space-y-5 lg:col-span-2">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div>
					<label for="team-nume" class="mb-1.5 block text-sm font-medium text-text">Nume</label>
					<input
						id="team-nume"
						type="text"
						bind:value={nume}
						required
						class={inputClass}
						placeholder="Prenume Nume"
					/>
				</div>

				<div>
					<span class="mb-1.5 block text-sm font-medium text-text">Descriere (opțional)</span>
					<textarea
						bind:value={descriere}
						rows="3"
						class={inputClass}
						placeholder="Scurtă descriere a activității în federație"
					></textarea>
				</div>
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<FunctiiEditor bind:functii />
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<LabelValueListEditor
					label="Linkuri sociale"
					items={socials}
					labelPlaceholder="Etichetă (e.g. Facebook, LinkedIn)"
					valuePlaceholder="https://…"
					valueType="url"
				/>
			</div>
		</div>

		<div class="space-y-5">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div>
					<label for="team-oras" class="mb-1.5 block text-sm font-medium text-text">Oraș (opțional)</label>
					<input id="team-oras" type="text" bind:value={oras} class={inputClass} placeholder="Iași" />
				</div>

				<div>
					<label for="team-email" class="mb-1.5 block text-sm font-medium text-text">Email (opțional)</label>
					<input id="team-email" type="email" bind:value={email} class={inputClass} placeholder="nume@ftbromania.ro" />
				</div>

				<div>
					<label for="team-ordine" class="mb-1.5 block text-sm font-medium text-text">Ordine de afișare</label>
					<input
						id="team-ordine"
						type="number"
						min="0"
						step="1"
						bind:value={ordine}
						class={inputClass}
					/>
				</div>
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<ImagePicker bind:url={foto} label="Fotografie" uploadContext="profil" />
			</div>

			<div class="flex flex-col gap-2">
				<a
					href="/admin/echipa"
					class="rounded-lg border border-cerry/40 bg-white px-4 py-2 text-center text-sm font-medium text-cerry no-underline transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
				>
					Anulează
				</a>
				<button
					type="submit"
					disabled={saving}
					class="w-full rounded-lg bg-oxford px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{saving ? 'Se salvează…' : isNew ? 'Adaugă membru' : 'Salvează modificările'}
				</button>
			</div>
		</div>
	</div>
</form>