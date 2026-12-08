<script lang="ts">
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import ImagePicker from './ImagePicker.svelte';
	import LabelValueListEditor from './LabelValueListEditor.svelte';

	const CATEGORII = [
		{ value: 'fondator', label: 'Fondator' },
		{ value: 'activ', label: 'Activ' },
		{ value: 'candidat', label: 'Candidat' },
		{ value: 'potential', label: 'Potencial' }
	] as const;

	interface MemberData {
		id?: number;
		abreviere: string;
		nume: string;
		numeJuridic?: string;
		oras?: string;
		judet?: string;
		adresa?: string | null;
		dataInfiintarii?: string | null;
		presedinte?: string | null;
		telefon?: string | null;
		email?: string | null;
		logo?: string | null;
		socialLinks?: Record<string, string>;
		categorii?: Array<'fondator' | 'activ' | 'candidat' | 'potential'>;
		ordine: number;
	}

	interface Props {
		member?: MemberData;
	}

	let { member }: Props = $props();

	const isNew = $derived(!member?.id);

	let abreviere = $state(member?.abreviere ?? '');
	let nume = $state(member?.nume ?? '');
	let numeJuridic = $state(member?.numeJuridic ?? '');
	let oras = $state(member?.oras ?? '');
	let judet = $state(member?.judet ?? '');
	let adresa = $state(member?.adresa ?? '');
	let dataInfiintarii = $state(member?.dataInfiintarii ?? '');
	let presedinte = $state(member?.presedinte ?? '');
	let telefon = $state(member?.telefon ?? '');
	let email = $state(member?.email ?? '');
	let logo = $state(member?.logo ?? '');
	let socialLinks = $state<Array<{ label: string; value: string }>>(
		Object.entries(member?.socialLinks ?? {}).map(([label, value]) => ({ label, value }))
	);
	let categorii = $state<Array<'fondator' | 'activ' | 'candidat' | 'potential'>>(
		member?.categorii ?? []
	);
	let ordine = $state<number>(member?.ordine ?? 0);

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);

	async function loadMaxOrdine() {
		const resp = await fetch('/api/admin/content/members?limit=100');
		if (!resp.ok) return;
		const data = (await resp.json()) as { items: Array<{ ordine: number }> };
		const max = data.items.reduce((m, i) => Math.max(m, i.ordine), -1);
		ordine = max + 1;
	}

	onMount(() => {
		if (isNew) void loadMaxOrdine();
	});

	function toggleCategorie(value: (typeof CATEGORII)[number]['value']) {
		categorii = categorii.includes(value)
			? categorii.filter((c) => c !== value)
			: [...categorii, value];
	}

	const inputClass =
		'w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford';

	const clean = (v: string) => v.trim() || null;

	async function save() {
		error = '';
		saved = false;
		if (!abreviere.trim()) {
			error = 'Abrevierea este obligatorie.';
			return;
		}
		if (!nume.trim()) {
			error = 'Numele este obligatoriu.';
			return;
		}
		const socialRecord = Object.fromEntries(
			socialLinks.filter((s) => s.label.trim() && s.value.trim()).map((s) => [s.label.trim(), s.value.trim()])
		);
		saving = true;
		try {
			const body = {
				abreviere: abreviere.trim(),
				nume: nume.trim(),
				numeJuridic: numeJuridic.trim(),
				oras: oras.trim(),
				judet: judet.trim(),
				adresa: clean(adresa),
				dataInfiintarii: clean(dataInfiintarii),
				presedinte: clean(presedinte),
				telefon: clean(telefon),
				email: clean(email),
				logo: logo || null,
				socialLinks: socialRecord,
				categorii,
				ordine
			};
			const resp = isNew
				? await fetch('/api/admin/content/members', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/members/${member!.id}`, {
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
				await goto(`/admin/membri/${row.id}`, { replaceState: true });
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
	aria-label={isNew ? 'Formular organizație nouă' : 'Formular editare organizație'}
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
				<h2 class="text-sm font-semibold text-text">Identificare</h2>
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="member-abreviere" class="mb-1.5 block text-sm font-medium text-text">
							Abreviere
						</label>
						<input
							id="member-abreviere"
							type="text"
							bind:value={abreviere}
							required
							maxlength="20"
							class={inputClass}
							placeholder="e.g. FTB"
						/>
					</div>
					<div>
						<label for="member-nume" class="mb-1.5 block text-sm font-medium text-text">Nume</label>
						<input
							id="member-nume"
							type="text"
							bind:value={nume}
							required
							class={inputClass}
							placeholder="Federația Tinerilor Basarabeni"
						/>
					</div>
				</div>
				<div>
					<label for="member-nume-juridic" class="mb-1.5 block text-sm font-medium text-text">
						Denumire juridică (opțional)
					</label>
					<input
						id="member-nume-juridic"
						type="text"
						bind:value={numeJuridic}
						class={inputClass}
					/>
				</div>
			</div>

			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<h2 class="text-sm font-semibold text-text">Localizare</h2>
				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="member-oras" class="mb-1.5 block text-sm font-medium text-text">Oraș</label>
						<input id="member-oras" type="text" bind:value={oras} class={inputClass} placeholder="Chișinău" />
					</div>
					<div>
						<label for="member-judet" class="mb-1.5 block text-sm font-medium text-text">Județ</label>
						<input id="member-judet" type="text" bind:value={judet} class={inputClass} placeholder="Iași" />
					</div>
				</div>
				<div>
					<label for="member-adresa" class="mb-1.5 block text-sm font-medium text-text">Adresă</label>
					<input id="member-adresa" type="text" bind:value={adresa} class={inputClass} />
				</div>
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<LabelValueListEditor
					label="Linkuri sociale"
					items={socialLinks}
					labelPlaceholder="Platformă (e.g. website, facebook)"
					valuePlaceholder="https://…"
					valueType="url"
				/>
			</div>
		</div>

		<div class="space-y-5">
			<div class="space-y-3 rounded-xl border border-bg-alt bg-white p-4">
				<span class="mb-1.5 block text-sm font-medium text-text">Categorii</span>
				<div class="space-y-2">
					{#each CATEGORII as cat}
						<label class="flex items-center gap-2 text-sm text-text">
							<input
								type="checkbox"
								checked={categorii.includes(cat.value)}
								class="h-4 w-4 rounded border-bg-alt accent-oxford"
								onchange={() => toggleCategorie(cat.value)}
							/>
							{cat.label}
						</label>
					{/each}
				</div>
			</div>

			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<h2 class="text-sm font-semibold text-text">Conducere & contact</h2>
				<div>
					<label for="member-presedinte" class="mb-1.5 block text-sm font-medium text-text">Președinte</label>
					<input id="member-presedinte" type="text" bind:value={presedinte} class={inputClass} />
				</div>
				<div>
					<label for="member-data" class="mb-1.5 block text-sm font-medium text-text">Anul înființării</label>
					<input id="member-data" type="text" bind:value={dataInfiintarii} class={inputClass} placeholder="2009" />
				</div>
				<div>
					<label for="member-telefon" class="mb-1.5 block text-sm font-medium text-text">Telefon</label>
					<input id="member-telefon" type="tel" bind:value={telefon} class={inputClass} />
				</div>
				<div>
					<label for="member-email" class="mb-1.5 block text-sm font-medium text-text">Email</label>
					<input id="member-email" type="email" bind:value={email} class={inputClass} />
				</div>
				<div>
					<label for="member-ordine" class="mb-1.5 block text-sm font-medium text-text">Ordine de afișare</label>
					<input id="member-ordine" type="number" min="0" step="1" bind:value={ordine} class={inputClass} />
				</div>
			</div>

			<div class="rounded-xl border border-bg-alt bg-white p-4">
				<ImagePicker bind:url={logo} label="Logo" uploadContext="logo" emptyLabel="Alege logo…" />
			</div>

			<div class="flex flex-col gap-2">
				<a
					href="/admin/membri"
					class="rounded-lg border border-cerry/40 bg-white px-4 py-2 text-center text-sm font-medium text-cerry no-underline transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
				>
					Anulează
				</a>
				<button
					type="submit"
					disabled={saving}
					class="w-full rounded-lg bg-oxford px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{saving ? 'Se salvează…' : isNew ? 'Adaugă organizația' : 'Salvează modificările'}
				</button>
			</div>
		</div>
	</div>
</form>