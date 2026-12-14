import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CreditCard,
  Edit3,
  HandCoins,
  Plus,
  Trash2,
  TrendingUp,
  UserRound,
  Users,
  X,
} from 'lucide-react';
import { useTripOwner } from '../hooks/useTripOwner';
import type {
  ExpenseCategory,
  ExpenseItem,
  PaymentMethod,
  TripItem,
} from '../types/travel';
import { computeSettlement, joinNames, parseNames } from '../utils/split';
import { getDayNumForDate, getTripDayCount } from '../utils/tripDays';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { StickyDayBar } from '../components/StickyDayBar';
import { CollapsibleFab } from '../components/CollapsibleFab';

interface BudgetPageProps {
  activeTrip: TripItem;
  expenses: ExpenseItem[];
  selectedDay: number;
  onCreate: (item: Omit<ExpenseItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdate: (item: ExpenseItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
}

const formatTwd = (n: number) => `NT$ ${Math.round(n).toLocaleString()}`;

/** 個人記帳＝沒有分攤對象的紀錄；分帳＝有指定誰要平分 */
type Book = 'personal' | 'split';
const isSplitExpense = (e: ExpenseItem) => parseNames(e.split_with).length > 0;

/** 內建分類；旅程還可以自己加（存在旅程的 expense_categories 欄） */
const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  '食',
  '宿',
  '行',
  '門票',
  '購物',
  '其他',
];

const PAYMENT_METHODS: PaymentMethod[] = ['現金', '信用卡', 'IC卡', '行動支付'];

const DEFAULT_RATES: Record<string, number> = {
  KRW: 0.024,
  JPY: 0.215,
  TWD: 1,
  THB: 0.95,
  VND: 0.0013,
  SGD: 24.2,
  USD: 32.5,
  EUR: 35.0,
  GBP: 41.0,
  AUD: 21.0,
};

const CATEGORY_BAR_COLORS: Record<string, string> = {
  食: 'bg-orange-500',
  宿: 'bg-indigo-500',
  行: 'bg-sky-500',
  門票: 'bg-emerald-500',
  購物: 'bg-pink-500',
  其他: 'bg-ink-400',
};

/** 自訂分類依順序輪流用這些顏色 */
const CUSTOM_CATEGORY_COLORS = [
  'bg-violet-500',
  'bg-teal-500',
  'bg-rose-500',
  'bg-lime-500',
  'bg-amber-500',
  'bg-cyan-500',
];

const DAY_MS = 24 * 60 * 60 * 1000;

/** 記帳看的是哪一天（每趟旅程各記一個，存在這支手機），切到別的分頁再回來還停在那天 */
const DAY_FILTER_KEY = 'my_travel_pwa_budget_day_v1:';

function loadDayFilter(tripId: string): 'all' | number {
  try {
    const n = Number(localStorage.getItem(DAY_FILTER_KEY + tripId));
    return Number.isInteger(n) && n > 0 ? n : 'all';
  } catch {
    return 'all';
  }
}

/** 旅程第 N 天的日期；沒有出發日回傳空字串 */
function dateOfDay(startDate: string, day: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(startDate);
  if (!m) return '';
  const start = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return new Date(start + (day - 1) * DAY_MS).toISOString().slice(0, 10);
}

export function BudgetPage({
  activeTrip,
  expenses,
  selectedDay,
  onCreate,
  onUpdate,
  onDelete,
  onUpdateTrip,
}: BudgetPageProps) {
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  // 記住上次看的是分帳還是個人記帳（存在這支手機）
  const [book, setBook] = useRememberedTab<Book>('budget', ['split', 'personal'], 'split');
  const [formBook, setFormBook] = useState<Book>('personal');
  // 個人記帳看的是「我」的；和備忘錄共用同一個「我是誰」
  const [me, setMe] = useTripOwner(activeTrip.id);
  const currentMe = members.includes(me) ? me : (members[0] ?? '');
  const [paidBy, setPaidBy] = useState('');
  const [splitWith, setSplitWith] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [filterDay, setFilterDayState] = useState<'all' | number>(() =>
    loadDayFilter(activeTrip.id)
  );
  // 換旅程時讀那趟旅程記住的天數
  useEffect(() => {
    setFilterDayState(loadDayFilter(activeTrip.id));
  }, [activeTrip.id]);
  const setFilterDay = (next: 'all' | number) => {
    setFilterDayState(next);
    try {
      localStorage.setItem(DAY_FILTER_KEY + activeTrip.id, String(next));
    } catch {
      // ignore
    }
  };
  // Day 篩選列與下方內容：往下捲時決定何時顯示固定的 Day 列、換天後捲回哪裡
  const dayPillsRef = useRef<HTMLDivElement>(null);
  const dayContentRef = useRef<HTMLElement>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('食');
  const [amountLocal, setAmountLocal] = useState('');
  const [currency, setCurrency] = useState(activeTrip.default_currency || 'KRW');
  const [exchangeRate, setExchangeRate] = useState(
    String(activeTrip.default_exchange_rate || 0.024)
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('現金');
  const [manualDayNum, setDayNum] = useState(selectedDay);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  // 旅程有出發日 → 第幾天由日期算出來，不用自己填
  const dateDrivesDay = Boolean(getDayNumForDate(activeTrip.start_date, activeTrip.start_date));
  const derivedDayNum = getDayNumForDate(activeTrip.start_date, date);
  const dayNum = dateDrivesDay ? (derivedDayNum ?? manualDayNum) : manualDayNum;
  const [submitting, setSubmitting] = useState(false);

  // 分類：內建＋旅程自訂＋舊紀錄用過但名單裡沒有的
  const customCategories = useMemo(
    () => parseNames(activeTrip.expense_categories).filter((c) => !EXPENSE_CATEGORIES.includes(c)),
    [activeTrip.expense_categories]
  );
  const allCategories = useMemo(() => {
    const known = [...EXPENSE_CATEGORIES, ...customCategories];
    const extra = expenses.map((e) => e.category).filter((c) => c && !known.includes(c));
    // 「其他」一律放最後
    const list = [...known, ...Array.from(new Set(extra))].filter((c) => c !== '其他');
    return [...list, '其他'];
  }, [customCategories, expenses]);
  const colorOf = (cat: string) => {
    if (CATEGORY_BAR_COLORS[cat]) return CATEGORY_BAR_COLORS[cat];
    const idx = allCategories.filter((c) => !CATEGORY_BAR_COLORS[c]).indexOf(cat);
    return CUSTOM_CATEGORY_COLORS[Math.max(idx, 0) % CUSTOM_CATEGORY_COLORS.length];
  };
  const [addingCategory, setAddingCategory] = useState(false);
  const [newCategory, setNewCategory] = useState('');
  const addCategory = () => {
    const name = newCategory.trim().replace(/[,，、]/g, '');
    setNewCategory('');
    setAddingCategory(false);
    if (!name) return;
    setCategory(name);
    if (allCategories.includes(name)) return;
    void onUpdateTrip({
      ...activeTrip,
      expense_categories: joinNames([...customCategories, name]),
    });
  };

  // 浮動 ＋：先選要記分帳還是個人帳
  const [addMenuOpen, setAddMenuOpen] = useState(false);

  const openCreateModal = (asBook: Book) => {
    setAddMenuOpen(false);
    setAddingCategory(false);
    setEditingExpense(null);
    setItemName('');
    setCategory('食');
    setAmountLocal('');
    setCurrency(activeTrip.default_currency || 'KRW');
    setExchangeRate(String(activeTrip.default_exchange_rate || 1));
    setPaymentMethod('現金');
    // 預設日期：正在看某一天就記在那天，看全部天數時用行程頁選的那一天
    const defaultDay = filterDay === 'all' ? selectedDay : filterDay;
    setDayNum(defaultDay);
    setDate(dateOfDay(activeTrip.start_date, defaultDay) || new Date().toISOString().slice(0, 10));
    setFormBook(asBook);
    if (asBook === 'personal') {
      setPaidBy(currentMe);
      setSplitWith([]);
    } else {
      // 付款人預設沿用上一筆分帳，分攤預設全部旅伴
      const lastPayer = expenses.find((e) => e.paid_by && isSplitExpense(e))?.paid_by ?? '';
      setPaidBy(members.includes(lastPayer) ? lastPayer : (currentMe || members[0] || ''));
      setSplitWith(members);
    }
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (exp: ExpenseItem) => {
    setEditingExpense(exp);
    setItemName(exp.item_name);
    setCategory(exp.category);
    setAmountLocal(String(exp.amount_local));
    setCurrency(exp.currency);
    setExchangeRate(String(exp.exchange_rate));
    setPaymentMethod(exp.payment_method);
    setAddingCategory(false);
    setDayNum(exp.day_num);
    setDate(exp.date || new Date().toISOString().slice(0, 10));
    const existingSplit = parseNames(exp.split_with);
    setFormBook(existingSplit.length > 0 ? 'split' : 'personal');
    setPaidBy(exp.paid_by || '');
    setSplitWith(existingSplit);
    setFormError('');
    setShowModal(true);
  };

  // 編輯舊紀錄時，名單外的名字（已移除的旅伴）也要能看到與取消
  const formPeople = useMemo(() => {
    const extra = [paidBy, ...splitWith].filter((n) => n && !members.includes(n));
    return [...members, ...Array.from(new Set(extra))];
  }, [members, paidBy, splitWith]);

  const toggleSplit = (name: string) => {
    setSplitWith((prev) =>
      prev.includes(name) ? prev.filter((n) => n !== name) : [...prev, name]
    );
  };

  const splitExpenses = useMemo(() => expenses.filter(isSplitExpense), [expenses]);
  // 沒指定付款人的舊紀錄大家都看得到
  const personalExpenses = useMemo(
    () =>
      expenses.filter(
        (e) =>
          !isSplitExpense(e) &&
          (members.length === 0 || !e.paid_by || e.paid_by === currentMe)
      ),
    [expenses, members.length, currentMe]
  );
  const bookExpenses = book === 'personal' ? personalExpenses : splitExpenses;

  // 分帳一律以整趟旅程計算，不受天數篩選影響；個人記帳不算進來
  const settlement = useMemo(
    () => computeSettlement(splitExpenses, members),
    [splitExpenses, members]
  );

  const filteredExpenses = useMemo(() => {
    if (filterDay === 'all') return bookExpenses;
    return bookExpenses.filter((e) => e.day_num === filterDay);
  }, [bookExpenses, filterDay]);

  // 消費明細：看全部天數時，同一天的帳放在一起（Day 1 在上），每天附小計；同一天裡維持原本順序
  const expenseGroups = useMemo(() => {
    const byDay = new Map<number, typeof filteredExpenses>();
    filteredExpenses.forEach((e) => byDay.set(e.day_num, [...(byDay.get(e.day_num) ?? []), e]));
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a - b)
      .map(([day, items]) => ({
        day,
        items,
        totalTwd: items.reduce((sum, e) => sum + Math.round(e.amount_local * e.exchange_rate), 0),
      }));
  }, [filteredExpenses]);

  // 我在分帳裡要分攤的部分（同樣套用天數篩選）
  const myShareTwd = useMemo(() => {
    if (!currentMe) return 0;
    return splitExpenses
      .filter((e) => filterDay === 'all' || e.day_num === filterDay)
      .reduce((sum, e) => {
        const names = parseNames(e.split_with);
        return names.includes(currentMe)
          ? sum + (e.amount_local * e.exchange_rate) / names.length
          : sum;
      }, 0);
  }, [splitExpenses, currentMe, filterDay]);

  const totalTwd = useMemo(() => {
    return filteredExpenses.reduce(
      (sum, item) => sum + item.amount_local * item.exchange_rate,
      0
    );
  }, [filteredExpenses]);

  const categoryBreakdown = useMemo(() => {
    const totals = new Map<ExpenseCategory, number>();
    allCategories.forEach((c) => totals.set(c, 0));
    filteredExpenses.forEach((item) => {
      const prev = totals.get(item.category) ?? 0;
      totals.set(item.category, prev + item.amount_local * item.exchange_rate);
    });
    return allCategories
      .map((cat) => {
        const amount = totals.get(cat) ?? 0;
        const pct = totalTwd > 0 ? Math.round((amount / totalTwd) * 100) : 0;
        return { category: cat, amount, pct };
      })
      // 自訂分類沒花錢時不用列出來，內建的維持原樣
      .filter((row) => row.amount > 0 || EXPENSE_CATEGORIES.includes(row.category))
      .sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses, totalTwd, allCategories]);



  const dayOptions = useMemo(() => {
    // 整趟旅程的每一天（沒有起訖日時至少列 3 天），再加上紀錄裡用到的天
    const tripDays = getTripDayCount(activeTrip) || 3;
    const unique = new Set<number>(Array.from({ length: tripDays }, (_, i) => i + 1));
    unique.add(selectedDay);
    expenses.forEach((e) => unique.add(e.day_num));
    return Array.from(unique).sort((a, b) => a - b);
  }, [expenses, selectedDay, activeTrip]);

  const previewTwd = Math.round(
    (Number(amountLocal) || 0) * (Number(exchangeRate) || 0)
  );
  const perPersonLocal =
    splitWith.length > 0 ? (Number(amountLocal) || 0) / splitWith.length : 0;
  const perPersonTwd =
    splitWith.length > 0
      ? ((Number(amountLocal) || 0) * (Number(exchangeRate) || 0)) / splitWith.length
      : 0;

  const handleCurrencyChange = (nextCurrency: string) => {
    setCurrency(nextCurrency);
    if (DEFAULT_RATES[nextCurrency] !== undefined) {
      setExchangeRate(String(DEFAULT_RATES[nextCurrency]));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const numericAmount = Number(amountLocal);
    const numericRate = Number(exchangeRate);
    if (!itemName.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) {
      return;
    }
    if (formBook === 'split') {
      if (formPeople.length === 0) {
        setFormError('分帳要先加入旅伴');
        return;
      }
      if (!paidBy) {
        setFormError('請選擇是誰付的錢');
        return;
      }
      if (splitWith.length === 0) {
        setFormError('請至少選一個人分攤');
        return;
      }
    }
    setFormError('');

    const payload: Omit<ExpenseItem, 'id' | 'trip_id'> = {
      date,
      day_num: Number(dayNum) || 1,
      item_name: itemName.trim(),
      category,
      amount_local: numericAmount,
      currency,
      exchange_rate: Number.isFinite(numericRate) && numericRate > 0 ? numericRate : 1,
      payment_method: paymentMethod,
      paid_by: formBook === 'personal' ? paidBy || currentMe : paidBy,
      // 依旅伴名單順序儲存，名單外的名字排在後面；個人記帳不分攤
      split_with:
        formBook === 'split' ? joinNames(formPeople.filter((n) => splitWith.includes(n))) : '',
    };

    setSubmitting(true);
    try {
      if (editingExpense) {
        await onUpdate({
          ...payload,
          id: editingExpense.id,
          trip_id: editingExpense.trip_id,
        });
      } else {
        await onCreate(payload);
      }
    } finally {
      setSubmitting(false);
    }

    setEditingExpense(null);
    setItemName('');
    setAmountLocal('');
    setShowModal(false);
  };

  return (
    // 底部留白，最後一筆的按鈕才不會被浮動的 ＋ 蓋住
    <div className="space-y-4 pb-16">
      {/* 浮動新增鈕：固定在畫面右下，先選記分帳或個人帳 */}
      {addMenuOpen && (
        <div className="fixed inset-0 z-20" aria-hidden onClick={() => setAddMenuOpen(false)} />
      )}
      <div className="pointer-events-none fixed inset-x-0 bottom-24 z-20 mx-auto flex max-w-xl flex-col items-end gap-2 px-4 safe-bottom">
        {addMenuOpen && (
          <div
            role="menu"
            aria-label="記一筆"
            className="pointer-events-auto overflow-hidden rounded-2xl border border-ink-200 bg-white text-sm font-bold text-ink-800 shadow-lg shadow-ink-950/20"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => openCreateModal('split')}
              className="flex w-full items-center gap-2.5 px-4 py-3 hover:bg-ink-50"
            >
              <Users className="h-4 w-4 text-brand-700" />
              記分帳
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openCreateModal('personal')}
              className="flex w-full items-center gap-2.5 border-t border-ink-100 px-4 py-3 hover:bg-ink-50"
            >
              <UserRound className="h-4 w-4 text-amber-700" />
              個人記帳
            </button>
          </div>
        )}
        {/* 可以往下收起（和行程、地圖頁一起） */}
        <CollapsibleFab onCollapse={() => setAddMenuOpen(false)}>
          <button
            type="button"
            aria-label="記一筆"
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            title="記分帳或個人帳"
            onClick={() => setAddMenuOpen((open) => !open)}
            className="pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-brand-700 text-white shadow-lg shadow-ink-950/25 transition hover:bg-brand-800 active:scale-95"
          >
            <Plus className={`h-7 w-7 transition-transform ${addMenuOpen ? 'rotate-45' : ''}`} />
          </button>
        </CollapsibleFab>
      </div>

      {/* 個人記帳 / 分帳 */}
      <div
        role="tablist"
        aria-label="記帳分類"
        className="grid grid-cols-2 rounded-2xl bg-ink-200/75 p-1 text-xs font-bold"
      >
        {(
          [
            ['split', '分帳', Users],
            ['personal', '個人記帳', UserRound],
          ] as const
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={book === key}
            onClick={() => setBook(key)}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              book === key ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-600'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {book === 'personal' && members.length > 0 && (
        <label className="flex items-center gap-2 rounded-2xl border bg-white px-4 py-2.5 shadow-xs">
          <UserRound className="h-4 w-4 shrink-0 text-ink-700" />
          <span className="shrink-0 text-xs font-bold text-ink-700">我是</span>
          <select
            value={currentMe}
            onChange={(e) => setMe(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
          >
            {members.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}

      {/* Summary hero card */}
      <div className="rounded-2xl bg-gradient-to-br from-brand-800 to-ink-900 p-5 text-white shadow-md">
        <div className="mb-1 flex items-center justify-between">
          <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-200">
            <TrendingUp className="h-3.5 w-3.5" />
            {book === 'personal'
              ? filterDay === 'all'
                ? `${currentMe ? `${currentMe}的` : ''}個人支出`
                : `Day ${filterDay} 個人支出`
              : filterDay === 'all'
                ? '分帳總支出'
                : `Day ${filterDay} 分帳支出`}
          </span>
        </div>

        <p className="text-3xl font-black tracking-tight">
          NT$ {Math.round(totalTwd).toLocaleString()}
        </p>
        <p className="mt-1 text-xs text-brand-100/80">
          共 {filteredExpenses.length} 筆消費 · 依每筆匯率即時換算台幣
        </p>
        {book === 'personal' && myShareTwd > 0 && (
          <p className="mt-2 border-t border-white/15 pt-2 text-xs text-brand-100">
            加上分帳中{currentMe}分攤的 {formatTwd(myShareTwd)}，合計{' '}
            <span className="font-mono font-bold text-white">
              {formatTwd(totalTwd + myShareTwd)}
            </span>
          </p>
        )}
      </div>

      {/* Members & settlement (whole trip) */}
      {book === 'split' && (
      <section className="space-y-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
        <div className="flex items-center justify-between">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink-500">
            <Users className="h-3.5 w-3.5" />
            旅伴與分帳結算
          </h3>
          <span className="text-[11px] text-ink-400">全旅程 · 台幣計</span>
        </div>


        {members.length === 0 ? (
          <p className="text-xs text-ink-500">
            點左上角的旅程名稱，在「管理旅程」加入一起出遊的旅伴，記帳時就能選誰付錢、哪些人平分，這裡會自動算出每個人該出多少。
          </p>
        ) : (
          <>
            <div className="overflow-hidden rounded-xl border border-ink-100">
              <table className="w-full text-xs">
                <thead className="bg-ink-50 text-ink-500">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold">旅伴</th>
                    <th className="px-2 py-2 text-right font-semibold">已付</th>
                    <th className="px-2 py-2 text-right font-semibold">應分攤</th>
                    <th className="px-3 py-2 text-right font-semibold">差額</th>
                  </tr>
                </thead>
                <tbody>
                  {settlement.balances.map((p) => {
                    const net = Math.round(p.net);
                    return (
                      <tr key={p.name} className="border-t border-ink-100">
                        <td className="px-3 py-2 font-semibold text-ink-800">{p.name}</td>
                        <td className="px-2 py-2 text-right font-mono text-ink-600">
                          {formatTwd(p.paid)}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-ink-900">
                          {formatTwd(p.share)}
                        </td>
                        <td
                          className={`px-3 py-2 text-right font-mono font-bold ${
                            net > 0 ? 'text-emerald-600' : net < 0 ? 'text-rose-600' : 'text-ink-400'
                          }`}
                        >
                          {net > 0 ? '+' : net < 0 ? '−' : ''}
                          {formatTwd(Math.abs(net))}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-[11px] text-ink-400">
              差額 = 已付 − 應分攤；正數代表要收回，負數代表要補給別人。
            </p>

            <div className="space-y-1.5">
              <h4 className="inline-flex items-center gap-1 text-xs font-bold text-ink-700">
                <HandCoins className="h-3.5 w-3.5" />
                怎麼還錢
              </h4>
              {settlement.transfers.length === 0 ? (
                <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500">
                  {settlement.splitTotal > 0 ? '目前大家都打平了 🎉' : '還沒有可以分帳的紀錄'}
                </p>
              ) : (
                settlement.transfers.map((t) => (
                  <div
                    key={`${t.from}-${t.to}`}
                    className="flex items-center justify-between rounded-xl bg-amber-50 px-3 py-2 text-xs"
                  >
                    <span className="inline-flex items-center gap-1.5 font-semibold text-ink-800">
                      {t.from}
                      <ArrowRight className="h-3.5 w-3.5 text-amber-600" />
                      {t.to}
                    </span>
                    <span className="font-mono font-bold text-amber-800">
                      {formatTwd(t.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>

            {settlement.unassignedCount > 0 && (
              <p className="text-[11px] text-amber-700">
                有 {settlement.unassignedCount} 筆沒有指定付款人或分攤對象，沒有算進結算；點明細的編輯補上即可。
              </p>
            )}
          </>
        )}
      </section>
      )}

      {/* Day filter pills（往下捲時換成固定在頂端的精簡 Day 列） */}
      <StickyDayBar<'all' | number>
        options={[
          { value: 'all', label: '全部天數' },
          ...dayOptions.map((d) => ({ value: d, label: `Day ${d}` })),
        ]}
        selected={filterDay}
        onSelect={setFilterDay}
        anchorRef={dayPillsRef}
        scrollTargetRef={dayContentRef}
      />
      <div ref={dayPillsRef} className="flex gap-1.5 overflow-x-auto no-scrollbar">
        <button
          type="button"
          onClick={() => setFilterDay('all')}
          className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
            filterDay === 'all'
              ? 'bg-ink-900 text-white'
              : 'border border-ink-200 bg-white text-ink-600'
          }`}
        >
          全部天數
        </button>
        {dayOptions.map((d) => (
          <button
            key={d}
            type="button"
            onClick={() => setFilterDay(d)}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ${
              filterDay === d
                ? 'bg-brand-700 text-white'
                : 'border border-ink-200 bg-white text-ink-600'
            }`}
          >
            Day {d}
          </button>
        ))}
      </div>

      {/* Category breakdown bar chart */}
      <section ref={dayContentRef} className="rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-ink-500">
          各類別支出佔比
        </h3>
        <div className="space-y-2.5">
          {categoryBreakdown.map(({ category: cat, amount, pct }) => (
            <div key={cat} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-ink-700">{cat}</span>
                <span className="font-mono text-ink-600">
                  NT$ {Math.round(amount).toLocaleString()} ({pct}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-ink-100">
                <div
                  className={`h-full rounded-full transition-all ${colorOf(cat)}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Expense items list */}
      <section className="space-y-2">
        <h3 className="text-xs font-bold uppercase tracking-wider text-ink-500">
          消費明細
        </h3>
        {filteredExpenses.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-ink-300 bg-white p-6 text-center text-xs text-ink-500">
            {book === 'personal'
              ? '還沒有個人記帳，點右下角的 ＋ 開始記錄！'
              : '還沒有分帳紀錄，點右下角的 ＋ 記下大家一起出的錢。'}
          </div>
        ) : (
          expenseGroups.map(({ day, items, totalTwd: dayTotal }) => (
          <div key={day} className="space-y-2">
            {filterDay === 'all' && (
              <div className="flex items-baseline justify-between px-1 pt-1">
                <p className="text-xs font-black text-ink-800">
                  Day {day}
                  {dateOfDay(activeTrip.start_date, day) && (
                    <span className="ml-1.5 font-mono text-[11px] font-bold text-ink-500">
                      {dateOfDay(activeTrip.start_date, day).slice(5)}
                    </span>
                  )}
                </p>
                <p className="font-mono text-[11px] font-bold text-ink-500">
                  {items.length} 筆 · {formatTwd(dayTotal)}
                </p>
              </div>
            )}
            {items.map((exp) => {
            const twd = Math.round(exp.amount_local * exp.exchange_rate);
            return (
              <div
                key={exp.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${colorOf(exp.category)}`}
                    />
                    <span className="text-[11px] font-bold text-ink-500">
                      Day {exp.day_num} · {exp.category}
                    </span>
                    <span className="inline-flex items-center gap-0.5 rounded bg-ink-100 px-1.5 py-0.5 text-[10px] text-ink-600">
                      <CreditCard className="h-2.5 w-2.5" />
                      {exp.payment_method}
                    </span>
                  </div>
                  <p className="truncate text-sm font-semibold text-ink-900">
                    {exp.item_name}
                  </p>
                  {exp.paid_by && parseNames(exp.split_with).length > 0 && (
                    <p className="mt-0.5 truncate text-[11px] text-ink-500">
                      {exp.paid_by} 付 · {parseNames(exp.split_with).length} 人分，每人約{' '}
                      {formatTwd(twd / parseNames(exp.split_with).length)}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <p className="font-mono text-sm font-bold text-ink-900">
                    {exp.currency} {exp.amount_local.toLocaleString()}
                  </p>
                  <p className="font-mono text-[11px] text-brand-700">
                    ≈ NT$ {twd.toLocaleString()}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => openEditModal(exp)}
                    className="rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700"
                    aria-label="編輯花費"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (window.confirm(`確定刪除「${exp.item_name}」？`)) {
                        void onDelete(exp.id);
                      }
                    }}
                    className="rounded-lg p-1.5 text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="刪除花費"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })}
          </div>
          ))
        )}
      </section>

      {/* Quick Add Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-ink-900">
                {editingExpense ? '編輯消費紀錄' : formBook === 'personal' ? '個人記帳' : '記分帳'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3 text-sm">
              <input
                type="text"
                required
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="消費項目（例：一蘭拉麵午餐）*"
                className="w-full rounded-xl border border-ink-200 px-3.5 py-2.5 focus:border-brand-600 focus:outline-none"
              />

              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  required
                  min={1}
                  step="any"
                  inputMode="decimal"
                  value={amountLocal}
                  onChange={(e) => setAmountLocal(e.target.value)}
                  placeholder="金額 *"
                  className="col-span-2 rounded-xl border border-ink-200 px-3 py-2.5 font-mono focus:border-brand-600 focus:outline-none"
                />
                <select
                  value={currency}
                  onChange={(e) => handleCurrencyChange(e.target.value)}
                  className="rounded-xl border border-ink-200 bg-white px-2.5 py-2.5 font-semibold"
                >
                  {Object.keys(DEFAULT_RATES).map((cur) => (
                    <option key={cur} value={cur}>
                      {cur}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-brand-50 px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="text-ink-600">匯率</span>
                  <input
                    type="number"
                    step="0.001"
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(e.target.value)}
                    className="w-20 rounded-lg border border-brand-200 bg-white px-2 py-1 font-mono text-ink-900"
                  />
                </div>
                <span className="text-right">
                  <span className="mr-1.5 text-ink-500">總額</span>
                  <span className="font-mono font-bold text-brand-800">
                    ≈ {formatTwd(previewTwd)}
                  </span>
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label="這筆是個人還是分帳"
                className="grid grid-cols-2 rounded-xl bg-ink-100 p-1 text-xs font-bold"
              >
                {(
                  [
                    ['split', '分帳'],
                    ['personal', '個人'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    role="radio"
                    aria-checked={formBook === key}
                    onClick={() => {
                      setFormBook(key);
                      setFormError('');
                      if (key === 'split') {
                        if (splitWith.length === 0) setSplitWith(members);
                        if (!paidBy) setPaidBy(currentMe || members[0] || '');
                      }
                    }}
                    className={`rounded-lg py-1.5 transition ${
                      formBook === key ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {formBook === 'personal' ? null : formPeople.length > 0 ? (
                <div className="space-y-2.5 rounded-xl border border-ink-200 p-3">
                  <div>
                    <label className="mb-1.5 block text-xs text-ink-500">誰付的錢</label>
                    <div className="flex flex-wrap gap-1.5">
                      {formPeople.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => setPaidBy(name)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            paidBy === name
                              ? 'bg-ink-900 text-white'
                              : 'border border-ink-200 bg-white text-ink-600'
                          }`}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label className="text-xs text-ink-500">
                        誰要平分（{splitWith.length} 人）
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          setSplitWith(splitWith.length === formPeople.length ? [] : formPeople)
                        }
                        className="text-[11px] font-semibold text-brand-700"
                      >
                        {splitWith.length === formPeople.length ? '全部取消' : '全選'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {formPeople.map((name) => (
                        <button
                          key={name}
                          type="button"
                          onClick={() => toggleSplit(name)}
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            splitWith.includes(name)
                              ? 'bg-brand-700 text-white'
                              : 'border border-ink-200 bg-white text-ink-500'
                          }`}
                        >
                          {name}
                        </button>
                      ))}
                    </div>
                  </div>
                  {splitWith.length > 0 && Number(amountLocal) > 0 && (
                    <div className="flex items-center justify-between rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs">
                      <span className="text-amber-700">
                        每人 {currency}{' '}
                        {(Math.round(perPersonLocal * 100) / 100).toLocaleString()}
                      </span>
                      <span className="font-mono font-bold text-amber-800">
                        ≈ {formatTwd(perPersonTwd)}
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500">
                  想分帳的話，先點左上角的旅程名稱，在「管理旅程」加入旅伴。
                </p>
              )}

              {formError && (
                <p className="text-xs font-semibold text-rose-600">{formError}</p>
              )}

              <div>
                <label className="mb-1 block text-xs text-ink-500">類別</label>
                <div className="flex flex-wrap gap-1.5">
                  {allCategories.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setCategory(c)}
                      aria-pressed={category === c}
                      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                        category === c
                          ? 'bg-ink-900 text-white'
                          : 'border border-ink-200 bg-white text-ink-600'
                      }`}
                    >
                      <span className={`h-2 w-2 rounded-full ${colorOf(c)}`} />
                      {c}
                    </button>
                  ))}
                  {addingCategory ? (
                    <span className="inline-flex items-center gap-1">
                      <input
                        autoFocus
                        value={newCategory}
                        onChange={(e) => setNewCategory(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addCategory();
                          }
                          if (e.key === 'Escape') setAddingCategory(false);
                        }}
                        placeholder="分類名稱"
                        className="w-24 rounded-full border border-brand-600 px-3 py-1 text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={addCategory}
                        className="rounded-full bg-brand-700 px-2.5 py-1 text-xs font-bold text-white"
                      >
                        加入
                      </button>
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingCategory(true)}
                      className="inline-flex items-center gap-0.5 rounded-full border border-dashed border-ink-300 px-3 py-1 text-xs font-semibold text-ink-500 hover:bg-ink-50"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      自訂分類
                    </button>
                  )}
                </div>
              </div>

              <div className={`grid gap-2 ${dateDrivesDay ? 'grid-cols-2' : 'grid-cols-3'}`}>
                <div>
                  <label className="mb-1 block text-xs text-ink-500">付款</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) =>
                      setPaymentMethod(e.target.value as PaymentMethod)
                    }
                    className="w-full rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-xs"
                  >
                    {PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
                {!dateDrivesDay && (
                  <div>
                    <label className="mb-1 block text-xs text-ink-500">第幾天</label>
                    <input
                      type="number"
                      min={1}
                      value={manualDayNum}
                      onChange={(e) => setDayNum(Number(e.target.value))}
                      className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs"
                    />
                  </div>
                )}
                <div>
                  <label className="mb-1 flex items-center justify-between text-xs text-ink-500">
                    日期
                    {dateDrivesDay && derivedDayNum !== null && (
                      <span className="rounded bg-brand-700 px-1.5 py-0.5 text-[11px] font-bold text-white">
                        Day {derivedDayNum}
                      </span>
                    )}
                  </label>
                  <input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="block h-[34px] w-full min-w-0 rounded-xl border border-ink-200 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white shadow-sm hover:bg-brand-800 disabled:opacity-60"
              >
                {submitting ? '儲存中…' : editingExpense ? '更新消費紀錄' : '儲存消費紀錄'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
