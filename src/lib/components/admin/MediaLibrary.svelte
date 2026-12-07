<script lang="ts">
	import { onMount } from 'svelte';

	interface MediaItem {
        id: number;
        wpId: number | null;
        atlasId?: string | null;
        filename: string;
        url: string;
        alt: string;
        mimeType: string;
        type: string;
        width: number | null;
        height: number | null;
        state?: "active" | "deleted" | "purged" | "missing" | null;
        pinned?: boolean;
    }

    interface Props {
        onPick?: (media: MediaItem) => void;
        onPickMany?: (media: MediaItem[]) => void;
        multiple?: boolean;
        imageOnly?: boolean;
        maxSizeBytes?: number;
    }

    const ALLOWED_IMAGE_TYPES = ["image/webp", "image/jpeg", "image/jxl", "image/png"];
    const IMAGE_ACCEPT = ALLOWED_IMAGE_TYPES.join(",");

    let {
        onPick,
        onPickMany,
        multiple = false,
        imageOnly = false,
        maxSizeBytes = 5 * 1024 * 1024
    }: Props = $props();

    let selected = $state<number[]>([]);

    function toggleSelected(id: number) {
        selected = selected.includes(id)
            ? selected.filter((v) => v !== id)
            : [...selected, id];
    }

    function clearSelection() {
        selected = [];
    }

    // svelte-ignore state_referenced_locally — maxSizeBytes e prop fixă per instanță
    const maxSizeLabel = `${Math.round(maxSizeBytes / 1024 / 1024)} MB`;

    let items = $state<MediaItem[]>([]);
    let loading = $state(true);
    let uploading = $state(false);
    let error = $state("");
    let filter = $state<"all" | "image" | "document" | "video">("all");
    let fileInput: HTMLInputElement | undefined;
    let dragOver = $state(false);
    let trashRetentionDays = $state<number | null>(null);
    let pinningId = $state<number | null>(null);
    let bulkNotice = $state<string | null>(null);
    let bulkBusy = $state(false);

    const effectiveFilter = $derived(imageOnly ? "image" : filter);
    const filtered = $derived(
        effectiveFilter === "all" ? items : items.filter((i) => i.type === effectiveFilter),
    );
    const selectedItems = $derived(filtered.filter((i) => selected.includes(i.id)));
    // Pin and delete belong to the media library itself, not to a picker that
    // an editor opened while writing an article or page.
    const canManage = $derived(!onPick && !onPickMany);

    async function load() {
        loading = true;
        try {
            const resp = await fetch("/api/admin/media");
            if (resp.ok) {
                const data = (await resp.json()) as {
                    items: MediaItem[];
                    trashRetentionDays: number | null;
                };
                items = data.items;
                trashRetentionDays = data.trashRetentionDays;
                selected = selected.filter((id) =>
                    items.some((item) => item.id === id)
                );
            }
        } finally {
            loading = false;
        }
    }

    async function upload(files: FileList | File[]) {
        error = "";
        uploading = true;
        try {
            for (const file of Array.from(files)) {
                if (imageOnly) {
                    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
                        error =
                            `"${file.name}" nu este o imagine permisă. Doar WEBP, JPG, JXL sau PNG.`;
                        continue;
                    }
                    if (file.size > maxSizeBytes) {
                        error = `"${file.name}" depășește limita de ${maxSizeLabel}.`;
                        continue;
                    }
                }
                const form = new FormData();
                form.append("file", file);
                const resp = await fetch("/api/admin/media", { method: "POST", body: form });
                if (!resp.ok) {
                    const data = (await resp.json().catch(() => ({}))) as { error?: string };
                    error = data.error ?? `Upload eșuat (${resp.status}) pentru ${file.name}`;
                    continue;
                }
                await load();
            }
        } finally {
            uploading = false;
        }
    }

    function onChosen(event: Event) {
        const input = event.currentTarget as HTMLInputElement;
        if (input.files?.length) upload(input.files);
        input.value = "";
    }

    function onDrop(event: DragEvent) {
        event.preventDefault();
        dragOver = false;
        if (event.dataTransfer?.files.length) upload(event.dataTransfer.files);
    }

    async function copyUrl(item: MediaItem) {
        await navigator.clipboard.writeText(item.url);
    }

    let deletingId = $state<number | null>(null);
    let blocked = $state<
        { item: MediaItem; usage: UsageRef[]; mode: "trash" | "registry" } | null
    >(null);
    let forceDeleting = $state(false);
    let cancelButton = $state<HTMLButtonElement>();

    const KIND_LABELS: Record<UsageRef["kind"], string> = {
        post: "Articol",
        page: "Pagină",
        event: "Eveniment",
        team: "Echipă",
        person: "Persoană",
        member: "Organizație",
    };

    async function remove(item: MediaItem, mode: "trash" | "registry" = "trash") {
        const retention = trashRetentionDays != null
            ? ` în următoarele ${trashRetentionDays} ${
                trashRetentionDays === 1 ? "zi" : "zile"
            }`
            : "";
        const mesaj = mode === "registry"
            ? `Elimini „${item.filename}” din registrul local?\n\nAssetul nu există în Atlas. Linkurile din conținut care îl folosesc rămân rupte, iar scanarea le va raporta ca referințe orfane.`
            : item.atlasId != null
                ? `Muți „${item.filename}” în coșul Atlas?\n\nFișierul poate fi restaurat${retention} din Coșul media.`
                : `Ștergi definitiv „${item.filename}”?\n\nFișierul va fi eliminat din registrul local.`;
        if (!confirm(mesaj)) return;
        deletingId = item.id;
        error = "";
        try {
            const query = mode === "registry" ? "?registry=true" : "";
            const resp = await fetch(`/api/admin/media/${item.id}${query}`, {
                method: "DELETE",
            });
            const data = (await resp.json().catch(() => ({}))) as {
                error?: string;
                usage?: UsageRef[];
            };
            if (resp.status === 409 && data.usage?.length) {
                blocked = { item, usage: data.usage, mode };
                return;
            }
            if (!resp.ok) {
                error = data.error ?? `Ștergerea a eșuat (${resp.status}).`;
                return;
            }
            await load();
        } finally {
            deletingId = null;
        }
    }

    async function togglePin(item: MediaItem) {
        if (item.atlasId == null) return;
        pinningId = item.id;
        error = "";
        try {
            const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ pinned: !item.pinned }),
            });
            const data = (await resp.json().catch(() => ({}))) as {
                error?: string;
            };
            if (!resp.ok) {
                error = data.error ?? `Operațiunea a eșuat (${resp.status}).`;
                return;
            }
            await load();
        } finally {
            pinningId = null;
        }
    }

    function cancelBlocked() {
        blocked = null;
    }

    function closeMediaMenus(except?: HTMLDetailsElement) {
        document
            .querySelectorAll<HTMLDetailsElement>("details[data-media-menu]")
            .forEach((menu) => {
                if (menu !== except) menu.open = false;
            });
    }

    async function bulkPin() {
        if (bulkBusy) return;
        const targets = items.filter((item) => selected.includes(item.id));
        if (targets.length === 0) return;

        bulkBusy = true;
        bulkNotice = null;
        error = "";
        let pinned = 0;
        let failed = 0;
        try {
            for (const item of targets) {
                if (item.atlasId == null) {
                    failed += 1;
                    continue;
                }
                const resp = await fetch(`/api/admin/media/${item.id}/pin`, {
                    method: "PUT",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ pinned: true }),
                });
                if (resp.ok) pinned += 1;
                else failed += 1;
            }
        } finally {
            clearSelection();
            await load();
            bulkBusy = false;
        }
        bulkNotice = `${pinned} ${
            pinned === 1 ? "fișier fixat" : "fișiere fixate"
        }.${failed > 0 ? ` ${failed} nu au putut fi fixate.` : ""}`;
    }

    async function bulkTrash() {
        if (bulkBusy) return;
        const targets = items.filter((item) => selected.includes(item.id));
        if (targets.length === 0) return;
        if (
            !confirm(
                `Muți ${targets.length} ${
                    targets.length === 1 ? "fișier" : "fișiere"
                } în coșul Atlas?\n\nFișierele folosite în conținut sunt sărite.`,
            )
        ) {
            return;
        }

        bulkBusy = true;
        bulkNotice = null;
        error = "";
        let deleted = 0;
        const skipped: string[] = [];
        try {
            for (const item of targets) {
                const registryOnly = item.state === "missing" ||
                    item.state === "purged";
                const query = registryOnly ? "?registry=true" : "";
                const resp = await fetch(
                    `/api/admin/media/${item.id}${query}`,
                    { method: "DELETE" },
                );
                if (resp.ok) {
                    deleted += 1;
                    continue;
                }
                const payload = (await resp.json().catch(() => ({}))) as {
                    error?: string;
                    usage?: UsageRef[];
                };
                skipped.push(
                    payload.usage?.length
                        ? `${item.filename} (folosit în ${payload.usage.length} ${
                            payload.usage.length === 1 ? "loc" : "locuri"
                        })`
                        : `${item.filename} (${payload.error ?? resp.status})`,
                );
            }
        } finally {
            clearSelection();
            await load();
            bulkBusy = false;
        }
        bulkNotice = `${deleted} ${
            deleted === 1 ? "fișier mutat în coș" : "fișiere mutate în coș"
        }.${skipped.length > 0 ? ` Sărite: ${skipped.join("; ")}.` : ""}`;
    }

    async function forceRemove() {
        if (!blocked) return;
        forceDeleting = true;
        error = "";
        try {
            const url = blocked.mode === "registry"
                ? `/api/admin/media/${blocked.item.id}?force=true&registry=true`
                : `/api/admin/media/${blocked.item.id}?force=true`;
            const resp = await fetch(url, {
                method: "DELETE",
            });
            if (!resp.ok) {
                const data = (await resp.json().catch(() => ({}))) as {
                    error?: string;
                };
                error = data.error ?? `Ștergerea a eșuat (${resp.status}).`;
            } else {
                blocked = null;
                await load();
            }
        } finally {
            forceDeleting = false;
        }
    }

    $effect(() => {
        if (!blocked) return;
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") cancelBlocked();
        };
        document.addEventListener("keydown", onKey);
        cancelButton?.focus();
        return () => document.removeEventListener("keydown", onKey);
    });

    onMount(() => {
        load();
    });

    interface UsageRef {
        kind: "post" | "page" | "event" | "team" | "person" | "member";
        id: number;
        slug: string;
        title: string;
        fields: string[];
        href: string;
    }
</script>

<div class="@container space-y-4 {canManage && selected.length > 0 ? 'pb-28' : ''}">
    <div
        class="rounded-lg border-2 border-dashed p-4 text-center transition-colors @md:p-6 {dragOver
            ? 'border-blue bg-blue/5'
            : 'border-bg-alt bg-bg'}"
        role="region"
        aria-label="Zonă upload fișiere"
        ondragover={(e) => {
            e.preventDefault();
            dragOver = true;
        }}
        ondragleave={() => (dragOver = false)}
        ondrop={onDrop}
    >
        <p class="mb-3 text-sm text-text-muted">
            {imageOnly
                ? `Trage imagini aici sau selectează-le. Formate permise: WEBP, JPG, JXL sau PNG (max ${maxSizeLabel}).`
                : "Trage fișiere aici sau selectează-le. Imagini, documente PDF/Word, video (max 25 MB)."}
        </p>
        <button
            type="button"
            class="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
            disabled={uploading}
            onclick={() => fileInput?.click()}
        >
            {uploading ? "Se încarcă…" : "Încarcă fișier"}
        </button>
        {#if error}
            <p class="mt-3 text-sm text-cerry" role="alert">{error}</p>
        {/if}
        <input
            bind:this={fileInput}
            type="file"
            multiple
            accept={imageOnly ? IMAGE_ACCEPT : undefined}
            class="hidden"
            onchange={onChosen}
            aria-label="Selectează fișiere pentru upload"
        />
    </div>

    {#if !imageOnly}
        <div class="flex flex-wrap gap-2" role="group" aria-label="Filtrează după tip">
            {#each [["all", "Toate"], ["image", "Imagini"], ["document", "Documente"], ["video", "Video"]] as [value, label] (value)}
                <button
                    type="button"
                    class="rounded-full px-3 py-1 text-sm font-medium transition-colors focus-visible:ring-2 focus-visible:ring-blue {filter === value ? 'bg-oxford text-white' : 'bg-bg text-text hover:bg-bg-alt'}"
                    aria-pressed={filter === value}
                    onclick={() => (filter = value as typeof filter)}
                >
                    {label}
                </button>
            {/each}
        </div>
    {/if}

    {#if bulkNotice}
        <div
            class="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-blue/30 bg-blue/5 p-3 text-sm text-text"
            role="status"
        >
            <p>{bulkNotice}</p>
            <button
                type="button"
                class="text-xs font-semibold text-oxford underline focus-visible:ring-2 focus-visible:ring-blue"
                onclick={() => (bulkNotice = null)}
            >
                Închide
            </button>
        </div>
    {/if}

    {#if loading}
        <p class="text-sm text-text-muted">Se încarcă biblioteca media…</p>
    {:else if filtered.length === 0}
        <p class="text-sm text-text-muted">Niciun fișier încărcat.</p>
    {:else}
        <ul class="grid grid-cols-2 gap-3 @sm:grid-cols-3 @2xl:grid-cols-4" role="list">
            {#each filtered as item (item.id)}
                <li class="group flex flex-col rounded-lg border border-bg-alt bg-white transition duration-200 hover:border-oxford/30 hover:shadow-md focus-within:shadow-md motion-safe:hover:-translate-y-0.5">
                    {#if canManage}
                        <div class="flex items-center justify-between gap-2 rounded-t-lg border-b border-bg-alt bg-bg/60 px-2 py-1.5">
                            <input
                                type="checkbox"
                                class="h-4 w-4 accent-oxford focus-visible:ring-2 focus-visible:ring-blue"
                                checked={selected.includes(item.id)}
                                onchange={() => toggleSelected(item.id)}
                                aria-label={`Selectează ${item.filename}`}
                            />
                            <details
                                class="relative"
                                data-media-menu
                                ontoggle={(event) => {
                                    const menu = event.currentTarget as HTMLDetailsElement;
                                    if (menu.open) closeMediaMenus(menu);
                                }}
                            >
                                <summary
                                    class="flex cursor-pointer list-none items-center justify-center rounded px-2 py-1 text-base leading-none text-text-muted hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue [&::-webkit-details-marker]:hidden"
                                    aria-label={`Acțiuni pentru ${item.filename}`}
                                >
                                    <span aria-hidden="true">⋯</span>
                                </summary>
                                <div
                                    class="absolute right-0 z-30 mt-1 w-48 rounded-lg border border-bg-alt bg-white p-1 text-left shadow-lg"
                                    role="menu"
                                >
                                    <a
                                        href={`/admin/media/${item.id}`}
                                        role="menuitem"
                                        class="block rounded px-3 py-1.5 text-sm text-text no-underline hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                    >
                                        Detalii
                                    </a>
                                    <button
                                        type="button"
                                        role="menuitem"
                                        class="block w-full rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                        onclick={() => {
                                            closeMediaMenus();
                                            copyUrl(item);
                                        }}
                                    >
                                        Copiază URL
                                    </button>
                                    {#if item.atlasId != null && item.state !== "missing" && item.state !== "purged"}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class="block w-full rounded px-3 py-1.5 text-left text-sm text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                            disabled={pinningId === item.id || deletingId === item.id}
                                            onclick={() => {
                                                closeMediaMenus();
                                                togglePin(item);
                                            }}
                                        >
                                            {pinningId === item.id
                                                ? "Se procesează…"
                                                : item.pinned
                                                    ? "Anulează fixarea"
                                                    : "Fixează"}
                                        </button>
                                    {/if}
                                    {#if item.state === "missing" || item.state === "purged"}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class="block w-full rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                            disabled={deletingId === item.id || pinningId === item.id}
                                            onclick={() => {
                                                closeMediaMenus();
                                                remove(item, "registry");
                                            }}
                                        >
                                            {deletingId === item.id
                                                ? "Se elimină…"
                                                : "Elimină din registru"}
                                        </button>
                                    {:else}
                                        <button
                                            type="button"
                                            role="menuitem"
                                            class="block w-full rounded px-3 py-1.5 text-left text-sm text-cerry hover:bg-cerry/5 focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                                            disabled={deletingId === item.id || pinningId === item.id}
                                            onclick={() => {
                                                closeMediaMenus();
                                                remove(item);
                                            }}
                                        >
                                            {deletingId === item.id
                                                ? "Se șterge…"
                                                : item.atlasId != null
                                                    ? "Mută în coș"
                                                    : "Șterge"}
                                        </button>
                                    {/if}
                                </div>
                            </details>
                        </div>
                    {/if}

                    <div class="relative overflow-hidden {canManage ? '' : 'rounded-t-lg'}">
                        {#if item.type === "image" && item.state !== "missing" && item.state !== "purged"}
                            {#if canManage}
                                <a
                                    href={`/admin/media/${item.id}`}
                                    class="block focus-visible:ring-2 focus-visible:ring-blue"
                                    aria-label={`Deschide detaliile pentru ${item.filename}`}
                                >
                                    <img
                                        src={item.url}
                                        alt={item.alt}
                                        class="h-32 w-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
                                        loading="lazy"
                                    />
                                </a>
                            {:else}
                                <img src={item.url} alt={item.alt} class="h-32 w-full object-cover" loading="lazy" />
                            {/if}
                        {:else}
                            <div class="flex h-32 w-full items-center justify-center bg-bg-alt text-3xl" aria-hidden="true">
                                {item.state === "missing" || item.state === "purged"
                                    ? "🗑"
                                    : item.type === "video"
                                        ? "▶"
                                        : "📄"}
                            </div>
                        {/if}
                    </div>
                    <div class="space-y-1.5 p-2.5">
                        <div class="flex items-start gap-1.5">
                            {#if canManage}
                                <a
                                    href={`/admin/media/${item.id}`}
                                    class="min-w-0 flex-1 truncate text-xs font-medium text-oxford underline decoration-transparent underline-offset-2 hover:decoration-current focus-visible:ring-2 focus-visible:ring-blue"
                                    title={`Deschide detaliile pentru ${item.filename}`}
                                >
                                    {item.filename}
                                </a>
                            {:else}
                                <p class="min-w-0 flex-1 truncate text-xs font-medium" title={item.filename}>
                                    {item.filename}
                                </p>
                            {/if}
                            {#if item.pinned}
                                <span
                                    class="shrink-0 rounded bg-sunglow/40 px-1.5 py-0.5 text-[10px] font-medium text-text"
                                    title="Fișier fixat: nu este eliminat automat din coș"
                                >
                                    ★ fixat
                                </span>
                            {:else if item.state === "missing"}
                                <span
                                    class="shrink-0 rounded bg-orange/10 px-1.5 py-0.5 text-[10px] font-medium text-orange"
                                    title="Atlas nu cunoaște acest asset; linkul public poate fi rupt"
                                >
                                    lipsește
                                </span>
                            {/if}
                        </div>
                        {#if !canManage}
                            <div class="flex flex-wrap gap-1.5">
                                {#if multiple && onPickMany}
                                    <button
                                        type="button"
                                        class="rounded px-2 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-blue {selected.includes(item.id) ? 'bg-oxford text-white' : 'bg-bg-alt text-text hover:bg-bg'}"
                                        aria-pressed={selected.includes(item.id)}
                                        onclick={() => toggleSelected(item.id)}
                                    >
                                        {selected.includes(item.id) ? '✓ Selectat' : 'Selectează'}
                                    </button>
                                {:else if onPick}
                                    <button
                                        type="button"
                                        class="rounded bg-blue px-2 py-1 text-xs font-medium text-white hover:bg-blue/90 focus-visible:ring-2 focus-visible:ring-blue"
                                        onclick={() => onPick(item)}
                                    >
                                        Inserează
                                    </button>
                                {/if}
                                <button
                                    type="button"
                                    class="rounded bg-bg-alt px-2 py-1 text-xs font-medium text-text hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                                    onclick={() => copyUrl(item)}
                                >
                                    Copiază URL
                                </button>
                            </div>
                        {/if}
                    </div>
                </li>
            {/each}
        </ul>
    {/if}

    {#if canManage && selected.length > 0}
        <div
            class="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-[min(92%,44rem)] flex-wrap items-center justify-between gap-3 rounded-xl border border-bg-alt bg-white px-4 py-3 text-text shadow-2xl"
            role="region"
            aria-label="Acțiuni pentru fișierele selectate"
        >
            <p class="text-sm font-medium" aria-live="polite">
                {bulkBusy
                    ? "Se procesează…"
                    : `${selected.length} ${selected.length === 1 ? "selectat" : "selectate"}`}
            </p>
            <div class="flex flex-wrap gap-2">
                <button
                    type="button"
                    class="rounded-lg bg-bg-alt px-3 py-1.5 text-sm font-medium text-text transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={bulkPin}
                >
                    Fixează
                </button>
                <button
                    type="button"
                    class="rounded-lg border border-cerry/40 px-3 py-1.5 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={bulkTrash}
                >
                    Mută în coș
                </button>
                <button
                    type="button"
                    class="rounded-lg px-3 py-1.5 text-sm font-medium text-text-muted transition-colors hover:bg-bg hover:text-text focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={bulkBusy}
                    onclick={clearSelection}
                >
                    Anulează
                </button>
            </div>
        </div>
    {/if}

    {#if multiple && onPickMany}
        <div
            class="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-bg-alt bg-white p-3 shadow-md"
            aria-live="polite"
        >
            <p class="text-sm text-text-muted">
                {selectedItems.length === 1
                    ? "1 imagine selectată"
                    : `${selectedItems.length} imagini selectate`}
            </p>
            <div class="flex gap-2">
                {#if selectedItems.length > 0}
                    <button
                        type="button"
                        class="rounded-lg border border-bg-alt px-4 py-2 text-sm font-medium text-text transition-colors hover:bg-bg focus-visible:ring-2 focus-visible:ring-blue"
                        onclick={clearSelection}
                    >
                        Anulează selecția
                    </button>
                {/if}
                <button
                    type="button"
                    class="rounded-lg bg-cerry border border-cerry px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-cerry-dark focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                    disabled={selectedItems.length === 0}
                    onclick={() => {
                        onPickMany?.(selectedItems);
                        clearSelection();
                    }}
                >
                    Adaugă selecția
                </button>
            </div>
        </div>
    {/if}

    {#if blocked}
        <div
            class="fixed inset-0 z-50 flex items-center justify-center bg-oxford-dark/50 p-4"
            role="presentation"
        >
            <div
                class="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
                role="alertdialog"
                aria-modal="true"
                aria-labelledby="media-use-title"
                tabindex="-1"
            >
                <h2 id="media-use-title" class="text-lg font-bold text-cerry">
                    „{blocked.item.filename}” este folosit în {blocked.usage.length === 1
                    ? "un singur loc"
                    : `${blocked.usage.length} locuri`}
                </h2>
                <p class="mt-2 text-sm text-text-muted">
                    Ștergerea ar lăsa imaginile/documentele fără sursă în paginile de mai jos:
                </p>
                <ul class="mt-4 space-y-2">
                    {#each blocked.usage as ref (`${ref.kind}:${ref.id}`)}
                        <li class="rounded-lg border border-bg-alt p-3 text-sm">
                            <a
                                href={ref.href}
                                target="_blank"
                                rel="noopener noreferrer"
                                class="font-medium text-blue underline hover:text-blue-light focus-visible:ring-2 focus-visible:ring-blue"
                            >
                                {ref.title}
                            </a>
                            <p class="mt-0.5 text-xs text-text-muted">
                                {KIND_LABELS[ref.kind]}
                                {#if ref.fields.length}
                                    — folosită în {ref.fields.join(", ")}
                                {/if}
                            </p>
                        </li>
                    {/each}
                </ul>
                <div class="mt-5 flex flex-wrap gap-2">
                    <button
                        type="button"
                        class="rounded-lg border border-cerry/40 px-4 py-2 text-sm font-medium text-cerry transition-colors hover:bg-cerry hover:text-white focus-visible:ring-2 focus-visible:ring-blue disabled:opacity-50"
                        disabled={forceDeleting}
                        onclick={forceRemove}
                    >
                        {forceDeleting
                            ? "Se șterge…"
                            : blocked.mode === "registry"
                                ? "Elimină oricum din registru"
                                : "Șterge oricum (paginile rămân fără sursă)"}
                    </button>
                    <button
                        type="button"
                        bind:this={cancelButton}
                        class="rounded-lg bg-oxford px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
                        onclick={cancelBlocked}
                    >
                        Anulează
                    </button>
                </div>
            </div>
        </div>
    {/if}
</div>
