<script lang="ts">
	import { goto } from '$app/navigation';
	import EditorJsEditor from './EditorJsEditor.svelte';
	import ImagePicker from './ImagePicker.svelte';
	import MediaLibrary from './MediaLibrary.svelte';
	import LabelValueListEditor from './LabelValueListEditor.svelte';
	import ProjectPicker from './ProjectPicker.svelte';
	import StringListEditor from './StringListEditor.svelte';
	import { slugify } from '$lib/utils/slugify';

	interface EventData {
		id?: number;
		slug: string;
		title: string;
		date: string;
		dateEnd: string | null;
		location: string;
		description: string;
		content: string | null;
		image: string | null;
		duration: string | null;
		financedByLabel: string | null;
		financedByUrl: string | null;
		activities: string[];
		stats: Array<{ label: string; value: string }>;
		gallery: string[];
		email: string;
		phone: string;
		registrationUrl: string | null;
		status: 'draft' | 'published';
	}

	interface Props {
		event?: EventData;
	}

	let { event }: Props = $props();

	const isNew = $derived(!event?.id);

	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let title = $state(event?.title ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let slug = $state(event?.slug ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let slugTouched = $state(!!event?.slug);
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let date = $state(event?.date ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let dateEnd = $state(event?.dateEnd ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let location = $state(event?.location ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let description = $state(event?.description ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let content = $state(event?.content ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let image = $state(event?.image ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let duration = $state(event?.duration ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let financedByLabel = $state(event?.financedByLabel ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let financedByUrl = $state(event?.financedByUrl ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let activities = $state<string[]>(event?.activities ?? []);
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let stats = $state<Array<{ label: string; value: string }>>(event?.stats ?? []);
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let gallery = $state<string[]>(event?.gallery ?? []);
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let email = $state(event?.email ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let phone = $state(event?.phone ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let registrationUrl = $state(event?.registrationUrl ?? '');
	// svelte-ignore state_referenced_locally — one-time init din datele evenimentului
	let status = $state<'draft' | 'published'>(event?.status ?? 'published');

	let selectedProjects = $state<string[]>([]);

	let saving = $state(false);
	let error = $state('');
	let saved = $state(false);

	async function uploadImage(file: File): Promise<string> {
		const form = new FormData();
		form.append('file', file);
		const resp = await fetch('/api/admin/media', { method: 'POST', body: form });
		if (!resp.ok) {
			const data = (await resp.json().catch(() => ({}))) as { error?: string };
			throw new Error(data.error ?? 'Upload eșuat');
		}
		const row = (await resp.json()) as { url: string };
		return row.url;
	}

	let mediaModalOpen = $state(false);
	let pendingInsert: ((url: string, alt?: string) => void) | undefined;

	function pickFromLibrary(insert: (url: string, alt?: string) => void) {
		pendingInsert = insert;
		mediaModalOpen = true;
	}

	function onPickFromLibrary(item: { url: string; alt: string }) {
		pendingInsert?.(item.url, item.alt);
		pendingInsert = undefined;
		mediaModalOpen = false;
	}

	$effect(() => {
		if (!mediaModalOpen) return;
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') mediaModalOpen = false;
		};
		document.addEventListener('keydown', onKey);
		return () => document.removeEventListener('keydown', onKey);
	});

	const slugPreview = $derived(slugTouched ? slug : slugify(title));

	const inputClass =
		'w-full rounded-lg border border-bg-alt px-3.5 py-2.5 text-sm focus:border-oxford focus:outline-2 focus:outline-oxford';

	const clean = (v: string) => v.trim() || null;

	async function save() {
		error = '';
		saved = false;
		if (!title.trim()) {
			error = 'Titlul este obligatoriu.';
			return;
		}
		if (!date.trim()) {
			error = 'Data este obligatorie.';
			return;
		}
		saving = true;
		try {
			const body = {
				title: title.trim(),
				slug: slugPreview,
				date: date.trim(),
				dateEnd: clean(dateEnd),
				location: location.trim(),
				description,
				content: content || null,
				image: image || null,
				duration: clean(duration),
				financedByLabel: clean(financedByLabel),
				financedByUrl: clean(financedByUrl),
				activities: activities.map((a) => a.trim()).filter(Boolean),
				stats: stats
					.filter((s) => s.label.trim() && s.value.trim())
					.map((s) => ({ label: s.label.trim(), value: s.value.trim() })),
				gallery: gallery.map((g) => g.trim()).filter(Boolean),
				email: email.trim(),
				phone: phone.trim(),
				registrationUrl: clean(registrationUrl),
				status
			};
			const resp = isNew
				? await fetch('/api/admin/content/events', {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				: await fetch(`/api/admin/content/events/${event!.id}`, {
						method: 'PUT',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					});

			if (!resp.ok) {
				const data = (await resp.json().catch(() => ({}))) as { error?: string; issues?: unknown };
				error = data.error ?? (data.issues ? 'Date invalide.' : `Salvarea a eșuat (${resp.status}).`);
				return;
			}
			const row = (await resp.json()) as { id: number; slug: string };

			// sincronizează legăturile cu proiectele (folosește slug-ul final din răspuns)
			await fetch('/api/admin/content/links', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					contentType: 'event',
					contentSlug: row.slug,
					projectSlugs: selectedProjects
				})
			});

			if (isNew) {
				await goto(`/admin/evenimente/${row.id}`, { replaceState: true });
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
	aria-label={isNew ? 'Formular eveniment nou' : 'Formular editare eveniment'}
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
					<label for="ev-title" class="mb-1.5 block text-sm font-medium text-text">Titlu</label>
					<input
						id="ev-title"
						type="text"
						bind:value={title}
						required
						class={inputClass}
						placeholder="Titlul evenimentului"
					/>
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="ev-date" class="mb-1.5 block text-sm font-medium text-text">Data început</label>
						<input id="ev-date" type="date" bind:value={date} required class={inputClass} />
					</div>
					<div>
						<label for="ev-date-end" class="mb-1.5 block text-sm font-medium text-text">Data sfârșit (opțional)</label>
						<input id="ev-date-end" type="date" bind:value={dateEnd} class={inputClass} />
					</div>
				</div>

				<div class="grid gap-4 sm:grid-cols-2">
					<div>
						<label for="ev-location" class="mb-1.5 block text-sm font-medium text-text">Locație</label>
						<input id="ev-location" type="text" bind:value={location} class={inputClass} placeholder="Chișinău" />
					</div>
					<div>
						<label for="ev-duration" class="mb-1.5 block text-sm font-medium text-text">Durată (opțional)</label>
						<input id="ev-duration" type="text" bind:value={duration} class={inputClass} placeholder="2 zile" />
					</div>
				</div>

				<div>
					<label for="ev-description" class="mb-1.5 block text-sm font-medium text-text">Descriere scurtă</label>
					<textarea
						id="ev-description"
						bind:value={description}
						rows="3"
						class={inputClass}
						placeholder="Scurtă descriere, afișată în liste și carduri"
					></textarea>
				</div>
			</div>

			<div>
				<span class="mb-1.5 block text-sm font-medium text-text">Conținut (opțional)</span>
				<EditorJsEditor bind:html={content} uploadImage={uploadImage} pickImage={pickFromLibrary} />
			</div>

			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<StringListEditor
					bind:items={activities}
					label="Activități"
					placeholder="Descrierea activității"
					addLabel="+ Adaugă activitate"
				/>

				<LabelValueListEditor
					label="Statistici"
					items={stats}
					labelPlaceholder="Etichetă (e.g. Participanți)"
					valuePlaceholder="Valoare (e.g. peste 2.000)"
					addLabel="+ Adaugă statistică"
				/>

				<StringListEditor
					bind:items={gallery}
					label="Galerie (URL-uri imagini)"
					placeholder="https://…"
					valueType="url"
					addLabel="+ Adaugă imagine"
				/>
			</div>
		</div>

		<div class="space-y-5">
			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<div>
					<label for="ev-status" class="mb-1.5 block text-sm font-medium text-text">Stare publicare</label>
					<select id="ev-status" bind:value={status} class={inputClass}>
						<option value="draft">Schiță</option>
						<option value="published">Publicat</option>
					</select>
				</div>

				<div>
					<label for="ev-slug" class="mb-1.5 block text-sm font-medium text-text">Slug (URL)</label>
					<input
						id="ev-slug"
						type="text"
						bind:value={slug}
						oninput={() => (slugTouched = true)}
						class="w-full rounded-lg border border-bg-alt px-3 py-2 font-mono text-sm focus:border-oxford focus:outline-2 focus:outline-oxford"
						placeholder={slugPreview || 'se generează din titlu'}
					/>
				</div>

				<div>
					<label for="ev-email" class="mb-1.5 block text-sm font-medium text-text">Email contact</label>
					<input id="ev-email" type="email" bind:value={email} class={inputClass} placeholder="contact@ftbromania.ro" />
				</div>

				<div>
					<label for="ev-phone" class="mb-1.5 block text-sm font-medium text-text">Telefon contact</label>
					<input id="ev-phone" type="tel" bind:value={phone} class={inputClass} placeholder="0757 640 003" />
				</div>

				<div>
					<label for="ev-registration" class="mb-1.5 block text-sm font-medium text-text">
						URL înregistrare (opțional)
					</label>
					<input id="ev-registration" type="url" bind:value={registrationUrl} class={inputClass} placeholder="https://…" />
				</div>

				<div aria-hidden="true" class="border-t border-bg-alt"></div>

				<div class="rounded-xl border border-bg-alt bg-bg p-3">
					<ProjectPicker contentType="event" contentSlug={event?.slug ?? ''} bind:selected={selectedProjects} />
				</div>
			</div>

			<div class="space-y-4 rounded-xl border border-bg-alt bg-white p-4">
				<ImagePicker bind:url={image} label="Imagine" emptyLabel="Alege o imagine…" />

				<div class="border-t border-bg-alt"></div>

				<div>
					<label for="ev-fin-label" class="mb-1.5 block text-sm font-medium text-text">
						Finanțator — etichetă
					</label>
					<input id="ev-fin-label" type="text" bind:value={financedByLabel} class={inputClass} />
				</div>
				<div>
					<label for="ev-fin-url" class="mb-1.5 block text-sm font-medium text-text">Finanțator — URL</label>
					<input id="ev-fin-url" type="url" bind:value={financedByUrl} class={inputClass} placeholder="https://…" />
				</div>
			</div>

			<div class="flex flex-col gap-2">
				<a
					href="/admin/evenimente"
					class="rounded-lg border border-cerry/40 bg-white px-4 py-2 text-center text-sm font-medium text-cerry no-underline transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue"
				>
					Anulează
				</a>
				<button
					type="submit"
					disabled={saving}
					class="w-full rounded-lg bg-oxford px-5 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
				>
					{saving ? 'Se salvează…' : isNew ? 'Creează evenimentul' : 'Salvează modificările'}
				</button>
			</div>
		</div>
	</div>
</form>

{#if mediaModalOpen}
	<div
		class="fixed inset-0 z-50 grid place-items-center bg-black/40 p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Alege imagine din bibliotecă"
		tabindex="-1"
	>
		<div class="max-h-[85vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5">
			<div class="mb-4 flex items-center justify-between gap-4">
				<h2 class="text-lg font-semibold text-text">Alege o imagine din bibliotecă</h2>
				<button
					type="button"
					class="rounded-lg px-3 py-1.5 text-xl font-semibold leading-none text-text-muted hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
					aria-label="Închide"
					onclick={() => (mediaModalOpen = false)}
				>
					×
				</button>
			</div>
			<MediaLibrary imageOnly onPick={onPickFromLibrary} />
		</div>
	</div>
{/if}