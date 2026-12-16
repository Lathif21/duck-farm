<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { SvelteSet } from 'svelte/reactivity';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import ConfirmDelete from '#lib/components/ConfirmDelete.svelte';
	import DataTable, { type Column } from '#lib/components/DataTable.svelte';
	import Icon from '#lib/components/Icon.svelte';
	import { formatDate } from '#lib/dates.js';
	import { formatRupiah, formatSignedRupiah } from '#lib/money.js';
	import { downloadReportPdf, type ReportJson } from '#lib/report-pdf.js';
	import CapitalForm from './CapitalForm.svelte';
	import EntryForm from './EntryForm.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	type Group = (typeof data.table.groups)[number];
	type Row = Group['rows'][number];

	// Form: closed by default so the history stays visible on phones (07).
	let mode = $state<'IN' | 'OUT' | null>(null);
	let editing = $state<Row | null>(null);
	let formBox: HTMLElement | undefined = $state();

	async function open(direction: 'IN' | 'OUT', row: Row | null = null) {
		mode = direction;
		editing = row;
		await tick();
		formBox?.scrollIntoView({ behavior: 'smooth', block: 'start' });
	}
	function close() {
		mode = null;
		editing = null;
	}

	// Groups start closed, but open while searching so the matches are visible (R-T7).
	// Remembered per search text, so clearing the search brings back what was open before.
	const toggled = new SvelteSet<string>();
	const q = $derived(page.url.searchParams.get('q') ?? '');
	const isOpen = (g: Group) => toggled.has(`${q}|${g.key}`) !== !!q;
	function toggle(g: Group) {
		const key = `${q}|${g.key}`;
		if (!toggled.delete(key)) toggled.add(key);
	}

	const columns: Column[] = [
		{ key: 'toggle', label: '', sortable: false },
		{ key: 'date', label: 'Tanggal', sortNames: ['Terlama', 'Terbaru'] },
		{ key: 'category', label: 'Kelompok Keperluan' },
		{ key: 'note', label: 'Catatan' },
		{ key: 'in', label: 'Masuk', align: 'right', sortNames: ['Terkecil', 'Terbesar'] },
		{ key: 'out', label: 'Keluar', align: 'right', sortNames: ['Terkecil', 'Terbesar'] },
		{ key: 'balance', label: 'Sisa', align: 'right', sortNames: ['Terkecil', 'Terbesar'] },
		{ key: 'receipt', label: 'Nota', sortNames: ['Tanpa nota dulu', 'Ada nota dulu'] },
		{ key: 'actions', label: 'Aksi', sortable: false }
	];

	// PDF report dialog (UC10)
	let reportDialog: HTMLDialogElement;
	// Defaults: this month so far. Read once; the user changes them in the dialog.
	const today = untrack(() => data.today);
	let reportFrom = $state(`${today.slice(0, 8)}01`);
	let reportTo = $state(today);
	let reportBusy = $state(false);
	let reportError = $state<string | null>(null);

	async function downloadReport() {
		reportError = null;
		if (!reportFrom || !reportTo || reportFrom > reportTo) {
			reportError = 'Pilih tanggal awal dan akhir yang benar.';
			return;
		}
		reportBusy = true;
		try {
			const res = await fetch(`/api/report?from=${reportFrom}&to=${reportTo}`);
			if (!res.ok) throw new Error(String(res.status));
			await downloadReportPdf((await res.json()) as ReportJson);
			reportDialog.close();
		} catch {
			reportError = 'Gagal membuat laporan. Periksa sinyal internet lalu coba lagi.';
		} finally {
			reportBusy = false;
		}
	}
</script>

<svelte:head><title>Buku Uang Kas — Pembukuan Cold Storage Bebek</title></svelte:head>

<section class="space-y-4">
	<div class="flex flex-wrap items-center justify-between gap-3">
		<h1 class="text-2xl font-bold">Buku Uang Kas</h1>
		<button type="button" class="btn-secondary" onclick={() => reportDialog.showModal()}>
			<Icon name="download" />Unduh Laporan PDF
		</button>
	</div>

	<div class="grid grid-cols-2 gap-3">
		<button
			type="button"
			class="btn min-h-16 bg-success text-lg text-white {mode === 'IN' && !editing
				? 'ring-4 ring-success/40'
				: ''}"
			aria-pressed={mode === 'IN' && !editing}
			onclick={() => open('IN')}>+ Uang Masuk</button
		>
		<button
			type="button"
			class="btn min-h-16 bg-danger text-lg text-white {mode === 'OUT' && !editing
				? 'ring-4 ring-danger/40'
				: ''}"
			aria-pressed={mode === 'OUT' && !editing}
			onclick={() => open('OUT')}>− Uang Keluar</button
		>
	</div>

	<div bind:this={formBox} class="scroll-mt-4">
		{#if mode}
			{#key `${mode}:${editing?.id ?? 'new'}`}
				{#if editing?.source === 'INITIAL_CAPITAL'}
					<CapitalForm entry={editing} onDone={close} />
				{:else}
					<EntryForm
						direction={mode}
						categories={mode === 'IN' ? data.incomeCategories : data.expenseCategories}
						today={data.today}
						entry={editing}
						onDone={close}
					/>
				{/if}
			{/key}
		{/if}
	</div>

	<h2 class="pt-2 text-lg font-bold uppercase">Riwayat Uang Kas</h2>
	<DataTable
		{columns}
		rows={data.table.groups}
		total={data.table.total}
		defaultSort="date"
		defaultDir="desc"
		emptyText="Belum ada catatan. Tekan Uang Masuk atau Uang Keluar untuk mulai."
		unit="kelompok"
		rowKey={(g) => g.key}
	>
		{#snippet row(g)}
			<!-- The chevron button covers keyboard and screen readers; its click bubbles to the row. -->
			<tr
				class="cursor-pointer border-t border-line/40 font-extrabold hover:bg-cream/60"
				onclick={() => toggle(g)}
			>
				<td class="w-11">
					<button
						type="button"
						class="flex size-11 cursor-pointer items-center justify-center"
						aria-expanded={isOpen(g)}
						aria-label="Rincian {g.label}"
					>
						{@render chevron(g)}
					</button>
				</td>
				<td class="px-3 py-2 whitespace-nowrap">{formatDate(g.lastDate)}</td>
				<td class="px-3 py-2 break-words text-brown">{g.label}</td>
				<td class="px-3 py-2">{g.rows.length} catatan</td>
				<td class="tabular px-3 py-2 text-right whitespace-nowrap text-success">
					{g.direction === 'IN' ? formatSignedRupiah(g.total, 'IN') : ''}
				</td>
				<td class="tabular px-3 py-2 text-right whitespace-nowrap text-danger">
					{g.direction === 'OUT' ? formatSignedRupiah(g.total, 'OUT') : ''}
				</td>
				<td colspan="3"></td>
			</tr>
			{#if isOpen(g)}
				{#each g.rows as r (r.id)}
					<tr class="border-t border-cream bg-cream/40 align-top hover:bg-cream">
						<td></td>
						<td class="px-3 py-3 whitespace-nowrap">{formatDate(r.date)}</td>
						<td class="px-3 py-3 break-words">{r.categoryLabel}</td>
						<td class="px-3 py-3 break-words">{r.note}</td>
						<td class="tabular px-3 py-3 text-right font-bold whitespace-nowrap text-success">
							{r.direction === 'IN' ? formatSignedRupiah(r.total, 'IN') : ''}
						</td>
						<td class="tabular px-3 py-3 text-right font-bold whitespace-nowrap text-danger">
							{r.direction === 'OUT' ? formatSignedRupiah(r.total, 'OUT') : ''}
						</td>
						<td class="tabular px-3 py-3 text-right whitespace-nowrap">{formatRupiah(r.balance)}</td
						>
						<td class="px-3 py-3">{@render receipt(r)}</td>
						<td class="px-3 py-2">{@render actions(r)}</td>
					</tr>
				{/each}
			{/if}
		{/snippet}
		{#snippet card(g)}
			<button
				type="button"
				class="flex min-h-11 w-full cursor-pointer items-center gap-2 text-left"
				aria-expanded={isOpen(g)}
				onclick={() => toggle(g)}
			>
				{@render chevron(g)}
				<span class="min-w-0">
					<span class="block font-extrabold break-words text-brown">{g.label}</span>
					<span class="block text-sm font-semibold">
						{g.rows.length} catatan · terakhir {formatDate(g.lastDate)}
					</span>
				</span>
			</button>
			<p
				class="tabular mt-1 pl-8 font-display text-2xl font-extrabold {g.direction === 'IN'
					? 'text-success'
					: 'text-danger'}"
			>
				{formatSignedRupiah(g.total, g.direction)}
			</p>
			{#if isOpen(g)}
				<ul class="mt-3">
					{#each g.rows as r (r.id)}
						<li class="border-t border-line/40 py-3 last:pb-0">
							<p class="text-sm font-bold">{formatDate(r.date)}</p>
							<p class="mt-1 break-words">{r.note}</p>
							<p
								class="tabular mt-1 font-display text-xl font-extrabold {r.direction === 'IN'
									? 'text-success'
									: 'text-danger'}"
							>
								{formatSignedRupiah(r.total, r.direction)}
							</p>
							<p class="tabular text-sm font-semibold">Sisa: {formatRupiah(r.balance)}</p>
							<div class="mt-2 flex flex-wrap items-center gap-2">
								{@render receipt(r)}
								<div class="ml-auto">{@render actions(r)}</div>
							</div>
						</li>
					{/each}
				</ul>
			{/if}
		{/snippet}
	</DataTable>
</section>

{#snippet chevron(g: Group)}
	<Icon
		name="chevronRight"
		class="text-primary-deep transition-transform {isOpen(g) ? 'rotate-90' : ''}"
	/>
{/snippet}

{#snippet receipt(r: Row)}
	{#if r.hasReceipt}
		<a
			href={resolve('/nota/[entryId]', { entryId: r.id })}
			target="_blank"
			rel="noopener"
			class="inline-flex min-h-11 min-w-11 items-center gap-1 font-bold text-primary-deep"
			aria-label="Lihat nota"
		>
			<Icon name="receipt" /><span class="md:sr-only">Nota</span>
		</a>
	{/if}
{/snippet}

{#snippet actions(r: Row)}
	{#if r.source === 'MANUAL'}
		<div class="flex flex-wrap gap-2">
			<button
				type="button"
				class="btn-secondary min-h-11 px-4 py-1"
				onclick={() => open(r.direction, r)}>Ubah</button
			>
			<ConfirmDelete
				action="?/delete"
				id={r.id}
				message="Hapus catatan ini? Saldo kas akan dihitung ulang."
			/>
		</div>
	{:else if r.source === 'INITIAL_CAPITAL'}
		<button type="button" class="btn-secondary min-h-11 px-4 py-1" onclick={() => open('IN', r)}
			>Ubah</button
		>
	{:else if r.source === 'SHOPPING' && r.itemId}
		<a
			href={resolve('/(app)/belanja/[itemId]', { itemId: r.itemId })}
			class="btn-ghost min-h-11 px-0 text-left">Ubah di Daftar Belanja</a
		>
	{:else if r.source === 'DUCK'}
		<a href={resolve('gudang')} class="btn-ghost min-h-11 px-0 text-left">Ubah di Gudang Bebek</a>
	{/if}
{/snippet}

<dialog
	bind:this={reportDialog}
	class="m-auto w-[calc(100%-2rem)] max-w-md rounded-card bg-white p-5 text-charcoal shadow-card backdrop:bg-ink/50"
>
	<h2 class="text-xl font-bold">Unduh Laporan PDF</h2>
	<p class="mt-1 font-semibold">Pilih tanggal laporan.</p>
	{#if reportError}<p class="mt-3 alert" role="alert"><Icon name="alert" />{reportError}</p>{/if}
	<div class="mt-4 grid grid-cols-2 gap-3">
		<div>
			<label class="label" for="report-from">Dari</label>
			<input id="report-from" type="date" class="input" bind:value={reportFrom} />
		</div>
		<div>
			<label class="label" for="report-to">Sampai</label>
			<input id="report-to" type="date" class="input" bind:value={reportTo} />
		</div>
	</div>
	<div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
		<button type="button" class="btn-secondary" onclick={() => reportDialog.close()}>Batal</button>
		<button type="button" class="btn-primary" disabled={reportBusy} onclick={downloadReport}>
			{reportBusy ? 'Membuat laporan…' : 'Unduh'}
		</button>
	</div>
</dialog>
