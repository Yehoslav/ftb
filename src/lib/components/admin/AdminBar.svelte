<script lang="ts">
	interface Props {
		user: { displayName: string; role: 'admin' | 'editor' } | null;
		editUrl?: string | null;
		previewMode?: boolean;
	}

	let { user, editUrl = null, previewMode = false }: Props = $props();

	let expanded = $state(false);
	let toggleBtn = $state<HTMLButtonElement>();

	const linkClass =
		'rounded-full px-2.5 py-1 font-medium text-white no-underline transition-colors hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sunglow focus-visible:outline-none';

	function onKeydown(e: KeyboardEvent) {
		if (expanded && e.key === 'Escape') {
			expanded = false;
			toggleBtn?.focus();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if user}
	<aside
		class="flex max-w-[calc(100vw-2rem)] items-center gap-0.5 rounded-full border border-oxford-light/50 bg-oxford-dark/95 py-1.5 pr-2 pl-1.5 text-xs shadow-xl backdrop-blur"
		aria-label="Meniu administrator"
	>
		{#if previewMode}
			<span
				class="mx-1 shrink-0 rounded-full bg-sunglow px-2 py-0.5 text-[0.65rem] font-bold tracking-wide text-oxford-dark uppercase"
			>
				Previzualizare
			</span>
		{/if}
		<button
			bind:this={toggleBtn}
			type="button"
			aria-expanded={expanded}
			aria-controls="admin-menu-actions"
			aria-label={expanded ? 'Închide meniul administrator' : 'Deschide meniul administrator'}
			onclick={() => (expanded = !expanded)}
			class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-sunglow focus-visible:outline-none"
		>
			<svg
				class="h-4 w-4 transition-transform duration-150 {expanded ? 'rotate-180' : ''}"
				fill="none"
				stroke="currentColor"
				stroke-width="2"
				viewBox="0 0 24 24"
				aria-hidden="true"
			>
				<path stroke-linecap="round" stroke-linejoin="round" d="M19 9l-7 7-7-7" />
			</svg>
		</button>
		{#if expanded}
			<div id="admin-menu-actions" class="flex items-center gap-0.5">
				{#if editUrl}
					<a href={editUrl} class={linkClass}>
						<span aria-hidden="true">✎</span> Editează
					</a>
				{/if}
				<a href="/admin/postari" class={linkClass}>Articole</a>
				<a href="/admin" class={linkClass}>Panou</a>
				<span
					class="ml-1 hidden max-w-32 shrink truncate text-white/60 md:inline"
					title={user.displayName}
				>
					{user.displayName}
					<span class="sr-only">({user.role === 'admin' ? 'Administrator' : 'Editor'})</span>
				</span>
			</div>
		{/if}
	</aside>
{/if}
