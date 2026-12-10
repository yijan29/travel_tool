import { useMemo, useState } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CheckSquare, GripVertical, Plus, Square, Trash2 } from 'lucide-react';
import { SortableItem } from '../components/SortableItem';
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
  /** 拖曳排序後，一次更新有變動的項目 */
  onReorderChecklist: (changed: ChecklistItem[]) => Promise<void>;
}

const CHECKLIST_CATEGORIES: ChecklistCategory[] = [
  '證件金錢',
  '電子3C',
  '衣物日用',
  '常備藥品',
  '其他',
];

const NEW_CATEGORY_OPTION = '__new_category__';

const isBuiltinCategory = (c: string) => (CHECKLIST_CATEGORIES as string[]).includes(c);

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
  onReorderChecklist,
}: PackingPageProps) {
  // 旅伴名單和記帳頁共用旅程的 members 欄位
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const hasMembers = members.length > 0;

  // Packing form state
  const [newItemName, setNewItemName] = useState('');
  const [newCategory, setNewCategory] = useState<string>('證件金錢');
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

  // 自己新增的分類：從自己的項目找出來，只出現在自己的清單；
  // 剛建立還沒放東西的分類先記在這支手機的畫面上，放了第一個項目就會一直在
  // 依旅伴分開記，切換「我是」時不會帶到別人的清單
  const [draftCategories, setDraftCategories] = useState<Record<string, string[]>>({});
  const customCategories = useMemo(() => {
    const used = visibleItems.map((c) => c.category).filter((c) => c && !isBuiltinCategory(c));
    return Array.from(new Set([...used, ...(draftCategories[person] ?? [])]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checklist, person, hasMembers, draftCategories]);
  // 「其他」一律放最後
  const allCategories = useMemo(
    () => [...CHECKLIST_CATEGORIES.filter((c) => c !== '其他'), ...customCategories, '其他'],
    [customCategories]
  );
  // 換人後選到的分類不在他的清單裡，就回到第一個內建分類
  const category = allCategories.includes(newCategory) ? newCategory : CHECKLIST_CATEGORIES[0];
  const isCustom = !isBuiltinCategory(category);

  const [addingCategory, setAddingCategory] = useState(false);
  const [categoryDraft, setCategoryDraft] = useState('');
  const addCategory = () => {
    const name = categoryDraft.trim();
    setCategoryDraft('');
    setAddingCategory(false);
    if (!name) return;
    if (!allCategories.includes(name)) {
      setDraftCategories((all) => ({ ...all, [person]: [...(all[person] ?? []), name] }));
    }
    setNewCategory(name);
    // 自己的分類只放自己的東西，別人看不到這個分類
    if (!isBuiltinCategory(name)) setForEveryone(false);
  };

  const groupedChecklist = useMemo(() => {
    // 手動排過的照 sort_order，沒排過的（新加的）照原本順序排在後面
    const position = new Map(checklist.map((c, i) => [c.id, i]));
    const byOrder = (a: ChecklistItem, b: ChecklistItem) => {
      const ao = a.sort_order ?? Number.POSITIVE_INFINITY;
      const bo = b.sort_order ?? Number.POSITIVE_INFINITY;
      if (ao !== bo) return ao < bo ? -1 : 1;
      return (position.get(a.id) ?? 0) - (position.get(b.id) ?? 0);
    };
    return allCategories
      .map((category) => ({
        category,
        items: visibleItems.filter((c) => (c.category || '其他') === category).sort(byOrder),
      }))
      .filter((group) => group.items.length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checklist, person, hasMembers, allCategories]);

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /** 同一個分類裡拖曳；整組重新編號，只送有變的 */
  const handleDragEnd = (list: ChecklistItem[]) => (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = list.findIndex((c) => c.id === active.id);
    const to = list.findIndex((c) => c.id === over.id);
    if (from === -1 || to === -1) return;
    const changed = arrayMove(list, from, to)
      .map((c, i): ChecklistItem | null => (c.sort_order === i ? null : { ...c, sort_order: i }))
      .filter((c): c is ChecklistItem => c !== null);
    void onReorderChecklist(changed);
  };

  // 送出中鎖住 ＋，避免連按新增好幾筆
  const [adding, setAdding] = useState(false);
  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newItemName.trim() || adding) return;
    setAdding(true);
    try {
      await onCreateChecklist({
        category,
        item_name: newItemName.trim(),
        is_packed: false,
        note: newNote.trim(),
        // 自訂分類的項目一律只放自己的清單
        owner: hasMembers && (!forEveryone || isCustom) ? person : '',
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
            {addingCategory && (
              <div className="flex gap-2">
                <input
                  type="text"
                  autoFocus
                  value={categoryDraft}
                  onChange={(e) => setCategoryDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addCategory();
                    }
                    if (e.key === 'Escape') setAddingCategory(false);
                  }}
                  placeholder="新分類名稱（例：保養品）"
                  aria-label="新分類名稱"
                  className="min-w-0 flex-1 rounded-xl border border-brand-300 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={addCategory}
                  className="shrink-0 rounded-xl bg-brand-700 px-3 py-2 text-xs font-bold text-white hover:bg-brand-800"
                >
                  加入
                </button>
                <button
                  type="button"
                  onClick={() => setAddingCategory(false)}
                  className="shrink-0 rounded-xl px-2 py-2 text-xs font-bold text-ink-500 hover:bg-ink-100"
                >
                  取消
                </button>
              </div>
            )}
            <div className="flex gap-2">
              <select
                value={category}
                onChange={(e) => {
                  if (e.target.value === NEW_CATEGORY_OPTION) {
                    setAddingCategory(true);
                    return;
                  }
                  setNewCategory(e.target.value);
                  if (!isBuiltinCategory(e.target.value)) setForEveryone(false);
                }}
                aria-label="分類"
                className="max-w-[7.5rem] rounded-xl border border-ink-200 bg-ink-50 px-2.5 py-2 text-xs font-semibold text-ink-700"
              >
                {allCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
                <option value={NEW_CATEGORY_OPTION}>＋ 新增分類…</option>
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
                    disabled={value && isCustom}
                    onClick={() => setForEveryone(value)}
                    className={`rounded-full border px-2.5 py-1 disabled:opacity-40 ${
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
            {hasMembers && isCustom && (
              <p className="text-[11px] text-ink-500">
                「{category}」是你自己的分類，只會出現在你的清單上。
              </p>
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
                <DndContext
                  sensors={dragSensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd(items)}
                >
                <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                <ul className="divide-y divide-ink-100">
                  {items.map((item) => {
                    const done = isItemDone(item);
                    const shared = hasMembers && !item.owner;
                    const packedNames = shared
                      ? members.filter((m) => parseNames(item.packed_by).includes(m))
                      : [];
                    return (
                      <SortableItem key={item.id} id={item.id} className="flex items-start gap-3 px-4 py-3">
                        {(handle) => (
                        <>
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
                        {items.length > 1 && (
                          <button
                            type="button"
                            ref={handle.setActivatorNodeRef}
                            {...handle.attributes}
                            {...handle.listeners}
                            title="按住拖曳調整順序"
                            aria-label={`拖曳調整「${item.item_name}」的順序`}
                            className="-mr-1 shrink-0 cursor-grab touch-none rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-600 active:cursor-grabbing"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                        )}
                        </>
                        )}
                      </SortableItem>
                    );
                  })}
                </ul>
                </SortableContext>
                </DndContext>
              </section>
            ))}
          </div>
        </div>
    </div>
  );
}
