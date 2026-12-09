import { useMemo, useState } from 'react';
import { Check, CheckSquare, Plus, Square, Trash2, Users } from 'lucide-react';
import { TripMembersEditor } from '../components/TripMembersEditor';
import type { ChecklistCategory, ChecklistItem, TripItem } from '../types/travel';
import { joinNames, parseNames } from '../utils/split';

interface PackingPageProps {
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

  /** 這項有哪些旅伴帶好了（只算目前名單內的人） */
  const packedNamesOf = (item: ChecklistItem): string[] => {
    const names = parseNames(item.packed_by);
    return members.filter((m) => names.includes(m));
  };

  /** 有旅伴名單時要全員都帶好才算完成；沒有名單時沿用單一勾選 */
  const isItemDone = (item: ChecklistItem): boolean =>
    hasMembers ? packedNamesOf(item).length === members.length : item.is_packed;

  const packedCount = checklist.filter(isItemDone).length;
  const progressPct =
    checklist.length > 0 ? Math.round((packedCount / checklist.length) * 100) : 0;

  const memberProgress = members.map((name) => {
    const done = checklist.filter((c) => parseNames(c.packed_by).includes(name)).length;
    return {
      name,
      done,
      pct: checklist.length > 0 ? Math.round((done / checklist.length) * 100) : 0,
    };
  });

  const saveMembers = (next: string[]) => {
    void onUpdateTrip({ ...activeTrip, members: joinNames(next) });
  };

  const groupedChecklist = useMemo(() => {
    return CHECKLIST_CATEGORIES.map((category) => ({
      category,
      items: checklist.filter((c) => c.category === category),
    })).filter((group) => group.items.length > 0);
  }, [checklist]);

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim()) return;
    await onCreateChecklist({
      category: newCategory,
      item_name: newItemName.trim(),
      is_packed: false,
      note: newNote.trim(),
    });
    setNewItemName('');
    setNewNote('');
  };

  return (
    <div className="space-y-4">
        <div className="space-y-4">
          {/* Progress Card */}
          <div className="space-y-3 rounded-2xl border border-ink-200 bg-white p-4 shadow-xs">
            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-sm font-bold text-ink-900">
                  {hasMembers ? '全員打包完成度' : '打包完成度'}
                </span>
                <span className="font-mono text-xs font-bold text-brand-700">
                  {packedCount} / {checklist.length} ({progressPct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-ink-100">
                <div
                  className="h-full rounded-full bg-brand-600 transition-all duration-300"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>

            {hasMembers && (
              <ul className="space-y-1.5" aria-label="每位旅伴的打包進度">
                {memberProgress.map(({ name, done, pct }) => (
                  <li key={name} className="flex items-center gap-2 text-xs">
                    <span className="w-14 shrink-0 truncate font-bold text-ink-800">{name}</span>
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-100">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          pct === 100 ? 'bg-emerald-600' : 'bg-retro-latte'
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <span className="w-16 shrink-0 text-right font-mono text-[11px] text-ink-500">
                      {pct === 100 ? '全帶齊' : `還差 ${checklist.length - done} 項`}
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <div className="space-y-2 border-t border-dashed border-ink-200 pt-3">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-500">
                <Users className="h-3.5 w-3.5" />
                旅伴（和記帳共用同一份名單）
              </p>
              <TripMembersEditor members={members} onChange={saveMembers} />
              {!hasMembers && (
                <p className="text-xs text-ink-500">
                  加入旅伴後，每個人可以各自勾自己帶了沒，大家也看得到誰還沒帶。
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
                    const packedNames = packedNamesOf(item);
                    return (
                      <li key={item.id} className="flex items-start gap-3 px-4 py-3">
                        {hasMembers ? (
                          // 不放勾選框，避免誤以為能直接勾；全員帶齊才出現綠色勾勾
                          <span className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600">
                            {done && (
                              <Check className="h-5 w-5" strokeWidth={3} aria-label="全員已帶齊" />
                            )}
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void onToggleChecklist(item)}
                            className="mt-0.5 shrink-0 text-brand-700"
                            aria-label={`標記 ${item.item_name}`}
                          >
                            {item.is_packed ? (
                              <CheckSquare className="h-5 w-5 text-emerald-600" />
                            ) : (
                              <Square className="h-5 w-5 text-ink-400" />
                            )}
                          </button>
                        )}
                        <div
                          onClick={hasMembers ? undefined : () => void onToggleChecklist(item)}
                          className={`min-w-0 flex-1 ${hasMembers ? '' : 'cursor-pointer'}`}
                        >
                          <p
                            className={`text-sm font-medium ${
                              done ? 'text-ink-400 line-through' : 'text-ink-800'
                            }`}
                          >
                            {item.item_name}
                          </p>
                          {item.note && (
                            <p className="mt-0.5 text-xs text-ink-500">{item.note}</p>
                          )}
                          {hasMembers && (
                            <ul className="mt-2 divide-y divide-dashed divide-ink-200 rounded-lg border border-ink-200 bg-ink-50/60">
                              {members.map((name) => {
                                const packed = packedNames.includes(name);
                                return (
                                  <li key={name}>
                                    <button
                                      type="button"
                                      onClick={() => void onToggleChecklistMember(item, name)}
                                      aria-pressed={packed}
                                      aria-label={`${name}${packed ? '已帶' : '還沒帶'}：${item.item_name}`}
                                      className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-ink-100"
                                    >
                                      {packed ? (
                                        <CheckSquare className="h-4 w-4 shrink-0 text-brand-700" />
                                      ) : (
                                        <Square className="h-4 w-4 shrink-0 text-ink-400" />
                                      )}
                                      <span className={`flex-1 font-bold ${packed ? 'text-ink-800' : 'text-ink-600'}`}>
                                        {name}
                                      </span>
                                      <span className={`text-[11px] ${packed ? 'text-brand-700' : 'text-retro-red'}`}>
                                        {packed ? '已帶' : '還沒帶'}
                                      </span>
                                    </button>
                                  </li>
                                );
                              })}
                            </ul>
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
