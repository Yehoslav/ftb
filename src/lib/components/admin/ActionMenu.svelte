<script lang="ts">
	import { Ellipsis } from '@lucide/svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		label?: string;
		align?: 'left' | 'right';
		placement?: 'bottom' | 'top';
		class?: string;
		triggerClass?: string;
		menuClass?: string;
		trigger?: Snippet;
		children: Snippet;
	}

	let {
		label,
		align = 'right',
		placement = 'bottom',
		class: className = '',
		triggerClass =
			'flex cursor-pointer items-center justify-center rounded px-2 py-1 text-base leading-none text-text-muted transition-colors hover:bg-bg-alt focus-visible:ring-2 focus-visible:ring-blue',
		menuClass = 'w-48',
		trigger,
		children
	}: Props = $props();

	let open = $state(false);
	let root = $state<HTMLDivElement>();
	let triggerButton = $state<HTMLButtonElement>();

	function close() {
		open = false;
	}

	$effect(() => {
		if (!open) return;

		const onPointerDown = (event: PointerEvent) => {
			if (root && !root.contains(event.target as Node)) close();
		};
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				close();
				triggerButton?.focus();
			}
		};

		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	});

	function onMenuClick(event: MouseEvent) {
		const target = event.target as HTMLElement;
		if (target.closest('a, button')) close();
	}

	function onMenuKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter' || event.key === ' ') {
			const target = event.target as HTMLElement;
			if (target.closest('a, button')) close();
		}
	}
</script>

<div bind:this={root} class="relative {className}">
	<button
		type="button"
		bind:this={triggerButton}
		class={triggerClass}
		aria-haspopup="menu"
		aria-expanded={open}
		aria-label={label}
		onclick={() => (open = !open)}
	>
		{#if trigger}
			{@render trigger()}
		{:else}
			<Ellipsis class="h-4 w-4" aria-hidden="true" />
		{/if}
	</button>

	{#if open}
		<div
			class="absolute z-30 {align === 'right' ? 'right-0' : 'left-0'} {placement === 'top'
				? 'bottom-full mb-1.5'
				: 'top-full mt-1'} {menuClass} rounded-lg border border-bg-alt bg-white p-1 text-left shadow-lg"
			role="menu"
			tabindex="-1"
			onclick={onMenuClick}
			onkeydown={onMenuKeydown}
		>
			{@render children()}
		</div>
	{/if}
</div>
