import { useMemo, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2, Users } from 'lucide-react';
import { TripMembersEditor } from '../components/TripMembersEditor';
import { useTripOwner } from '../hooks/useTripOwner';
import type { ChecklistCategory, ChecklistItem, TripItem } from '../types/travel';
import { joinNames, parseNames } from '../utils/split';

export interface PackingPageProps {
  activeTrip: TripItem;
  checklist: ChecklistItem[];
  onCreateChecklist: (item: Omit<ChecklistItem, 'id' | 'trip_id'>) => Promise<void>;
  onToggleChecklist: (item: ChecklistItem) => Promise<void>;
  onToggleChecklistMember: (item: ChecklistItem, name: string) => Promise<void>;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
  onDeleteChecklist: (id: string) => Promise<void>;
}

const CHECKLIST_CATEGORIES: ChecklistCategory[] = [
  '證件金錢',
  '電子3C',
  '衣物日用',
  '常備藥品',
  '其他',
];

export function PackingPage({
  activeTrip,
  checklist,
  onCreateChecklist,
  onToggleChecklist,
  onToggleChecklistMember,
  onUpdateTrip,
  onDeleteChecklist,
}: PackingPageProps) {
  // 旅伴名單和記帳頁共用旅程的 members 欄位
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const hasMembers = members.length > 0;

  // Packing form state
  const [newItemName, setNewItemName] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('證件金錢');
  const [newNote, setNewNote] = useState('');

  // 看誰的清單：預設是這支手機選的「我是誰」，和備忘錄、個人記帳共用
  const [me, setMe] = useTripOwner(activeTrip.id);
  const person = members.includes(me) ? me : (members[0] ?? '');

  /** P 的清單＝P 自己列的＋大家都要帶的（owner 空白） */
  const itemsFor = (name: string) =>
    hasMembers ? checklist.filter((c) => !c.owner || c.owner === name) : checklist;

  /** 自己的項目看 is_packed；大家都要帶的看 packed_by 裡有沒有這個人 */
  const isDoneFor = (item: ChecklistItem, name: string): boolean =>
    !hasMembers || item.owner ? item.is_packed : parseNames(item.packed_by).includes(name);

  const visibleItems = itemsFor(person);
  const isItemDone = (item: ChecklistItem) => isDoneFor(item, person);
  const packedCount = visibleItems.filter(isItemDone).length;
  const progressPct =
    visibleItems.length > 0 ? Math.round((packedCount / visibleItems.length) * 100) : 0;

  const memberProgress = members.map((name) => {
    const items = itemsFor(name);
    const done = items.filter((c) => isDoneFor(c, name)).length;
    return {
      name,
      done,
      total: items.length,
      pct: items.length > 0 ? Math.round((done / items.length) * 100) : 0,
    };
  });

  const toggleItem = (item: ChecklistItem) => {
    if (hasMembers && !item.owner) void onToggleChecklistMember(item, person);
    else void onToggleChecklist(item);
  };

  // 新增到「只有我」或「大家都要帶」
  const [forEveryone, setForEveryone] = useState(false);

  const saveMembers = (next: string[]) => {
    void onUpdateTrip({ ...activeTrip, members: joinNames(next) });
  };

  const groupedChecklist = useMemo(() => {
    return CHECKLIST_CATEGORIES.map((category) => ({
      category,
      items: visibleItems.filter((c) => c.category === category),
    })).filter((group) => group.items.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checklist, person, hasMembers]);

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    await onCreateChecklist({
      category: newCategory,
      item_name: newItemName.trim(),
      is_packed: false,
      note: newNote.trim(),
      owner: hasMembers && !forEveryone ? person : '',
    });
    setNewItemName('');
    setNewNote('');
  };

  return (
    <div className="space-y-4">
        <div className="space-y-4">
          {/* 選要看誰的清單 */}
          {hasMembers && (
            <div role="tablist" aria-label="誰的打包清單" className="no-scrollbar flex gap-1.5 overflow-x-auto">
              {memberProgress.map(({ name, done, total, pct }) => (
                <button
                  key={name}
                  type="button"
                  role="tab"
                  aria-selected={person === name}
                  onClick={() => setMe(name)}
                  className={`shrink-0 rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                    person === name
                      ? 'border-brand-700 bg-brand-700 text-white'
                      : 'border-ink-200 bg-white text-ink-600'
                  }`}
                >
                  {name}
                  <span
                    className={`ml-1.5 font-mono text-[11px] ${
                      person === name ? 'text-brand-100' : pct === 100 && total > 0 ? 'text-emerald-600' : 'text-ink-400'
                    }`}
                  >
                    {done}/{total}
                  </span>
                </button>
              ))}
            </div>
          )}

          {/* Progress Card */}
          <div className="space-y-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-ink-900">
                  {hasMembers ? `${person} 的打包進度` : '打包完成度'}
                </span>
                <span className="font-mono text-xs font-bold text-brand-700">
                  {packedCount} / {visibleItems.length} ({progressPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            <div className="space-y-2 border-t border-dashed border-ink-200 pt-3">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-500">
                <Users className="h-3.5 w-3.5" />
                旅伴（和記帳共用同一份名單）
              </p>
              <TripMembersEditor members={members} onChange={saveMembers} />
              {!hasMembers && (
                <p className="text-xs text-ink-500">
                  加入旅伴後，每個人都有自己的清單，可以各自列要帶的東西。
                </p>
              )}
            </div>
          </div>

          {/* Quick Add Bar */}
          <form
            onSubmit={handleAddChecklist}
            className="space-y-2 rounded-2xl border border-ink-200 bg-white p-3.5 shadow-xs"
          >
            <div className="flex gap-2">
              <select
                value={newCategory}
                onChange={(e) =>
                  setNewCategory(e.target.value as ChecklistCategory)
                }
                className="rounded-xl border border-ink-200 bg-ink-50 px-2.5 py-2 text-xs font-semibold text-ink-700"
              >
                {CHECKLIST_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={newItemName}
                onChange={(e) => setNewItemName(e.target.value)}
                placeholder="新增物品或待辦（例：轉接頭）"
                className="min-w-0 flex-1 rounded-xl border border-ink-200 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-700 px-3 py-2 text-white hover:bg-brand-800"
                aria-label="新增清單項目"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="備註（選填，例：放隨身防盜包）"
              className="w-full rounded-xl border border-ink-100 bg-ink-50 px-3 py-1.5 text-xs focus:border-brand-600 focus:bg-white focus:outline-none"
            />
            {hasMembers && (
              <div role="radiogroup" aria-label="加到誰的清單" className="flex gap-1.5 text-[11px] font-bold">
                {(
                  [
                    [false, `只加到 ${person} 的清單`],
                    [true, '大家都要帶'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={label}
                    type="button"
                    role="radio"
                    aria-checked={forEveryone === value}
                    onClick={() => setForEveryone(value)}
                    className={`rounded-full border px-2.5 py-1 ${
                      forEveryone === value
                        ? 'border-brand-600 bg-brand-50 text-brand-800'
                        : 'border-ink-200 text-ink-500'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </form>

          {/* Grouped items */}
          <div className="space-y-3">
            {groupedChecklist.map(({ category, items }) => (
              <section
                key={category}
                className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-xs"
              >
                <div className="border-b border-ink-100 bg-ink-50 px-4 py-2 text-xs font-bold text-ink-600">
                  {category}（{items.filter(isItemDone).length}/{items.length}）
                </div>
                <ul className="divide-y divide-ink-100">
                  {items.map((item) => {
                    const done = isItemDone(item);
                    const shared = hasMembers && !item.owner;
                    const packedNames = shared
                      ? members.filter((m) => parseNames(item.packed_by).includes(m))
                      : [];
                    return (
                      <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => toggleItem(item)}
                          className="mt-0.5 shrink-0 text-brand-700"
                          aria-label={`標記 ${item.item_name}`}
                          aria-pressed={done}
                        >
                          {done ? (
                            <CheckSquare className="h-5 w-5 text-emerald-600" />
                          ) : (
                            <Square className="h-5 w-5 text-ink-400" />
                          )}
                        </button>
                        <div onClick={() => toggleItem(item)} className="min-w-0 flex-1 cursor-pointer">
                          <p className="text-sm font-medium">
                            <span className={done ? 'text-ink-400 line-through' : 'text-ink-800'}>
                              {item.item_name}
                            </span>
                            {shared && (
                              <span className="ml-1.5 inline-block rounded-full bg-retro-latte/25 px-1.5 py-0.5 align-middle text-[10px] font-bold text-ink-600">
                                大家都要帶 {packedNames.length}/{members.length}
                              </span>
                            )}
                          </p>
                          {item.note && (
                            <p className="mt-0.5 text-xs text-ink-500">{item.note}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => void onDeleteChecklist(item.id)}
                          className="rounded-lg p-1 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="刪除項目"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
    </div>
  );
}
