import { Fragment, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Building2,
  Calendar,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Edit3,
  History,
  Layers,
  Package,
  Plus,
  Search,
  ShoppingCart,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import {
  DEFAULT_BUILDING_ID,
  EXPENSE_CATEGORIES,
  formatDualUnitQty,
  formatMoney,
  getTodayISO,
  getTransactionCategoryLabel,
  INCOME_CATEGORIES,
  PAYMENT_METHOD_LABELS,
  resolveRecordBuildingId,
  type CurrencyCode,
  type CustomTransactionCategory,
  type EntryUnitMode,
  type Floor,
  type HotelBuilding,
  type PaymentMethod,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
} from '../types/hotel';
import {
  createCustomCategory,
  createTransaction,
  createTransactionsBatch,
  deleteCustomCategory,
  deleteTransaction,
  updateTransaction,
} from '../lib/hotelService';
import { FormattedNumberInput } from './FormattedNumberInput';
import { DraggableModal } from './DraggableModal';
import { DragScrollContainer } from './DragScrollContainer';

interface LedgerViewProps {
  transactions: Transaction[];
  floors: Floor[];
  customCategories?: CustomTransactionCategory[];
  currency: CurrencyCode;
  isAdmin: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
  buildings?: HotelBuilding[];
  activeBuildingId?: string;
  onSelectBuilding?: (buildingId: string) => void;
  externalModalType?: TransactionType | null;
  onCloseExternalModal?: () => void;
}

export function LedgerView({
  transactions,
  floors,
  customCategories = [],
  currency,
  isAdmin,
  uid,
  userName,
  staffUids,
  buildings = [],
  activeBuildingId = 'all',
  onSelectBuilding,
  externalModalType,
  onCloseExternalModal,
}: LedgerViewProps) {
  const today = getTodayISO();
  const [typeFilter, setTypeFilter] = useState<'all' | TransactionType>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [periodMode, setPeriodMode] = useState<'all' | 'day' | 'month' | 'year' | 'custom'>('all');
  const [selectedDay, setSelectedDay] = useState<string>(today);
  const [selectedMonth, setSelectedMonth] = useState<string>(today.slice(0, 7));
  const [selectedYear, setSelectedYear] = useState<string>(today.slice(0, 4));
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Add Category State (in Breakdown section)
  const [showAddCategoryForm, setShowAddCategoryForm] = useState(false);
  const [newCatType, setNewCatType] = useState<TransactionType>('income');
  const [newCatLabel, setNewCatLabel] = useState('');

  const [showModal, setShowModal] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [expandedResellKey, setExpandedResellKey] = useState<string | null>(null);
  const [renameResellItemName, setRenameResellItemName] = useState('');
  const [renameResellUnitLabel, setRenameResellUnitLabel] = useState('');
  const [renameResellSubUnitLabel, setRenameResellSubUnitLabel] = useState('');
  const [renameResellPackSize, setRenameResellPackSize] = useState<number>(1);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [confirmDeleteTx, setConfirmDeleteTx] = useState<Transaction | null>(null);
  const [busy, setBusy] = useState(false);

  // Single Modal Form State
  const [txType, setTxType] = useState<TransactionType>('income');
  const [txCategory, setTxCategory] = useState<TransactionCategory>('room_charge');
  const [customCategoryInput, setCustomCategoryInput] = useState('');
  const [saveCustomPreset, setSaveCustomPreset] = useState(true);
  const [txAmount, setTxAmount] = useState(0);
  const [txUnitPrice, setTxUnitPrice] = useState(0);
  const [txDate, setTxDate] = useState(today);
  const [txDesc, setTxDesc] = useState('');
  const [txItemName, setTxItemName] = useState('');
  const [txQuantity, setTxQuantity] = useState<number>(0);
  const [txUnitLabel, setTxUnitLabel] = useState('');
  const [txSubUnitLabel, setTxSubUnitLabel] = useState('');
  const [txPackSize, setTxPackSize] = useState<number>(1);
  const [txEntryUnitMode, setTxEntryUnitMode] = useState<EntryUnitMode>('pack');
  const [txMethod, setTxMethod] = useState<PaymentMethod>('cash');
  const [txRoomNum, setTxRoomNum] = useState('');
  const [txFloorNum, setTxFloorNum] = useState(0);
  const [txRefNo, setTxRefNo] = useState('');

  // Multi-Item Mini-Mart Modal State
  type MultiLineItem = {
    rowId: string;
    category: TransactionCategory;
    customCategoryLabel: string;
    itemName: string;
    quantity: number;
    unitLabel: string;
    subUnitLabel: string;
    packSize: number;
    entryUnitMode: EntryUnitMode;
    unitPrice: number;
    amount: number;
    description: string;
    categoryFilter?: string;
  };
  const [multiModalType, setMultiModalType] = useState<TransactionType | null>(null);
  const [multiDate, setMultiDate] = useState(today);
  const [multiMethod, setMultiMethod] = useState<PaymentMethod>('cash');
  const [multiRefNo, setMultiRefNo] = useState('');
  const [multiNote, setMultiNote] = useState('');
  const [multiLines, setMultiLines] = useState<MultiLineItem[]>([]);
  const [multiError, setMultiError] = useState<string | null>(null);

  // Sync external quick-open trigger
  const isModalOpen = showModal || Boolean(externalModalType);

  // When externalModalType changes from null to income/expense, reflect defaults if not editing
  const activeType: TransactionType = editingTx ? editingTx.type : externalModalType ?? txType;
  const activeCategory =
    activeType === 'income'
      ? INCOME_CATEGORIES.some((c) => c.value === txCategory)
        ? txCategory
        : 'room_charge'
      : EXPENSE_CATEGORIES.some((c) => c.value === txCategory)
      ? txCategory
      : 'payroll';

  const savedCustomForType = useMemo(
    () =>
      customCategories
        .filter((c) => c.type === activeType)
        .sort((a, b) => a.label.localeCompare(b.label)),
    [customCategories, activeType]
  );

  const isCustomCategoryMode =
    activeCategory === 'other_income' || activeCategory === 'other_expense';

  const selectValue = useMemo(() => {
    if (isCustomCategoryMode && customCategoryInput.trim()) {
      const matched = savedCustomForType.find(
        (c) => c.label.trim() === customCategoryInput.trim()
      );
      if (matched) return `preset:${matched.label}`;
    }
    return activeCategory;
  }, [isCustomCategoryMode, customCategoryInput, savedCustomForType, activeCategory]);

  function openEditModal(tx: Transaction) {
    if (externalModalType) {
      onCloseExternalModal?.();
    }
    const inferredPackSize =
      typeof tx.packSize === 'number' && tx.packSize >= 1 ? Math.round(tx.packSize) : 1;
    const inferredQty = tx.quantity ?? 0;
    const inferredUnitPrice =
      typeof tx.unitPrice === 'number' && tx.unitPrice > 0
        ? tx.unitPrice
        : inferredQty > 0
        ? Math.round((tx.amount / inferredQty) * 100) / 100
        : 0;
    setEditingTx(tx);
    setTxType(tx.type);
    setTxCategory(tx.category);
    setCustomCategoryInput(tx.customCategoryLabel || '');
    setSaveCustomPreset(false);
    setTxAmount(tx.amount);
    setTxUnitPrice(inferredUnitPrice);
    setTxDate(tx.date);
    setTxDesc(tx.description);
    setTxItemName(tx.itemName || '');
    setTxQuantity(inferredQty);
    setTxUnitLabel(tx.unitLabel || '');
    setTxSubUnitLabel(tx.subUnitLabel || '');
    setTxPackSize(inferredPackSize);
    setTxEntryUnitMode(tx.entryUnitMode === 'sub' ? 'sub' : 'pack');
    setTxMethod(tx.paymentMethod);
    setTxRoomNum(tx.roomNumber);
    setTxFloorNum(tx.floorNumber);
    setTxRefNo(tx.referenceNo);
    setShowModal(true);
  }

  function openNewResellTxModal(
    type: TransactionType,
    item: {
      itemName: string;
      unitLabel: string;
      subUnitLabel?: string;
      packSize?: number;
      txs: Transaction[];
    }
  ) {
    if (externalModalType) {
      onCloseExternalModal?.();
    }
    const matchingSample =
      item.txs.find((t) => t.type === type) || item.txs[0];
    const defaultCat: TransactionCategory = matchingSample
      ? matchingSample.category
      : 'fnb';
    const itemPackSize = item.packSize && item.packSize > 1 ? item.packSize : 1;
    const defaultMode: EntryUnitMode =
      type === 'income' && matchingSample?.entryUnitMode === 'sub' ? 'sub' : 'pack';
    const lastUnitPrice =
      matchingSample?.unitPrice && matchingSample.unitPrice > 0
        ? matchingSample.unitPrice
        : matchingSample && matchingSample.quantity && matchingSample.quantity > 0
        ? Math.round((matchingSample.amount / matchingSample.quantity) * 100) / 100
        : 0;

    setEditingTx(null);
    setTxType(type);
    setTxCategory(defaultCat);
    setCustomCategoryInput(matchingSample?.customCategoryLabel || '');
    setSaveCustomPreset(false);
    setTxAmount(0);
    setTxUnitPrice(lastUnitPrice);
    setTxDate(getTodayISO());
    setTxDesc(
      type === 'expense'
        ? `ຊື້ ${item.itemName} ເຂົ້າ`
        : `ຂາຍ ${item.itemName}`
    );
    setTxItemName(item.itemName);
    setTxQuantity(0);
    setTxUnitLabel(item.unitLabel);
    setTxSubUnitLabel(item.subUnitLabel || '');
    setTxPackSize(itemPackSize);
    setTxEntryUnitMode(defaultMode);
    setTxMethod('cash');
    setTxRoomNum('');
    setTxFloorNum(0);
    setTxRefNo('');
    setShowModal(true);
  }

  function closeModal() {
    setShowModal(false);
    setEditingTx(null);
    setTxItemName('');
    setTxQuantity(0);
    setTxUnitLabel('');
    setTxSubUnitLabel('');
    setTxPackSize(1);
    setTxEntryUnitMode('pack');
    setTxUnitPrice(0);
    onCloseExternalModal?.();
  }

  function getTxCategoryKey(tx: Transaction): string {
    const customLabel = tx.customCategoryLabel?.trim();
    if (customLabel) {
      return `preset:${tx.type}:${customLabel}`;
    }
    return `std:${tx.type}:${tx.category}`;
  }

  function matchesCategoryFilter(tx: Transaction, filterVal: string): boolean {
    if (filterVal === 'all') return true;
    if (filterVal.startsWith('preset:')) {
      const rest = filterVal.slice(7);
      const sepIdx = rest.indexOf(':');
      if (sepIdx > 0) {
        const expectedType = rest.slice(0, sepIdx);
        const expectedLabel = rest.slice(sepIdx + 1);
        return (
          tx.type === expectedType &&
          (tx.customCategoryLabel?.trim() || getTransactionCategoryLabel(tx)) === expectedLabel
        );
      }
      return getTransactionCategoryLabel(tx) === rest;
    }
    if (filterVal.startsWith('std:')) {
      const rest = filterVal.slice(4);
      const sepIdx = rest.indexOf(':');
      if (sepIdx > 0) {
        const expectedType = rest.slice(0, sepIdx);
        const code = rest.slice(sepIdx + 1);
        return tx.type === expectedType && tx.category === code && !tx.customCategoryLabel?.trim();
      }
      return tx.category === rest && !tx.customCategoryLabel?.trim();
    }
    return tx.category === filterVal;
  }

  const availableYears = useMemo(() => {
    const years = new Set<string>([today.slice(0, 4)]);
    for (const tx of transactions) {
      if (tx.date && /^\d{4}/.test(tx.date)) {
        years.add(tx.date.slice(0, 4));
      }
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [transactions, today]);

  const { effectiveDateFrom, effectiveDateTo, periodLabel } = useMemo(() => {
    if (periodMode === 'day' && selectedDay) {
      return {
        effectiveDateFrom: selectedDay,
        effectiveDateTo: selectedDay,
        periodLabel: `ລາຍວັນ: ${selectedDay}`,
      };
    }
    if (periodMode === 'month' && selectedMonth) {
      const [y, m] = selectedMonth.split('-');
      return {
        effectiveDateFrom: `${selectedMonth}-01`,
        effectiveDateTo: `${selectedMonth}-31`,
        periodLabel: `ລາຍເດືອນ: ${m}/${y}`,
      };
    }
    if (periodMode === 'year' && selectedYear) {
      return {
        effectiveDateFrom: `${selectedYear}-01-01`,
        effectiveDateTo: `${selectedYear}-12-31`,
        periodLabel: `ລາຍປີ: ${selectedYear}`,
      };
    }
    if (periodMode === 'custom') {
      return {
        effectiveDateFrom: dateFrom,
        effectiveDateTo: dateTo,
        periodLabel: `ຊ່ວງວັນທີ: ${dateFrom || '...'} ຫາ ${dateTo || '...'}`,
      };
    }
    return {
      effectiveDateFrom: '',
      effectiveDateTo: '',
      periodLabel: 'ທຸກຊ່ວງເວລາ',
    };
  }, [periodMode, selectedDay, selectedMonth, selectedYear, dateFrom, dateTo]);

  function formatMonthsSummary(txs: Transaction[], txTypeFilter: TransactionType): string {
    const months = new Set<string>();
    for (const t of txs) {
      if (t.type === txTypeFilter && t.date && t.date.length >= 7) {
        const y = t.date.slice(0, 4);
        const m = t.date.slice(5, 7);
        months.add(`${m}/${y}`);
      }
    }
    const list = Array.from(months);
    if (list.length === 0) return '-';
    if (list.length <= 2) return list.join(', ');
    return `${list[0]} ... ${list[list.length - 1]}`;
  }

  const dateAndSearchFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .filter(
        (tx) =>
          (!effectiveDateFrom || tx.date >= effectiveDateFrom) &&
          (!effectiveDateTo || tx.date <= effectiveDateTo)
      )
      .filter((tx) => {
        if (!q) return true;
        return (
          tx.description.toLowerCase().includes(q) ||
          (tx.itemName || '').toLowerCase().includes(q) ||
          tx.roomNumber.toLowerCase().includes(q) ||
          tx.referenceNo.toLowerCase().includes(q) ||
          getTransactionCategoryLabel(tx).toLowerCase().includes(q)
        );
      });
  }, [transactions, effectiveDateFrom, effectiveDateTo, searchQuery]);

  const filtered = useMemo(() => {
    return dateAndSearchFiltered
      .filter((tx) => typeFilter === 'all' || tx.type === typeFilter)
      .filter((tx) => matchesCategoryFilter(tx, categoryFilter));
  }, [dateAndSearchFiltered, typeFilter, categoryFilter]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const tx of filtered) {
      if (tx.type === 'income') income += tx.amount;
      else expense += tx.amount;
    }
    return { income, expense, net: income - expense };
  }, [filtered]);

  // Paired buy-to-resell category summary: ONLY categories present in BOTH income & expense
  const pairedResellCategories = useMemo(() => {
    const incomeCustomLabels = new Set(
      customCategories
        .filter((c) => c.type === 'income')
        .map((c) => c.label.trim().toLowerCase())
    );
    const expenseCustomLabels = new Set(
      customCategories
        .filter((c) => c.type === 'expense')
        .map((c) => c.label.trim().toLowerCase())
    );
    for (const tx of dateAndSearchFiltered) {
      const lbl = tx.customCategoryLabel?.trim().toLowerCase();
      if (!lbl) continue;
      if (tx.type === 'income') incomeCustomLabels.add(lbl);
      else expenseCustomLabels.add(lbl);
    }

    const pairedLabels = new Set<string>();
    for (const lbl of incomeCustomLabels) {
      if (expenseCustomLabels.has(lbl)) pairedLabels.add(lbl);
    }

    type PairEntry = {
      pairKey: string;
      label: string;
      incomeTotal: number;
      expenseTotal: number;
      incomeCount: number;
      expenseCount: number;
    };
    const pairs = new Map<string, PairEntry>();

    // Built-in paired category: 'fnb'
    pairs.set('std:fnb', {
      pairKey: 'std:fnb',
      label: 'ເຄື່ອງດື່ມ & ມິນິບາ (ຊື້ມາຂາຍ)',
      incomeTotal: 0,
      expenseTotal: 0,
      incomeCount: 0,
      expenseCount: 0,
    });

    for (const tx of dateAndSearchFiltered) {
      const customLbl = tx.customCategoryLabel?.trim();
      if (!customLbl && tx.category === 'fnb') {
        const p = pairs.get('std:fnb')!;
        if (tx.type === 'income') {
          p.incomeTotal += tx.amount;
          p.incomeCount += 1;
        } else {
          p.expenseTotal += tx.amount;
          p.expenseCount += 1;
        }
      } else if (customLbl && pairedLabels.has(customLbl.toLowerCase())) {
        const pKey = `custom:${customLbl.toLowerCase()}`;
        const existing = pairs.get(pKey) || {
          pairKey: pKey,
          label: customLbl,
          incomeTotal: 0,
          expenseTotal: 0,
          incomeCount: 0,
          expenseCount: 0,
        };
        if (tx.type === 'income') {
          existing.incomeTotal += tx.amount;
          existing.incomeCount += 1;
        } else {
          existing.expenseTotal += tx.amount;
          existing.expenseCount += 1;
        }
        pairs.set(pKey, existing);
      }
    }

    return Array.from(pairs.values())
      .filter((p) => p.pairKey === 'std:fnb' || p.incomeCount > 0 || p.expenseCount > 0)
      .map((p) => ({ ...p, net: p.incomeTotal - p.expenseTotal }));
  }, [customCategories, dateAndSearchFiltered]);

  // Lookup map to mark paired buy-to-resell category cards with their net profit/loss
  const pairedNetByCategoryKey = useMemo(() => {
    const out = new Map<string, { incomeTotal: number; expenseTotal: number; net: number }>();
    for (const p of pairedResellCategories) {
      if (p.pairKey === 'std:fnb') {
        out.set('std:income:fnb', p);
        out.set('std:expense:fnb', p);
      } else if (p.pairKey.startsWith('custom:')) {
        const lblLower = p.label.trim().toLowerCase();
        for (const cc of customCategories) {
          if (cc.label.trim().toLowerCase() === lblLower) {
            out.set(`preset:${cc.type}:${cc.label.trim()}`, p);
          }
        }
        for (const tx of dateAndSearchFiltered) {
          const txLbl = tx.customCategoryLabel?.trim();
          if (txLbl && txLbl.toLowerCase() === lblLower) {
            out.set(`preset:${tx.type}:${txLbl}`, p);
          }
        }
      }
    }
    return out;
  }, [pairedResellCategories, customCategories, dateAndSearchFiltered]);

  function diffDaysISO(fromISO: string, toISO: string): number {
    const a = Date.parse(`${fromISO}T00:00:00Z`);
    const b = Date.parse(`${toISO}T00:00:00Z`);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
    return Math.max(0, Math.round((b - a) / 86400000));
  }

  function formatDaysSinceLabel(days: number): string {
    return days <= 0 ? 'ຊື້ມື້ນີ້ (0 ມື້)' : `ຊື້ມາແລ້ວ ${days} ມື້`;
  }

  function getTxBaseQuantity(tx: Transaction, fallbackPackSize = 1): number {
    if (typeof tx.baseQuantity === 'number' && tx.baseQuantity > 0) {
      return tx.baseQuantity;
    }
    const qty = typeof tx.quantity === 'number' && tx.quantity > 0 ? tx.quantity : 0;
    if (qty <= 0) return 0;
    const txPack =
      typeof tx.packSize === 'number' && tx.packSize >= 1 ? Math.round(tx.packSize) : fallbackPackSize;
    return tx.entryUnitMode === 'sub' ? qty : qty * txPack;
  }

  function formatTxEnteredQty(
    tx: Transaction,
    fallbackPackSize = 1,
    fallbackPackLabel = '',
    fallbackSubLabel = ''
  ): string {
    const qty = typeof tx.quantity === 'number' && tx.quantity > 0 ? tx.quantity : 0;
    if (qty <= 0) return '-';
    const pSize =
      typeof tx.packSize === 'number' && tx.packSize >= 1 ? Math.round(tx.packSize) : fallbackPackSize;
    const pLbl = tx.unitLabel?.trim() || fallbackPackLabel || (pSize > 1 ? 'ແພັກ' : '');
    const sLbl = tx.subUnitLabel?.trim() || fallbackSubLabel || (pSize > 1 ? 'ອັນ' : '');
    if (tx.entryUnitMode === 'sub') {
      return sLbl ? `${qty} ${sLbl}` : `${qty}`;
    }
    if (pSize > 1) {
      const baseQ = getTxBaseQuantity(tx, pSize);
      return `${qty} ${pLbl} (${baseQ} ${sLbl})`;
    }
    return pLbl ? `${qty} ${pLbl}` : `${qty}`;
  }

  // Build resell summary map helper (used for both filtered table & all-time stock validation)
  function buildResellSummaries(sourceTxs: Transaction[]) {
    const byItem = new Map<
      string,
      {
        key: string;
        itemName: string;
        category: TransactionCategory;
        customCategoryLabel: string;
        categoryLabel: string;
        unitLabel: string;
        subUnitLabel: string;
        packSize: number;
        boughtBaseQty: number;
        soldBaseQty: number;
        expenseTotal: number;
        incomeTotal: number;
        lastBuyUnitPrice: number;
        lastSellUnitPrice: number;
        txs: Transaction[];
      }
    >();

    // First pass: collect item metadata & packSize (>1 wins, latest purchase preferred)
    const sortedChrono = [...sourceTxs].sort((a, b) => a.date.localeCompare(b.date));
    for (const tx of sortedChrono) {
      const name = tx.itemName?.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      const catLabel = getTransactionCategoryLabel(tx);
      const existing = byItem.get(key) || {
        key,
        itemName: name,
        category: tx.category,
        customCategoryLabel: tx.customCategoryLabel?.trim() || '',
        categoryLabel: catLabel,
        unitLabel: tx.unitLabel?.trim() || '',
        subUnitLabel: tx.subUnitLabel?.trim() || '',
        packSize: 1,
        boughtBaseQty: 0,
        soldBaseQty: 0,
        expenseTotal: 0,
        incomeTotal: 0,
        lastBuyUnitPrice: 0,
        lastSellUnitPrice: 0,
        txs: [],
      };
      if (tx.type === 'expense') {
        existing.category = tx.category;
        existing.customCategoryLabel = tx.customCategoryLabel?.trim() || '';
        existing.categoryLabel = catLabel;
      }
      if (tx.unitLabel?.trim()) {
        existing.unitLabel = tx.unitLabel.trim();
      }
      if (tx.subUnitLabel?.trim()) {
        existing.subUnitLabel = tx.subUnitLabel.trim();
      }
      if (typeof tx.packSize === 'number' && tx.packSize > 1) {
        existing.packSize = Math.round(tx.packSize);
      }
      if (tx.type === 'expense' && tx.quantity && tx.quantity > 0) {
        existing.lastBuyUnitPrice =
          tx.unitPrice && tx.unitPrice > 0
            ? tx.unitPrice
            : Math.round((tx.amount / tx.quantity) * 100) / 100;
      }
      if (tx.type === 'income' && tx.quantity && tx.quantity > 0) {
        existing.lastSellUnitPrice =
          tx.unitPrice && tx.unitPrice > 0
            ? tx.unitPrice
            : Math.round((tx.amount / tx.quantity) * 100) / 100;
      }
      existing.txs.push(tx);
      byItem.set(key, existing);
    }

    type StockLot = {
      lotNumber: number;
      txId: string;
      date: string;
      daysSince: number;
      boughtBaseQty: number;
      remainingBaseQty: number;
      costAmount: number;
    };

    type TxTimelineEntry = {
      lotNumber: number | null;
      daysSince: number | null;
      lotDate: string | null;
      runningBaseQtyAfter: number;
      runningExpenseAfter: number;
      runningIncomeAfter: number;
      runningNetAfter: number;
      oversold: boolean;
    };

    return Array.from(byItem.values()).map((item) => {
      const chronological = [...item.txs].sort((a, b) => {
        const cmp = a.date.localeCompare(b.date);
        if (cmp !== 0) return cmp;
        if (a.type !== b.type) return a.type === 'expense' ? -1 : 1;
        return a.id.localeCompare(b.id);
      });

      const lots: StockLot[] = [];
      const txTimeline = new Map<string, TxTimelineEntry>();
      let runningBaseQty = 0;
      let runningExpense = 0;
      let runningIncome = 0;
      let boughtBaseQty = 0;
      let soldBaseQty = 0;
      let expenseTotal = 0;
      let incomeTotal = 0;

      for (const tx of chronological) {
        const baseQty = getTxBaseQuantity(tx, item.packSize);
        if (tx.type === 'expense') {
          boughtBaseQty += baseQty;
          expenseTotal += tx.amount;
          const lotNumber = lots.length + 1;
          const daysSince = diffDaysISO(tx.date, today);
          lots.push({
            lotNumber,
            txId: tx.id,
            date: tx.date,
            daysSince,
            boughtBaseQty: baseQty,
            remainingBaseQty: baseQty,
            costAmount: tx.amount,
          });
          runningBaseQty += baseQty;
          runningExpense += tx.amount;
          txTimeline.set(tx.id, {
            lotNumber,
            daysSince,
            lotDate: tx.date,
            runningBaseQtyAfter: runningBaseQty,
            runningExpenseAfter: runningExpense,
            runningIncomeAfter: runningIncome,
            runningNetAfter: runningIncome - runningExpense,
            oversold: runningBaseQty < 0,
          });
        } else {
          soldBaseQty += baseQty;
          incomeTotal += tx.amount;
          let toDeduct = baseQty;
          let primaryLot: StockLot | null = null;
          for (const lot of lots) {
            if (toDeduct <= 0) break;
            if (lot.remainingBaseQty <= 0) continue;
            if (!primaryLot) primaryLot = lot;
            const take = Math.min(lot.remainingBaseQty, toDeduct);
            lot.remainingBaseQty -= take;
            toDeduct -= take;
          }
          if (!primaryLot && lots.length > 0) {
            primaryLot = lots[lots.length - 1];
          }
          runningBaseQty -= baseQty;
          runningIncome += tx.amount;
          txTimeline.set(tx.id, {
            lotNumber: primaryLot ? primaryLot.lotNumber : null,
            daysSince: primaryLot ? primaryLot.daysSince : null,
            lotDate: primaryLot ? primaryLot.date : null,
            runningBaseQtyAfter: runningBaseQty,
            runningExpenseAfter: runningExpense,
            runningIncomeAfter: runningIncome,
            runningNetAfter: runningIncome - runningExpense,
            oversold: runningBaseQty < 0 || (baseQty > 0 && toDeduct > 0),
          });
        }
      }

      const activeLot =
        lots.find((l) => l.remainingBaseQty > 0) ||
        (lots.length > 0 ? lots[lots.length - 1] : null);
      const remainingBaseQty = boughtBaseQty - soldBaseQty;
      const isOversold =
        remainingBaseQty < 0 || (boughtBaseQty === 0 && soldBaseQty > 0);
      const descOrderedTxs = [...item.txs].sort((a, b) => b.date.localeCompare(a.date));

      return {
        ...item,
        txs: descOrderedTxs,
        boughtBaseQty,
        soldBaseQty,
        expenseTotal,
        incomeTotal,
        net: incomeTotal - expenseTotal,
        remainingBaseQty,
        availableBaseQty: remainingBaseQty,
        isOversold,
        lots,
        activeLot,
        txTimeline,
      };
    });
  }

  // Per-item buy-to-resell summary with FIFO lot tracking, dual-unit stock, days since purchase, and running balances
  const resellItemSummaries = useMemo(() => {
    return buildResellSummaries(dateAndSearchFiltered).sort(
      (a, b) => Math.abs(b.net) - Math.abs(a.net)
    );
  }, [dateAndSearchFiltered, today]);

  // All-time resell stock list (used by Multi-Item Modals so stock & categories are always complete)
  const allResellStockItems = useMemo(() => {
    return buildResellSummaries(transactions).sort((a, b) =>
      a.itemName.localeCompare(b.itemName)
    );
  }, [transactions, today]);

  const allResellStockMap = useMemo(() => {
    const map = new Map<string, (typeof allResellStockItems)[number]>();
    for (const item of allResellStockItems) {
      map.set(item.key, item);
    }
    return map;
  }, [allResellStockItems]);

  // Live stock check across ALL transactions for the single-item modal (excluding editingTx when editing)
  const modalItemStockInfo = useMemo(() => {
    const cleanName = txItemName.trim();
    if (!cleanName) return null;
    const key = cleanName.toLowerCase();
    const matching = transactions
      .filter(
        (t) =>
          t.id !== editingTx?.id &&
          (t.itemName?.trim() || '').toLowerCase() === key
      )
      .sort((a, b) => a.date.localeCompare(b.date));

    let packSize = txPackSize > 1 ? Math.round(txPackSize) : 1;
    let packUnit = txUnitLabel.trim();
    let subUnit = txSubUnitLabel.trim();
    for (const t of matching) {
      if (typeof t.packSize === 'number' && t.packSize > 1) {
        packSize = Math.round(t.packSize);
      }
      if (!packUnit && t.unitLabel?.trim()) packUnit = t.unitLabel.trim();
      if (!subUnit && t.subUnitLabel?.trim()) subUnit = t.subUnitLabel.trim();
    }

    let boughtBaseQty = 0;
    let soldBaseQty = 0;
    let expenseTotal = 0;
    let incomeTotal = 0;
    const buyLots: { lotNumber: number; date: string; daysSince: number; baseQty: number }[] = [];

    for (const t of matching) {
      const bq = getTxBaseQuantity(t, packSize);
      if (t.type === 'expense') {
        boughtBaseQty += bq;
        expenseTotal += t.amount;
        buyLots.push({
          lotNumber: buyLots.length + 1,
          date: t.date,
          daysSince: diffDaysISO(t.date, today),
          baseQty: bq,
        });
      } else {
        soldBaseQty += bq;
        incomeTotal += t.amount;
      }
    }

    const availableBaseQty = boughtBaseQty - soldBaseQty;
    const oldestPurchase = buyLots[0] ?? null;
    return {
      itemName: cleanName,
      packSize,
      unit: packUnit,
      subUnit,
      boughtBaseQty,
      soldBaseQty,
      availableBaseQty,
      expenseTotal,
      incomeTotal,
      oldestPurchase,
    };
  }, [transactions, txItemName, txUnitLabel, txSubUnitLabel, txPackSize, editingTx?.id, today]);

  const effectiveSinglePackSize =
    txPackSize > 1
      ? Math.round(txPackSize)
      : modalItemStockInfo?.packSize && modalItemStockInfo.packSize > 1
      ? modalItemStockInfo.packSize
      : 1;

  const singleModalBaseQty = useMemo(() => {
    if (txQuantity <= 0) return 0;
    return txEntryUnitMode === 'sub' ? txQuantity : txQuantity * effectiveSinglePackSize;
  }, [txQuantity, txEntryUnitMode, effectiveSinglePackSize]);

  const modalStockError = useMemo(() => {
    if (!modalItemStockInfo) return null;
    const availFmt = formatDualUnitQty(
      modalItemStockInfo.availableBaseQty,
      modalItemStockInfo.packSize,
      modalItemStockInfo.unit,
      modalItemStockInfo.subUnit
    );
    const enteredFmt = formatDualUnitQty(
      singleModalBaseQty,
      modalItemStockInfo.packSize,
      modalItemStockInfo.unit,
      modalItemStockInfo.subUnit
    );
    if (activeType === 'income') {
      if (modalItemStockInfo.boughtBaseQty <= 0) {
        return `ຜິດພາດ: ຍັງບໍ່ມີລາຍການຊື້ເຂົ້າສຳລັບ "${modalItemStockInfo.itemName}" — ກະລຸນາບັນທຶກຊື້ເຂົ້າເປັນຫຼັກກ່ອນຂາຍ!`;
      }
      if (modalItemStockInfo.availableBaseQty <= 0) {
        return `ຜິດພາດ: "${modalItemStockInfo.itemName}" ໝົດສະຕັອກແລ້ວ (ຄົງເຫຼືອ 0) — ບໍ່ມີສິນຄ້າຂາຍໄດ້!`;
      }
      if (txQuantity <= 0) {
        return `ກະລຸນາປ້ອນຈຳນວນສິນຄ້າທີ່ຂາຍອອກ (ຄົງເຫຼືອ ${availFmt})`;
      }
      if (singleModalBaseQty > modalItemStockInfo.availableBaseQty) {
        return `ຜິດພາດ: ຈຳນວນຂາຍ (${enteredFmt}) ເກີນຄົງເຫຼືອ (${availFmt}) — ບໍ່ມີສິນຄ້າພໍຂາຍໄດ້!`;
      }
    } else if (activeType === 'expense' && editingTx?.type === 'expense') {
      const totalBoughtAfterEdit = modalItemStockInfo.boughtBaseQty + Math.max(0, singleModalBaseQty);
      if (totalBoughtAfterEdit < modalItemStockInfo.soldBaseQty) {
        const boughtFmt = formatDualUnitQty(
          totalBoughtAfterEdit,
          modalItemStockInfo.packSize,
          modalItemStockInfo.unit,
          modalItemStockInfo.subUnit
        );
        const soldFmt = formatDualUnitQty(
          modalItemStockInfo.soldBaseQty,
          modalItemStockInfo.packSize,
          modalItemStockInfo.unit,
          modalItemStockInfo.subUnit
        );
        return `ຜິດພາດ: ຍອດຊື້ເຂົ້າລວມ (${boughtFmt}) ໜ້ອຍກວ່າຍອດທີ່ຂາຍອອກໄປແລ້ວ (${soldFmt})!`;
      }
    }
    return null;
  }, [modalItemStockInfo, activeType, txQuantity, singleModalBaseQty, editingTx?.type]);

  function toggleExpandResellItem(item: {
    key: string;
    itemName: string;
    unitLabel: string;
    subUnitLabel: string;
    packSize: number;
  }) {
    if (expandedResellKey === item.key) {
      setExpandedResellKey(null);
      return;
    }
    setExpandedResellKey(item.key);
    setRenameResellItemName(item.itemName);
    setRenameResellUnitLabel(item.unitLabel);
    setRenameResellSubUnitLabel(item.subUnitLabel);
    setRenameResellPackSize(item.packSize > 1 ? item.packSize : 1);
  }

  async function handleSaveResellItemMeta(item: {
    itemName: string;
    unitLabel: string;
    subUnitLabel: string;
    packSize: number;
    txs: Transaction[];
  }) {
    const cleanName = renameResellItemName.trim().slice(0, 100);
    const cleanUnit = renameResellUnitLabel.trim().slice(0, 40);
    const cleanSub = renameResellSubUnitLabel.trim().slice(0, 40);
    const cleanPack = Math.max(1, Math.min(100000, Math.round(renameResellPackSize || 1)));
    if (!cleanName || item.txs.length === 0) return;
    if (
      cleanName === item.itemName &&
      cleanUnit === item.unitLabel &&
      cleanSub === item.subUnitLabel &&
      cleanPack === item.packSize
    ) {
      return;
    }
    setBusy(true);
    try {
      await Promise.all(
        item.txs.map((t) => {
          const qty = t.quantity ?? 0;
          const mode: EntryUnitMode = t.entryUnitMode === 'sub' ? 'sub' : 'pack';
          const baseQty =
            cleanPack !== item.packSize
              ? mode === 'sub'
                ? qty
                : qty * cleanPack
              : getTxBaseQuantity(t, cleanPack);
          return updateTransaction(t.id, {
            type: t.type,
            category: t.category,
            customCategoryLabel: t.customCategoryLabel || '',
            itemName: cleanName,
            quantity: qty,
            unitLabel: cleanUnit,
            subUnitLabel: cleanSub,
            packSize: cleanPack,
            entryUnitMode: mode,
            baseQuantity: baseQty,
            unitPrice: t.unitPrice ?? 0,
            amount: t.amount,
            date: t.date,
            description: t.description,
            paymentMethod: t.paymentMethod,
            roomNumber: t.roomNumber,
            floorNumber: t.floorNumber,
            referenceNo: t.referenceNo,
          });
        })
      );
      setExpandedResellKey(cleanName.toLowerCase());
    } finally {
      setBusy(false);
    }
  }

  function makeBlankBuyLine(): MultiLineItem {
    return {
      rowId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      category: 'fnb',
      customCategoryLabel: '',
      itemName: '',
      quantity: 1,
      unitLabel: 'ແພັກ',
      subUnitLabel: '',
      packSize: 1,
      entryUnitMode: 'pack',
      unitPrice: 0,
      amount: 0,
      description: '',
    };
  }

  function makeBlankSellLine(): MultiLineItem {
    const firstWithStock =
      allResellStockItems.find((i) => i.availableBaseQty > 0) || allResellStockItems[0];
    if (!firstWithStock) {
      return {
        rowId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        category: 'fnb',
        customCategoryLabel: '',
        itemName: '',
        quantity: 1,
        unitLabel: 'ແພັກ',
        subUnitLabel: '',
        packSize: 1,
        entryUnitMode: 'pack',
        unitPrice: 0,
        amount: 0,
        description: '',
        categoryFilter: 'all',
      };
    }
    const defaultMode: EntryUnitMode = firstWithStock.packSize > 1 ? 'sub' : 'pack';
    const defaultPrice =
      firstWithStock.lastSellUnitPrice > 0 ? firstWithStock.lastSellUnitPrice : 0;
    return {
      rowId: `row_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      category: firstWithStock.category,
      customCategoryLabel: firstWithStock.customCategoryLabel,
      itemName: firstWithStock.itemName,
      quantity: 1,
      unitLabel: firstWithStock.unitLabel || 'ແພັກ',
      subUnitLabel: firstWithStock.subUnitLabel || (firstWithStock.packSize > 1 ? 'ຕຸກ' : ''),
      packSize: firstWithStock.packSize,
      entryUnitMode: defaultMode,
      unitPrice: defaultPrice,
      amount: defaultPrice,
      description: '',
      categoryFilter: 'all',
    };
  }

  function openMultiModal(type: TransactionType) {
    if (externalModalType) {
      onCloseExternalModal?.();
    }
    setMultiModalType(type);
    setMultiDate(getTodayISO());
    setMultiMethod('cash');
    setMultiRefNo('');
    setMultiNote('');
    setMultiError(null);
    setMultiLines([type === 'expense' ? makeBlankBuyLine() : makeBlankSellLine()]);
  }

  function closeMultiModal() {
    setMultiModalType(null);
    setMultiLines([]);
    setMultiError(null);
  }

  function updateMultiLine(rowId: string, updater: (prev: MultiLineItem) => MultiLineItem) {
    setMultiLines((prev) => prev.map((line) => (line.rowId === rowId ? updater(line) : line)));
    setMultiError(null);
  }

  // Categories available across purchased items for multi-sale filter dropdown
  const purchasedItemCategoryOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of allResellStockItems) {
      const catKey = item.customCategoryLabel
        ? `preset:${item.customCategoryLabel}`
        : `std:${item.category}`;
      if (!map.has(catKey)) {
        map.set(catKey, item.categoryLabel);
      }
    }
    return Array.from(map.entries()).map(([key, label]) => ({ key, label }));
  }, [allResellStockItems]);

  // Cumulative base quantity requested per item across all rows of multiLines (for multi-sale validation)
  const multiSaleTotalsByItem = useMemo(() => {
    const totalsMap = new Map<string, { baseQty: number; amount: number }>();
    if (multiModalType !== 'income') return totalsMap;
    for (const line of multiLines) {
      const key = line.itemName.trim().toLowerCase();
      if (!key) continue;
      const pSize = line.packSize > 1 ? line.packSize : 1;
      const baseQ = line.entryUnitMode === 'sub' ? line.quantity : line.quantity * pSize;
      const cur = totalsMap.get(key) || { baseQty: 0, amount: 0 };
      cur.baseQty += Math.max(0, baseQ);
      cur.amount += Math.max(0, line.amount);
      totalsMap.set(key, cur);
    }
    return totalsMap;
  }, [multiLines, multiModalType]);

  const multiGrandTotal = useMemo(
    () => multiLines.reduce((sum, l) => sum + (l.amount > 0 ? l.amount : 0), 0),
    [multiLines]
  );

  const multiValidationError = useMemo(() => {
    if (!multiModalType) return null;
    if (multiLines.length === 0) return 'ກະລຸນາເພີ່ມຢ່າງໜ້ອຍ 1 ລາຍການ';
    for (let idx = 0; idx < multiLines.length; idx += 1) {
      const line = multiLines[idx];
      const rowNum = idx + 1;
      if (!line.itemName.trim()) {
        return `ແຖວທີ ${rowNum}: ກະລຸນາລະບຸຊື່ສິນຄ້າ`;
      }
      if (line.quantity <= 0) {
        return `ແຖວທີ ${rowNum} (${line.itemName}): ຈຳນວນຕ້ອງຫຼາຍກວ່າ 0`;
      }
      if (line.amount <= 0) {
        return `ແຖວທີ ${rowNum} (${line.itemName}): ກະລຸນາປ້ອນລາຄາ ຫຼື ຈຳນວນເງິນລວມ`;
      }
      if (multiModalType === 'income') {
        const stock = allResellStockMap.get(line.itemName.trim().toLowerCase());
        if (!stock || stock.boughtBaseQty <= 0) {
          return `ແຖວທີ ${rowNum}: ຍັງບໍ່ມີລາຍການຊື້ເຂົ້າສຳລັບ "${line.itemName}"`;
        }
        if (stock.availableBaseQty <= 0) {
          return `ແຖວທີ ${rowNum}: "${line.itemName}" ໝົດສະຕັອກແລ້ວ (ຄົງເຫຼືອ 0)`;
        }
        const combined = multiSaleTotalsByItem.get(stock.key)?.baseQty ?? 0;
        if (combined > stock.availableBaseQty) {
          const wantFmt = formatDualUnitQty(
            combined,
            stock.packSize,
            stock.unitLabel,
            stock.subUnitLabel
          );
          const availFmt = formatDualUnitQty(
            stock.availableBaseQty,
            stock.packSize,
            stock.unitLabel,
            stock.subUnitLabel
          );
          return `ຜິດພາດ: "${stock.itemName}" ລວມຈຳນວນຂາຍ (${wantFmt}) ເກີນຄົງເຫຼືອ (${availFmt})`;
        }
      }
    }
    return null;
  }, [multiModalType, multiLines, allResellStockMap, multiSaleTotalsByItem]);

  async function handleSaveMultiModal(e: React.FormEvent) {
    e.preventDefault();
    if (!multiModalType) return;
    if (multiValidationError) {
      setMultiError(multiValidationError);
      return;
    }
    setBusy(true);
    try {
      // Save any new custom category labels used in buy lines
      const existingCustomLabels = new Set(
        customCategories
          .filter((c) => c.type === multiModalType)
          .map((c) => c.label.trim().toLowerCase())
      );
      for (const line of multiLines) {
        const cLbl = line.customCategoryLabel.trim();
        if (cLbl && !existingCustomLabels.has(cLbl.toLowerCase())) {
          existingCustomLabels.add(cLbl.toLowerCase());
          await createCustomCategory({
            type: multiModalType,
            label: cLbl,
            uid,
            staffUids,
          });
        }
      }

      const batchItems = multiLines.map((line) => {
        const cleanName = line.itemName.trim().slice(0, 100);
        const safePack = Math.max(1, Math.min(100000, Math.round(line.packSize || 1)));
        const safeMode: EntryUnitMode =
          multiModalType === 'income' && line.entryUnitMode === 'sub' ? 'sub' : 'pack';
        const baseQuantity =
          safeMode === 'sub' ? line.quantity : line.quantity * safePack;
        const unitLabel = line.unitLabel.trim().slice(0, 40);
        const subUnitLabel =
          line.subUnitLabel.trim().slice(0, 40) || (safePack > 1 ? 'ຕຸກ' : '');
        const qtyLabel =
          safeMode === 'sub'
            ? `${line.quantity} ${subUnitLabel || unitLabel}`
            : `${line.quantity} ${unitLabel}`;
        const defaultDesc =
          multiModalType === 'expense'
            ? `ຊື້ ${cleanName} (${qtyLabel})`
            : `ຂາຍ ${cleanName} (${qtyLabel})`;
        const noteSuffix = multiNote.trim() ? ` · ${multiNote.trim()}` : '';
        const finalDesc = (line.description.trim() || defaultDesc) + noteSuffix;

        return {
          type: multiModalType,
          category: line.category,
          customCategoryLabel: line.customCategoryLabel.trim(),
          itemName: cleanName,
          quantity: line.quantity,
          unitLabel,
          subUnitLabel,
          packSize: safePack,
          entryUnitMode: safeMode,
          baseQuantity,
          unitPrice: line.unitPrice > 0 ? line.unitPrice : Math.round((line.amount / line.quantity) * 100) / 100,
          amount: line.amount,
          date: multiDate,
          description: finalDesc.slice(0, 300),
          paymentMethod: multiMethod,
          roomNumber: '',
          floorNumber: 0,
          referenceNo: multiRefNo.trim().slice(0, 60),
          buildingId:
            activeBuildingId && activeBuildingId !== 'all'
              ? activeBuildingId
              : DEFAULT_BUILDING_ID,
          uid,
          userName,
          staffUids,
        };
      });

      await createTransactionsBatch(batchItems);
      closeMultiModal();
    } finally {
      setBusy(false);
    }
  }

  // Category Breakdown Blocks tailored to the active tab ('all' | 'income' | 'expense')
  const categoryBreakdown = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        label: string;
        type: TransactionType;
        count: number;
        total: number;
        isCustom: boolean;
        customId?: string;
      }
    >();

    if (typeFilter === 'all' || typeFilter === 'income') {
      for (const c of INCOME_CATEGORIES) {
        const key = `std:income:${c.value}`;
        map.set(key, {
          key,
          label: c.label,
          type: 'income',
          count: 0,
          total: 0,
          isCustom: false,
        });
      }
    }

    if (typeFilter === 'all' || typeFilter === 'expense') {
      for (const c of EXPENSE_CATEGORIES) {
        const key = `std:expense:${c.value}`;
        map.set(key, {
          key,
          label: c.label,
          type: 'expense',
          count: 0,
          total: 0,
          isCustom: false,
        });
      }
    }

    for (const cc of customCategories) {
      if (typeFilter !== 'all' && cc.type !== typeFilter) continue;
      const clean = cc.label.trim();
      if (!clean) continue;
      const key = `preset:${cc.type}:${clean}`;
      if (!map.has(key)) {
        map.set(key, {
          key,
          label: clean,
          type: cc.type,
          count: 0,
          total: 0,
          isCustom: true,
          customId: cc.id,
        });
      }
    }

    for (const tx of dateAndSearchFiltered) {
      if (typeFilter !== 'all' && tx.type !== typeFilter) continue;
      const key = getTxCategoryKey(tx);
      const existing = map.get(key);
      if (existing) {
        existing.count += 1;
        existing.total += tx.amount;
      } else {
        map.set(key, {
          key,
          label: getTransactionCategoryLabel(tx),
          type: tx.type,
          count: 1,
          total: tx.amount,
          isCustom: Boolean(tx.customCategoryLabel?.trim()),
        });
      }
    }

    return Array.from(map.values());
  }, [typeFilter, customCategories, dateAndSearchFiltered]);

  async function handleQuickAddCategory(e: React.FormEvent) {
    e.preventDefault();
    const label = newCatLabel.trim();
    if (!label) return;
    const effectiveType = typeFilter === 'all' ? newCatType : typeFilter;
    const alreadyExists = customCategories.some(
      (c) => c.type === effectiveType && c.label.trim().toLowerCase() === label.toLowerCase()
    );
    setBusy(true);
    try {
      if (!alreadyExists) {
        await createCustomCategory({
          type: effectiveType,
          label,
          uid,
          staffUids,
        });
      }
      setNewCatLabel('');
      setShowAddCategoryForm(false);
    } finally {
      setBusy(false);
    }
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (txAmount <= 0 || modalStockError) return;
    setBusy(true);
    try {
      const cleanCustomLabel = isCustomCategoryMode ? customCategoryInput.trim() : '';

      if (
        cleanCustomLabel &&
        saveCustomPreset &&
        !savedCustomForType.some((c) => c.label.toLowerCase() === cleanCustomLabel.toLowerCase())
      ) {
        await createCustomCategory({
          type: activeType,
          label: cleanCustomLabel,
          uid,
          staffUids,
        });
      }

      const safeQty = txQuantity > 0 ? txQuantity : 0;
      const safePack = Math.max(1, Math.min(100000, Math.round(effectiveSinglePackSize || 1)));
      const safeMode: EntryUnitMode = txEntryUnitMode === 'sub' ? 'sub' : 'pack';
      const safeBaseQty =
        safeQty > 0 ? (safeMode === 'sub' ? safeQty : safeQty * safePack) : 0;
      const safeSubUnit =
        txSubUnitLabel.trim() ||
        modalItemStockInfo?.subUnit ||
        (safePack > 1 ? 'ຕຸກ' : '');
      const safeUnit =
        txUnitLabel.trim() ||
        modalItemStockInfo?.unit ||
        '';
      const safeUnitPrice =
        txUnitPrice > 0
          ? txUnitPrice
          : safeQty > 0
          ? Math.round((txAmount / safeQty) * 100) / 100
          : 0;

      if (editingTx) {
        const lockedType = editingTx.type;
        await updateTransaction(editingTx.id, {
          type: lockedType,
          category: activeCategory,
          customCategoryLabel: cleanCustomLabel,
          itemName: txItemName.trim(),
          quantity: safeQty,
          unitLabel: safeUnit,
          subUnitLabel: safeSubUnit,
          packSize: safePack,
          entryUnitMode: safeMode,
          baseQuantity: safeBaseQty,
          unitPrice: safeUnitPrice,
          amount: txAmount,
          date: txDate,
          description: txDesc,
          paymentMethod: txMethod,
          roomNumber: txRoomNum,
          floorNumber: txFloorNum,
          referenceNo: txRefNo,
        });
      } else {
        await createTransaction({
          type: activeType,
          category: activeCategory,
          customCategoryLabel: cleanCustomLabel,
          itemName: txItemName.trim(),
          quantity: safeQty,
          unitLabel: safeUnit,
          subUnitLabel: safeSubUnit,
          packSize: safePack,
          entryUnitMode: safeMode,
          baseQuantity: safeBaseQty,
          unitPrice: safeUnitPrice,
          amount: txAmount,
          date: txDate,
          description: txDesc,
          paymentMethod: txMethod,
          roomNumber: txRoomNum,
          floorNumber: txFloorNum,
          referenceNo: txRefNo,
          buildingId:
            activeBuildingId && activeBuildingId !== 'all'
              ? activeBuildingId
              : DEFAULT_BUILDING_ID,
          uid,
          userName,
          staffUids,
        });
      }
      closeModal();
    } finally {
      setBusy(false);
    }
  }

  function handleExportCsv() {
    const header = [
      'ວັນທີ',
      'ປະເພດ',
      'ໝວດໝູ່',
      'ສິນຄ້າ',
      'ຈຳນວນ',
      'ລາຍລະອຽດ',
      'ຫ້ອງ',
      'ຊັ້ນ',
      'ຊ່ອງທາງຊຳລະ',
      'ຈຳນວນເງິນ',
      'ເລກອ້າງອີງ',
    ];
    const rows = filtered.map((tx) => [
      tx.date,
      tx.type === 'income' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ',
      `"${getTransactionCategoryLabel(tx).replace(/"/g, '""')}"`,
      `"${(tx.itemName || '').replace(/"/g, '""')}"`,
      tx.quantity && tx.quantity > 0 ? `"${tx.quantity} ${tx.unitLabel || ''}"` : '-',
      `"${tx.description.replace(/"/g, '""')}"`,
      tx.roomNumber || '-',
      tx.floorNumber > 0 ? String(tx.floorNumber) : '-',
      PAYMENT_METHOD_LABELS[tx.paymentMethod],
      String(tx.type === 'income' ? tx.amount : -tx.amount),
      tx.referenceNo || '-',
    ]);
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `thavone-ledger-${effectiveDateFrom || 'start'}-to-${effectiveDateTo || 'end'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const availableCategories = activeType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">ບັນຊີລາຍຮັບ - ລາຍຈ່າຍ</h2>
          <p className="text-xs text-slate-500 mt-1">
            ບັນທຶກ ແລະ ຕິດຕາມລາຍຮັບ-ລາຍຈ່າຍທຸກລາຍການຂອງໂຮງແຮມແບບຄົບວົງຈອນ
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => openMultiModal('expense')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-rose-700 text-white text-xs font-semibold rounded-lg hover:bg-rose-800 cursor-pointer shadow-xs"
          >
            <ShoppingCart className="w-3.5 h-3.5" />
            <span>+ ຊື້ເຂົ້າມິນິມາກ (ຫຼາຍລາຍການ)</span>
          </button>
          <button
            type="button"
            onClick={() => openMultiModal('income')}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer shadow-xs"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>+ ຂາຍອອກມິນິມາກ (ຫຼາຍລາຍການ)</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>ສົ່ງອອກ CSV</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeFilter('all');
              setCategoryFilter('all');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-800 text-white text-xs font-medium rounded-lg hover:bg-slate-900 cursor-pointer transition-all ${
              typeFilter === 'all'
                ? 'ring-2 ring-offset-2 ring-slate-900 font-semibold shadow-sm'
                : 'opacity-80 hover:opacity-100'
            }`}
          >
            <span>ທັງໝົດ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeFilter('income');
              setCategoryFilter('all');
              setNewCatType('income');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 cursor-pointer transition-all ${
              typeFilter === 'income'
                ? 'ring-2 ring-offset-2 ring-teal-700 font-semibold shadow-sm'
                : 'opacity-80 hover:opacity-100'
            }`}
          >
            <span>ລາຍຮັບ</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTypeFilter('expense');
              setCategoryFilter('all');
              setNewCatType('expense');
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-700 text-white text-xs font-medium rounded-lg hover:bg-rose-800 cursor-pointer transition-all ${
              typeFilter === 'expense'
                ? 'ring-2 ring-offset-2 ring-rose-700 font-semibold shadow-sm'
                : 'opacity-80 hover:opacity-100'
            }`}
          >
            <span>ລາຍຈ່າຍ</span>
          </button>
        </div>
      </div>

      {/* Filter Bar (Directly below top buttons) */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative min-w-[200px] flex-1 max-w-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ຄົ້ນຫາສິນຄ້າ, ລາຍລະອຽດ, ຫ້ອງ, ໝວດໝູ່..."
              className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">ທຸກໝວດໝູ່</option>
            {(typeFilter === 'all' || typeFilter === 'income') &&
              INCOME_CATEGORIES.map((c) => (
                <option key={`inc_${c.value}`} value={`std:income:${c.value}`}>
                  + {c.label}
                </option>
              ))}
            {(typeFilter === 'all' || typeFilter === 'expense') &&
              EXPENSE_CATEGORIES.map((c) => (
                <option key={`exp_${c.value}`} value={`std:expense:${c.value}`}>
                  - {c.label}
                </option>
              ))}
            {customCategories
              .filter((cc) => typeFilter === 'all' || cc.type === typeFilter)
              .map((cc) => (
                <option key={cc.id} value={`preset:${cc.type}:${cc.label.trim()}`}>
                  ★ {cc.label} ({cc.type === 'income' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'})
                </option>
              ))}
          </select>

          {(periodMode !== 'all' || dateFrom || dateTo || categoryFilter !== 'all' || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setPeriodMode('all');
                setDateFrom('');
                setDateTo('');
                setCategoryFilter('all');
                setSearchQuery('');
              }}
              className="text-xs text-teal-700 hover:underline px-1 cursor-pointer"
            >
              ລ້າງຕົວກອງ
            </button>
          )}
        </div>

        {/* Period Tabs: All / Daily / Monthly / Yearly / Custom Date Range */}
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
            <Calendar className="w-3.5 h-3.5 text-teal-700" />
            <span>ຕົວກອງເວລາ:</span>
          </span>
          <div className="inline-flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                { key: 'all', label: 'ທັງໝົດ' },
                { key: 'day', label: 'ລາຍວັນ' },
                { key: 'month', label: 'ລາຍເດືອນ' },
                { key: 'year', label: 'ລາຍປີ' },
                { key: 'custom', label: 'ເລືອກຊ່ວງວັນທີ' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setPeriodMode(opt.key)}
                className={`px-2.5 py-1 text-xs rounded-md transition-colors cursor-pointer ${
                  periodMode === opt.key
                    ? 'bg-slate-900 text-white font-semibold shadow-xs'
                    : 'text-slate-700 hover:bg-white/80'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {periodMode === 'day' && (
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                aria-label="ເລືອກວັນທີ"
                className="px-2.5 py-1 text-xs border border-teal-300 rounded-lg font-mono text-slate-800 bg-teal-50/40"
              />
              {selectedDay !== today && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(today)}
                  className="px-2 py-1 text-[11px] font-medium bg-teal-50 text-teal-800 border border-teal-200 rounded-md hover:bg-teal-100 cursor-pointer"
                >
                  ມື້ນີ້
                </button>
              )}
            </div>
          )}

          {periodMode === 'month' && (
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              aria-label="ເລືອກເດືອນ"
              className="px-2.5 py-1 text-xs border border-teal-300 rounded-lg font-mono text-slate-800 bg-teal-50/40"
            />
          )}

          {periodMode === 'year' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              aria-label="ເລືອກປີ"
              className="px-2.5 py-1 text-xs border border-teal-300 rounded-lg font-mono text-slate-800 bg-teal-50/40"
            >
              {availableYears.map((y) => (
                <option key={y} value={y}>
                  ປີ {y}
                </option>
              ))}
            </select>
          )}

          {periodMode === 'custom' && (
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="ຈາກວັນທີ"
                className="px-2.5 py-1 text-xs border border-teal-300 rounded-lg font-mono text-slate-700 bg-teal-50/40"
              />
              <span className="text-xs text-slate-500">ຫາ</span>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="ຫາວັນທີ"
                className="px-2.5 py-1 text-xs border border-teal-300 rounded-lg font-mono text-slate-700 bg-teal-50/40"
              />
            </div>
          )}

          <span className="ml-auto text-[11px] font-medium text-teal-900 bg-teal-50 border border-teal-200 px-2.5 py-1 rounded-md">
            {periodLabel}
          </span>
        </div>
      </div>

      {/* Multi-Building Financial Breakdown (When Owner views All Buildings) */}
      {activeBuildingId === 'all' && buildings.length > 1 && (
        <div className="bg-white border border-teal-200 rounded-xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-xs">
            <span className="font-bold text-teal-950 flex items-center gap-1.5">
              <Building2 className="w-4 h-4 text-teal-700" />
              <span>ສະຫຼຸບບັນຊີແຍກຕາມແຕ່ລະຫຼັງ ({periodLabel})</span>
            </span>
            <span className="text-[11px] text-slate-500">ກົດເລືອກຫຼັງເພື່ອເບິ່ງສະເພາະຫຼັງນັ້ນ</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2.5">
            {buildings.map((bldg) => {
              let bInc = 0;
              let bExp = 0;
              for (const tx of dateAndSearchFiltered) {
                if (resolveRecordBuildingId(tx.buildingId) !== bldg.id) continue;
                if (tx.type === 'income') bInc += tx.amount;
                else bExp += tx.amount;
              }
              const bNet = bInc - bExp;
              return (
                <button
                  key={bldg.id}
                  type="button"
                  onClick={() => onSelectBuilding?.(bldg.id)}
                  className="text-left rounded-xl border border-slate-200 hover:border-teal-400 bg-slate-50/70 hover:bg-teal-50/40 p-2.5 text-[11px] space-y-1 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 font-bold text-slate-900">
                    <span className="truncate">{bldg.name}</span>
                    <span className="px-1.5 py-0.5 rounded bg-teal-100 text-teal-900 font-mono text-[10px]">
                      {bldg.code}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700 font-mono">
                    <span>ຮັບ:</span>
                    <span className="font-semibold">+{formatMoney(bInc, currency)}</span>
                  </div>
                  <div className="flex justify-between text-rose-700 font-mono">
                    <span>ຈ່າຍ:</span>
                    <span className="font-semibold">-{formatMoney(bExp, currency)}</span>
                  </div>
                  <div className="flex justify-between pt-1 border-t border-slate-200 font-mono font-bold text-slate-900">
                    <span>ສຸດທິ:</span>
                    <span className={bNet >= 0 ? 'text-teal-900' : 'text-rose-700'}>
                      {formatMoney(bNet, currency)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Filtered Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/75 border border-emerald-200/80 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-emerald-900 font-medium">ລາຍຮັບລວມ (ຕາມຕົວກອງ)</div>
            <div className="text-xl font-semibold font-mono text-emerald-800 tabular-nums mt-1">
              {formatMoney(totals.income, currency)}
            </div>
          </div>
          <ArrowUpRight className="w-5 h-5 text-emerald-600" />
        </div>
        <div className="bg-gradient-to-br from-rose-50/90 via-white to-orange-50/75 border border-rose-200/80 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-rose-900 font-medium">ລາຍຈ່າຍລວມ (ຕາມຕົວກອງ)</div>
            <div className="text-xl font-semibold font-mono text-rose-800 tabular-nums mt-1">
              {formatMoney(totals.expense, currency)}
            </div>
          </div>
          <ArrowDownRight className="w-5 h-5 text-rose-600" />
        </div>
        <div className="bg-gradient-to-br from-sky-50/90 via-white to-indigo-50/75 border border-sky-200/80 rounded-xl p-4 flex items-center justify-between shadow-xs">
          <div>
            <div className="text-xs text-sky-900 font-medium">ຍອດຄົງເຫຼືອສຸດທິ</div>
            <div
              className={`text-xl font-semibold font-mono tabular-nums mt-1 ${
                totals.net >= 0 ? 'text-slate-900' : 'text-rose-700'
              }`}
            >
              {formatMoney(totals.net, currency)}
            </div>
          </div>
          <Wallet className="w-5 h-5 text-sky-700" />
        </div>
      </div>

      {/* Category Breakdown Blocks (Soft Pastel Gradients) */}
      <section className="bg-gradient-to-br from-white via-slate-50/50 to-teal-50/30 border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
              ສະຫຼຸບຕາມໝວດໝູ່ ({typeFilter === 'income' ? 'ລາຍຮັບ' : typeFilter === 'expense' ? 'ລາຍຈ່າຍ' : 'ທັງໝົດ'})
            </h3>
            {categoryFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setCategoryFilter('all')}
                className="text-[11px] font-medium text-teal-700 hover:underline cursor-pointer"
              >
                ສະແດງທຸກໝວດໝູ່
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              if (typeFilter !== 'all') setNewCatType(typeFilter);
              setShowAddCategoryForm((v) => !v);
            }}
            className={`inline-flex items-center gap-1 px-3 py-1.5 text-white text-xs font-medium rounded-lg cursor-pointer transition-colors ${
              typeFilter === 'expense'
                ? 'bg-rose-700 hover:bg-rose-800'
                : 'bg-teal-700 hover:bg-teal-800'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>ເພີ່ມໝວດໝູ່</span>
          </button>
        </div>

        {showAddCategoryForm && (
          <form
            onSubmit={(e) => void handleQuickAddCategory(e)}
            className="rounded-xl border border-slate-200 bg-slate-50 p-3 flex flex-wrap items-center gap-2"
          >
            {typeFilter === 'all' && (
              <select
                value={newCatType}
                onChange={(e) => setNewCatType(e.target.value as TransactionType)}
                className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 font-medium"
              >
                <option value="income">ໝວດໝູ່ລາຍຮັບ</option>
                <option value="expense">ໝວດໝູ່ລາຍຈ່າຍ</option>
              </select>
            )}
            <input
              type="text"
              required
              maxLength={80}
              value={newCatLabel}
              onChange={(e) => setNewCatLabel(e.target.value)}
              placeholder={
                (typeFilter === 'all' ? newCatType : typeFilter) === 'income'
                  ? 'ຊື່ໝວດໝູ່ລາຍຮັບໃໝ່ (ເຊັ່ນ: ຂາຍນ້ຳດື່ມ/ເຄື່ອງດື່ມ)...'
                  : 'ຊື່ໝວດໝູ່ລາຍຈ່າຍໃໝ່ (ເຊັ່ນ: ຊື້ນ້ຳດື່ມມາຂາຍ)...'
              }
              className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            />
            <button
              type="submit"
              disabled={busy}
              className={`px-3.5 py-1.5 text-xs font-semibold text-white rounded-lg cursor-pointer ${
                (typeFilter === 'all' ? newCatType : typeFilter) === 'expense'
                  ? 'bg-rose-700 hover:bg-rose-800'
                  : 'bg-teal-700 hover:bg-teal-800'
              }`}
            >
              ບັນທຶກ
            </button>
            <button
              type="button"
              onClick={() => setShowAddCategoryForm(false)}
              className="px-3 py-1.5 text-xs border border-slate-300 bg-white text-slate-700 rounded-lg cursor-pointer"
            >
              ຍົກເລີກ
            </button>
          </form>
        )}

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5">
          {categoryBreakdown.map((item) => {
            const isSelected = categoryFilter === item.key;
            const isIncome = item.type === 'income';
            const paired = pairedNetByCategoryKey.get(item.key);
            return (
              <div
                key={item.key}
                className={`relative rounded-xl border p-3 transition-all ${
                  isSelected
                    ? isIncome
                      ? 'bg-gradient-to-br from-teal-100/90 via-emerald-50 to-sky-100/80 border-teal-500 ring-1 ring-teal-400/50 shadow-xs'
                      : 'bg-gradient-to-br from-rose-100/90 via-pink-50 to-amber-100/80 border-rose-500 ring-1 ring-rose-400/50 shadow-xs'
                    : paired
                    ? 'bg-gradient-to-br from-amber-50/80 via-sky-50/45 to-emerald-50/70 border-amber-300/80 hover:border-amber-400'
                    : isIncome
                    ? 'bg-gradient-to-br from-emerald-50/80 via-teal-50/45 to-sky-50/55 border-emerald-200/80 hover:border-emerald-400'
                    : 'bg-gradient-to-br from-rose-50/80 via-orange-50/45 to-amber-50/55 border-rose-200/80 hover:border-rose-400'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setCategoryFilter((prev) => (prev === item.key ? 'all' : item.key))
                  }
                  className="w-full text-left cursor-pointer space-y-1"
                >
                  <div className="flex items-start justify-between gap-1.5">
                    <span className="text-xs font-semibold text-slate-900 leading-snug line-clamp-1">
                      {item.label}
                    </span>
                    {typeFilter === 'all' && (
                      <span
                        className={`text-[10px] font-semibold shrink-0 ${
                          isIncome ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isIncome ? 'ຮັບ' : 'ຈ່າຍ'}
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2 pt-0.5">
                    <span
                      className={`text-xs font-bold font-mono tabular-nums ${
                        isIncome ? 'text-emerald-700' : 'text-rose-700'
                      }`}
                    >
                      {formatMoney(item.total, currency)}
                    </span>
                    <span className="text-[11px] text-slate-500 font-mono tabular-nums shrink-0">
                      {item.count} ລາຍການ
                    </span>
                  </div>
                  {paired && (
                    <div className="pt-1 mt-1 border-t border-amber-200/70 flex items-center justify-between text-[10px] font-mono tabular-nums">
                      <span className="font-sans text-slate-600">ທຽບຊື້-ຂາຍ:</span>
                      <span
                        className={`font-bold ${
                          paired.net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {paired.net >= 0 ? '+' : ''}
                        {formatMoney(paired.net, currency)}
                      </span>
                    </div>
                  )}
                </button>
                {isAdmin && item.customId && (
                  <button
                    type="button"
                    onClick={() => void deleteCustomCategory(item.customId!)}
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-white border border-slate-200 text-slate-400 hover:text-rose-600 flex items-center justify-center shadow-xs cursor-pointer"
                    title="ລຶບໝວດໝູ່ນີ້"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Paired Buy-to-Resell Profit/Loss Section (Only for categories/items with both expense & income) */}
      {(pairedResellCategories.length > 0 || resellItemSummaries.length > 0) && (
        <section className="bg-gradient-to-br from-amber-50/75 via-white to-emerald-50/60 border border-amber-200/80 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <Package className="w-4 h-4 text-amber-700" />
                <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                  ສົມທຽບໝວດ &quot;ຊື້ມາຂາຍ&quot; &amp; ມິນິມາກ (ລາຍຈ່າຍທຶນ vs ລາຍຮັບຂາຍ)
                </h3>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                ຕິດຕາມລາຍວັນ/ລາຍເດືອນ/ລາຍປີ ວ່າຊື້ຫຍັງ-ຂາຍຫຍັງ ຊ່ວງເດືອນໃດ ແລະ ຊື້ມາໄດ້ຈັກມື້ແລ້ວໃນຊຸດນັ້ນ
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => openMultiModal('expense')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-rose-700 text-white text-[11px] font-semibold rounded-lg hover:bg-rose-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ຊື້ເຂົ້າຫຼາຍລາຍການ</span>
              </button>
              <button
                type="button"
                onClick={() => openMultiModal('income')}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-700 text-white text-[11px] font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ຂາຍອອກຫຼາຍລາຍການ</span>
              </button>
            </div>
          </div>

          {/* Inline Period Quick Filter for Buy-in / Sell-out Tracking */}
          <div className="flex flex-wrap items-center gap-2 bg-white/85 border border-amber-200/80 rounded-lg px-3 py-2">
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-950">
              <Calendar className="w-3.5 h-3.5 text-amber-700" />
              <span>ເບິ່ງລາຍການຊື້-ຂາຍ:</span>
            </span>
            <div className="inline-flex flex-wrap items-center gap-1">
              {(
                [
                  { key: 'all', label: 'ທັງໝົດ' },
                  { key: 'day', label: 'ລາຍວັນ' },
                  { key: 'month', label: 'ລາຍເດືອນ' },
                  { key: 'year', label: 'ລາຍປີ' },
                  { key: 'custom', label: 'ເລືອກວັນທີ' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => setPeriodMode(opt.key)}
                  className={`px-2 py-1 text-[11px] rounded-md border transition-colors cursor-pointer ${
                    periodMode === opt.key
                      ? 'bg-amber-800 text-white border-amber-800 font-semibold'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {periodMode === 'day' && (
              <input
                type="date"
                value={selectedDay}
                onChange={(e) => setSelectedDay(e.target.value)}
                aria-label="ເລືອກວັນທີຊື້-ຂາຍ"
                className="px-2 py-1 text-xs border border-amber-300 rounded-md font-mono bg-white"
              />
            )}
            {periodMode === 'month' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="ເລືອກເດືອນຊື້-ຂາຍ"
                className="px-2 py-1 text-xs border border-amber-300 rounded-md font-mono bg-white"
              />
            )}
            {periodMode === 'year' && (
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="ເລືອກປີຊື້-ຂາຍ"
                className="px-2 py-1 text-xs border border-amber-300 rounded-md font-mono bg-white"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    ປີ {y}
                  </option>
                ))}
              </select>
            )}
            {periodMode === 'custom' && (
              <div className="flex items-center gap-1 text-xs">
                <input
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                  className="px-2 py-1 text-xs border border-amber-300 rounded-md font-mono bg-white"
                />
                <span className="text-slate-500">ຫາ</span>
                <input
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                  className="px-2 py-1 text-xs border border-amber-300 rounded-md font-mono bg-white"
                />
              </div>
            )}
            <span className="ml-auto text-[11px] font-mono text-amber-900 font-semibold">
              {periodLabel}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {pairedResellCategories.map((p) => (
              <div
                key={p.pairKey}
                className="rounded-xl border border-amber-200/90 bg-gradient-to-br from-white via-amber-50/40 to-emerald-50/40 p-3.5 space-y-1.5 text-xs"
              >
                <div className="font-semibold text-slate-900">{p.label}</div>
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-rose-800">ທຶນຊື້ມາຂາຍ (ຈ່າຍ):</span>
                  <span className="font-semibold text-rose-700">
                    -{formatMoney(p.expenseTotal, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-mono tabular-nums">
                  <span className="font-sans text-emerald-800">ຍອດຂາຍໄດ້ (ຮັບ):</span>
                  <span className="font-semibold text-emerald-700">
                    +{formatMoney(p.incomeTotal, currency)}
                  </span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-amber-200/70 font-mono tabular-nums">
                  <span className="font-sans font-semibold text-slate-700">
                    {p.net >= 0 ? 'ກຳໄລສຸດທິ:' : 'ທຶນຍັງຄ້າງ / ຂາດທຶນ:'}
                  </span>
                  <span
                    className={`font-bold ${
                      p.net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {p.net >= 0 ? '+' : ''}
                    {formatMoney(p.net, currency)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {resellItemSummaries.length === 0 ? (
            <div className="bg-white/85 border border-amber-200/80 rounded-xl p-6 text-center text-xs text-slate-600">
              ບໍ່ມີລາຍການຊື້ເຂົ້າ ຫຼື ຂາຍອອກສິນຄ້າໃນຊ່ວງເວລາທີ່ເລືອກ ({periodLabel})
            </div>
          ) : (
            <DragScrollContainer className="bg-white/90 border border-amber-200/80 rounded-xl">
              <table className="w-full text-xs">
                <thead>
                  <tr className="bg-amber-50/70 border-b border-amber-200/70 text-slate-700">
                    <th className="text-left px-3.5 py-2 font-medium">ຊື່ສິນຄ້າ</th>
                    <th className="text-right px-3.5 py-2 font-medium">
                      {periodMode === 'all' ? 'ຊື້ເຂົ້າ' : 'ຊື້ເຂົ້າ (ໃນຊ່ວງ)'}
                    </th>
                    <th className="text-right px-3.5 py-2 font-medium">
                      {periodMode === 'all' ? 'ຂາຍອອກ' : 'ຂາຍອອກ (ໃນຊ່ວງ)'}
                    </th>
                    <th className="text-right px-3.5 py-2 font-medium">ຄົງເຫຼືອ (ສະຕັອກຈິງ)</th>
                    <th className="text-right px-3.5 py-2 font-medium">ທຶນຊື້ (ຈ່າຍ)</th>
                    <th className="text-right px-3.5 py-2 font-medium">ຍອດຂາຍ (ຮັບ)</th>
                    <th className="text-right px-3.5 py-2 font-medium">ກຳໄລ / ຄ້າງທຶນ</th>
                    <th className="text-right px-3.5 py-2 font-medium">ຈັດການ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {resellItemSummaries.map((item) => {
                    const isExpanded = expandedResellKey === item.key;
                    const fullStock = allResellStockMap.get(item.key);
                    const effectivePackSize = fullStock ? fullStock.packSize : item.packSize;
                    const effectiveUnitLabel = fullStock ? fullStock.unitLabel : item.unitLabel;
                    const effectiveSubUnitLabel = fullStock ? fullStock.subUnitLabel : item.subUnitLabel;
                    const trueRemainingBase = fullStock
                      ? fullStock.remainingBaseQty
                      : item.remainingBaseQty;
                    const trueBoughtBase = fullStock
                      ? fullStock.boughtBaseQty
                      : item.boughtBaseQty;
                    const trueIsOversold = fullStock ? fullStock.isOversold : item.isOversold;
                    const displayActiveLot = item.activeLot ?? fullStock?.activeLot ?? null;
                    const displayLots =
                      fullStock && fullStock.lots.length > 0 ? fullStock.lots : item.lots;
                    const displayTimeline = fullStock ? fullStock.txTimeline : item.txTimeline;
                    const buyMonthsText = formatMonthsSummary(
                      fullStock ? fullStock.txs : item.txs,
                      'expense'
                    );
                    const sellMonthsText = formatMonthsSummary(item.txs, 'income');

                    const isOutOfStock =
                      !trueIsOversold && trueBoughtBase > 0 && trueRemainingBase === 0;
                    const boughtDisplay =
                      item.boughtBaseQty > 0
                        ? formatDualUnitQty(
                            item.boughtBaseQty,
                            effectivePackSize,
                            effectiveUnitLabel,
                            effectiveSubUnitLabel
                          )
                        : '-';
                    const soldDisplay =
                      item.soldBaseQty > 0
                        ? formatDualUnitQty(
                            item.soldBaseQty,
                            effectivePackSize,
                            effectiveUnitLabel,
                            effectiveSubUnitLabel
                          )
                        : '-';
                    const remainingDisplay = formatDualUnitQty(
                      trueRemainingBase,
                      effectivePackSize,
                      effectiveUnitLabel,
                      effectiveSubUnitLabel
                    );

                    return (
                      <Fragment key={item.key}>
                        <tr
                          className={
                            trueIsOversold
                              ? 'bg-rose-50/70'
                              : isExpanded
                              ? 'bg-amber-50/60'
                              : 'hover:bg-amber-50/30'
                          }
                        >
                          <td className="px-3.5 py-2 font-medium text-slate-900">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span>{item.itemName}</span>
                              <span className="text-[10px] font-mono text-slate-500">
                                ({item.txs.length})
                              </span>
                              {effectivePackSize > 1 && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100/80 text-amber-900 text-[10px] font-medium">
                                  1 {effectiveUnitLabel || 'ແພັກ'} = {effectivePackSize}{' '}
                                  {effectiveSubUnitLabel || 'ຕຸກ'}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px]">
                              <span className="text-slate-500">{item.categoryLabel}</span>
                              {displayActiveLot ? (
                                <span className="inline-flex items-center gap-1 text-amber-800 font-medium">
                                  <Clock className="w-2.5 h-2.5 shrink-0" />
                                  <span>
                                    ຊຸດ #{displayActiveLot.lotNumber} ({displayActiveLot.date}) ·{' '}
                                    {formatDaysSinceLabel(displayActiveLot.daysSince)}
                                  </span>
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-rose-700 font-semibold">
                                  <AlertTriangle className="w-2.5 h-2.5 shrink-0" />
                                  <span>ຍັງບໍ່ມີລາຍການຊື້ເຂົ້າ</span>
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-500 font-mono">
                              <span>ຮັບເຂົ້າເດືອນ: {buyMonthsText}</span>
                              <span>·</span>
                              <span>ຂາຍອອກເດືອນ: {sellMonthsText}</span>
                            </div>
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums text-slate-700">
                            <div>{boughtDisplay}</div>
                            {effectivePackSize > 1 && item.boughtBaseQty > 0 && (
                              <div className="text-[10px] text-slate-500">
                                ({item.boughtBaseQty} {effectiveSubUnitLabel || 'ຕຸກ'})
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums text-slate-700">
                            <div>{soldDisplay}</div>
                            {effectivePackSize > 1 && item.soldBaseQty > 0 && (
                              <div className="text-[10px] text-slate-500">
                                ({item.soldBaseQty} {effectiveSubUnitLabel || 'ຕຸກ'})
                              </div>
                            )}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums font-semibold">
                            {trueIsOversold ? (
                              <div className="inline-flex flex-col items-end text-rose-700">
                                <span>{remainingDisplay}</span>
                                <span className="text-[10px] font-sans font-bold">
                                  ຜິດພາດ: ຂາຍເກີນ!
                                </span>
                              </div>
                            ) : isOutOfStock ? (
                              <div className="inline-flex flex-col items-end text-amber-800">
                                <span>{remainingDisplay}</span>
                                <span className="text-[10px] font-sans font-semibold">
                                  ໝົດສະຕັອກ
                                </span>
                              </div>
                            ) : trueBoughtBase > 0 || item.soldBaseQty > 0 ? (
                              <div className="inline-flex flex-col items-end text-slate-800">
                                <span>{remainingDisplay}</span>
                                {effectivePackSize > 1 && (
                                  <span className="text-[10px] font-normal text-slate-500">
                                    (ລວມ {trueRemainingBase} {effectiveSubUnitLabel || 'ຕຸກ'})
                                  </span>
                                )}
                              </div>
                            ) : (
                              '-'
                            )}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums text-rose-700">
                            {formatMoney(item.expenseTotal, currency)}
                          </td>
                          <td className="px-3.5 py-2 text-right font-mono tabular-nums text-emerald-700">
                            {formatMoney(item.incomeTotal, currency)}
                          </td>
                          <td
                            className={`px-3.5 py-2 text-right font-mono font-bold tabular-nums ${
                              item.net >= 0 ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {item.net >= 0 ? '+' : ''}
                            {formatMoney(item.net, currency)}
                          </td>
                          <td className="px-3.5 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openNewResellTxModal('expense', item)}
                                className="inline-flex items-center gap-0.5 px-2 py-1 border border-rose-200 bg-rose-50/70 text-rose-700 rounded-md hover:bg-rose-100 cursor-pointer text-[11px] font-medium"
                                title="ບັນທຶກຊື້ເຂົ້າເພີ່ມ"
                              >
                                <Plus className="w-3 h-3" />
                                <span>ຊື້</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => openNewResellTxModal('income', item)}
                                className={`inline-flex items-center gap-0.5 px-2 py-1 border rounded-md cursor-pointer text-[11px] font-medium ${
                                  trueRemainingBase <= 0
                                    ? 'border-slate-200 bg-slate-100 text-slate-500 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200'
                                    : 'border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100'
                                }`}
                                title={
                                  trueRemainingBase <= 0
                                    ? 'ສິນຄ້າໝົດສະຕັອກ (ບໍ່ມີສິນຄ້າຂາຍໄດ້)'
                                    : 'ບັນທຶກຂາຍອອກເພີ່ມ'
                                }
                              >
                                <Plus className="w-3 h-3" />
                                <span>ຂາຍ</span>
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  toggleExpandResellItem({
                                    key: item.key,
                                    itemName: item.itemName,
                                    unitLabel: effectiveUnitLabel,
                                    subUnitLabel: effectiveSubUnitLabel,
                                    packSize: effectivePackSize,
                                  })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 border rounded-md cursor-pointer text-[11px] font-medium ${
                                  isExpanded
                                    ? 'bg-slate-900 text-white border-slate-900'
                                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                                }`}
                                title="ດັດແກ້ / ເບິ່ງລາຍການຊື້-ຂາຍຂອງສິນຄ້ານີ້"
                              >
                                <Edit3 className="w-3 h-3" />
                                <span>{isExpanded ? 'ປິດ' : 'ດັດແກ້'}</span>
                                {isExpanded ? (
                                  <ChevronUp className="w-3 h-3" />
                                ) : (
                                  <ChevronDown className="w-3 h-3" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                        {isExpanded && (
                          <tr key={`${item.key}_detail`} className="bg-amber-50/40">
                            <td colSpan={8} className="px-3.5 py-3">
                              <div className="bg-white border border-amber-200/80 rounded-xl p-3 space-y-3">
                                <div className="flex flex-wrap items-end justify-between gap-2 pb-2.5 border-b border-slate-100">
                                  <div className="flex flex-wrap items-end gap-2">
                                    <div>
                                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                                        ແກ້ໄຂຊື່ສິນຄ້າ (ປ່ຽນທຸກລາຍການ)
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={100}
                                        value={renameResellItemName}
                                        onChange={(e) => setRenameResellItemName(e.target.value)}
                                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white w-44"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                                        ໜ່ວຍໃຫຍ່ (ເຊັ່ນ: ແພັກ)
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={40}
                                        value={renameResellUnitLabel}
                                        onChange={(e) => setRenameResellUnitLabel(e.target.value)}
                                        placeholder="ແພັກ / ແກັດ"
                                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white w-24"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                                        ຈຳນວນຕໍ່ 1 ໜ່ວຍໃຫຍ່
                                      </label>
                                      <input
                                        type="number"
                                        min={1}
                                        max={100000}
                                        value={renameResellPackSize || 1}
                                        onChange={(e) =>
                                          setRenameResellPackSize(
                                            Math.max(1, Math.round(Number(e.target.value) || 1))
                                          )
                                        }
                                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white w-20 font-mono"
                                      />
                                    </div>
                                    <div>
                                      <label className="block text-[10px] font-medium text-slate-600 mb-0.5">
                                        ໜ່ວຍຍ່ອຍ (ເຊັ່ນ: ຕຸກ)
                                      </label>
                                      <input
                                        type="text"
                                        maxLength={40}
                                        value={renameResellSubUnitLabel}
                                        onChange={(e) => setRenameResellSubUnitLabel(e.target.value)}
                                        placeholder="ຕຸກ / ອັນ"
                                        className="px-2.5 py-1 text-xs border border-slate-300 rounded-md bg-white w-24"
                                      />
                                    </div>
                                    <button
                                      type="button"
                                      disabled={
                                        busy ||
                                        !renameResellItemName.trim() ||
                                        (renameResellItemName.trim() === item.itemName &&
                                          renameResellUnitLabel.trim() === effectiveUnitLabel &&
                                          renameResellSubUnitLabel.trim() === effectiveSubUnitLabel &&
                                          Math.max(1, Math.round(renameResellPackSize || 1)) ===
                                            effectivePackSize)
                                      }
                                      onClick={() =>
                                        void handleSaveResellItemMeta({
                                          itemName: item.itemName,
                                          unitLabel: effectiveUnitLabel,
                                          subUnitLabel: effectiveSubUnitLabel,
                                          packSize: effectivePackSize,
                                          txs: fullStock ? fullStock.txs : item.txs,
                                        })
                                      }
                                      className="px-3 py-1 text-xs font-medium bg-teal-700 text-white rounded-md hover:bg-teal-800 disabled:opacity-40 cursor-pointer"
                                    >
                                      ບັນທຶກຊື່ / ໜ່ວຍ
                                    </button>
                                  </div>
                                  <span className="text-[11px] text-slate-500">
                                    ກົດ &quot;ແກ້ໄຂ&quot; ທີ່ແຕ່ລະລາຍການເພື່ອປັບຈຳນວນຊື້-ຂາຍ ຫຼື ຈຳນວນເງິນ
                                  </span>
                                </div>

                                {displayLots.length > 0 && (
                                  <div className="bg-amber-50/60 border border-amber-200/70 rounded-lg p-2.5 space-y-1.5">
                                    <div className="text-[11px] font-semibold text-amber-950">
                                      ສະຫຼຸບຊຸດສິນຄ້າທີ່ຊື້ເຂົ້າ ({displayLots.length} ຊຸດ):
                                    </div>
                                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                      {displayLots.map((lot) => (
                                        <div
                                          key={lot.txId}
                                          className="bg-white border border-amber-200 rounded-md px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2"
                                        >
                                          <div className="min-w-0">
                                            <div className="font-semibold text-slate-900">
                                              ຊຸດ #{lot.lotNumber}{' '}
                                              <span className="font-mono text-slate-500 font-normal">
                                                ({lot.date})
                                              </span>
                                            </div>
                                            <div className="text-amber-800 font-medium">
                                              {formatDaysSinceLabel(lot.daysSince)}
                                            </div>
                                          </div>
                                          <div className="text-right font-mono tabular-nums shrink-0">
                                            <div className="font-bold text-slate-900">
                                              ເຫຼືອ{' '}
                                              {formatDualUnitQty(
                                                lot.remainingBaseQty,
                                                effectivePackSize,
                                                effectiveUnitLabel,
                                                effectiveSubUnitLabel
                                              )}
                                            </div>
                                            <div className="text-[10px] text-slate-500">
                                              ຊື້ເຂົ້າ:{' '}
                                              {formatDualUnitQty(
                                                lot.boughtBaseQty,
                                                effectivePackSize,
                                                effectiveUnitLabel,
                                                effectiveSubUnitLabel
                                              )}
                                            </div>
                                            <div className="text-rose-700 text-[10px]">
                                              ທຶນ: {formatMoney(lot.costAmount, currency)}
                                            </div>
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                <div className="divide-y divide-slate-100">
                                  {item.txs.map((tx) => {
                                    const tl = displayTimeline.get(tx.id);
                                    const enteredLabel = formatTxEnteredQty(
                                      tx,
                                      effectivePackSize,
                                      effectiveUnitLabel,
                                      effectiveSubUnitLabel
                                    );
                                    const runningRemainingLabel = tl
                                      ? formatDualUnitQty(
                                          tl.runningBaseQtyAfter,
                                          effectivePackSize,
                                          effectiveUnitLabel,
                                          effectiveSubUnitLabel
                                        )
                                      : '';
                                    return (
                                      <div
                                        key={tx.id}
                                        className={`py-2 px-1.5 rounded flex flex-wrap items-center justify-between gap-2 text-xs ${
                                          tl?.oversold ? 'bg-rose-50/70' : ''
                                        }`}
                                      >
                                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                                          <span className="font-mono text-slate-500 tabular-nums">
                                            {tx.date}
                                          </span>
                                          <span
                                            className={`px-1.5 py-0.5 rounded text-[11px] font-semibold ${
                                              tx.type === 'expense'
                                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                            }`}
                                          >
                                            {tx.type === 'expense' ? 'ຊື້ເຂົ້າ (-)' : 'ຂາຍອອກ (+)'}
                                          </span>
                                          <span className="font-mono font-semibold text-slate-800 tabular-nums">
                                            {enteredLabel}
                                          </span>
                                          {tx.unitPrice && tx.unitPrice > 0 && (
                                            <span className="text-[10px] font-mono text-slate-500">
                                              @{formatMoney(tx.unitPrice, currency)}
                                            </span>
                                          )}
                                          {tl?.lotNumber ? (
                                            <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[10px] font-medium">
                                              ຊຸດ #{tl.lotNumber} ·{' '}
                                              {tl.daysSince !== null
                                                ? formatDaysSinceLabel(tl.daysSince)
                                                : ''}
                                            </span>
                                          ) : (
                                            <span className="px-1.5 py-0.5 rounded bg-rose-100 border border-rose-300 text-rose-800 text-[10px] font-bold">
                                              ບໍ່ມີຊຸດຊື້ເຂົ້າ
                                            </span>
                                          )}
                                          {tl && (
                                            <span
                                              className={`px-1.5 py-0.5 rounded text-[10px] font-mono font-semibold tabular-nums ${
                                                tl.oversold
                                                  ? 'bg-rose-100 text-rose-800 border border-rose-300'
                                                  : 'bg-slate-100 text-slate-800'
                                              }`}
                                            >
                                              {tl.oversold
                                                ? `ຜິດພາດ: ຂາຍເກີນ (${runningRemainingLabel})`
                                                : `ເຫຼືອ: ${runningRemainingLabel}`}
                                            </span>
                                          )}
                                          <span className="text-slate-600 truncate max-w-xs">
                                            {tx.description}
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                                          <div className="text-right">
                                            <div
                                              className={`font-mono font-semibold tabular-nums ${
                                                tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                                              }`}
                                            >
                                              {tx.type === 'income' ? '+' : '-'}
                                              {formatMoney(tx.amount, currency)}
                                            </div>
                                            {tl && (
                                              <div
                                                className={`text-[10px] font-mono tabular-nums ${
                                                  tl.runningNetAfter >= 0
                                                    ? 'text-emerald-700'
                                                    : 'text-rose-700'
                                                }`}
                                              >
                                                ຫັກລົບທຶນ: {tl.runningNetAfter >= 0 ? '+' : ''}
                                                {formatMoney(tl.runningNetAfter, currency)}
                                              </div>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => openEditModal(tx)}
                                            className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 rounded-md text-slate-700 hover:text-slate-950 hover:bg-slate-100 cursor-pointer"
                                          >
                                            <Edit3 className="w-3 h-3" />
                                            <span>ແກ້ໄຂ</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setConfirmDeleteTx(tx)}
                                            className="inline-flex items-center gap-1 px-2 py-1 border border-rose-200 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                                          >
                                            <Trash2 className="w-3 h-3" />
                                            <span>ຍົກເລີກ/ລຶບ</span>
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </DragScrollContainer>
          )}
        </section>
      )}

      {/* Collapsible Transactions History */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowHistory((v) => !v)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 transition-colors cursor-pointer"
            >
              <History className="w-4 h-4" />
              <span>
                {showHistory ? 'ຊ່ອນປະຫວັດລາຍການ' : 'ປະຫວັດລາຍການບັນຊີ'} ({filtered.length})
              </span>
              {showHistory ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </button>
            <span className="text-xs text-slate-600">
              ລາຍຮັບ {filtered.filter((t) => t.type === 'income').length} · ລາຍຈ່າຍ{' '}
              {filtered.filter((t) => t.type === 'expense').length} ລາຍການ
            </span>
          </div>
          {!showHistory && filtered.length > 0 && (
            <span className="text-[11px] text-slate-500">
              ກົດປຸ່ມ &quot;ປະຫວັດລາຍການບັນຊີ&quot; ເພື່ອເບິ່ງລາຍການທັງໝົດ, ແກ້ໄຂ ຫຼື ລຶບ
            </span>
          )}
        </div>

        {showHistory && (
          <>
            {filtered.length === 0 ? (
              <div className="p-12 text-center">
                <Wallet className="w-8 h-8 text-slate-400 mx-auto mb-3" />
                <p className="text-sm font-medium text-slate-800">ຍັງບໍ່ມີລາຍການບັນຊີ</p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  ກົດປຸ່ມ &quot;+ ບັນທຶກບັນຊີ&quot; ດ້ານເທິງ ຫຼື ປ່ຽນຕົວກອງເພື່ອເບິ່ງລາຍການອື່ນ
                </p>
              </div>
            ) : (
              <DragScrollContainer>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="text-left px-4 py-3 font-medium">ວັນທີ</th>
                      <th className="text-left px-4 py-3 font-medium">ປະເພດ / ໝວດໝູ່</th>
                      <th className="text-left px-4 py-3 font-medium">ລາຍລະອຽດ</th>
                      <th className="text-left px-4 py-3 font-medium">ຫ້ອງ / ຊັ້ນ</th>
                      <th className="text-left px-4 py-3 font-medium">ຊ່ອງທາງ</th>
                      <th className="text-right px-4 py-3 font-medium">ຈຳນວນເງິນ</th>
                      <th className="text-right px-4 py-3 font-medium">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((tx) => (
                      <tr key={tx.id} className="hover:bg-slate-50/70">
                        <td className="px-4 py-3 font-mono text-slate-600 tabular-nums whitespace-nowrap">
                          {tx.date}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                            }`}
                          >
                            {tx.type === 'income' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
                          </span>
                          <span className="text-slate-400 mx-1">·</span>
                          <span className="text-slate-600">{getTransactionCategoryLabel(tx)}</span>
                        </td>
                        <td className="px-4 py-3 text-slate-800 max-w-xs truncate">
                          {tx.itemName && (
                            <span className="inline-block font-semibold text-amber-900 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 mr-1.5 text-[11px]">
                              {tx.itemName}
                              {tx.quantity && tx.quantity > 0
                                ? ` (${formatTxEnteredQty(tx)})`
                                : ''}
                            </span>
                          )}
                          {tx.description}
                          {tx.referenceNo && (
                            <span className="text-slate-400 font-mono ml-2">[{tx.referenceNo}]</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap font-mono">
                          {tx.roomNumber
                            ? `ຫ້ອງ ${tx.roomNumber}`
                            : tx.floorNumber > 0
                            ? `ຊັ້ນ ${tx.floorNumber}`
                            : 'ທົ່ວໄປ'}
                        </td>
                        <td className="px-4 py-3 text-slate-600 whitespace-nowrap">
                          {PAYMENT_METHOD_LABELS[tx.paymentMethod]}
                        </td>
                        <td
                          className={`px-4 py-3 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                            tx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                          }`}
                        >
                          {tx.type === 'income' ? '+' : '-'}
                          {formatMoney(tx.amount, currency)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(tx)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 rounded-md text-slate-700 hover:text-slate-950 hover:bg-slate-100 cursor-pointer"
                              title="ແກ້ໄຂ"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>ແກ້ໄຂ</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTx(tx)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-rose-200 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="ຍົກເລີກ / ລຶບລາຍການບັນຊີ"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>ຍົກເລີກ/ລຶບ</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </DragScrollContainer>
            )}
          </>
        )}
      </div>

      {/* Draggable Modal: Create / Edit Transaction */}
      <DraggableModal
        open={isModalOpen}
        onClose={closeModal}
        title={
          editingTx
            ? editingTx.type === 'income'
              ? 'ແກ້ໄຂລາຍການຮັບ (+)'
              : 'ແກ້ໄຂລາຍການຈ່າຍ (-)'
            : activeType === 'income'
            ? 'ບັນທຶກລາຍຮັບໃໝ່'
            : 'ບັນທຶກລາຍຈ່າຍໃໝ່'
        }
        icon={<Wallet className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-lg"
        headerClassName={
          activeType === 'income'
            ? 'bg-gradient-to-r from-emerald-50 via-white to-teal-50'
            : 'bg-gradient-to-r from-rose-50 via-white to-orange-50'
        }
      >
        <div className="p-6">
            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              {editingTx ? (
                <div
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs font-semibold ${
                    editingTx.type === 'income'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50 border-rose-200 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-1.5">
                    {editingTx.type === 'income' ? (
                      <ArrowUpRight className="w-4 h-4 text-emerald-700" />
                    ) : (
                      <ArrowDownRight className="w-4 h-4 text-rose-700" />
                    )}
                    <span>
                      {editingTx.type === 'income' ? 'ລາຍຮັບ (+)' : 'ລາຍຈ່າຍ (-)'}
                    </span>
                  </div>
                  <span className="text-[11px] font-normal opacity-80">
                    ອັບເດດລາຍການນີ້ (ລັອກປະເພດ)
                  </span>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('income');
                      setTxCategory('room_charge');
                      if (externalModalType) onCloseExternalModal?.();
                      setShowModal(true);
                    }}
                    className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      activeType === 'income'
                        ? 'bg-white text-emerald-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    ລາຍຮັບ (+)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTxType('expense');
                      setTxCategory('payroll');
                      if (externalModalType) onCloseExternalModal?.();
                      setShowModal(true);
                    }}
                    className={`py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                      activeType === 'expense'
                        ? 'bg-white text-rose-700 shadow-sm'
                        : 'text-slate-600'
                    }`}
                  >
                    ລາຍຈ່າຍ (-)
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ໝວດໝູ່ *</label>
                  <select
                    value={selectValue}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val.startsWith('preset:')) {
                        const label = val.slice(7);
                        setTxCategory(activeType === 'income' ? 'other_income' : 'other_expense');
                        setCustomCategoryInput(label);
                      } else {
                        setTxCategory(val as TransactionCategory);
                        if (val !== 'other_income' && val !== 'other_expense') {
                          setCustomCategoryInput('');
                        }
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {availableCategories.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                    {savedCustomForType.length > 0 && (
                      <optgroup label="ໝວດໝູ່ທີ່ເພີ່ມເອງ">
                        {savedCustomForType.map((cc) => (
                          <option key={cc.id} value={`preset:${cc.label}`}>
                            ★ {cc.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີ *</label>
                  <input
                    type="date"
                    required
                    value={txDate}
                    onChange={(e) => setTxDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              {isCustomCategoryMode && (
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-teal-950">
                      ລະບຸຊື່ໝວດໝູ່ອື່ນໆເອງ (ທາງເລືອກ):
                    </label>
                    {savedCustomForType.length > 0 && isAdmin && (
                      <span className="text-[10px] text-slate-500">
                        ກົດ × ເພື່ອລຶບໝວດໝູ່ທີ່ບັນທຶກໄວ້
                      </span>
                    )}
                  </div>
                  <input
                    type="text"
                    maxLength={80}
                    value={customCategoryInput}
                    onChange={(e) => setCustomCategoryInput(e.target.value)}
                    placeholder={
                      activeType === 'income'
                        ? 'ເຊັ່ນ: ຄ່າຊົດເຊີຍເຄື່ອງເປ່ເພ, ຂາຍເຄື່ອງທີ່ລະນຶກ...'
                        : 'ເຊັ່ນ: ຄ່າເກັບຂີ້ເຫຍື້ອ, ຄ່າຊື້ດອກໄມ້ໄຫວ້ພະ...'
                    }
                    className="w-full px-3 py-2 text-sm border border-teal-300 rounded-lg bg-white"
                  />
                  {customCategoryInput.trim() && (
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={saveCustomPreset}
                        onChange={(e) => setSaveCustomPreset(e.target.checked)}
                      />
                      <span>ບັນທຶກ &quot;{customCategoryInput.trim()}&quot; ໄວ້ໃນລາຍການໝວດໝູ່ເພື່ອໃຊ້ຄັ້ງຕໍ່ໄປ</span>
                    </label>
                  )}
                  {savedCustomForType.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {savedCustomForType.map((cc) => (
                        <span
                          key={cc.id}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-white border border-slate-200 text-[11px] text-slate-700"
                        >
                          <button
                            type="button"
                            onClick={() => setCustomCategoryInput(cc.label)}
                            className="hover:text-teal-800 font-medium cursor-pointer"
                          >
                            {cc.label}
                          </button>
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void deleteCustomCategory(cc.id)}
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                              title="ລຶບໝວດໝູ່ນີ້"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          )}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ລາຄາຕໍ່ໜ່ວຍ (ທາງເລືອກ)
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    allowEmpty
                    value={txUnitPrice}
                    onChange={(val) => {
                      setTxUnitPrice(val);
                      if (txQuantity > 0 && val > 0) {
                        setTxAmount(Math.round(txQuantity * val * 100) / 100);
                      }
                    }}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນເງິນລວມ *</label>
                  <FormattedNumberInput
                    min={1}
                    allowDecimal={currency === 'USD'}
                    allowEmpty
                    required
                    value={txAmount}
                    onChange={(val) => {
                      setTxAmount(val);
                      if (txQuantity > 0 && val > 0) {
                        setTxUnitPrice(Math.round((val / txQuantity) * 100) / 100);
                      }
                    }}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຊຳລະ</label>
                  <select
                    value={txMethod}
                    onChange={(e) => setTxMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ລາຍລະອຽດ *</label>
                <input
                  type="text"
                  required
                  maxLength={300}
                  value={txDesc}
                  onChange={(e) => setTxDesc(e.target.value)}
                  placeholder="ເຊັ່ນ: ຄ່າໄຟຟ້າປະຈຳເດືອນ 11, ຊື້ນ້ຳດື່ມມາຂາຍ, ຄ່າບໍລິການຫ້ອງ 302..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div
                className={`rounded-xl border p-3 space-y-2.5 ${
                  activeCategory === 'fnb' || isCustomCategoryMode
                    ? 'border-amber-300 bg-amber-50/50'
                    : 'border-slate-200 bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs font-semibold text-slate-800">
                  <span>
                    ສິນຄ້າ &amp; ຈຳນວນ {activeCategory === 'fnb' ? '(ແນະນຳສຳລັບຊື້ມາຂາຍ)' : '(ທາງເລືອກ)'}
                  </span>
                  <span className="text-[11px] font-normal text-slate-500">
                    ຮອງຮັບແປງໜ່ວຍ (ເຊັ່ນ: 1 ແພັກ = 6 ຕຸກ)
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ຊື່ສິນຄ້າ (ເຊັ່ນ: ນ້ຳດື່ມ)
                    </label>
                    <input
                      type="text"
                      maxLength={100}
                      list="single-resell-items-list"
                      value={txItemName}
                      onChange={(e) => {
                        const val = e.target.value;
                        setTxItemName(val);
                        const match = allResellStockMap.get(val.trim().toLowerCase());
                        if (match && !editingTx) {
                          if (!txUnitLabel.trim() && match.unitLabel) setTxUnitLabel(match.unitLabel);
                          if (!txSubUnitLabel.trim() && match.subUnitLabel) {
                            setTxSubUnitLabel(match.subUnitLabel);
                          }
                          if (match.packSize > 1) setTxPackSize(match.packSize);
                        }
                      }}
                      placeholder="ນ້ຳດື່ມ / ເບຍ..."
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <datalist id="single-resell-items-list">
                      {allResellStockItems.map((i) => (
                        <option key={i.key} value={i.itemName} />
                      ))}
                    </datalist>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ຈຳນວນ ({txEntryUnitMode === 'sub' ? txSubUnitLabel || 'ໜ່ວຍຍ່ອຍ' : txUnitLabel || 'ໜ່ວຍ'})
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={1000000}
                      value={txQuantity || ''}
                      onChange={(e) => {
                        const q = Math.max(0, Number(e.target.value));
                        setTxQuantity(q);
                        if (q > 0 && txUnitPrice > 0) {
                          setTxAmount(Math.round(q * txUnitPrice * 100) / 100);
                        }
                      }}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ໜ່ວຍໃຫຍ່ (ເຊັ່ນ: ແພັກ)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={txUnitLabel}
                      onChange={(e) => setTxUnitLabel(e.target.value)}
                      placeholder="ແພັກ / ແກັດ / ອັນ"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                </div>

                {/* Pack <-> Sub-unit Conversion Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 border-t border-amber-200/60">
                  <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-1">
                      1 {txUnitLabel.trim() || 'ໜ່ວຍໃຫຍ່'} ມີຈັກໜ່ວຍຍ່ອຍ?
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={txPackSize || 1}
                      onChange={(e) =>
                        setTxPackSize(Math.max(1, Math.round(Number(e.target.value) || 1)))
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-1">
                      ຊື່ໜ່ວຍຍ່ອຍ (ເຊັ່ນ: ຕຸກ)
                    </label>
                    <input
                      type="text"
                      maxLength={40}
                      value={txSubUnitLabel}
                      onChange={(e) => setTxSubUnitLabel(e.target.value)}
                      placeholder="ຕຸກ / ກະປ໋ອງ / ອັນ"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-medium text-slate-600 mb-1">
                      ໜ່ວຍທີ່ບັນທຶກຄັ້ງນີ້
                    </label>
                    <div className="grid grid-cols-2 gap-1 p-0.5 bg-slate-200/70 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setTxEntryUnitMode('pack')}
                        className={`py-1 text-[11px] font-medium rounded-md cursor-pointer ${
                          txEntryUnitMode === 'pack'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {txUnitLabel.trim() || 'ແພັກ'}
                      </button>
                      <button
                        type="button"
                        disabled={effectiveSinglePackSize <= 1 && !txSubUnitLabel.trim()}
                        onClick={() => setTxEntryUnitMode('sub')}
                        className={`py-1 text-[11px] font-medium rounded-md cursor-pointer disabled:opacity-40 ${
                          txEntryUnitMode === 'sub'
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600'
                        }`}
                      >
                        {txSubUnitLabel.trim() || 'ໜ່ວຍຍ່ອຍ'}
                      </button>
                    </div>
                  </div>
                </div>

                {modalItemStockInfo && (
                  <div className="rounded-lg border border-amber-200 bg-white p-2.5 space-y-1.5 text-[11px]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-800">
                        ກວດສອບສະຕັອກ &amp; ທຶນ: {modalItemStockInfo.itemName}
                      </span>
                      {modalItemStockInfo.oldestPurchase && (
                        <span className="text-amber-800 font-medium">
                          ຊື້ເຂົ້າຊຸດທຳອິດ: {formatDaysSinceLabel(modalItemStockInfo.oldestPurchase.daysSince)}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-3 gap-2 font-mono tabular-nums text-center">
                      <div className="bg-rose-50/70 border border-rose-100 rounded px-2 py-1">
                        <div className="font-sans text-[10px] text-rose-700">ຊື້ເຂົ້າ (ຫຼັກ)</div>
                        <div className="font-bold text-rose-900">
                          {formatDualUnitQty(
                            modalItemStockInfo.boughtBaseQty,
                            modalItemStockInfo.packSize,
                            modalItemStockInfo.unit,
                            modalItemStockInfo.subUnit
                          )}
                        </div>
                      </div>
                      <div className="bg-emerald-50/70 border border-emerald-100 rounded px-2 py-1">
                        <div className="font-sans text-[10px] text-emerald-700">ຂາຍແລ້ວ</div>
                        <div className="font-bold text-emerald-900">
                          {formatDualUnitQty(
                            modalItemStockInfo.soldBaseQty,
                            modalItemStockInfo.packSize,
                            modalItemStockInfo.unit,
                            modalItemStockInfo.subUnit
                          )}
                        </div>
                      </div>
                      {(() => {
                        const afterBaseQty =
                          activeType === 'income'
                            ? modalItemStockInfo.availableBaseQty - Math.max(0, singleModalBaseQty)
                            : modalItemStockInfo.availableBaseQty + Math.max(0, singleModalBaseQty);
                        const beforeFmt = formatDualUnitQty(
                          modalItemStockInfo.availableBaseQty,
                          modalItemStockInfo.packSize,
                          modalItemStockInfo.unit,
                          modalItemStockInfo.subUnit
                        );
                        const afterFmt = formatDualUnitQty(
                          afterBaseQty,
                          modalItemStockInfo.packSize,
                          modalItemStockInfo.unit,
                          modalItemStockInfo.subUnit
                        );
                        return (
                          <div
                            className={`border rounded px-2 py-1 ${
                              afterBaseQty < 0 || modalItemStockInfo.availableBaseQty <= 0
                                ? 'bg-rose-50 border-rose-200 text-rose-800'
                                : 'bg-teal-50 border-teal-200 text-teal-900'
                            }`}
                          >
                            <div className="font-sans text-[10px]">
                              {txQuantity > 0 ? 'ຄົງເຫຼືອ (ຫຼັງບັນທຶກ)' : 'ຄົງເຫຼືອ'}
                            </div>
                            <div className="font-bold">
                              {txQuantity > 0 ? `${beforeFmt} → ${afterFmt}` : beforeFmt}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100 font-mono tabular-nums text-[10px] text-slate-600">
                      <span>
                        ຈ່າຍທຶນຊື້: -{formatMoney(modalItemStockInfo.expenseTotal, currency)}
                      </span>
                      <span>
                        ຮັບຍອດຂາຍ: +{formatMoney(modalItemStockInfo.incomeTotal, currency)}
                      </span>
                      <span className="font-bold text-slate-900">
                        ຫັກລົບເງິນ:{' '}
                        {(() => {
                          const projectedNet =
                            modalItemStockInfo.incomeTotal +
                            (activeType === 'income' ? txAmount : 0) -
                            (modalItemStockInfo.expenseTotal +
                              (activeType === 'expense' ? txAmount : 0));
                          return `${projectedNet >= 0 ? '+' : ''}${formatMoney(
                            projectedNet,
                            currency
                          )}`;
                        })()}
                      </span>
                    </div>
                  </div>
                )}

                {modalStockError && (
                  <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>{modalStockError}</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຊັ້ນ (ຖ້າມີ)</label>
                  <select
                    value={txFloorNum}
                    onChange={(e) => setTxFloorNum(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value={0}>ທົ່ວໂຮງແຮມ</option>
                    {floors
                      .slice()
                      .sort((a, b) => a.floorNumber - b.floorNumber)
                      .map((f) => (
                        <option key={f.id} value={f.floorNumber}>
                          ຊັ້ນ {f.floorNumber}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກຫ້ອງ (ຖ້າມີ)</label>
                  <input
                    type="text"
                    maxLength={20}
                    value={txRoomNum}
                    onChange={(e) => setTxRoomNum(e.target.value)}
                    placeholder="ເຊັ່ນ: 204"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກອ້າງອີງ</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={txRefNo}
                    onChange={(e) => setTxRefNo(e.target.value)}
                    placeholder="INV-001"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={closeModal}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy || Boolean(modalStockError)}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : editingTx ? 'ອັບເດດລາຍການ' : 'ບັນທຶກລາຍການ'}
                </button>
              </div>
            </form>
        </div>
      </DraggableModal>

      {/* Multi-Item Mini-Mart Purchase / Sale Modal */}
      <DraggableModal
        open={Boolean(multiModalType)}
        onClose={closeMultiModal}
        title={
          multiModalType === 'expense'
            ? 'ຊື້ເຂົ້າມິນິມາກ / ຊື້ມາຂາຍ (ຫຼາຍລາຍການ)'
            : 'ຂາຍອອກມິນິມາກ / ຂາຍສິນຄ້າ (ຫຼາຍລາຍການ)'
        }
        icon={
          multiModalType === 'expense' ? (
            <ShoppingCart className="w-5 h-5 text-rose-700" />
          ) : (
            <Layers className="w-5 h-5 text-emerald-700" />
          )
        }
        maxWidthClass="max-w-4xl"
        headerClassName={
          multiModalType === 'expense'
            ? 'bg-gradient-to-r from-rose-50 via-white to-amber-50'
            : 'bg-gradient-to-r from-emerald-50 via-white to-teal-50'
        }
      >
        <div className="p-5">
          <form onSubmit={(e) => void handleSaveMultiModal(e)} className="space-y-4">
            {/* Shared Bill Header */}
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">ວັນທີ *</label>
                <input
                  type="date"
                  required
                  value={multiDate}
                  onChange={(e) => setMultiDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">ຊ່ອງທາງຊຳລະ</label>
                <select
                  value={multiMethod}
                  onChange={(e) => setMultiMethod(e.target.value as PaymentMethod)}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">ເລກໃບບິນ / ອ້າງອີງ</label>
                <input
                  type="text"
                  maxLength={60}
                  value={multiRefNo}
                  onChange={(e) => setMultiRefNo(e.target.value)}
                  placeholder="INV-001"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">ໝາຍເຫດລວມ</label>
                <input
                  type="text"
                  maxLength={120}
                  value={multiNote}
                  onChange={(e) => setMultiNote(e.target.value)}
                  placeholder="ເຊັ່ນ: ຮ້ານຂາຍສົ່ງ / ແຂກຫ້ອງ 201"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            {multiModalType === 'income' && allResellStockItems.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center space-y-2">
                <AlertTriangle className="w-7 h-7 text-amber-600 mx-auto" />
                <div className="text-sm font-semibold text-slate-900">
                  ຍັງບໍ່ມີລາຍການສິນຄ້າທີ່ຊື້ເຂົ້າສຳລັບຂາຍ
                </div>
                <p className="text-xs text-slate-600">
                  ກະລຸນາບັນທຶກລາຍການ &quot;ຊື້ເຂົ້າມິນິມາກ&quot; ກ່ອນ ເພື່ອໃຫ້ລະບົບນັບສະຕັອກ ແລະ ຫັກລົບທຶນຊື້-ຍອດຂາຍໄດ້ຢ່າງຖືກຕ້ອງ
                </p>
                <button
                  type="button"
                  onClick={() => openMultiModal('expense')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-700 text-white text-xs font-semibold rounded-lg hover:bg-rose-800 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ໄປບັນທຶກຊື້ເຂົ້າກ່ອນ</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3 max-h-[55vh] overflow-y-auto pr-1">
                <datalist id="multi-buy-items-list">
                  {allResellStockItems.map((item) => (
                    <option key={item.key} value={item.itemName} />
                  ))}
                </datalist>

                {multiLines.map((line, idx) => {
                  const stockItem = allResellStockMap.get(line.itemName.trim().toLowerCase());
                  const isBuy = multiModalType === 'expense';
                  const filteredSellOptions =
                    !isBuy && line.categoryFilter && line.categoryFilter !== 'all'
                      ? allResellStockItems.filter((item) => {
                          const catKey = item.customCategoryLabel
                            ? `preset:${item.customCategoryLabel}`
                            : `std:${item.category}`;
                          return catKey === line.categoryFilter;
                        })
                      : allResellStockItems;

                  const linePackSize = isBuy
                    ? Math.max(1, Math.round(line.packSize || 1))
                    : stockItem?.packSize || Math.max(1, Math.round(line.packSize || 1));
                  const linePackLabel = isBuy
                    ? line.unitLabel.trim() || 'ແພັກ'
                    : stockItem?.unitLabel || line.unitLabel || 'ແພັກ';
                  const lineSubLabel = isBuy
                    ? line.subUnitLabel.trim() || 'ຕຸກ'
                    : stockItem?.subUnitLabel || line.subUnitLabel || 'ຕຸກ';
                  const lineBaseQty =
                    !isBuy && line.entryUnitMode === 'sub'
                      ? line.quantity
                      : line.quantity * linePackSize;
                  const totalWantBaseForItem = !isBuy && stockItem
                    ? multiSaleTotalsByItem.get(stockItem.key)?.baseQty ?? lineBaseQty
                    : lineBaseQty;
                  const totalWantAmountForItem = !isBuy && stockItem
                    ? multiSaleTotalsByItem.get(stockItem.key)?.amount ?? line.amount
                    : line.amount;

                  return (
                    <div
                      key={line.rowId}
                      className={`rounded-xl border p-3.5 space-y-2.5 ${
                        isBuy
                          ? 'border-rose-200/80 bg-rose-50/25'
                          : 'border-emerald-200/80 bg-emerald-50/25'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          ລາຍການທີ {idx + 1}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold text-slate-900 tabular-nums">
                            ລວມແຖວ: {formatMoney(line.amount, currency)}
                          </span>
                          {multiLines.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setMultiLines((prev) => prev.filter((r) => r.rowId !== line.rowId))
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 text-[11px] text-rose-600 border border-rose-200 bg-white rounded-md hover:bg-rose-50 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>ລຶບ</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {isBuy ? (
                        <>
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ປະເພດ / ໝວດໝູ່
                              </label>
                              <select
                                value={
                                  line.category === 'other_expense' && line.customCategoryLabel
                                    ? `preset:${line.customCategoryLabel}`
                                    : line.category
                                }
                                onChange={(e) => {
                                  const val = e.target.value;
                                  updateMultiLine(line.rowId, (prev) => {
                                    if (val.startsWith('preset:')) {
                                      return {
                                        ...prev,
                                        category: 'other_expense',
                                        customCategoryLabel: val.slice(7),
                                      };
                                    }
                                    return {
                                      ...prev,
                                      category: val as TransactionCategory,
                                      customCategoryLabel:
                                        val === 'other_expense' ? prev.customCategoryLabel : '',
                                    };
                                  });
                                }}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                {EXPENSE_CATEGORIES.map((c) => (
                                  <option key={c.value} value={c.value}>
                                    {c.label}
                                  </option>
                                ))}
                                {customCategories
                                  .filter((cc) => cc.type === 'expense')
                                  .map((cc) => (
                                    <option key={cc.id} value={`preset:${cc.label}`}>
                                      ★ {cc.label}
                                    </option>
                                  ))}
                              </select>
                            </div>
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ຊື່ສິນຄ້າ *
                              </label>
                              <input
                                type="text"
                                required
                                maxLength={100}
                                list="multi-buy-items-list"
                                value={line.itemName}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  const match = allResellStockMap.get(val.trim().toLowerCase());
                                  updateMultiLine(line.rowId, (prev) => {
                                    if (!match) return { ...prev, itemName: val };
                                    const unitP =
                                      match.lastBuyUnitPrice > 0
                                        ? match.lastBuyUnitPrice
                                        : prev.unitPrice;
                                    const newAmt =
                                      unitP > 0 && prev.quantity > 0
                                        ? Math.round(prev.quantity * unitP * 100) / 100
                                        : prev.amount;
                                    return {
                                      ...prev,
                                      itemName: val,
                                      category: match.category,
                                      customCategoryLabel: match.customCategoryLabel,
                                      unitLabel: match.unitLabel || prev.unitLabel,
                                      subUnitLabel: match.subUnitLabel || prev.subUnitLabel,
                                      packSize: match.packSize > 1 ? match.packSize : prev.packSize,
                                      unitPrice: unitP,
                                      amount: newAmt,
                                    };
                                  });
                                }}
                                placeholder="ເຊັ່ນ: ນ້ຳດື່ມ, ເບຍລາວ, ຂະໜົມ..."
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ຈຳນວນຊື້ *
                              </label>
                              <input
                                type="number"
                                min={0.01}
                                step="any"
                                max={1000000}
                                value={line.quantity || ''}
                                onChange={(e) => {
                                  const q = Math.max(0, Number(e.target.value));
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    quantity: q,
                                    amount:
                                      prev.unitPrice > 0 && q > 0
                                        ? Math.round(q * prev.unitPrice * 100) / 100
                                        : prev.amount,
                                  }));
                                }}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ລາຄາຕໍ່ໜ່ວຍ
                              </label>
                              <FormattedNumberInput
                                min={0}
                                allowDecimal={currency === 'USD'}
                                allowEmpty
                                value={line.unitPrice}
                                onChange={(val) =>
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    unitPrice: val,
                                    amount:
                                      prev.quantity > 0 && val > 0
                                        ? Math.round(prev.quantity * val * 100) / 100
                                        : prev.amount,
                                  }))
                                }
                                placeholder="0"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                              />
                            </div>
                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ລວມເປັນເງິນ *
                              </label>
                              <FormattedNumberInput
                                min={1}
                                allowDecimal={currency === 'USD'}
                                allowEmpty
                                value={line.amount}
                                onChange={(val) =>
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    amount: val,
                                    unitPrice:
                                      prev.quantity > 0 && val > 0
                                        ? Math.round((val / prev.quantity) * 100) / 100
                                        : prev.unitPrice,
                                  }))
                                }
                                placeholder="0"
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                              />
                            </div>
                          </div>

                          {line.category === 'other_expense' && (
                            <div>
                              <input
                                type="text"
                                maxLength={80}
                                value={line.customCategoryLabel}
                                onChange={(e) =>
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    customCategoryLabel: e.target.value,
                                  }))
                                }
                                placeholder="ຊື່ໝວດໝູ່ເພີ່ມເຕີມ (ເຊັ່ນ: ຂະໜົມ & ມິນິມາກ)..."
                                className="w-full px-2.5 py-1.5 text-xs border border-teal-300 rounded-lg bg-white"
                              />
                            </div>
                          )}

                          {/* Unit conversion bar for Purchase */}
                          <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-rose-200/60 text-[11px]">
                            <span className="font-medium text-slate-700">ໜ່ວຍຊື້:</span>
                            <input
                              type="text"
                              maxLength={40}
                              value={line.unitLabel}
                              onChange={(e) =>
                                updateMultiLine(line.rowId, (prev) => ({
                                  ...prev,
                                  unitLabel: e.target.value,
                                }))
                              }
                              placeholder="ແພັກ / ແກັດ / ອັນ"
                              className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white w-24"
                            />
                            <span className="text-slate-500">· 1 {linePackLabel} =</span>
                            <input
                              type="number"
                              min={1}
                              max={100000}
                              value={line.packSize || 1}
                              onChange={(e) =>
                                updateMultiLine(line.rowId, (prev) => ({
                                  ...prev,
                                  packSize: Math.max(1, Math.round(Number(e.target.value) || 1)),
                                }))
                              }
                              className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white w-16 font-mono text-center"
                            />
                            <input
                              type="text"
                              maxLength={40}
                              value={line.subUnitLabel}
                              onChange={(e) =>
                                updateMultiLine(line.rowId, (prev) => ({
                                  ...prev,
                                  subUnitLabel: e.target.value,
                                }))
                              }
                              placeholder="ໜ່ວຍຍ່ອຍ (ເຊັ່ນ: ຕຸກ)"
                              className="px-2 py-1 text-xs border border-slate-300 rounded-md bg-white w-32"
                            />
                            {linePackSize > 1 && line.quantity > 0 && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-mono font-semibold">
                                ລວມສະຕັອກ: {line.quantity * linePackSize} {lineSubLabel}
                              </span>
                            )}
                          </div>
                        </>
                      ) : (
                        <>
                          {/* Multi-Item Sale Row */}
                          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                            <div className="sm:col-span-3">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ກອງປະເພດສິນຄ້າ
                              </label>
                              <select
                                value={line.categoryFilter || 'all'}
                                onChange={(e) => {
                                  const f = e.target.value;
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    categoryFilter: f,
                                  }));
                                }}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="all">ທຸກປະເພດທີ່ຊື້ມາຂາຍ</option>
                                {purchasedItemCategoryOptions.map((opt) => (
                                  <option key={opt.key} value={opt.key}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-4">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ເລືອກສິນຄ້າທີ່ຊື້ມາຂາຍ *
                              </label>
                              <select
                                value={line.itemName}
                                onChange={(e) => {
                                  const pickedName = e.target.value;
                                  const match = allResellStockMap.get(pickedName.trim().toLowerCase());
                                  updateMultiLine(line.rowId, (prev) => {
                                    if (!match) return { ...prev, itemName: pickedName };
                                    const mode: EntryUnitMode = match.packSize > 1 ? 'sub' : 'pack';
                                    const unitP =
                                      match.lastSellUnitPrice > 0 ? match.lastSellUnitPrice : 0;
                                    return {
                                      ...prev,
                                      itemName: match.itemName,
                                      category: match.category,
                                      customCategoryLabel: match.customCategoryLabel,
                                      unitLabel: match.unitLabel || 'ແພັກ',
                                      subUnitLabel:
                                        match.subUnitLabel || (match.packSize > 1 ? 'ຕຸກ' : ''),
                                      packSize: match.packSize,
                                      entryUnitMode: mode,
                                      unitPrice: unitP,
                                      amount:
                                        unitP > 0 && prev.quantity > 0
                                          ? Math.round(prev.quantity * unitP * 100) / 100
                                          : 0,
                                    };
                                  });
                                }}
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                              >
                                <option value="">-- ເລືອກສິນຄ້າ --</option>
                                {filteredSellOptions.map((item) => (
                                  <option key={item.key} value={item.itemName}>
                                    {item.itemName} [{item.categoryLabel}] — ເຫຼືອ:{' '}
                                    {formatDualUnitQty(
                                      item.availableBaseQty,
                                      item.packSize,
                                      item.unitLabel,
                                      item.subUnitLabel
                                    )}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ຂາຍເປັນໜ່ວຍ
                              </label>
                              {linePackSize > 1 ? (
                                <select
                                  value={line.entryUnitMode}
                                  onChange={(e) => {
                                    const mode = e.target.value as EntryUnitMode;
                                    updateMultiLine(line.rowId, (prev) => ({
                                      ...prev,
                                      entryUnitMode: mode,
                                    }));
                                  }}
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-medium"
                                >
                                  <option value="sub">
                                    {lineSubLabel} (ຍ່ອຍ)
                                  </option>
                                  <option value="pack">
                                    {linePackLabel} (1={linePackSize} {lineSubLabel})
                                  </option>
                                </select>
                              ) : (
                                <div className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-slate-50 text-slate-700">
                                  {linePackLabel}
                                </div>
                              )}
                            </div>

                            <div className="sm:col-span-1">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ຈຳນວນ *
                              </label>
                              <input
                                type="number"
                                min={0.01}
                                step="any"
                                max={1000000}
                                value={line.quantity || ''}
                                onChange={(e) => {
                                  const q = Math.max(0, Number(e.target.value));
                                  updateMultiLine(line.rowId, (prev) => ({
                                    ...prev,
                                    quantity: q,
                                    amount:
                                      prev.unitPrice > 0 && q > 0
                                        ? Math.round(q * prev.unitPrice * 100) / 100
                                        : prev.amount,
                                  }));
                                }}
                                className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono"
                              />
                            </div>

                            <div className="sm:col-span-2">
                              <label className="block text-[10px] font-medium text-slate-600 mb-1">
                                ລາຄາຂາຍຕໍ່ໜ່ວຍ / ລວມ
                              </label>
                              <div className="grid grid-cols-2 gap-1">
                                <FormattedNumberInput
                                  min={0}
                                  allowDecimal={currency === 'USD'}
                                  allowEmpty
                                  value={line.unitPrice}
                                  onChange={(val) =>
                                    updateMultiLine(line.rowId, (prev) => ({
                                      ...prev,
                                      unitPrice: val,
                                      amount:
                                        prev.quantity > 0 && val > 0
                                          ? Math.round(prev.quantity * val * 100) / 100
                                          : prev.amount,
                                    }))
                                  }
                                  placeholder="ຕໍ່ໜ່ວຍ"
                                  className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                                />
                                <FormattedNumberInput
                                  min={1}
                                  allowDecimal={currency === 'USD'}
                                  allowEmpty
                                  value={line.amount}
                                  onChange={(val) =>
                                    updateMultiLine(line.rowId, (prev) => ({
                                      ...prev,
                                      amount: val,
                                      unitPrice:
                                        prev.quantity > 0 && val > 0
                                          ? Math.round((val / prev.quantity) * 100) / 100
                                          : prev.unitPrice,
                                    }))
                                  }
                                  placeholder="ລວມ"
                                  className="w-full px-2 py-1.5 text-xs border border-emerald-300 rounded-lg bg-white font-mono tabular-nums font-semibold"
                                />
                              </div>
                            </div>
                          </div>

                          {stockItem && (() => {
                            const afterBase = stockItem.availableBaseQty - totalWantBaseForItem;
                            const projectedIncome =
                              stockItem.incomeTotal + totalWantAmountForItem;
                            const projectedNet = projectedIncome - stockItem.expenseTotal;
                            const isOver = afterBase < 0 || stockItem.boughtBaseQty <= 0;
                            return (
                              <div
                                className={`rounded-lg border px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2 ${
                                  isOver
                                    ? 'bg-rose-50 border-rose-300 text-rose-800'
                                    : 'bg-white border-emerald-200 text-slate-700'
                                }`}
                              >
                                <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums">
                                  <span className="font-sans font-semibold text-slate-800">
                                    ປະເພດ: {stockItem.categoryLabel}
                                  </span>
                                  <span>|</span>
                                  <span>
                                    ຊື້ເຂົ້າ:{' '}
                                    {formatDualUnitQty(
                                      stockItem.boughtBaseQty,
                                      stockItem.packSize,
                                      stockItem.unitLabel,
                                      stockItem.subUnitLabel
                                    )}
                                  </span>
                                  <span>|</span>
                                  <span className="font-bold">
                                    {isOver
                                      ? `ຜິດພາດ: ຂາຍເກີນ (${formatDualUnitQty(
                                          afterBase,
                                          stockItem.packSize,
                                          stockItem.unitLabel,
                                          stockItem.subUnitLabel
                                        )})`
                                      : `ຫຼັງຂາຍຈະເຫຼືອ: ${formatDualUnitQty(
                                          afterBase,
                                          stockItem.packSize,
                                          stockItem.unitLabel,
                                          stockItem.subUnitLabel
                                        )}`}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-2 font-mono tabular-nums text-[10px]">
                                  <span className="text-rose-700">
                                    ທຶນຊື້: -{formatMoney(stockItem.expenseTotal, currency)}
                                  </span>
                                  <span className="text-emerald-700">
                                    ຂາຍລວມ: +{formatMoney(projectedIncome, currency)}
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      projectedNet >= 0 ? 'text-emerald-700' : 'text-rose-700'
                                    }`}
                                  >
                                    ຫັກລົບທຶນ: {projectedNet >= 0 ? '+' : ''}
                                    {formatMoney(projectedNet, currency)}
                                  </span>
                                </div>
                              </div>
                            );
                          })()}
                        </>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() =>
                  setMultiLines((prev) => [
                    ...prev,
                    multiModalType === 'expense' ? makeBlankBuyLine() : makeBlankSellLine(),
                  ])
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 bg-white text-slate-800 text-xs font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ ເພີ່ມລາຍການສິນຄ້າ</span>
              </button>

              <div className="bg-slate-900 text-white rounded-xl px-4 py-2 flex items-center gap-4">
                <span className="text-xs text-slate-300">
                  {multiLines.length} ລາຍການ · ລວມທັງໝົດ:
                </span>
                <span className="text-base font-bold font-mono tabular-nums">
                  {formatMoney(multiGrandTotal, currency)}
                </span>
              </div>
            </div>

            {(multiError || multiValidationError) && (
              <div className="flex items-start gap-2 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{multiError || multiValidationError}</span>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={closeMultiModal}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={busy || Boolean(multiValidationError)}
                className={`px-5 py-2 text-xs font-semibold text-white rounded-lg disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${
                  multiModalType === 'expense'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                }`}
              >
                {busy
                  ? 'ກຳລັງບັນທຶກ...'
                  : multiModalType === 'expense'
                  ? `ບັນທຶກຊື້ເຂົ້າ (${multiLines.length} ລາຍການ)`
                  : `ບັນທຶກຂາຍອອກ (${multiLines.length} ລາຍການ)`}
              </button>
            </div>
          </form>
        </div>
      </DraggableModal>
      {/* Confirmation Popup: Cancel / Delete Accounting Entry */}
      <DraggableModal
        open={Boolean(confirmDeleteTx)}
        onClose={() => !busy && setConfirmDeleteTx(null)}
        title="ຢືນຢັນການຍົກເລີກ / ລຶບບັນທຶກບັນຊີ"
        icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-rose-50 via-white to-amber-50"
        zIndexClass="z-[70]"
      >
        {confirmDeleteTx && (
          <div className="p-5 space-y-4 text-xs">
            <div className="rounded-xl border-2 border-rose-200 bg-rose-50/60 p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">ປະເພດບັນຊີ:</span>
                <span
                  className={`font-bold ${
                    confirmDeleteTx.type === 'income' ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {confirmDeleteTx.type === 'income' ? 'ລາຍຮັບ' : 'ລາຍຈ່າຍ'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">ໝວດໝູ່:</span>
                <span className="font-semibold text-slate-900">
                  {getTransactionCategoryLabel(confirmDeleteTx)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">ວັນທີ:</span>
                <span className="font-mono text-slate-800">{confirmDeleteTx.date}</span>
              </div>
              {confirmDeleteTx.description && (
                <div className="flex justify-between gap-3">
                  <span className="text-slate-600 shrink-0">ລາຍລະອຽດ:</span>
                  <span className="font-medium text-slate-900 text-right">
                    {confirmDeleteTx.description}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-rose-200 text-sm font-bold text-rose-800">
                <span>ຈຳນວນເງິນ:</span>
                <span className="font-mono">{formatMoney(confirmDeleteTx.amount, currency)}</span>
              </div>
            </div>

            <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
              ທ່ານແນ່ໃຈບໍ່ວ່າຕ້ອງການຍົກເລີກ / ລຶບລາຍການບັນຊີນີ້? ຫຼັງຈາກຢືນຢັນ ຍອດລວມລາຍຮັບ-ລາຍຈ່າຍຈະຖືກຄິດໄລ່ໃໝ່ທັນທີ ແລະ ບໍ່ສາມາດກູ້ຄືນໄດ້.
            </p>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmDeleteTx(null)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ບໍ່ຍົກເລີກ (ປິດ)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    await deleteTransaction(confirmDeleteTx.id);
                    setConfirmDeleteTx(null);
                  } finally {
                    setBusy(false);
                  }
                }}
                className="px-4 py-2 text-xs font-bold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
              >
                {busy ? 'ກຳລັງລຶບ...' : 'ຢືນຢັນຍົກເລີກ / ລຶບບັນທຶກບັນຊີ'}
              </button>
            </div>
          </div>
        )}
      </DraggableModal>
    </div>
  );
}
