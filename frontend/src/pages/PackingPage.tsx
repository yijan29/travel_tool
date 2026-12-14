import { useMemo, useRef, useState, type ReactNode } from 'react';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CheckSquare, GripVertical, Pencil, Plus, Square, Trash2 } from 'lucide-react';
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
  /** 修改一項的名稱、備註 */
  onUpdateChecklist: (item: ChecklistItem) => Promise<void>;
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

/** 分類區塊的放置區 id（拖到空分類或分類標題上也能放） */
const SECTION_PREFIX = 'cat:';
const sectionId = (category: string) => `${SECTION_PREFIX}${category}`;
const isSectionId = (id: UniqueIdentifier) => String(id).startsWith(SECTION_PREFIX);

/** 手指底下有物品就對物品，沒有就對分類區塊 */
const packingCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length > 0) {
    const items = within.filter((c) => !isSectionId(c.id));
    return items.length > 0 ? items : within;
  }
  // 鍵盤拖曳：先找最近的物品，那個方向沒有物品才落到區塊上
  const closest = closestCenter(args);
  const items = closest.filter((c) => !isSectionId(c.id));
  return items.length > 0 ? items : closest;
};

/** 一個分類的區塊；整塊都能當放置區，拖進來時框線變色 */
function CategorySection({ category, children }: { category: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: sectionId(category) });
  return (
    <section
      ref={setNodeRef}
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs transition-colors ${
        isOver ? 'border-brand-600 ring-2 ring-brand-200' : 'border-ink-200'
      }`}
    >
      {children}
    </section>
  );
}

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
  onUpdateChecklist,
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
  const [me] = useTripOwner(activeTrip.id, 'packing');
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

  // 拖曳中的暫時排列（分類 → 物品 id）：跨分類拖時，物品會先移到手指所在的分類
  const [dragGroups, setDragGroups] = useState<Record<string, string[]> | null>(null);
  // 這次拖曳有沒有換過分類；換過的話物品已經插在看到的位置，放下時不用再移
  const dragCrossedRef = useRef(false);
  const itemById = useMemo(() => new Map(checklist.map((c) => [c.id, c])), [checklist]);

  const findGroup = (groups: Record<string, string[]>, id: UniqueIdentifier): string | undefined => {
    if (isSectionId(id)) {
      const category = String(id).slice(SECTION_PREFIX.length);
      return category in groups ? category : undefined;
    }
    return Object.keys(groups).find((category) => groups[category].includes(String(id)));
  };

  const handleDragStart = ({ active }: DragStartEvent) => {
    const dragged = itemById.get(String(active.id));
    // 大家都要帶的東西不能放進自己的分類（自己的分類只放自己的東西），拖的時候不列出來
    const sharedDrag = Boolean(dragged && hasMembers && !dragged.owner);
    const groups: Record<string, string[]> = {};
    allCategories.forEach((category) => {
      if (sharedDrag && !isBuiltinCategory(category)) return;
      groups[category] =
        groupedChecklist.find((g) => g.category === category)?.items.map((c) => c.id) ?? [];
    });
    dragCrossedRef.current = false;
    setDragGroups(groups);
  };

  /** 拖到別的分類上：先把它搬過去，畫面上即時看到放進去的位置 */
  const handleDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDragGroups((groups) => {
      if (!groups) return groups;
      const from = findGroup(groups, active.id);
      const to = findGroup(groups, over.id);
      if (!from || !to || from === to) return groups;
      dragCrossedRef.current = true;
      const source = groups[from].filter((id) => id !== String(active.id));
      const target = [...groups[to]];
      const overIndex = isSectionId(over.id) ? target.length : target.indexOf(String(over.id));
      target.splice(overIndex < 0 ? target.length : overIndex, 0, String(active.id));
      return { ...groups, [from]: source, [to]: target };
    });
  };

  const cancelDrag = () => setDragGroups(null);

  /** 放下：同分類就調順序；換了分類就改分類。整個分類重新編號，只送有變的 */
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    const groups = dragGroups;
    setDragGroups(null);
    if (!groups || !over) return;
    const category = findGroup(groups, active.id);
    if (!category) return;
    let ids = groups[category];
    if (!dragCrossedRef.current && !isSectionId(over.id) && findGroup(groups, over.id) === category) {
      const from = ids.indexOf(String(active.id));
      const to = ids.indexOf(String(over.id));
      if (from !== -1 && to !== -1 && from !== to) ids = arrayMove(ids, from, to);
    }
    const changed = ids
      .map((id, index): ChecklistItem | null => {
        const item = itemById.get(id);
        if (!item) return null;
        const sameCategory = (item.category || '其他') === category;
        if (item.sort_order === index && sameCategory) return null;
        return { ...item, category, sort_order: index };
      })
      .filter((c): c is ChecklistItem => c !== null);
    void onReorderChecklist(changed);
  };

  // 畫面上的分類：拖曳中照暫時排列（連空分類也列出來當放置區）
  const displayGroups = dragGroups
    ? Object.entries(dragGroups).map(([category, ids]) => ({
        category,
        items: ids.map((id) => itemById.get(id)).filter((c): c is ChecklistItem => Boolean(c)),
      }))
    : groupedChecklist;
  const canDrag = visibleItems.length > 1;

  // 分類標題的 ＋：直接在那個分類裡加；加完留著輸入框，可以連續加好幾樣
  const [inlineAdd, setInlineAdd] = useState<{ category: string; name: string; note: string } | null>(null);
  const [inlineSaving, setInlineSaving] = useState(false);
  const inlineNameRef = useRef<HTMLInputElement>(null);
  // 內建分類照上方「只加到我的／大家都要帶」的選擇；自訂分類一律只放自己的
  const ownerFor = (cat: string) =>
    hasMembers && (!forEveryone || !isBuiltinCategory(cat)) ? person : '';
  const handleInlineAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineAdd || !inlineAdd.name.trim() || inlineSaving) return;
    setInlineSaving(true);
    try {
      await onCreateChecklist({
        category: inlineAdd.category,
        item_name: inlineAdd.name.trim(),
        is_packed: false,
        note: inlineAdd.note.trim(),
        owner: ownerFor(inlineAdd.category),
      });
    } finally {
      setInlineSaving(false);
    }
    setInlineAdd((cur) => (cur ? { ...cur, name: '', note: '' } : cur));
    inlineNameRef.current?.focus();
  };

  // 修改一項：就地換成名稱、備註的輸入框
  const [editing, setEditing] = useState<{ id: string; name: string; note: string } | null>(null);
  const saveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const item = itemById.get(editing.id);
    const name = editing.name.trim();
    setEditing(null);
    if (!item || !name) return;
    const note = editing.note.trim();
    if (name === item.item_name && note === (item.note ?? '')) return;
    void onUpdateChecklist({ ...item, item_name: name, note });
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

          {/* Grouped items：同一個拖曳範圍，物品可以拖到別的分類 */}
          <DndContext
            sensors={dragSensors}
            collisionDetection={packingCollision}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDragEnd={handleDragEnd}
            onDragCancel={cancelDrag}
          >
          <div className="space-y-3">
            {displayGroups.map(({ category, items }) => (
              <CategorySection key={category} category={category}>
                <div className="flex items-center justify-between gap-2 border-b border-ink-100 bg-ink-50 py-1.5 pl-4 pr-2.5 text-xs font-bold text-ink-600">
                  <span>
                    {category}（{items.filter(isItemDone).length}/{items.length}）
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setInlineAdd((cur) => (cur?.category === category ? null : { category, name: '', note: '' }))
                    }
                    className="rounded-lg p-1 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
                    aria-label={`在「${category}」新增物品`}
                    aria-expanded={inlineAdd?.category === category}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
                {inlineAdd?.category === category && (
                  <form
                    onSubmit={handleInlineAdd}
                    className="space-y-1 border-b border-ink-100 px-4 py-2.5"
                  >
                    <div className="flex gap-2">
                      <input
                        type="text"
                        autoFocus
                        ref={inlineNameRef}
                        value={inlineAdd.name}
                        onChange={(e) => setInlineAdd({ ...inlineAdd, name: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') setInlineAdd(null);
                        }}
                        placeholder={`加到「${category}」`}
                        aria-label={`要加到「${category}」的物品`}
                        className="min-w-0 flex-1 rounded-xl border border-ink-200 px-3 py-2 text-xs focus:border-brand-600 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={inlineSaving || !inlineAdd.name.trim()}
                        className="shrink-0 rounded-xl bg-brand-700 px-3 py-2 text-xs font-bold text-white hover:bg-brand-800 disabled:opacity-50"
                      >
                        {inlineSaving ? '儲存中…' : '加入'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInlineAdd(null)}
                        className="shrink-0 rounded-xl px-2 py-2 text-xs font-bold text-ink-500 hover:bg-ink-100"
                      >
                        完成
                      </button>
                    </div>
                    <input
                      type="text"
                      value={inlineAdd.note}
                      onChange={(e) => setInlineAdd({ ...inlineAdd, note: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') setInlineAdd(null);
                      }}
                      placeholder="備註（選填）"
                      aria-label={`「${category}」新物品的備註`}
                      className="w-full rounded-xl border border-ink-100 bg-ink-50 px-3 py-1.5 text-xs focus:border-brand-600 focus:bg-white focus:outline-none"
                    />
                    {hasMembers && (
                      <p className="text-[10px] text-ink-400">
                        {ownerFor(category) ? `只加到 ${person} 的清單` : '大家都要帶'}
                      </p>
                    )}
                  </form>
                )}
                <SortableContext items={items.map((c) => c.id)} strategy={verticalListSortingStrategy}>
                <ul className="divide-y divide-ink-100">
                  {items.length === 0 && (
                    <li className="px-4 py-3 text-center text-[11px] text-ink-400">拖到這裡放進「{category}」</li>
                  )}
                  {items.map((item) => {
                    const done = isItemDone(item);
                    const shared = hasMembers && !item.owner;
                    const packedNames = shared
                      ? members.filter((m) => parseNames(item.packed_by).includes(m))
                      : [];
                    if (editing?.id === item.id) {
                      return (
                        <SortableItem key={item.id} id={item.id} className="px-4 py-3">
                          {() => (
                            <form onSubmit={saveEdit} className="space-y-1.5">
                              <input
                                type="text"
                                autoFocus
                                value={editing.name}
                                onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setEditing(null);
                                }}
                                aria-label="物品名稱"
                                className="w-full rounded-xl border border-brand-300 px-3 py-2 text-sm focus:border-brand-600 focus:outline-none"
                              />
                              <input
                                type="text"
                                value={editing.note}
                                onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Escape') setEditing(null);
                                }}
                                placeholder="備註（選填）"
                                aria-label="備註"
                                className="w-full rounded-xl border border-ink-100 bg-ink-50 px-3 py-1.5 text-xs focus:border-brand-600 focus:bg-white focus:outline-none"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditing(null)}
                                  className="rounded-xl px-3 py-1.5 text-xs font-bold text-ink-500 hover:bg-ink-100"
                                >
                                  取消
                                </button>
                                <button
                                  type="submit"
                                  disabled={!editing.name.trim()}
                                  className="rounded-xl bg-brand-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-brand-800 disabled:opacity-50"
                                >
                                  儲存
                                </button>
                              </div>
                            </form>
                          )}
                        </SortableItem>
                      );
                    }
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
                          onClick={() =>
                            setEditing({ id: item.id, name: item.item_name, note: item.note ?? '' })
                          }
                          className="rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                          aria-label={`修改 ${item.item_name}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteChecklist(item.id)}
                          className="rounded-lg p-1 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
                          aria-label="刪除項目"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                        {canDrag && (
                          <button
                            type="button"
                            ref={handle.setActivatorNodeRef}
                            {...handle.attributes}
                            {...handle.listeners}
                            title="按住拖曳調整順序，也可以拖到別的分類"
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
              </CategorySection>
            ))}
          </div>
          </DndContext>
        </div>
    </div>
  );
}
