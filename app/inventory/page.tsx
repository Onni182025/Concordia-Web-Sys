'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { z } from 'zod';
import { Archive, BarChart3, Boxes, Eye, Filter, LineChart as LineChartIcon, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { CartesianGrid, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis, Cell } from 'recharts';
import type { InventoryLocation, Item, StockMovement, Warehouse, WarehouseStock } from '@/lib/erp-types';
import { archiveInventoryItem, bulkCreateInventoryItems, forceDeleteInventoryItem, getInventoryData, getInventoryListPage, getItemMovementHistory, restockInventory, saveInventoryItem } from '@/app/actions/erp-actions';
import { getInventoryLocations } from '@/app/actions/location-actions';
import { useAuth } from '@/hooks/use-auth';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { can, warehouseForRole } from '@/lib/rbac';
import { displaySubLocation, warehouseLabel } from '@/lib/stock-location';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import StockTransferDialog from './stock-transfer-dialog';
import { TablePagination } from '@/components/shared/table-pagination';

const itemSchema = z.object({
  name: z.string().trim().min(1, 'Item name is required'),
  code: z.string().trim().min(1, 'Item code is required'),
  category: z.string().trim().min(1, 'Category is required'),
  quantity: z.coerce.number().min(0, 'Quantity cannot be negative'),
  unit: z.string().trim().min(1, 'Unit is required'),
  reorderLevel: z.coerce.number().min(0, 'Reorder level cannot be negative'),
  locationId: z.string().trim().min(1, 'Select a location'),
  subLocationId: z.string().trim().min(1, 'Select a stock sub-location'),
});

type ItemForm = z.infer<typeof itemSchema>;
type Modal = 'add' | 'edit' | 'view' | 'restock' | null;
type InventoryRow = { item: Item; stock: WarehouseStock };
type InventoryColumnKey = 'itemCode' | 'name' | 'category' | 'location' | 'subLocation' | 'quantity' | 'unit' | 'reorderLevel' | 'status';
type InventoryColumn = { key: InventoryColumnKey; label: string; value: (row: InventoryRow) => string };

const inventoryColumns: InventoryColumn[] = [
  { key: 'itemCode', label: 'Item Code', value: row => row.item.code },
  { key: 'name', label: 'Name', value: row => row.item.name },
  { key: 'category', label: 'Category', value: row => row.item.category },
  { key: 'location', label: 'Location', value: row => row.stock.locationName },
  { key: 'subLocation', label: 'Sub-location', value: row => displaySubLocation(row.stock) },
  { key: 'quantity', label: 'Quantity', value: row => String(row.stock.quantity) },
  { key: 'unit', label: 'Unit', value: row => row.item.unit },
  { key: 'reorderLevel', label: 'Reorder Level', value: row => String(row.stock.minStockLevel) },
  { key: 'status', label: 'Status', value: row => row.item.status === 'ARCHIVED' ? 'Archived' : row.stock.quantity <= row.stock.minStockLevel ? 'Low stock' : 'Healthy' },
];

const chartColors = ['#059669', '#2563eb', '#d97706', '#dc2626', '#7c3aed', '#0891b2'];
const emptyForm: ItemForm = { name: '', code: '', category: '', quantity: 0, unit: 'pcs', reorderLevel: 0, locationId: '', subLocationId: '' };

export default function InventoryPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Item[]>([]);
  const [stocks, setStocks] = useState<WarehouseStock[]>([]);
  const [inventoryLoading, setInventoryLoading] = useState(true);
  const [stockLocations, setStockLocations] = useState<InventoryLocation[]>([]);
  const [issuanceTotals, setIssuanceTotals] = useState<Record<string, number>>({});
  const [query, setQuery] = useState('');
  const [location, setLocation] = useState<Warehouse | 'ALL'>('ALL');
  const [modal, setModal] = useState<Modal>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkRows, setBulkRows] = useState<ItemForm[]>([{ ...emptyForm }]);
  const [isBulkSaving, setIsBulkSaving] = useState(false);
  const [selected, setSelected] = useState<Item | null>(null);
  const [itemMovements, setItemMovements] = useState<StockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(0);
  const [form, setForm] = useState<ItemForm>(emptyForm);
  const [restock, setRestock] = useState({ quantity: '', documentNumber: '', supplier: '', remarks: '', locationId: '', subLocationId: '' });
  const [inventoryPageRows, setInventoryPageRows] = useState<Array<{ item: Item; stock: WarehouseStock }>>([]);
  const [listPage, setListPage] = useState(1);
  const [listTotal, setListTotal] = useState(0);
  const [columnFilters, setColumnFilters] = useState<Partial<Record<InventoryColumnKey, string[]>>>({});
  const [archiveTarget, setArchiveTarget] = useState<Item | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Item | null>(null);
  const [confirmationCode, setConfirmationCode] = useState('');
  const [isItemMutationPending, setIsItemMutationPending] = useState(false);

  const isAdmin = can(user?.role, 'inventory:manage', user?.permissions);
  const isSystemAdmin = user?.role === 'ADMIN' || user?.role === 'SUPER_ADMIN';
  const canViewInventory = can(user?.role, 'inventory:view', user?.permissions);
  const restrictedLocation: Warehouse | null = warehouseForRole(user?.role);
  const canArchiveItems = isSystemAdmin || Boolean(restrictedLocation);
  const visibleLocation = restrictedLocation || location;
  const refresh = useCallback(async () => {
    if (!user?.id || !canViewInventory) return;
    setInventoryLoading(true);
    try {
      const [inventoryResult, locationsResult] = await Promise.allSettled([
        getInventoryData(user.id),
        getInventoryLocations(user.id),
      ]);

      if (inventoryResult.status === 'fulfilled') {
        setItems(inventoryResult.value.items);
        setStocks(inventoryResult.value.stocks);
        setIssuanceTotals(inventoryResult.value.issuanceTotals);
      } else {
        toast({
          title: 'Unable to load inventory data',
          description: inventoryResult.reason instanceof Error ? inventoryResult.reason.message : 'Database operation failed.',
          variant: 'destructive',
        });
      }

      if (locationsResult.status === 'fulfilled') {
        setStockLocations(locationsResult.value);
      } else {
        toast({
          title: 'Unable to load stock locations',
          description: locationsResult.reason instanceof Error ? locationsResult.reason.message : 'Database operation failed.',
          variant: 'destructive',
        });
      }
    } finally {
      setInventoryLoading(false);
    }
  }, [canViewInventory, user?.id]);

  useEffect(() => { if (user?.id) void refresh().catch(error => toast({ title: 'Unable to refresh inventory', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' })); }, [refresh, user?.id]);

  const reloadInventoryPage = useCallback(async () => {
    if (!user?.id || !canViewInventory) return;
    const result = await getInventoryListPage({ page: listPage, search: query, warehouse: visibleLocation }, user.id);
    setInventoryPageRows(result.rows);
    setListTotal(result.total);
  }, [canViewInventory, listPage, query, user?.id, visibleLocation]);

  useEffect(() => {
    void reloadInventoryPage().catch(error => toast({ title: 'Unable to load stock items', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' }));
  }, [reloadInventoryPage]);

  useEffect(() => {
    if (modal !== 'view' || !selected) return;
    setHistoryLoading(true);
    if (!user?.id) return;
    void getItemMovementHistory(selected.id, historyPage, user.id)
      .then(result => { setItemMovements(result.rows); setHistoryTotal(result.total); })
      .catch(error => toast({ title: 'Unable to load transaction history', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' }))
      .finally(() => setHistoryLoading(false));
  }, [historyPage, modal, selected, user?.id]);

  const rows = useMemo(() => items.flatMap(item => stocks
    .filter(stock => stock.itemId === item.id && (visibleLocation === 'ALL' || stock.warehouse === visibleLocation))
    .filter(stock => !(stock.quantity === 0 && displaySubLocation(stock).toLocaleLowerCase() === 'unspecified'))
    .map(stock => ({ item, stock }))), [items, stocks, visibleLocation]);
  const filterOptions = useMemo(() => {
    const distinctValues = (column: InventoryColumnKey) => {
      const definition = inventoryColumns.find(value => value.key === column);
      const values = Array.from(new Set(rows.map(row => definition?.value(row) || '')));
      return values.sort((left, right) => column === 'quantity' || column === 'reorderLevel'
        ? Number(left) - Number(right)
        : left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));
    };
    return {
      itemCode: distinctValues('itemCode'),
      name: distinctValues('name'),
      category: distinctValues('category'),
      location: distinctValues('location'),
      subLocation: distinctValues('subLocation'),
      quantity: distinctValues('quantity'),
      unit: distinctValues('unit'),
      reorderLevel: distinctValues('reorderLevel'),
      status: distinctValues('status'),
    };
  }, [rows]);
  const updateColumnFilter = (key: InventoryColumnKey, values: string[]) => {
    setColumnFilters(current => {
      const next = { ...current };
      if (values.length === 0) delete next[key];
      else next[key] = values;
      return next;
    });
  };
  const filteredRows = useMemo(() => inventoryPageRows.filter(row =>
    inventoryColumns.every(column => {
      const selectedValues = columnFilters[column.key];
      return !selectedValues?.length || selectedValues.includes(column.value(row));
    }),
  ), [columnFilters, inventoryPageRows]);
  const activeColumnFilterCount = Object.values(columnFilters).filter(values => Boolean(values?.length)).length;
  const hasActiveFilters = activeColumnFilterCount > 0 || Boolean(query) || (!restrictedLocation && location !== 'ALL');
  const clearAllFilters = () => {
    setColumnFilters({});
    setQuery('');
    if (!restrictedLocation) setLocation('ALL');
    setListPage(1);
  };
  const totalItems = rows.length;
  const lowStocks = rows.filter(row => row.stock.quantity <= row.stock.minStockLevel).length;
  const topItems = Object.values(rows.reduce<Record<string, { name: string; quantity: number }>>((acc, row) => { acc[row.item.id] = { name: row.item.name, quantity: (acc[row.item.id]?.quantity || 0) + row.stock.quantity }; return acc; }, {})).sort((a, b) => b.quantity - a.quantity).slice(0, 8);
  const categoryData = Object.values(rows.reduce<Record<string, { name: string; value: number }>>((acc, row) => { acc[row.item.category] = { name: row.item.category, value: (acc[row.item.category]?.value || 0) + row.stock.quantity }; return acc; }, {}));

  const openAdd = () => {
    const targetLocation = stockLocations.find(location => location.warehouse === (restrictedLocation || 'ENGINEERING'));
    setSelected(null);
    setForm({ ...emptyForm, locationId: targetLocation?.id || '', subLocationId: '' });
    setModal('add');
  };
  const openEdit = (item: Item, stock: WarehouseStock) => {
    setSelected(item);
    setForm({ name: item.name, code: item.code, category: item.category, quantity: stock.quantity, unit: item.unit, reorderLevel: stock.minStockLevel, locationId: stock.locationId, subLocationId: stock.subLocationId });
    setModal('edit');
  };
  const openRestock = (item: Item, stock: WarehouseStock) => {
    setSelected(item);
    setRestock({
      quantity: '',
      documentNumber: '',
      supplier: '',
      remarks: '',
      locationId: stock.locationId,
      subLocationId: stock.subLocationId,
    });
    setModal('restock');
  };
  const openView = (item: Item) => {
    setSelected(item);
    setItemMovements([]);
    setHistoryTotal(0);
    setHistoryPage(1);
    setModal('view');
  };

  const saveItem = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = itemSchema.safeParse(form);
    if (!parsed.success) { toast({ title: 'Check the item details', description: parsed.error.issues[0].message, variant: 'destructive' }); return; }
    const selectedLocation = stockLocations.find(location => location.id === parsed.data.locationId);
    const selectedSubLocation = selectedLocation?.subLocations.find(value => value.id === parsed.data.subLocationId);
    if (!selectedLocation || !selectedSubLocation || (restrictedLocation && selectedLocation.warehouse !== restrictedLocation)) { toast({ title: 'Unauthorized location', description: 'Your role can only manage its assigned warehouse and saved sub-locations.', variant: 'destructive' }); return; }
    try {
      if (!user) throw new Error('You must be signed in.');
      const item = await saveInventoryItem({ id: selected?.id, ...parsed.data, description: selected?.description || '', createdBy: user.name, userId: user.id });
      await refresh(); setModal(null);
      toast({ title: selected ? 'Item updated' : 'Stock item added', description: `${item.name} is tracked at ${selectedLocation.name} · ${selectedSubLocation.name}.` });
    } catch (error) { toast({ title: 'Unable to save item', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' }); }
  };

  const updateBulkRow = (index: number, key: keyof ItemForm, value: string) => {
    setBulkRows(current => current.map((row, rowIndex) => rowIndex !== index ? row : {
      ...row,
      [key]: key === 'quantity' || key === 'reorderLevel' ? Number(value) : value,
      ...(key === 'locationId' ? { subLocationId: '' } : {}),
    }));
  };

  const submitBulk = async (event: React.FormEvent) => {
    event.preventDefault();
    if (bulkRows.length === 0) {
      toast({ title: 'No stock items to save', description: 'Add at least one row and try again.', variant: 'destructive' });
      return;
    }
    if (!user?.id) {
      toast({ title: 'Unable to save stock items', description: 'You must be signed in.', variant: 'destructive' });
      return;
    }
    setIsBulkSaving(true);
    try {
      const result = await bulkCreateInventoryItems({ rows: bulkRows, userId: user.id });
      const errors = result.errors;
      if (result.createdCount > 0) {
        await refresh();
        setBulkOpen(false);
        const targetLocation = stockLocations.find(location => location.warehouse === (restrictedLocation || 'ENGINEERING'));
        setBulkRows([{ ...emptyForm, locationId: targetLocation?.id || '', subLocationId: targetLocation?.subLocations[0]?.id || '' }]);
      }
      toast({
        title: `Saved ${result.createdCount} stock item${result.createdCount === 1 ? '' : 's'}`,
        description: errors.length ? errors.map(error => `Row ${error.row}: ${error.message}`).join(' · ') : 'All valid rows were saved successfully.',
        variant: errors.length ? 'destructive' : 'default',
      });
    } catch (error) {
      toast({ title: 'Unable to save stock items', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' });
    } finally {
      setIsBulkSaving(false);
    }
  };

  const saveRestock = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selected) return;
    const quantity = Number(restock.quantity);
    if (!Number.isFinite(quantity) || quantity <= 0 || !restock.documentNumber.trim() || !restock.supplier.trim()) { toast({ title: 'Incomplete restock details', description: 'Enter a positive quantity, document number, and supplier.', variant: 'destructive' }); return; }
    const targetLocation = stockLocations.find(location => location.id === restock.locationId);
    const targetSubLocation = targetLocation?.subLocations.find(value => value.id === restock.subLocationId);
    if (!targetLocation || !targetSubLocation) { toast({ title: 'Incomplete restock details', description: 'Select a saved location and sub-location.', variant: 'destructive' }); return; }
    try {
      if (!user) throw new Error('You must be signed in.');
      await restockInventory({ itemId: selected.id, locationId: targetLocation.id, subLocationId: targetSubLocation.id, quantity, documentNumber: restock.documentNumber.trim(), supplier: restock.supplier.trim(), remarks: restock.remarks.trim(), createdBy: user.name, userId: user.id });
      await refresh(); setRestock({ quantity: '', documentNumber: '', supplier: '', remarks: '', locationId: targetLocation.id, subLocationId: targetSubLocation.id }); setModal(null);
      toast({ title: 'Stock replenished', description: `${quantity} ${selected.unit} added to ${targetLocation.name} · ${targetSubLocation.name}.` });
    } catch (error) { toast({ title: 'Unable to restock', description: error instanceof Error ? error.message : 'Database operation failed.', variant: 'destructive' }); }
  };

  const archiveItem = async () => {
    if (!archiveTarget) return;
    setIsItemMutationPending(true);
    try {
      if (!user) throw new Error('You must be signed in.');
      await archiveInventoryItem(archiveTarget.id, user.id);
      await refresh();
      await reloadInventoryPage();
      toast({ title: 'Item archived', description: `${archiveTarget.code} is no longer available for new stock or requests.` });
      setArchiveTarget(null);
    } catch (error) {
      toast({ title: 'Unable to archive item', description: error instanceof Error ? error.message : 'The item could not be archived.', variant: 'destructive' });
    } finally {
      setIsItemMutationPending(false);
    }
  };
  const permanentlyDeleteItem = async () => {
    if (!deleteTarget || !user) return;
    setIsItemMutationPending(true);
    try {
      const result = await forceDeleteInventoryItem(deleteTarget.id, confirmationCode, user.id);
      if (!result.ok) {
        toast({ title: 'Unable to permanently delete item', description: result.error, variant: 'destructive' });
        return;
      }
      await refresh();
      await reloadInventoryPage();
      toast({ title: 'Item permanently deleted', description: `${deleteTarget.code} and its removable stock history were deleted.` });
      setDeleteTarget(null);
      setConfirmationCode('');
    } catch (error) {
      toast({ title: 'Unable to permanently delete item', description: error instanceof Error ? error.message : 'The item could not be deleted.', variant: 'destructive' });
    } finally {
      setIsItemMutationPending(false);
    }
  };
  const totalIssuance = (itemId: string) => issuanceTotals[itemId] || 0;
  const selectableLocations = stockLocations.filter(location => !restrictedLocation || location.warehouse === restrictedLocation);
  const defaultLocation = selectableLocations.find(location => location.warehouse === (restrictedLocation || 'ENGINEERING'));
  const restockLocation = stockLocations.find(location => location.id === restock.locationId);
  const restockSubLocations = restockLocation?.subLocations || [];

  if (user && !canViewInventory) return <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-900"><h1 className="text-xl font-bold">Access Restricted</h1><p className="mt-2 text-sm">Your role does not have permission to view inventory.</p></div>;

  return <div className="space-y-6 pb-10">
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between"><div><p className="text-sm font-semibold uppercase tracking-widest text-emerald-600">Warehouse control</p><h1 className="text-3xl font-bold tracking-tight text-neutral-900">Inventory Management</h1><p className="mt-1 text-sm text-neutral-500">Separate, auditable stock for Farm and Engineering warehouses.</p></div><div className="flex flex-wrap gap-3">{user && can(user.role, 'inventory:transfer', user.permissions) && <StockTransferDialog items={items} stocks={stocks} performedBy={user.name} userId={user.id} restrictedSource={restrictedLocation} onSuccess={refresh} />}{isAdmin && <><Button onClick={openAdd} className="bg-emerald-600 text-white hover:bg-emerald-700"><Plus className="mr-2 h-4 w-4" />Add New Stock Item</Button><Button variant="outline" onClick={() => { setBulkRows([{ ...emptyForm, locationId: defaultLocation?.id || '', subLocationId: defaultLocation?.subLocations[0]?.id || '' }]); setBulkOpen(true); }}>Bulk Add Stock Items</Button></>}</div></div>
    <div className="grid gap-4 md:grid-cols-2"><MetricCard title="Total Items" value={inventoryLoading ? '—' : totalItems.toLocaleString()} icon={Boxes} /><MetricCard title="Low Stocks" value={inventoryLoading ? '—' : lowStocks.toString()} icon={BarChart3} danger={!inventoryLoading && lowStocks > 0} /></div>
    <div className="grid gap-4 xl:grid-cols-[1.5fr_1fr]">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><LineChartIcon className="h-4 w-4 text-emerald-600" />Top Items by Quantity</CardTitle></CardHeader>
        <CardContent className="h-72">
          {inventoryLoading ? <div className="flex h-full items-center justify-center text-sm text-neutral-500">Loading stock data…</div> : topItems.length > 0 ? <ResponsiveContainer width="100%" height="100%">
            <LineChart data={topItems} margin={{ left: 8, right: 16, top: 8, bottom: 36 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
              <XAxis dataKey="name" angle={-25} textAnchor="end" height={60} tick={{ fontSize: 10 }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
              <Tooltip />
              <Line type="monotone" dataKey="quantity" stroke="#059669" strokeWidth={3} dot={{ r: 4 }} />
            </LineChart>
          </ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-neutral-500">No stock data available yet.</div>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Units by Category</CardTitle></CardHeader>
        <CardContent className="h-72">
          {inventoryLoading ? <div className="flex h-full items-center justify-center text-sm text-neutral-500">Loading category data…</div> : categoryData.length > 0 ? <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={categoryData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={88} label>
                {categoryData.map((entry, index) => <Cell key={entry.name} fill={chartColors[index % chartColors.length]} />)}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer> : <div className="flex h-full items-center justify-center text-sm text-neutral-500">No category stock data available yet.</div>}
        </CardContent>
      </Card>
    </div>
    <div className="flex flex-col gap-3 rounded-xl border bg-white p-4 shadow-sm md:flex-row"><div className="flex flex-1 items-center gap-2"><Search className="h-4 w-4 text-neutral-400" /><Input value={query} onChange={event => { setQuery(event.target.value); setListPage(1); }} placeholder="Search item code, name, or category" className="border-0 shadow-none focus-visible:ring-0" />{query && <Button type="button" variant="ghost" size="icon" aria-label="Clear item search" onClick={() => { setQuery(''); setListPage(1); }}><X className="h-4 w-4" /></Button>}</div><Select value={visibleLocation} onValueChange={value => { setLocation(value as Warehouse | 'ALL'); setListPage(1); }} disabled={Boolean(restrictedLocation)}><SelectTrigger className="w-full md:w-56"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="ALL">All Locations</SelectItem><SelectItem value="FARM">Farm Warehouse</SelectItem><SelectItem value="ENGINEERING">Engineering Warehouse</SelectItem></SelectContent></Select></div>
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-3">
        <CardTitle className="text-base">Stock Items <span className="font-normal text-neutral-400">({listTotal.toLocaleString()} location records)</span></CardTitle>
        <Button type="button" variant="outline" size="sm" onClick={clearAllFilters} disabled={!hasActiveFilters}>
          <X className="mr-2 h-4 w-4" />Clear all filters
        </Button>
      </CardHeader>
      <CardContent className="p-0">
        <Table>
          <TableHeader>
            <TableRow>
              {inventoryColumns.map(column => (
                <TableHead key={column.key} className={column.key === 'quantity' || column.key === 'reorderLevel' ? 'text-right' : undefined}>
                  <div className={`flex items-center gap-1 ${column.key === 'quantity' || column.key === 'reorderLevel' ? 'justify-end' : ''}`}>
                    <span>{column.label}</span>
                    <InventoryColumnFilter
                      label={column.label}
                      values={filterOptions[column.key]}
                      selectedValues={columnFilters[column.key] || []}
                      onChange={values => updateColumnFilter(column.key, values)}
                    />
                  </div>
                </TableHead>
              ))}
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredRows.length === 0 ? (
              <TableRow><TableCell colSpan={10} className="py-10 text-center text-neutral-400">No stock items found.</TableCell></TableRow>
            ) : filteredRows.map(({ item, stock }) => (
              <TableRow key={stock.id}>
                <TableCell className="font-mono text-sm">{item.code}</TableCell>
                <TableCell className="font-semibold text-neutral-900">{item.name}{item.status === 'ARCHIVED' && <Badge className="ml-2 border border-amber-200 bg-amber-50 text-amber-800">Archived</Badge>}</TableCell>
                <TableCell>{item.category}</TableCell>
                <TableCell><Badge variant="outline" className={stock.warehouse === 'FARM' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}>{stock.locationName}</Badge></TableCell>
                <TableCell><Badge variant="outline" className="border-emerald-200 bg-emerald-50 text-emerald-800">{displaySubLocation(stock)}</Badge></TableCell>
                <TableCell className="text-right font-semibold">{stock.quantity}</TableCell>
                <TableCell>{item.unit}</TableCell>
                <TableCell className="text-right text-neutral-500">{stock.minStockLevel}</TableCell>
                <TableCell>{item.status === 'ARCHIVED' ? <Badge className="border border-amber-200 bg-amber-50 text-amber-800">Archived</Badge> : stock.quantity <= stock.minStockLevel ? <Badge className="bg-red-100 text-red-700">Low stock</Badge> : <Badge className="bg-emerald-100 text-emerald-700">Healthy</Badge>}</TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button variant="ghost" size="icon" title="View stock" onClick={() => openView(item)}><Eye className="h-4 w-4" /></Button>
                    {isAdmin && item.status === 'ACTIVE' && <>
                      <Button variant="ghost" size="icon" title="Edit item" onClick={() => openEdit(item, stock)}><Pencil className="h-4 w-4" /></Button>
                      <Button variant="ghost" size="icon" title="Restock" onClick={() => openRestock(item, stock)}><Plus className="h-4 w-4" /></Button>
                    </>}
                    {canArchiveItems && item.status === 'ACTIVE' && <Button type="button" variant="outline" size="sm" title="Archive item" onClick={() => setArchiveTarget(item)}><Archive className="mr-1.5 h-4 w-4 text-amber-700" />Archive</Button>}
                    {isSystemAdmin && <Button type="button" variant="destructive" size="sm" title="Delete permanently" onClick={() => { setDeleteTarget(item); setConfirmationCode(''); }}><Trash2 className="mr-1.5 h-4 w-4" />Delete permanently</Button>}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
      <TablePagination page={listPage} pageSize={20} total={listTotal} onPageChange={setListPage} />
    </Card>
    <Dialog open={modal === 'add' || modal === 'edit'} onOpenChange={open => !open && setModal(null)}><DialogContent><DialogHeader><DialogTitle>{modal === 'edit' ? 'Edit Stock Item' : 'Add New Stock Item'}</DialogTitle><DialogDescription>Maintain the item master and its selected location balance.</DialogDescription></DialogHeader><ItemForm form={form} setForm={setForm} locations={selectableLocations} disableLocationChange={modal === 'edit'} onSubmit={saveItem} submitLabel={modal === 'edit' ? 'Save Changes' : 'Add Stock Item'} /></DialogContent></Dialog>
    <Dialog open={bulkOpen} onOpenChange={open => { if (!isBulkSaving) setBulkOpen(open); }}>
      <DialogContent className="max-h-[90vh] max-w-6xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Add Stock Items</DialogTitle>
          <DialogDescription>Enter up to 100 items. Valid rows are saved together in one transaction; invalid rows are reported individually.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submitBulk} className="space-y-4">
          {bulkRows.map((row, index) => {
            const subLocations = selectableLocations.find(location => location.id === row.locationId)?.subLocations || [];
            return <div key={index} className="grid gap-3 rounded-lg border bg-neutral-50 p-3 md:grid-cols-4">
              <Field label={`Row ${index + 1} · Item Name *`}><Input value={row.name} onChange={event => updateBulkRow(index, 'name', event.target.value)} /></Field>
              <Field label="Item Code *"><Input value={row.code} onChange={event => updateBulkRow(index, 'code', event.target.value)} /></Field>
              <Field label="Category *"><Input value={row.category} onChange={event => updateBulkRow(index, 'category', event.target.value)} /></Field>
              <Field label="Quantity *"><Input type="number" min="0" step="any" value={row.quantity} onChange={event => updateBulkRow(index, 'quantity', event.target.value)} /></Field>
              <Field label="Unit *"><Input value={row.unit} onChange={event => updateBulkRow(index, 'unit', event.target.value)} /></Field>
              <Field label="Reorder Level *"><Input type="number" min="0" step="any" value={row.reorderLevel} onChange={event => updateBulkRow(index, 'reorderLevel', event.target.value)} /></Field>
              <Field label="Location *"><Select value={row.locationId} onValueChange={value => updateBulkRow(index, 'locationId', value)}><SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger><SelectContent>{selectableLocations.map(location => <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>)}</SelectContent></Select></Field>
              <div className="flex items-end gap-2"><Field label="Sub-location *"><Select value={row.subLocationId} onValueChange={value => updateBulkRow(index, 'subLocationId', value)}><SelectTrigger><SelectValue placeholder="Select sub-location" /></SelectTrigger><SelectContent>{subLocations.map(value => <SelectItem key={value.id} value={value.id}>{value.name}</SelectItem>)}</SelectContent></Select></Field><Button type="button" variant="ghost" size="icon" aria-label={`Remove row ${index + 1}`} disabled={bulkRows.length === 1} onClick={() => setBulkRows(current => current.filter((_, rowIndex) => rowIndex !== index))}><Trash2 className="h-4 w-4 text-red-600" /></Button></div>
            </div>;
          })}
          <div className="flex flex-wrap justify-between gap-2">
            <Button type="button" variant="outline" disabled={bulkRows.length >= 100} onClick={() => setBulkRows(current => [...current, { ...emptyForm, locationId: defaultLocation?.id || '', subLocationId: '' }])}><Plus className="mr-2 h-4 w-4" />Add Row</Button>
            <DialogFooter><Button type="button" variant="outline" onClick={() => setBulkOpen(false)} disabled={isBulkSaving}>Cancel</Button><Button type="submit" className="bg-emerald-600 text-white hover:bg-emerald-700" disabled={isBulkSaving}>{isBulkSaving ? 'Saving…' : `Save ${bulkRows.length} Rows`}</Button></DialogFooter>
          </div>
        </form>
      </DialogContent>
    </Dialog>
    <Dialog open={modal === 'restock'} onOpenChange={open => !open && setModal(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>Restock {selected?.name}</DialogTitle><DialogDescription>Record the source document and supplier for this stock addition.</DialogDescription></DialogHeader>
        <form onSubmit={saveRestock} className="space-y-4">
          <Field label="Location *">
            <Select value={restock.locationId} onValueChange={value => {
              const nextLocation = selectableLocations.find(location => location.id === value);
              setRestock(current => ({ ...current, locationId: value, subLocationId: nextLocation?.subLocations[0]?.id || '' }));
            }}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{selectableLocations.map(location => <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Sub-location *">
            <Select value={restock.subLocationId} onValueChange={value => setRestock(current => ({ ...current, subLocationId: value }))}>
              <SelectTrigger><SelectValue placeholder="Select sub-location" /></SelectTrigger>
              <SelectContent>{restockSubLocations.map(value => <SelectItem key={value.id} value={value.id}>{value.name}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          <Field label="Quantity to Add *"><Input type="number" min="0.01" step="any" value={restock.quantity} onChange={event => setRestock({ ...restock, quantity: event.target.value })} /></Field>
          <Field label="Unit"><Input value={selected?.unit || ''} disabled /></Field>
          <Field label="Reference / Document No. *"><Input value={restock.documentNumber} onChange={event => setRestock({ ...restock, documentNumber: event.target.value })} placeholder="DR-2026-0001" /></Field>
          <Field label="Supplier *"><Input value={restock.supplier} onChange={event => setRestock({ ...restock, supplier: event.target.value })} /></Field>
          <Field label="Remarks"><Textarea value={restock.remarks} onChange={event => setRestock({ ...restock, remarks: event.target.value })} /></Field>
          <DialogFooter><Button type="submit" className="bg-emerald-600 text-white hover:bg-emerald-700">Record Restock</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
    <Dialog open={modal === 'view'} onOpenChange={open => !open && setModal(null)}>
      <DialogContent className="max-w-6xl">
        <DialogHeader><DialogTitle>Stock Details</DialogTitle><DialogDescription>Current stock summary and transaction history for this item.</DialogDescription></DialogHeader>
        {selected && <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 text-sm md:grid-cols-3">
            <Detail label="Item Name" value={selected.name} />
            <Detail label="Item Code" value={selected.code} />
            <Detail label="Category" value={selected.category} />
            <Detail label="Unit" value={selected.unit} />
            <Detail label="Item Status" value={selected.status === 'ARCHIVED' ? 'Archived' : 'Active'} />
            <Detail label="Total Issuance" value={`${totalIssuance(selected.id)} ${selected.unit}`} />
            {stocks.filter(stock => stock.itemId === selected.id).flatMap(stock => [
              <Detail key={`${stock.id}-location`} label="Location" value={stock.locationName} />,
              <Detail key={`${stock.id}-sub-location`} label="Sub-location" value={displaySubLocation(stock)} />,
              <Detail key={`${stock.id}-balance`} label={`${warehouseLabel(stock.warehouse)} Stock`} value={`${stock.quantity} ${selected.unit} (reorder at ${stock.minStockLevel})`} />,
            ])}
          </div>
          <section className="space-y-3">
            <div><h3 className="font-semibold text-neutral-900">Transaction History</h3><p className="text-sm text-neutral-500">Latest stock transactions for {selected.code}.</p></div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader><TableRow><TableHead>Date &amp; Time</TableHead><TableHead>Movement Type</TableHead><TableHead>Warehouse</TableHead><TableHead className="text-right">Quantity Change</TableHead><TableHead className="text-right">Quantity After</TableHead><TableHead>Reference</TableHead><TableHead>Performed By</TableHead><TableHead>Remarks</TableHead></TableRow></TableHeader>
                <TableBody>
                  {historyLoading ? <TableRow><TableCell colSpan={8} className="py-8 text-center text-neutral-500">Loading transactions…</TableCell></TableRow> : itemMovements.length === 0 ? <TableRow><TableCell colSpan={8} className="py-8 text-center text-neutral-500">No transactions yet</TableCell></TableRow> : itemMovements.map(move => <TableRow key={move.id}><TableCell className="whitespace-nowrap text-xs text-neutral-500">{new Date(move.createdAt).toLocaleString()}</TableCell><TableCell><Badge className={cn('border', move.type === 'RECEIVING' ? 'border-emerald-200 bg-emerald-100 text-emerald-800' : move.type === 'ISSUANCE' ? 'border-amber-200 bg-amber-100 text-amber-800' : move.type === 'TRANSFER' ? 'border-purple-200 bg-purple-100 text-purple-800' : move.type === 'RESTOCK' ? 'border-blue-200 bg-blue-100 text-blue-800' : 'border-neutral-200 bg-neutral-100 text-neutral-700')}>{move.type.replace(/_/g, ' ')}</Badge></TableCell><TableCell><Badge variant="outline" className={move.warehouse === 'FARM' ? 'border-blue-200 bg-blue-50 text-blue-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}>{move.warehouse === 'FARM' ? 'Farm' : 'Engineering'}</Badge></TableCell><TableCell className={cn('text-right font-semibold', move.quantity >= 0 ? 'text-emerald-700' : 'text-red-600')}>{move.quantity >= 0 ? '+' : ''}{move.quantity} {selected.unit}</TableCell><TableCell className="text-right font-semibold">{move.quantityAfter} {selected.unit}</TableCell><TableCell><p className="text-xs text-neutral-500">{move.referenceType}</p><p className="font-medium">{move.documentNumber || move.referenceId || '-'}</p></TableCell><TableCell>{move.createdBy}</TableCell><TableCell className="max-w-48 text-sm text-neutral-600">{move.remarks || '—'}</TableCell></TableRow>)}
                </TableBody>
              </Table>
            </div>
            <TablePagination page={historyPage} pageSize={5} total={historyTotal} onPageChange={setHistoryPage} />
          </section>
        </div>}
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(archiveTarget)} onOpenChange={open => !open && !isItemMutationPending && setArchiveTarget(null)}>
      <DialogContent>
        <DialogHeader><DialogTitle>Archive inventory item?</DialogTitle><DialogDescription>{archiveTarget ? `${archiveTarget.code} — ${archiveTarget.name} will be hidden from new stock and request selections. Existing stock and history will remain.` : ''}</DialogDescription></DialogHeader>
        <DialogFooter><Button type="button" variant="outline" onClick={() => setArchiveTarget(null)} disabled={isItemMutationPending}>Cancel</Button><Button type="button" className="bg-emerald-700 text-white hover:bg-emerald-800" onClick={() => void archiveItem()} disabled={isItemMutationPending}>{isItemMutationPending ? 'Archiving…' : 'Archive item'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={Boolean(deleteTarget)} onOpenChange={open => { if (!open && !isItemMutationPending) { setDeleteTarget(null); setConfirmationCode(''); } }}>
      <DialogContent>
        <DialogHeader><DialogTitle className="text-red-700">Delete item permanently?</DialogTitle><DialogDescription className="space-y-2">
          <span className="block font-semibold text-red-700">Use only for true mistakes or test data. This permanently removes stock and history and cannot be undone.</span>
          <span className="block">Stock balances, movements, and related request links for this item will be removed. Items linked to receiving reports cannot be deleted.</span>
          <span className="block">Type the Item Code <strong>{deleteTarget?.code}</strong> to confirm.</span>
        </DialogDescription></DialogHeader>
        <Input aria-label="Confirm item code" value={confirmationCode} onChange={event => setConfirmationCode(event.target.value)} placeholder={deleteTarget?.code || 'Item Code'} autoComplete="off" />
        <DialogFooter><Button type="button" variant="outline" onClick={() => { setDeleteTarget(null); setConfirmationCode(''); }} disabled={isItemMutationPending}>Cancel</Button><Button type="button" variant="destructive" onClick={() => void permanentlyDeleteItem()} disabled={isItemMutationPending || confirmationCode !== deleteTarget?.code}>{isItemMutationPending ? 'Deleting…' : 'Delete permanently'}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}

function InventoryColumnFilter({
  label,
  values,
  selectedValues,
  onChange,
}: {
  label: string;
  values: string[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const visibleValues = values.filter(value => value.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const isActive = selectedValues.length > 0;

  const toggleValue = (value: string, checked: boolean) => {
    const current = selectedValues.length > 0 ? selectedValues : values;
    const next = new Set(current);
    if (checked) next.add(value);
    else next.delete(value);
    onChange(values.every(option => next.has(option)) ? [] : Array.from(next));
  };

  const selectVisibleValues = () => {
    if (!search) {
      onChange([]);
      return;
    }
    const next = new Set(selectedValues);
    visibleValues.forEach(value => next.add(value));
    onChange(values.every(option => next.has(option)) ? [] : Array.from(next));
  };

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`${label} column filter${isActive ? ' (active)' : ''}`}
          aria-pressed={isActive}
          className={cn('relative h-7 w-7 shrink-0', isActive ? 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100' : 'text-neutral-400')}
        >
          <Filter className="h-3.5 w-3.5" />
          {isActive && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-600" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} className="w-72 max-w-[calc(100vw-2rem)] p-3">
        <div className="flex items-center gap-2 rounded-md border px-2">
          <Search className="h-4 w-4 shrink-0 text-neutral-400" />
          <Input
            aria-label={`Search ${label} filter values`}
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder={`Search ${label}`}
            className="h-9 border-0 px-0 shadow-none focus-visible:ring-0"
          />
        </div>
        <div className="flex items-center justify-between py-2 text-xs">
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-emerald-700" onClick={selectVisibleValues}>Select All</Button>
          <Button type="button" variant="link" size="sm" className="h-auto p-0 text-neutral-500" onClick={() => onChange([])}>Clear</Button>
        </div>
        <div className="max-h-64 space-y-1 overflow-y-auto border-y py-2">
          {visibleValues.length === 0 ? (
            <p className="px-2 py-4 text-center text-sm text-neutral-500">No matching values</p>
          ) : visibleValues.map(value => (
            <label key={value} className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-emerald-50">
              <Checkbox
                checked={selectedValues.length === 0 || selectedValues.includes(value)}
                onCheckedChange={checked => toggleValue(value, checked === true)}
              />
              <span className="min-w-0 flex-1 truncate" title={value}>{value || '(Empty)'}</span>
            </label>
          ))}
        </div>
        <p className="pt-2 text-xs text-neutral-500">{values.length} unique value{values.length === 1 ? '' : 's'}</p>
      </PopoverContent>
    </Popover>
  );
}

function MetricCard({ title, value, icon: Icon, danger }: { title: string; value: string; icon: typeof Boxes; danger?: boolean }) { return <Card><CardContent className="flex items-center justify-between p-6"><div><p className="text-sm font-medium text-neutral-500">{title}</p><p className={cn('mt-2 text-3xl font-bold', danger ? 'text-red-600' : 'text-neutral-900')}>{value}</p></div><div className={cn('rounded-xl p-3', danger ? 'bg-red-50 text-red-600' : 'bg-emerald-50 text-emerald-600')}><Icon className="h-6 w-6" /></div></CardContent></Card>; }
function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div className="space-y-1.5"><label className="text-xs font-semibold uppercase tracking-wide text-neutral-600">{label}</label>{children}</div>; }
function Detail({ label, value }: { label: string; value: string }) { return <div className="rounded-lg border bg-neutral-50 p-3"><p className="text-xs text-neutral-500">{label}</p><p className="mt-1 font-semibold text-neutral-900">{value}</p></div>; }
function ItemForm({ form, setForm, locations, disableLocationChange, onSubmit, submitLabel }: { form: ItemForm; setForm: (form: ItemForm) => void; locations: InventoryLocation[]; disableLocationChange: boolean; onSubmit: (event: React.FormEvent) => void; submitLabel: string }) {
  const update = (key: keyof ItemForm, value: string) => setForm({ ...form, [key]: key === 'quantity' || key === 'reorderLevel' ? Number(value) : value });
  const subLocations = locations.find(location => location.id === form.locationId)?.subLocations || [];
  return <form onSubmit={onSubmit} className="grid gap-4 md:grid-cols-2">
    <Field label="Item Name *"><Input value={form.name} onChange={event => update('name', event.target.value)} /></Field>
    <Field label="Item Code / Part Code *"><Input value={form.code} onChange={event => update('code', event.target.value)} /></Field>
    <Field label="Category *"><Input value={form.category} onChange={event => update('category', event.target.value)} /></Field>
    <Field label="Quantity *"><Input type="number" min="0" step="any" value={form.quantity} onChange={event => update('quantity', event.target.value)} /></Field>
    <Field label="Unit *"><Input value={form.unit} onChange={event => update('unit', event.target.value)} /></Field>
    <Field label="Reorder Level *"><Input type="number" min="0" step="any" value={form.reorderLevel} onChange={event => update('reorderLevel', event.target.value)} /></Field>
    <Field label="Location *">
      <Select value={form.locationId} onValueChange={value => {
        setForm({ ...form, locationId: value, subLocationId: '' });
      }} disabled={disableLocationChange}>
        <SelectTrigger><SelectValue placeholder="Select location" /></SelectTrigger>
        <SelectContent>{locations.map(location => <SelectItem key={location.id} value={location.id}>{location.name}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
    <Field label="Sub-location *">
      <Select value={form.subLocationId} onValueChange={value => update('subLocationId', value)} disabled={disableLocationChange}>
        <SelectTrigger><SelectValue placeholder="Select sub-location" /></SelectTrigger>
        <SelectContent>{subLocations.map(value => <SelectItem key={value.id} value={value.id}>{value.name}</SelectItem>)}</SelectContent>
      </Select>
    </Field>
    <DialogFooter className="md:col-span-2"><Button type="submit" className="bg-emerald-600 text-white hover:bg-emerald-700">{submitLabel}</Button></DialogFooter>
  </form>;
}
