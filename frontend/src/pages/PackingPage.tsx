import { useMemo, useState } from 'react';
import { CheckSquare, Plus, Square, Trash2 } from 'lucide-react';
import { useTripOwner } from '../hooks/useTripOwner';
import type { ChecklistCategory, ChecklistItem, TripItem } from '../types/travel';
import { parseNames } from '../utils/split';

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

/** P 的清單＝P 自己列的＋大家都要帶的（owner 空白）；沒有旅伴時就是整份清單 */
function itemsFor(checklist: ChecklistItem[], name: string, hasMembers: boolean): ChecklistItem[] {
  return hasMembers ? checklist.filter((c) => !c.owner || c.owner === name) : checklist;
}

/** 自己的項目看 is_packed；大家都要帶的看 packed_by 裡有沒有這個人 */
function isDoneFor(item: ChecklistItem, name: string, hasMembers: boolean): boolean {
  return !hasMembers || item.owner ? item.is_packed : parseNames(item.packed_by).includes(name);
}

export function PackingPage({
  activeTrip,
  checklist,
  onCreateChecklist,
  onToggleChecklist,
  onToggleChecklistMember,
  onDeleteChecklist,
}: PackingPageProps) {
  // 旅伴名單和記帳頁共用旅程的 members 欄位
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const hasMembers = members.length > 0;

  // Packing form state
  const [newItemName, setNewItemName] = useState('');
  const [newCategory, setNewCategory] = useState<ChecklistCategory>('證件金錢');
  const [newNote, setNewNote] = useState('');

  // 看誰的清單：這支手機選的「我是誰」，在備忘錄頁上方的「我是」選單切換，和備忘錄、個人記帳共用
  const [me] = useTripOwner(activeTrip.id);
  const person = members.includes(me) ? me : (members[0] ?? '');

  const visibleItems = itemsFor(checklist, person, hasMembers);
  const isItemDone = (item: ChecklistItem) => isDoneFor(item, person, hasMembers);

  const toggleItem = (item: ChecklistItem) => {
    if (hasMembers && !item.owner) void onToggleChecklistMember(item, person);
    else void onToggleChecklist(item);
  };

  // 新增到「只有我」或「大家都要帶」
  const [forEveryone, setForEveryone] = useState(false);

  const groupedChecklist = useMemo(() => {
    return CHECKLIST_CATEGORIES.map((category) => ({
      category,
      items: visibleItems.filter((c) => c.category === category),
    })).filter((group) => group.items.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checklist, person, hasMembers]);

  // 送出中鎖住 ＋，避免連按新增好幾筆
  const [adding, setAdding] = useState(false);
  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || adding) return;
    setAdding(true);
    try {
      await onCreateChecklist({
        category: newCategory,
        item_name: newItemName.trim(),
        is_packed: false,
        note: newNote.trim(),
        owner: hasMembers && !forEveryone ? person : '',
      });
    } finally {
      setAdding(false);
    }
    setNewItemName('');
    setNewNote('');
  };

  return (
    <div className="space-y-4">
        <div className="space-y-4">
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
                disabled={adding}
                className="inline-flex shrink-0 items-center justify-center rounded-xl bg-brand-700 px-3 py-2 text-xs font-bold text-white hover:bg-brand-800 disabled:opacity-60"
                aria-label={adding ? '儲存中' : '新增清單項目'}
              >
                {adding ? '儲存中…' : <Plus className="h-4 w-4" />}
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
