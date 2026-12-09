import { useMemo, useState, type ReactNode } from 'react';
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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  BookOpen,
  CheckSquare,
  Check,
  ExternalLink,
  GripVertical,
  MapPin,
  Pencil,
  Plus,
  ShoppingBag,
  Square,
  UserRound,
} from 'lucide-react';
import { PlaceLink } from '../components/PlaceLink';
import { ImageThumbStrip } from '../components/ImageAttachments';
import {
  NoteFormModal,
  noteImages,
  noteLinks,
  SHOPPING_PRIORITIES,
  type NoteDraft,
  type NoteFormKind,
} from '../components/NoteFormModal';
import { useTripOwner } from '../hooks/useTripOwner';
import type { NoteItem, ShoppingPriority, TripItem } from '../types/travel';
import { joinNames, parseNames } from '../utils/split';
import { hostOf } from '../utils/links';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { PackingPage, type PackingPageProps } from './PackingPage';

const ADD_MEMBER = '__add_member__';

interface NotebookPageProps {
  activeTrip: TripItem;
  notes: NoteItem[];
  onCreate: (draft: NoteDraft) => Promise<void>;
  onUpdate: (item: NoteItem) => Promise<void>;
  onReorder: (changed: NoteItem[]) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onUploadImage: (file: File) => Promise<string>;
  /** 打包清單用的資料與動作 */
  packing: Omit<PackingPageProps, 'activeTrip'>;
}

type SubTab = 'entry' | 'shopping' | 'packing';

const SUB_TABS: { key: SubTab; label: string; icon: typeof BookOpen }[] = [
  { key: 'entry', label: '備忘錄', icon: BookOpen },
  { key: 'shopping', label: '購物清單', icon: ShoppingBag },
  { key: 'packing', label: '打包清單', icon: CheckSquare },
];

/** 舊的圖片、文章也一起當備忘錄顯示 */
const isEntry = (n: NoteItem) => n.type === 'entry' || n.type === 'image' || n.type === 'link';

const NO_PLACE = '未指定地點';

/** 沒填或舊資料的購物項目都算「必買」 */
function priorityOf(item: NoteItem): ShoppingPriority {
  return item.category === '有看到再買' ? '有看到再買' : '必買';
}

/** 手動排過的照順序，沒排過的（新加的）照建立時間排在後面 */
function compareShopping(a: NoteItem, b: NoteItem): number {
  const ao = a.sort_order ?? Number.POSITIVE_INFINITY;
  const bo = b.sort_order ?? Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao < bo ? -1 : 1;
  return a.created_at.localeCompare(b.created_at);
}

type DragHandleProps = Pick<
  ReturnType<typeof useSortable>,
  'attributes' | 'listeners' | 'setActivatorNodeRef'
>;

/** 可拖曳的一項；只有把手能拖，其他地方照常點擊與捲動 */
function SortableItem({
  id,
  children,
}: {
  id: string;
  children: (handle: DragHandleProps) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        position: 'relative',
        zIndex: isDragging ? 20 : undefined,
        background: isDragging ? 'white' : undefined,
        boxShadow: isDragging ? '0 6px 16px rgb(0 0 0 / 0.12)' : undefined,
      }}
    >
      {children({ attributes, listeners, setActivatorNodeRef })}
    </li>
  );
}

export function NotebookPage({
  activeTrip,
  notes,
  onCreate,
  onUpdate,
  onReorder,
  onDelete,
  onUploadImage,
  packing,
}: NotebookPageProps) {
  // 記住上次開的小分頁，下次回到備忘錄停在同一個
  const [subTab, setSubTab] = useRememberedTab<SubTab>(
    'notebook',
    ['entry', 'shopping', 'packing'],
    'entry'
  );
  const [owner, setOwner] = useTripOwner(activeTrip.id);

  // 下拉選單：大家共用＋旅伴名單；已被移出名單但還有備忘錄的人也列出來，才看得到舊資料
  const members = useMemo(() => parseNames(activeTrip.members), [activeTrip.members]);
  const ownerOptions = useMemo(() => {
    const extra = notes.map((n) => n.owner).filter((o) => o && !members.includes(o));
    return ['', ...members, ...Array.from(new Set(extra))];
  }, [members, notes]);
  const hasOwners = ownerOptions.length > 1;
  const currentOwner = ownerOptions.includes(owner) ? owner : '';
  const ownerLabel = (name: string) => name || '大家共用';
  const visibleNotes = hasOwners
    ? notes.filter((n) => (n.owner || '') === currentOwner)
    : notes;

  // 打包清單沒有「大家共用」這個人：只列旅伴
  const onPacking = subTab === 'packing';
  const pickerValue = onPacking ? (members.includes(owner) ? owner : (members[0] ?? '')) : currentOwner;
  const pickerOptions = onPacking
    ? members.length > 0
      ? members.map((name) => ({ value: name, label: name }))
      : [{ value: '', label: '還沒有旅伴' }]
    : ownerOptions.map((name) => ({ value: name, label: ownerLabel(name) }));

  // 選單最後一項「＋ 新增旅伴」：選了就在下面打名字，加進旅程的旅伴名單（和記帳共用）
  const [addingMember, setAddingMember] = useState(false);
  const [newMember, setNewMember] = useState('');
  const handlePick = (value: string) => {
    if (value === ADD_MEMBER) {
      setAddingMember(true);
      return;
    }
    setOwner(value);
  };
  const handleAddMember = (e: React.FormEvent) => {
    e.preventDefault();
    const names = parseNames(newMember).filter((n) => !members.includes(n));
    if (names.length > 0) {
      void packing.onUpdateTrip({ ...activeTrip, members: joinNames([...members, ...names]) });
      setOwner(names[0]);
    }
    setNewMember('');
    setAddingMember(false);
  };

  const [formState, setFormState] = useState<{
    kind: NoteFormKind;
    editing: NoteItem | null;
    defaultPlace?: string;
  } | null>(null);

  const currency = activeTrip.default_currency || 'TWD';
  const rate = activeTrip.default_exchange_rate || 0;

  // 備忘錄：新的在上面
  const entries = useMemo(
    () =>
      visibleNotes.filter(isEntry).sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [visibleNotes]
  );

  const shopping = useMemo(
    () =>
      visibleNotes
        .filter((n) => n.type === 'shopping')
        .sort(compareShopping),
    [visibleNotes]
  );

  // 購物清單依地點分組；地點照第一次出現的順序，未指定地點放最後
  const shoppingGroups = useMemo(() => {
    const map = new Map<string, NoteItem[]>();
    shopping.forEach((s) => {
      const key = s.place.trim() || NO_PLACE;
      map.set(key, [...(map.get(key) ?? []), s]);
    });
    return Array.from(map.entries())
      .map(([place, items]) => ({
        place,
        items,
        bought: items.filter((s) => s.is_done).length,
      }))
      .sort((a, b) => Number(a.place === NO_PLACE) - Number(b.place === NO_PLACE));
  }, [shopping]);

  const placeSuggestions = useMemo(
    () => Array.from(new Set(notes.filter((n) => n.type === 'shopping' && n.place).map((n) => n.place))),
    [notes]
  );

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  /** 同一個地點、同一個分類裡拖曳；整組重新編號，只送有變的 */
  const handleShoppingDragEnd = (list: NoteItem[]) => (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const from = list.findIndex((s) => s.id === active.id);
    const to = list.findIndex((s) => s.id === over.id);
    if (from === -1 || to === -1) return;
    const changed = arrayMove(list, from, to)
      .map((s, i): NoteItem | null => (s.sort_order === i ? null : { ...s, sort_order: i }))
      .filter((s): s is NoteItem => s !== null);
    void onReorder(changed);
  };

  const toTwd = (item: NoteItem): number | null => {
    if (!item.price) return null;
    if (item.currency === 'TWD') return item.price;
    if (item.currency === currency && rate > 0) return item.price * rate;
    return null;
  };

  const handleSave = async (draft: NoteDraft) => {
    if (formState?.editing) {
      await onUpdate({ ...formState.editing, ...draft });
    } else {
      await onCreate({ ...draft, owner: hasOwners ? currentOwner : '' });
    }
  };

  const emptyHint = (text: string) => (
    <p className="rounded-2xl bg-white/60 px-4 py-6 text-center text-xs text-ink-500">{text}</p>
  );

  const renderShoppingItem = (s: NoteItem, handle: DragHandleProps, canDrag: boolean) => {
    const twd = toTwd(s);
    const images = noteImages(s);
    return (
      <div className={`space-y-2 px-3.5 py-3 ${s.is_done ? 'opacity-60' : ''}`}>
        <div className="flex items-start gap-3">
          <button
            type="button"
            onClick={() => void onUpdate({ ...s, is_done: !s.is_done })}
            aria-pressed={s.is_done}
            aria-label={`${s.title}${s.is_done ? '已買' : '還沒買'}`}
            className={`mt-0.5 shrink-0 rounded-full border-2 p-1 ${
              s.is_done
                ? 'border-brand-700 bg-brand-700 text-white'
                : 'border-ink-900 text-ink-900 hover:bg-ink-100'
            }`}
          >
            {s.is_done ? (
              <Check className="h-3.5 w-3.5" strokeWidth={3} />
            ) : (
              <Square className="h-3.5 w-3.5 opacity-0" />
            )}
          </button>
          <div className="min-w-0 flex-1">
            <p
              className={`text-sm font-bold text-ink-950 ${
                s.is_done ? 'line-through decoration-retro-red decoration-2' : ''
              }`}
            >
              {s.title}
            </p>
            {s.price > 0 && (
              <p className="text-xs">
                <span className="font-mono font-bold text-ink-900">
                  {s.currency} {s.price.toLocaleString()}
                </span>
                {twd !== null && s.currency !== 'TWD' && (
                  <span className="ml-1 font-mono text-ink-500">
                    ≈ NT$ {Math.round(twd).toLocaleString()}
                  </span>
                )}
              </p>
            )}
            {s.note && <p className="text-[11px] text-ink-500">{s.note}</p>}
          </div>
          <button
            type="button"
            onClick={() => setFormState({ kind: 'shopping', editing: s })}
            className="shrink-0 rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
            aria-label={`編輯 ${s.title}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          {canDrag && (
            <button
              type="button"
              ref={handle.setActivatorNodeRef}
              {...handle.attributes}
              {...handle.listeners}
              title="按住拖曳調整順序"
              aria-label={`拖曳調整「${s.title}」的順序`}
              className="-mr-1 shrink-0 cursor-grab touch-none rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-600 active:cursor-grabbing"
            >
              <GripVertical className="h-4 w-4" />
            </button>
          )}
        </div>
        {images.length > 0 && (
          <div className="pl-9">
            <ImageThumbStrip images={images} label={`「${s.title}」`} />
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* 「我是」：備忘錄、購物清單、打包清單共用同一個選人 */}
      <div className="space-y-2 rounded-2xl border bg-white px-4 py-2.5 shadow-xs">
        <label className="flex items-center gap-2">
          <UserRound className="h-4 w-4 shrink-0 text-ink-700" />
          <span className="shrink-0 text-xs font-bold text-ink-700">我是</span>
          <select
            value={addingMember ? ADD_MEMBER : pickerValue}
            onChange={(e) => handlePick(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
          >
            {pickerOptions.map(({ value, label }) => (
              <option key={value || '__shared'} value={value}>
                {label}
              </option>
            ))}
            <option value={ADD_MEMBER}>＋ 新增旅伴</option>
          </select>
        </label>
        {addingMember && (
          <form onSubmit={handleAddMember} className="flex gap-2">
            <input
              autoFocus
              value={newMember}
              onChange={(e) => setNewMember(e.target.value)}
              placeholder="旅伴名字，多人用逗號隔開"
              className="min-w-0 flex-1 rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm focus:border-brand-600 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newMember.trim()}
              className="shrink-0 rounded-xl bg-brand-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
            >
              加入
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingMember(false);
                setNewMember('');
              }}
              className="shrink-0 rounded-xl px-2 py-1.5 text-xs font-bold text-ink-500 hover:bg-ink-100"
            >
              取消
            </button>
          </form>
        )}
      </div>

      <div
        role="tablist"
        aria-label="備忘錄分類"
        className="grid grid-cols-3 rounded-2xl bg-ink-200/75 p-1 text-xs font-bold"
      >
        {SUB_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={subTab === key}
            onClick={() => setSubTab(key)}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 transition ${
              subTab === key ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-600'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {/* 備忘錄 */}
      {subTab === 'entry' && (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => setFormState({ kind: 'entry', editing: null })}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-300 py-3 text-xs font-bold text-ink-700 hover:bg-ink-100"
          >
            <Plus className="h-4 w-4" />
            新增備忘錄
          </button>
          {entries.length === 0 &&
            emptyHint('網路上看到的攻略圖、文章連結、想去的地方，放幾張圖、貼連結、寫幾句備註存在這裡。')}
          {entries.map((n) => {
            const images = noteImages(n);
            const links = noteLinks(n.url);
            return (
              <article key={n.id} className="space-y-2 rounded-2xl border bg-white p-4 shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="min-w-0 text-sm font-bold leading-snug text-ink-950">
                    {n.title || (links[0] ? hostOf(links[0]) : '備忘錄')}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setFormState({ kind: 'entry', editing: n })}
                    className="-mr-1 -mt-1 shrink-0 rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
                    aria-label={`編輯 ${n.title || '備忘錄'}`}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ImageThumbStrip images={images} label={n.title || '備忘錄'} />
                {n.note && (
                  <p className="whitespace-pre-line text-xs leading-relaxed text-ink-700">{n.note}</p>
                )}
                {links.length > 0 && (
                  <ul className="space-y-1">
                    {links.map((url) => (
                      <li key={url}>
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                          <span className="truncate">{hostOf(url)}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
                {n.place && (
                  <PlaceLink
                    place={{ name: n.place }}
                    className="inline-flex max-w-full items-center gap-1 rounded-full bg-ink-100 px-2.5 py-1 text-[11px] font-bold text-ink-700 hover:bg-ink-200"
                  >
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span className="truncate">{n.place}</span>
                  </PlaceLink>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* 打包清單 */}
      {subTab === 'packing' && <PackingPage activeTrip={activeTrip} {...packing} />}

      {/* 購物清單 */}
      {subTab === 'shopping' && (
        <div className="space-y-3">
          {shopping.length === 0 &&
            emptyHint('把想買的東西依地點分好，標上必買或有看到再買，逛街時打開對照。')}

          {shoppingGroups.map(({ place, items, bought }) => (
            <section key={place} className="overflow-hidden rounded-2xl border bg-white shadow-xs">
              <header className="flex items-center justify-between gap-2 border-b bg-ink-50 px-3.5 py-2">
                {place === NO_PLACE ? (
                  <span className="text-xs font-bold text-ink-500">{place}</span>
                ) : (
                  <PlaceLink
                    place={{ name: place }}
                    className="inline-flex min-w-0 items-center gap-1 text-sm font-black text-ink-900 hover:text-brand-700"
                  >
                    <MapPin className="h-4 w-4 shrink-0 text-retro-red" />
                    <span className="truncate">{place}</span>
                  </PlaceLink>
                )}
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`font-mono text-xs font-bold ${
                      bought === items.length ? 'text-emerald-700' : 'text-ink-500'
                    }`}
                    aria-label={`已買 ${bought} 項，共 ${items.length} 項`}
                  >
                    {bought}/{items.length}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setFormState({
                        kind: 'shopping',
                        editing: null,
                        defaultPlace: place === NO_PLACE ? '' : place,
                      })
                    }
                    className="rounded-lg p-1 text-ink-500 hover:bg-ink-200 hover:text-ink-900"
                    aria-label={`在${place}新增要買的東西`}
                  >
                    <Plus className="h-4 w-4" />
                  </button>
                </div>
              </header>
              {SHOPPING_PRIORITIES.map((priority) => {
                const list = items.filter((s) => priorityOf(s) === priority);
                if (list.length === 0) return null;
                return (
                  <div key={priority}>
                    <p
                      className={`px-3.5 pt-2.5 text-[11px] font-black tracking-wider ${
                        priority === '必買' ? 'text-retro-red' : 'text-ink-500'
                      }`}
                    >
                      {priority}
                    </p>
                    <DndContext
                      sensors={dragSensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleShoppingDragEnd(list)}
                    >
                      <SortableContext items={list.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                        <ul className="divide-y divide-dashed divide-ink-200">
                          {list.map((s) => (
                            <SortableItem key={s.id} id={s.id}>
                              {(handle) => renderShoppingItem(s, handle, list.length > 1)}
                            </SortableItem>
                          ))}
                        </ul>
                      </SortableContext>
                    </DndContext>
                  </div>
                );
              })}
            </section>
          ))}

          <button
            type="button"
            onClick={() => setFormState({ kind: 'shopping', editing: null })}
            className="flex w-full items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed border-ink-300 py-3 text-xs font-bold text-ink-700 hover:bg-ink-100"
          >
            <Plus className="h-4 w-4" />
            新增購物清單
          </button>
        </div>
      )}

      {formState && (
        <NoteFormModal
          kind={formState.kind}
          editing={formState.editing}
          defaultCurrency={currency}
          exchangeRate={rate}
          placeSuggestions={placeSuggestions}
          defaultPlace={formState.defaultPlace}
          onClose={() => setFormState(null)}
          onSave={handleSave}
          onDelete={formState.editing ? () => void onDelete(formState.editing!.id) : undefined}
          onUploadImage={onUploadImage}
        />
      )}
    </div>
  );
}
