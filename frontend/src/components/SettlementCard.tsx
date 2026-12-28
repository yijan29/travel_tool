import { useMemo, useState, type ReactNode } from 'react';
import { ArrowRight, Check, ChevronRight, HandCoins, Plus, Users, X } from 'lucide-react';
import type { ExpenseItem } from '../types/travel';
import {
  parseSettleRules,
  serializeSettleRules,
  unitKey,
  withGroups,
  withRoute,
  type SettleGroup,
  type SettleRules,
} from '../utils/settleRules';
import { computeSettlement, type SettleUnit, type Transfer } from '../utils/split';

const formatTwd = (n: number) => `NT$ ${Math.round(n).toLocaleString()}`;
/** 差額表欄位多，不寫 NT$（標題已註明台幣計），手機上名字才不會被擠成直排 */
const formatAmount = (n: number) => Math.round(n).toLocaleString();
const unitLabel = (u: SettleUnit) => u.members.map((m) => m.name).join('・');

/** 差額表的一列；indent 是組裡的個人，字淡一點 */
function BalanceRow({
  name,
  paid,
  share,
  net,
  indent = false,
}: {
  name: string;
  paid: number;
  share: number;
  net: number;
  indent?: boolean;
}) {
  const n = Math.round(net);
  const color = n > 0 ? 'text-emerald-600' : n < 0 ? 'text-rose-600' : 'text-ink-400';
  const pad = indent ? 'pb-2' : 'py-2';
  return (
    <tr>
      <td
        className={`${pad} pr-1 ${indent ? 'pl-6 text-ink-500' : 'pl-3 font-semibold text-ink-800'}`}
      >
        {name}
      </td>
      <td className={`${pad} whitespace-nowrap px-2 text-right font-mono text-ink-600`}>
        {formatAmount(paid)}
      </td>
      <td
        className={`${pad} whitespace-nowrap px-2 text-right font-mono ${indent ? 'text-ink-600' : 'text-ink-900'}`}
      >
        {formatAmount(share)}
      </td>
      <td
        className={`${pad} whitespace-nowrap pl-2 pr-3 text-right font-mono ${indent ? '' : 'font-bold'} ${color}`}
      >
        {n > 0 ? '+' : n < 0 ? '−' : ''}
        {formatAmount(Math.abs(n))}
      </td>
    </tr>
  );
}

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-ink-900/50 sm:items-center sm:p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-lg font-bold text-ink-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="關閉"
            className="rounded-full p-1.5 text-ink-400 hover:bg-ink-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

const doneButtonClass =
  'mt-4 w-full rounded-xl bg-brand-700 py-3 text-sm font-bold text-white hover:bg-brand-800';

/** 誰要一起結算：把情侶、家人設成一組 */
function GroupsSheet({
  members,
  rules,
  onClose,
  onSave,
}: {
  members: string[];
  rules: SettleRules;
  onClose: () => void;
  onSave: (rules: SettleRules) => void;
}) {
  const [groups, setGroups] = useState<SettleGroup[]>(() =>
    rules.groups.length > 0 ? rules.groups : [{ members: [], rep: '' }]
  );
  const [error, setError] = useState('');
  const free = members.filter((m) => !groups.some((g) => g.members.includes(m)));

  const change = (next: SettleGroup[]) => {
    setGroups(next);
    setError('');
  };
  const patch = (idx: number, g: SettleGroup) => change(groups.map((x, i) => (i === idx ? g : x)));
  const toggle = (idx: number, name: string) => {
    const g = groups[idx];
    const people = g.members.includes(name)
      ? g.members.filter((m) => m !== name)
      : members.filter((m) => m === name || g.members.includes(m));
    patch(idx, { members: people, rep: people.includes(g.rep) ? g.rep : '' });
  };
  const save = () => {
    if (groups.some((g) => g.members.length === 1)) {
      setError('一組至少要兩個人，請再選一個人或解散那一組。');
      return;
    }
    onSave(withGroups(rules, groups, members));
  };

  return (
    <Sheet title="誰要一起結算？" onClose={onClose}>
      <p className="mb-3 text-xs text-ink-500">同一組對外當一個人算，由代表收付；組內誰給誰會另外列出。</p>
      <div className="space-y-3">
        {groups.map((g, idx) => (
          <div key={idx} className="rounded-xl border border-ink-200 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-bold text-ink-900">第 {idx + 1} 組</span>
              <button
                type="button"
                onClick={() => change(groups.filter((_, i) => i !== idx))}
                className="rounded-lg px-2 py-1 text-xs font-semibold text-ink-500 hover:bg-ink-100"
              >
                解散
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {members
                .filter((m) => g.members.includes(m) || free.includes(m))
                .map((m) => {
                  const on = g.members.includes(m);
                  return (
                    <button
                      key={m}
                      type="button"
                      aria-pressed={on}
                      onClick={() => toggle(idx, m)}
                      className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm font-semibold ${
                        on
                          ? 'border-brand-700 bg-brand-700 text-white'
                          : 'border-ink-200 bg-white text-ink-600'
                      }`}
                    >
                      {on && <Check className="h-3.5 w-3.5" />}
                      {m}
                    </button>
                  );
                })}
            </div>
            {g.members.length >= 2 && (
              <label className="mt-3 flex items-center justify-between gap-2 text-xs font-semibold text-ink-600">
                由誰收付
                <select
                  value={g.rep}
                  onChange={(e) => patch(idx, { ...g, rep: e.target.value })}
                  className="rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm font-bold text-ink-900"
                >
                  <option value="">自動（差額最大的人）</option>
                  {g.members.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        ))}
        {(free.length >= 2 || groups.length === 0) && groups.every((g) => g.members.length > 0) && (
          <button
            type="button"
            onClick={() => change([...groups, { members: [], rep: '' }])}
            className="flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-ink-300 py-2.5 text-xs font-bold text-ink-700 hover:bg-ink-100"
          >
            <Plus className="h-4 w-4" />
            新增一組
          </button>
        )}
        {free.length > 0 && (
          <p className="text-xs text-ink-500">各自結算：{free.join('、')}</p>
        )}
      </div>
      <p aria-live="polite" className="mt-2 text-xs font-semibold text-rose-600">
        {error}
      </p>
      <button type="button" onClick={save} className={doneButtonClass}>
        完成
      </button>
    </Sheet>
  );
}

/** 這個人（組）要跟誰結算：自動，或整筆只跟某一個人 */
function RouteSheet({
  ends,
  members,
  expenses,
  rules,
  onClose,
  onSave,
}: {
  /** 點的那一筆的兩端，可以切換要設定誰 */
  ends: string[];
  members: string[];
  expenses: ExpenseItem[];
  rules: SettleRules;
  onClose: () => void;
  onSave: (rules: SettleRules) => void;
}) {
  const [who, setWho] = useState(ends[0]);
  const [draft, setDraft] = useState(rules);
  const { units, transfers } = useMemo(
    () => computeSettlement(expenses, members, draft),
    [expenses, members, draft]
  );

  const keyOf = (name: string) => unitKey(draft.groups, name);
  const labelOf = (name: string) => {
    const u = units.find((x) => x.members.some((m) => m.name === name));
    return u ? unitLabel(u) : name;
  };
  const routeOf = (name: string) =>
    Object.entries(draft.routes).find(([from]) => keyOf(from) === keyOf(name))?.[1];
  const target = routeOf(who);
  // 已經是別人指定的對象，就不能再指定出去，不然會繞圈
  const pointedBy = Object.entries(draft.routes)
    .filter(([, to]) => keyOf(to) === keyOf(who))
    .map(([from]) => labelOf(from));
  const options = units.filter(
    (u) => members.includes(u.rep) && keyOf(u.rep) !== keyOf(who)
  );

  const optionClass = (on: boolean) =>
    `flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-sm font-bold disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400 ${
      on ? 'border-brand-700 bg-brand-50 text-brand-800' : 'border-ink-200 text-ink-800'
    }`;

  return (
    <Sheet title={`${labelOf(who)}要跟誰結算？`} onClose={onClose}>
      {ends.length > 1 && (
        <div className="mb-3 grid grid-cols-2 rounded-xl bg-ink-100 p-1 text-xs font-bold">
          {ends.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={who === name}
              onClick={() => setWho(name)}
              className={`truncate rounded-lg px-2 py-1.5 ${
                who === name ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-500'
              }`}
            >
              設定{labelOf(name)}
            </button>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <button
          type="button"
          aria-pressed={!target}
          onClick={() => setDraft(withRoute(draft, who, null))}
          className={optionClass(!target)}
        >
          <span>
            自動安排
            <span className="block text-xs font-normal text-ink-500">轉帳筆數最少</span>
          </span>
          {!target && <Check className="h-4 w-4 shrink-0" />}
        </button>
        {options.map((u) => {
          const on = target !== undefined && keyOf(target) === keyOf(u.rep);
          const next = routeOf(u.rep);
          const reason =
            pointedBy.length > 0
              ? `${pointedBy.join('、')}已指定跟${labelOf(who)}結算，所以不能再指定別人`
              : next
                ? `${unitLabel(u)}已指定跟${labelOf(next)}結算`
                : '';
          return (
            <button
              key={u.rep}
              type="button"
              aria-pressed={on}
              disabled={Boolean(reason)}
              onClick={() => setDraft(withRoute(draft, who, u.rep))}
              className={optionClass(on)}
            >
              <span>
                全部跟{unitLabel(u)}結算
                {reason && <span className="block text-xs font-normal">{reason}</span>}
              </span>
              {on && <Check className="h-4 w-4 shrink-0" />}
            </button>
          );
        })}
      </div>
      <div className="mt-4 space-y-1 rounded-xl bg-ink-50 px-3.5 py-3 text-xs" aria-live="polite">
        <p className="font-semibold text-ink-500">完成後的轉帳</p>
        {transfers.length === 0 && <p className="text-ink-700">不用轉帳</p>}
        {transfers.map((t) => (
          <p key={`${t.from}-${t.to}`} className="flex justify-between gap-2 text-ink-800">
            <span>
              {t.from} → {t.to}
            </span>
            <span className="shrink-0 font-mono font-bold">{formatTwd(t.amount)}</span>
          </p>
        ))}
      </div>
      <button type="button" onClick={() => onSave(draft)} className={doneButtonClass}>
        完成
      </button>
    </Sheet>
  );
}

interface SettlementCardProps {
  members: string[];
  /** 整趟旅程的分帳紀錄，不受天數篩選影響 */
  expenses: ExpenseItem[];
  rulesText: string | undefined;
  onSaveRules: (rulesText: string) => void;
}

export function SettlementCard({ members, expenses, rulesText, onSaveRules }: SettlementCardProps) {
  const rules = useMemo(() => parseSettleRules(rulesText, members), [rulesText, members]);
  const settlement = useMemo(
    () => computeSettlement(expenses, members, rules),
    [expenses, members, rules]
  );
  const { units, transfers } = settlement;
  const [groupsOpen, setGroupsOpen] = useState(false);
  const [routeEnds, setRouteEnds] = useState<string[] | null>(null);

  const save = (next: SettleRules) => {
    const text = serializeSettleRules(next);
    if (text !== serializeSettleRules(rules)) onSaveRules(text);
    setGroupsOpen(false);
    setRouteEnds(null);
  };

  const unitOf = (name: string) => units.find((u) => u.members.some((m) => m.name === name));
  const routes = Object.entries(rules.routes);
  // 只有兩方時沒有別人可以指定
  const canRoute = units.filter((u) => members.includes(u.rep)).length > 2 || routes.length > 0;

  const notesOf = (t: Transfer): string[] => {
    const notes: string[] = [];
    [
      [t.from, '付款'],
      [t.to, '收款'],
    ].forEach(([name, verb]) => {
      const u = unitOf(name);
      if (u && u.members.length > 1) notes.push(`${name}代表「${unitLabel(u)}」${verb}`);
    });
    if (t.forward) {
      const names = t.forward.to.join('、');
      notes.push(
        t.forward.amount !== null
          ? `含要轉給${names}的 ${formatTwd(t.forward.amount)}`
          : `${t.to}收到後會再轉給${names}`
      );
    }
    return notes;
  };

  // 指定了但目前剛好不用轉帳的，也要看得到、改得掉
  const idleRoutes = routes.filter(([from]) => {
    const rep = unitOf(from)?.rep;
    return !transfers.some((t) => t.routedBy === rep);
  });

  if (members.length === 0) {
    return (
      <section className="rounded-2xl border border-ink-200 bg-white p-4 text-xs text-ink-500 shadow-xs">
        點左上角的旅程名稱，在「管理旅程」加入一起出遊的旅伴，記帳時就能選誰付錢、哪些人平分，這裡會自動算出每個人該出多少。
      </section>
    );
  }

  return (
    <section className="space-y-4 rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1.5 text-sm font-bold text-ink-900">
            <HandCoins className="h-4 w-4" />
            怎麼還錢
          </h3>
          {(members.length > 2 || rules.groups.length > 0) && (
            <button
              type="button"
              onClick={() => setGroupsOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-ink-200 px-3 py-1.5 text-xs font-bold text-ink-700 hover:bg-ink-50"
            >
              <Users className="h-3.5 w-3.5" />
              一起結算{rules.groups.length > 0 && `：${rules.groups.length} 組`}
            </button>
          )}
        </div>
        {transfers.length === 0 && (
          <p className="rounded-xl bg-ink-50 px-3 py-2 text-xs text-ink-500">
            {settlement.splitTotal === 0
              ? '還沒有可以分帳的紀錄'
              : units.length === 1
                ? '大家都在同一組，看下面的組內就好'
                : units.some((u) => u.inner.length > 0)
                  ? '各組之間已經打平，只剩組內的'
                  : '目前大家都打平了 🎉'}
          </p>
        )}
        {transfers.map((t) => {
          const notes = notesOf(t);
          // 先列指定的那一方，沒有就列付款人；不在旅伴名單裡的人不能設定
          const ends = [t.routedBy ?? t.from, t.routedBy === t.to ? t.from : t.to].filter((n) =>
            members.includes(n)
          );
          return (
            <button
              key={`${t.from}-${t.to}`}
              type="button"
              disabled={!canRoute || ends.length === 0}
              onClick={() => setRouteEnds(ends)}
              className="block w-full rounded-xl bg-amber-50 px-3 py-2.5 text-left text-xs enabled:hover:bg-amber-100"
            >
              <span className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5 font-semibold text-ink-800">
                  {t.from}
                  <ArrowRight className="h-3.5 w-3.5 text-amber-600" aria-label="付給" />
                  {t.to}
                  {t.routedBy && (
                    <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-bold text-brand-800">
                      指定
                    </span>
                  )}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 font-mono font-bold text-amber-800">
                  {formatTwd(t.amount)}
                  {canRoute && <ChevronRight className="h-3.5 w-3.5 text-amber-600" />}
                </span>
              </span>
              {notes.map((n) => (
                <span key={n} className="mt-0.5 block text-[11px] text-ink-500">
                  {n}
                </span>
              ))}
            </button>
          );
        })}
        {/* 組內誰給誰：代表對外收付之後，組裡的人再互相補齊 */}
        {units
          .filter((u) => u.members.length > 1)
          .map((u) => (
            <div key={unitLabel(u)} className="rounded-xl border border-ink-200 px-3 py-2.5 text-xs">
              <p className="text-[11px] font-semibold text-ink-500">「{unitLabel(u)}」組內</p>
              {u.inner.length === 0 && <p className="mt-1 text-ink-500">不用互相給錢</p>}
              {u.inner.map((t) => (
                <p
                  key={`${t.from}-${t.to}`}
                  className="mt-1 flex items-center justify-between gap-2 font-semibold text-ink-800"
                >
                  <span className="inline-flex min-w-0 flex-wrap items-center gap-1.5">
                    {t.from}
                    <ArrowRight className="h-3.5 w-3.5 text-ink-400" aria-label="付給" />
                    {t.to}
                  </span>
                  <span className="shrink-0 font-mono font-bold">{formatTwd(t.amount)}</span>
                </p>
              ))}
            </div>
          ))}
        {idleRoutes.map(([from, to]) => {
          const a = unitOf(from);
          const b = unitOf(to);
          if (!a || !b) return null;
          return (
            <button
              key={from}
              type="button"
              onClick={() => setRouteEnds([a.rep])}
              className="flex w-full items-center justify-between gap-2 rounded-xl bg-ink-50 px-3 py-2 text-left text-[11px] text-ink-500"
            >
              {unitLabel(a)}已指定跟{unitLabel(b)}結算，目前不用轉帳
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          );
        })}
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-sm font-bold text-ink-900">每人差額</h3>
          <span className="text-[11px] text-ink-400">全旅程 · 台幣計</span>
        </div>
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
            {units.map((u) => {
              const isGroup = u.members.length > 1;
              return (
                <tbody key={unitLabel(u)} className="border-t border-ink-100">
                  {/* 一起結算的組：先一列合計，下面縮排列出每個人 */}
                  {isGroup && (
                    <BalanceRow
                      name={unitLabel(u)}
                      paid={u.members.reduce((sum, m) => sum + m.paid, 0)}
                      share={u.members.reduce((sum, m) => sum + m.share, 0)}
                      net={u.net}
                    />
                  )}
                  {u.members.map((m) => (
                    <BalanceRow key={m.name} {...m} indent={isGroup} />
                  ))}
                </tbody>
              );
            })}
          </table>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-400">
          差額 = 已付 − 應分攤；正數代表要收回，負數代表要補給別人。
        </p>
      </div>

      {settlement.unassignedCount > 0 && (
        <p className="text-[11px] text-amber-700">
          有 {settlement.unassignedCount} 筆沒有指定付款人或分攤對象，沒有算進結算；點明細的編輯補上即可。
        </p>
      )}

      {groupsOpen && (
        <GroupsSheet
          members={members}
          rules={rules}
          onClose={() => setGroupsOpen(false)}
          onSave={save}
        />
      )}
      {routeEnds && (
        <RouteSheet
          ends={routeEnds}
          members={members}
          expenses={expenses}
          rules={rules}
          onClose={() => setRouteEnds(null)}
          onSave={save}
        />
      )}
    </section>
  );
}
