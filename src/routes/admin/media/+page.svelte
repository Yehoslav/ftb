<script lang="ts">
	import { ScanSearch, Trash2, Upload } from '@lucide/svelte';
	import MediaLibrary from '$lib/components/admin/MediaLibrary.svelte';

	let uploadOpen = $state(false);
</script>

<svelte:head>
	<title>Bibliotecă media — FTB Admin</title>
</svelte:head>

<div class="mx-auto max-w-5xl space-y-6">
	<header class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-bold text-oxford">Bibliotecă media</h1>
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="inline-flex items-center gap-2 rounded-lg bg-oxford px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-oxford-light focus-visible:ring-2 focus-visible:ring-blue"
				onclick={() => (uploadOpen = true)}
			>
				<Upload class="h-4 w-4" aria-hidden="true" />
				Adaugă fișier
			</button>
			<a
				href="/admin/media/trash"
				class="inline-flex items-center gap-2 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-semibold text-oxford no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				<Trash2 class="h-4 w-4" aria-hidden="true" />
				Coș media
			</a>
			<a
				href="/admin/media/scan"
				class="inline-flex items-center gap-2 rounded-lg border border-bg-alt bg-white px-3 py-2 text-sm font-semibold text-oxford no-underline transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue"
			>
				<ScanSearch class="h-4 w-4" aria-hidden="true" />
				Scanează utilizarea
			</a>
		</div>
	</header>

	<MediaLibrary bind:uploadOpen showUploadButton={false} />
</div>
