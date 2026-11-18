import type { Warehouse, WarehouseStock } from '@/lib/erp-types';

export const warehouseLabel = (warehouse: Warehouse) => warehouse === 'FARM' ? 'Farm Warehouse' : 'Engineering Warehouse';

export function displaySubLocation(stock: Pick<WarehouseStock, 'warehouse' | 'subLocation'>): string {
  const value = stock.subLocation?.trim() || 'Unspecified';
  const combined = value.match(/^(?:Farm|Engineering) Warehouse\s*[·-]\s*(.+)$/i);
  if (combined) return combined[1].trim() || 'Unspecified';
  return value === 'Farm Warehouse' || value === 'Engineering Warehouse' ? 'Unspecified' : value;
}
