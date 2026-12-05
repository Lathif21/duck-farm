<script lang="ts">
	// "Foto / File Nota (opsional)" (UC09). Photos are resized to max 1600px and re-encoded as
	// JPEG 0,8 in the browser before upload; PDFs over 4 MB are rejected (08, Receipts).
	// Phone photos (JPEG, PNG, WebP, HEIC/HEIF from iPhone or Android) all become JPEG here.
	// "Ambil Foto" opens the camera directly (`capture`); "Pilih Foto / File" opens the gallery or
	// files. Either way the processed file lands in the one named `receipt` input.
	import { resolve } from '$app/paths';
	import Icon from './Icon.svelte';

	/** `receiptEntryId`: the cash entry whose receipt is already stored, if any. */
	type Props = { id: string; receiptEntryId?: string | null };
	let { id, receiptEntryId = null }: Props = $props();

	const MAX_BYTES = 4 * 1024 * 1024;
	const MAX_SIDE = 1600;

	let input: HTMLInputElement;
	let camera: HTMLInputElement;
	let fileName = $state<string | null>(null);
	let busy = $state(false);
	let error = $state<string | null>(null);
	let remove = $state(false);

	// Phones don't always fill `file.type` (some Android pickers send ""), so fall back to the name.
	const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|heic|heif|avif)$/i;
	const HEIC = /^image\/hei[cf]/i;
	const HEIC_EXT = /\.hei[cf]$/i;

	type Drawable = { source: CanvasImageSource; width: number; height: number; done: () => void };

	function fromImgTag(file: File): Promise<Drawable> {
		return new Promise((ok, fail) => {
			const url = URL.createObjectURL(file);
			const img = new Image();
			img.onload = () =>
				ok({
					source: img,
					width: img.naturalWidth,
					height: img.naturalHeight,
					done: () => URL.revokeObjectURL(url)
				});
			img.onerror = () => {
				URL.revokeObjectURL(url);
				fail(new Error('img decode failed'));
			};
			img.src = url;
		});
	}

	function fromBitmap(bitmap: ImageBitmap): Drawable {
		return {
			source: bitmap,
			width: bitmap.width,
			height: bitmap.height,
			done: () => bitmap.close()
		};
	}

	// Decoders, cheapest first: the browser's own (JPEG/PNG/WebP everywhere; HEIC on iOS Safari),
	// then an <img> tag, then the HEIC decoder (loaded only when needed, e.g. HEIC on Android Chrome).
	async function decode(file: File): Promise<Drawable> {
		try {
			return fromBitmap(await createImageBitmap(file));
		} catch {
			try {
				return await fromImgTag(file);
			} catch (err) {
				if (!HEIC.test(file.type) && !HEIC_EXT.test(file.name)) throw err;
				const { heicTo } = await import('heic-to');
				return fromBitmap(await heicTo({ blob: file, type: 'bitmap' }));
			}
		}
	}

	async function compress(file: File): Promise<File> {
		const image = await decode(file);
		const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
		const canvas = document.createElement('canvas');
		canvas.width = Math.round(image.width * scale);
		canvas.height = Math.round(image.height * scale);
		canvas.getContext('2d')!.drawImage(image.source, 0, 0, canvas.width, canvas.height);
		image.done();
		const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8));
		if (!blob) throw new Error('encode failed');
		const base = file.name.replace(/\.\w+$/, '') || 'nota';
		return new File([blob], base + '.jpg', { type: 'image/jpeg' });
	}

	function clear() {
		input.value = '';
		camera.value = '';
		fileName = null;
	}

	async function onChange(source: HTMLInputElement) {
		error = null;
		const file = source.files?.[0];
		if (!file) return clear();
		try {
			busy = true;
			let final: File;
			if (file.type.startsWith('image/') || (!file.type && IMAGE_EXT.test(file.name))) {
				final = await compress(file);
			} else if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
				// Re-label so the server's type check passes when the picker left the type empty.
				final = new File([file], file.name, { type: 'application/pdf' });
			} else {
				error = 'Nota harus berupa foto atau PDF.';
				return clear();
			}
			if (final.size > MAX_BYTES) {
				error = 'File terlalu besar (maks. 4 MB).';
				return clear();
			}
			const dt = new DataTransfer();
			dt.items.add(final);
			input.files = dt.files;
			camera.value = '';
			fileName = final.name;
			remove = false;
		} catch {
			error = 'Foto ini tidak bisa dibaca. Coba foto lain atau kirim sebagai PDF.';
			clear();
		} finally {
			busy = false;
		}
	}
</script>

<div role="group" aria-labelledby="{id}-label">
	<p class="label" id="{id}-label">Foto / File Nota (opsional)</p>
	{#if receiptEntryId && !fileName}
		<div class="mb-2 flex flex-wrap items-center gap-2">
			<a
				class="btn-ghost px-0"
				href={resolve('/nota/[entryId]', { entryId: receiptEntryId })}
				target="_blank"
				rel="noopener">Lihat nota</a
			>
			<label class="flex min-h-11 items-center gap-2 font-bold text-danger">
				<input
					type="checkbox"
					name="removeReceipt"
					value="1"
					bind:checked={remove}
					class="size-5"
				/>
				Hapus nota ini
			</label>
		</div>
	{/if}
	<div class="grid gap-2 sm:grid-cols-2">
		<button type="button" class="btn-secondary" disabled={busy} onclick={() => camera.click()}>
			<Icon name="camera" />Ambil Foto
		</button>
		<button type="button" class="btn-secondary" disabled={busy} onclick={() => input.click()}>
			<Icon name="image" />Pilih Foto / File
		</button>
	</div>
	<input
		bind:this={camera}
		type="file"
		accept="image/*"
		capture="environment"
		hidden
		onchange={() => onChange(camera)}
	/>
	<input
		bind:this={input}
		{id}
		name="receipt"
		type="file"
		accept="image/*,application/pdf"
		hidden
		onchange={() => onChange(input)}
	/>
	{#if busy}<p class="mt-1 text-sm font-semibold">Mengecilkan foto…</p>{/if}
	{#if fileName}
		<p class="mt-1 flex items-center gap-2 text-sm font-semibold break-all">
			Siap diunggah: {fileName}
			<button type="button" class="btn-ghost min-h-11 px-2" onclick={clear}>Batal</button>
		</p>
	{/if}
	{#if error}<p class="field-error">{error}</p>{/if}
</div>
