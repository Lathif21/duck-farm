import { describe, expect, it } from 'vitest';
import type { CashRow } from './cash';
import { groupCashRows } from './cash-groups';

const row = (
	id: string,
	date: string,
	categoryLabel: string,
	total: number,
	direction: 'IN' | 'OUT' = 'OUT'
): CashRow => ({
	id,
	date,
	direction,
	source: 'MANUAL',
	total,
	categoryId: null,
	categoryLabel,
	note: id,
	description: id,
	quantity: 100,
	unitPrice: total,
	hasReceipt: false,
	itemId: null,
	balance: 0
});

// Newest first, with "Beli Material" split by another category.
const rows = [
	row('m2', '2026-12-02', 'Beli Material', 8_925_000),
	row('p1', '2026-11-28', 'Pekerja', 700_000),
	row('m1', '2026-11-20', 'Beli Material', 5_000_000),
	row('modal', '2026-11-07', 'Modal Awal', 50_000_000, 'IN')
];

describe('groupCashRows (R-T7)', () => {
	it('makes one group per category with its total, latest date and rows in order', () => {
		const groups = groupCashRows(rows, 'date', 'desc');
		expect(groups.map((g) => [g.label, g.total, g.lastDate, g.rows.map((r) => r.id)])).toEqual([
			['Beli Material', 13_925_000, '2026-12-02', ['m2', 'm1']],
			['Pekerja', 700_000, '2026-11-28', ['p1']],
			['Modal Awal', 50_000_000, '2026-11-07', ['modal']]
		]);
	});

	it('takes the latest date also when rows are oldest first', () => {
		const groups = groupCashRows([...rows].reverse(), 'date', 'asc');
		expect(groups.find((g) => g.label === 'Beli Material')?.lastDate).toBe('2026-12-02');
	});

	it('orders by the latest date shown on the group, also oldest first', () => {
		// Beli Material has the oldest entry but also the newest one.
		const asc = [
			row('m1', '2026-11-06', 'Beli Material', 5_000_000),
			row('b1', '2026-11-12', 'Beli Batako', 380_000),
			row('p1', '2026-11-28', 'Pekerja', 700_000),
			row('m2', '2026-12-02', 'Beli Material', 8_925_000)
		];
		const dates = (rows: CashRow[], dir: 'asc' | 'desc') =>
			groupCashRows(rows, 'date', dir).map((g) => g.lastDate);
		expect(dates(asc, 'asc')).toEqual(['2026-11-12', '2026-11-28', '2026-12-02']);
		expect(dates([...asc].reverse(), 'desc')).toEqual(['2026-12-02', '2026-11-28', '2026-11-12']);
	});

	it('keeps income and expense apart when they share a category name', () => {
		const groups = groupCashRows(
			[
				row('a', '2026-11-07', 'Lain-lain', 1_000),
				row('b', '2026-11-07', 'Lain-lain', 2_000, 'IN')
			],
			'date',
			'desc'
		);
		expect(groups.map((g) => [g.key, g.total])).toEqual([
			['OUT:Lain-lain', 1_000],
			['IN:Lain-lain', 2_000]
		]);
	});

	it('orders by group total for Masuk/Keluar, the other direction last', () => {
		const labels = (sort: 'in' | 'out', dir: 'asc' | 'desc') =>
			groupCashRows(rows, sort, dir).map((g) => g.label);
		expect(labels('out', 'desc')).toEqual(['Beli Material', 'Pekerja', 'Modal Awal']);
		expect(labels('out', 'asc')).toEqual(['Pekerja', 'Beli Material', 'Modal Awal']);
		expect(labels('in', 'asc')[0]).toBe('Modal Awal');
	});
});
