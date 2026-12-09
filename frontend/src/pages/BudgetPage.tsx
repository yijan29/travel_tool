import { useMemo, useState } from 'react';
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
import { TripMembersEditor } from '../components/TripMembersEditor';
import { useTripOwner } from '../hooks/useTripOwner';
import type {
  ExpenseCategory,
  ExpenseItem,
  PaymentMethod,
  TripItem,
} from '../types/travel';
import { computeSettlement, joinNames, parseNames } from '../utils/split';
import { useRememberedTab } from '../hooks/useRememberedTab';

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

const CATEGORY_BAR_COLORS: Record<ExpenseCategory, string> = {
  食: 'bg-orange-500',
  宿: 'bg-indigo-500',
  行: 'bg-sky-500',
  門票: 'bg-emerald-500',
  購物: 'bg-pink-500',
  其他: 'bg-ink-400',
};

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
  const [filterDay, setFilterDay] = useState<'all' | number>('all');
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
  const [dayNum, setDayNum] = useState(selectedDay);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const openCreateModal = () => {
    setEditingExpense(null);
    setItemName('');
    setCategory('食');
    setAmountLocal('');
    setCurrency(activeTrip.default_currency || 'KRW');
    setExchangeRate(String(activeTrip.default_exchange_rate || 1));
    setPaymentMethod('現金');
    setDayNum(selectedDay);
    setDate(activeTrip.start_date || new Date().toISOString().slice(0, 10));
    setFormBook(book);
    if (book === 'personal') {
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

  const saveMembers = (next: string[]) => {
    void onUpdateTrip({ ...activeTrip, members: joinNames(next) });
  };

  const removeMemberMessage = (name: string) => {
    const used = expenses.some(
      (e) => e.paid_by === name || parseNames(e.split_with).includes(name)
    );
    return used
      ? `「${name}」已經出現在記帳紀錄裡，移除後舊紀錄仍會算進結算。確定從旅伴名單移除？`
      : `確定從旅伴名單移除「${name}」？`;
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
    EXPENSE_CATEGORIES.forEach((c) => totals.set(c, 0));
    filteredExpenses.forEach((item) => {
      const prev = totals.get(item.category) ?? 0;
      totals.set(item.category, prev + item.amount_local * item.exchange_rate);
    });
    return EXPENSE_CATEGORIES.map((cat) => {
      const amount = totals.get(cat) ?? 0;
      const pct = totalTwd > 0 ? Math.round((amount / totalTwd) * 100) : 0;
      return { category: cat, amount, pct };
    }).sort((a, b) => b.amount - a.amount);
  }, [filteredExpenses, totalTwd]);



  const dayOptions = useMemo(() => {
    const unique = new Set<number>([1, 2, 3, selectedDay]);
    expenses.forEach((e) => unique.add(e.day_num));
    return Array.from(unique).sort((a, b) => a - b);
  }, [expenses, selectedDay]);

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

    if (editingExpense) {
      await onUpdate({
        ...payload,
        id: editingExpense.id,
        trip_id: editingExpense.trip_id,
      });
    } else {
      await onCreate(payload);
    }

    setEditingExpense(null);
    setItemName('');
    setAmountLocal('');
    setShowModal(false);
  };

  return (
    <div className="space-y-4">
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
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-bold text-ink-950 shadow-xs hover:bg-amber-300"
          >
            <Plus className="h-4 w-4" />
            {book === 'personal' ? '記一筆' : '記分帳'}
          </button>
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

        <TripMembersEditor
          members={members}
          onChange={saveMembers}
          getRemoveMessage={removeMemberMessage}
        />

        {members.length === 0 ? (
          <p className="text-xs text-ink-500">
            先加入一起出遊的旅伴，記帳時就能選誰付錢、哪些人平分，這裡會自動算出每個人該出多少。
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

      {/* Day filter pills */}
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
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
      <section className="rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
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
                  className={`h-full rounded-full transition-all ${CATEGORY_BAR_COLORS[cat]}`}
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
              ? '還沒有個人記帳，點上方「記一筆」開始記錄！'
              : '還沒有分帳紀錄，點上方「記分帳」記下大家一起出的錢。'}
          </div>
        ) : (
          filteredExpenses.map((exp) => {
            const twd = Math.round(exp.amount_local * exp.exchange_rate);
            return (
              <div
                key={exp.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 shadow-xs"
              >
                <div className="min-w-0 flex-1">
                  <div className="mb-0.5 flex items-center gap-1.5">
                    <span
                      className={`h-2 w-2 rounded-full ${CATEGORY_BAR_COLORS[exp.category]}`}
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
          })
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
                  想分帳的話，先在「分帳」的「旅伴與分帳結算」加入旅伴。
                </p>
              )}

              {formError && (
                <p className="text-xs font-semibold text-rose-600">{formError}</p>
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-xs text-ink-500">類別</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full rounded-xl border border-ink-200 bg-white px-2.5 py-2 text-xs"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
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
                <div>
                  <label className="mb-1 block text-xs text-ink-500">第幾天</label>
                  <input
                    type="number"
                    min={1}
                    value={dayNum}
                    onChange={(e) => setDayNum(Number(e.target.value))}
                    className="w-full rounded-xl border border-ink-200 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs text-ink-500">日期</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-xl border border-ink-200 px-3 py-2 text-xs"
                />
              </div>

              <button
                type="submit"
                className="w-full rounded-xl bg-brand-700 py-3 font-bold text-white shadow-sm hover:bg-brand-800"
              >
                {editingExpense ? '更新消費紀錄' : '儲存消費紀錄'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
