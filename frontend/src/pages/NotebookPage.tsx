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
  Trash2,
  UserRound,
} from 'lucide-react';
import { PlaceLink } from '../components/PlaceLink';
import { SortableItem, type DragHandleProps } from '../components/SortableItem';
import { ImageThumbStrip } from '../components/ImageAttachments';
import {
  NoteFormModal,
  noteImages,
  noteLinks,
  SHOPPING_PRIORITIES,
  shoppingTagClass,
  type NoteDraft,
  type NoteFormKind,
} from '../components/NoteFormModal';
import { useTripOwner } from '../hooks/useTripOwner';
import type { NoteItem, ShoppingPriority, TripItem } from '../types/travel';
import { parseNames } from '../utils/split';
import { hostOf } from '../utils/links';
import { useRememberedTab } from '../hooks/useRememberedTab';
import { PackingPage, type PackingPageProps } from './PackingPage';
import { currencyName } from '../utils/currency';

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

/** 拖曳時的分組 key：地點＋必買／有看到再買 */
const GROUP_SEP = '\u0001';
const groupKey = (place: string, priority: ShoppingPriority) => `${place}${GROUP_SEP}${priority}`;
const splitGroupKey = (key: string) => {
  const [place, priority] = key.split(GROUP_SEP);
  return { place, priority: priority as ShoppingPriority };
};
/** 地點區塊的放置區 id（拖到地點標題或空白處也能放） */
const PLACE_PREFIX = 'place:';
const isPlaceId = (id: UniqueIdentifier) => String(id).startsWith(PLACE_PREFIX);

/** 手指底下有物品就對物品，沒有就對地點區塊 */
const shoppingCollision: CollisionDetection = (args) => {
  const within = pointerWithin(args);
  if (within.length > 0) {
    const items = within.filter((c) => !isPlaceId(c.id));
    return items.length > 0 ? items : within;
  }
  // 鍵盤拖曳：先找最近的物品，那個方向沒有物品才落到區塊上
  const closest = closestCenter(args);
  const items = closest.filter((c) => !isPlaceId(c.id));
  return items.length > 0 ? items : closest;
};

/** 一個地點的區塊；整塊都能當放置區，拖進來時框線變色 */
function PlaceSection({ place, children }: { place: string; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: `${PLACE_PREFIX}${place}` });
  return (
    <section
      ref={setNodeRef}
      className={`overflow-hidden rounded-2xl border bg-white shadow-xs transition-colors ${
        isOver ? 'border-brand-600 ring-2 ring-brand-200' : ''
      }`}
    >
      {children}
    </section>
  );
}

/** 手動排過的照順序，沒排過的（新加的）照建立時間排在後面 */
function compareShopping(a: NoteItem, b: NoteItem): number {
  const ao = a.sort_order ?? Number.POSITIVE_INFINITY;
  const bo = b.sort_order ?? Number.POSITIVE_INFINITY;
  if (ao !== bo) return ao < bo ? -1 : 1;
  return a.created_at.localeCompare(b.created_at);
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
  // 打包清單的人分開記：備忘錄、購物清單切到「大家共用」或別人時，打包清單停在原本的人
  const [packingOwner, setPackingOwner] = useTripOwner(activeTrip.id, 'packing');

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
  const pickerValue = onPacking
    ? members.includes(packingOwner)
      ? packingOwner
      : (members[0] ?? '')
    : currentOwner;
  const pickerOptions = onPacking
    ? members.length > 0
      ? members.map((name) => ({ value: name, label: name }))
      : [{ value: '', label: '還沒有旅伴' }]
    : ownerOptions.map((name) => ({ value: name, label: ownerLabel(name) }));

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

  // 購物清單依地點分組；地點照最早加進去的東西排（拖曳不會讓地點換位置），未指定地點放最後
  const shoppingGroups = useMemo(() => {
    const map = new Map<string, NoteItem[]>();
    shopping.forEach((s) => {
      const key = s.place.trim() || NO_PLACE;
      map.set(key, [...(map.get(key) ?? []), s]);
    });
    const earliest = (items: NoteItem[]) =>
      items.reduce((min, s) => (s.created_at < min ? s.created_at : min), items[0].created_at);
    return Array.from(map.entries())
      .map(([place, items]) => ({
        place,
        items,
        bought: items.filter((s) => s.is_done).length,
        since: earliest(items),
      }))
      .sort(
        (a, b) =>
          Number(a.place === NO_PLACE) - Number(b.place === NO_PLACE) || a.since.localeCompare(b.since)
      );
  }, [shopping]);

  const placeSuggestions = useMemo(
    () => Array.from(new Set(notes.filter((n) => n.type === 'shopping' && n.place).map((n) => n.place))),
    [notes]
  );

  const dragSensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  // 拖曳中的暫時排列（地點＋必買／有看到再買 → 物品 id）：拖到別的地點時，物品會先移過去
  const [dragGroups, setDragGroups] = useState<Record<string, string[]> | null>(null);
  // 這次拖曳有沒有換過組；換過的話物品已經插在看到的位置，放下時不用再移
  const dragCrossedRef = useRef(false);
  const shoppingById = useMemo(() => new Map(shopping.map((s) => [s.id, s])), [shopping]);

  const findGroup = (
    groups: Record<string, string[]>,
    id: UniqueIdentifier,
    activeId: UniqueIdentifier
  ): string | undefined => {
    if (isPlaceId(id)) {
      // 拖到地點區塊上：放進那個地點，保留原本的必買／有看到再買
      const place = String(id).slice(PLACE_PREFIX.length);
      const current = Object.keys(groups).find((key) => groups[key].includes(String(activeId)));
      const priority = current ? splitGroupKey(current).priority : '必買';
      const key = groupKey(place, priority);
      return key in groups ? key : undefined;
    }
    return Object.keys(groups).find((key) => groups[key].includes(String(id)));
  };

  const handleShoppingDragStart = (_event: DragStartEvent) => {
    const groups: Record<string, string[]> = {};
    shoppingGroups.forEach(({ place, items }) => {
      SHOPPING_PRIORITIES.forEach((priority) => {
        groups[groupKey(place, priority)] = items
          .filter((s) => priorityOf(s) === priority)
          .map((s) => s.id);
      });
    });
    dragCrossedRef.current = false;
    setDragGroups(groups);
  };

  /** 拖到別的地點（或必買／有看到再買）上：先把它搬過去，畫面上即時看到放進去的位置 */
  const handleShoppingDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    setDragGroups((groups) => {
      if (!groups) return groups;
      const from = findGroup(groups, active.id, active.id);
      const to = findGroup(groups, over.id, active.id);
      if (!from || !to || from === to) return groups;
      dragCrossedRef.current = true;
      const source = groups[from].filter((id) => id !== String(active.id));
      const target = [...groups[to]];
      const overIndex = isPlaceId(over.id) ? target.length : target.indexOf(String(over.id));
      target.splice(overIndex < 0 ? target.length : overIndex, 0, String(active.id));
      return { ...groups, [from]: source, [to]: target };
    });
  };

  /** 放下：同一組就調順序；換了地點或必買／有看到再買就一起改。整組重新編號，只送有變的 */
  const handleShoppingDragEnd = ({ active, over }: DragEndEvent) => {
    const groups = dragGroups;
    setDragGroups(null);
    if (!groups || !over) return;
    const key = findGroup(groups, active.id, active.id);
    if (!key) return;
    let ids = groups[key];
    if (!dragCrossedRef.current && !isPlaceId(over.id) && findGroup(groups, over.id, active.id) === key) {
      const from = ids.indexOf(String(active.id));
      const to = ids.indexOf(String(over.id));
      if (from !== -1 && to !== -1 && from !== to) ids = arrayMove(ids, from, to);
    }
    const { place: groupPlace, priority } = splitGroupKey(key);
    const place = groupPlace === NO_PLACE ? '' : groupPlace;
    const changed = ids
      .map((id, index): NoteItem | null => {
        const item = shoppingById.get(id);
        if (!item) return null;
        const samePlace = item.place.trim() === place;
        const samePriority = priorityOf(item) === priority;
        if (item.sort_order === index && samePlace && samePriority) return null;
        return {
          ...item,
          sort_order: index,
          ...(samePlace ? {} : { place }),
          ...(samePriority ? {} : { category: priority }),
        };
      })
      .filter((s): s is NoteItem => s !== null);
    void onReorder(changed);
  };

  // 畫面上的分組：拖曳中照暫時排列
  const displayShoppingGroups = dragGroups
    ? shoppingGroups.map(({ place }) => {
        const items = SHOPPING_PRIORITIES.flatMap((priority) =>
          (dragGroups[groupKey(place, priority)] ?? [])
            .map((id) => shoppingById.get(id))
            .filter((s): s is NoteItem => Boolean(s))
            .map((s) => ({ ...s, category: priority }))
        );
        return { place, items, bought: items.filter((s) => s.is_done).length };
      })
    : shoppingGroups;
  const canDragShopping = shopping.length > 1;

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
              {s.tag && (
                <span
                  className={`ml-1.5 inline-block rounded-full px-2 py-0.5 align-middle text-[10px] font-bold no-underline ${shoppingTagClass(s.tag)}`}
                >
                  {s.tag}
                </span>
              )}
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
                {/* 用台幣記的，反過來標當地幣大約多少 */}
                {s.currency === 'TWD' && currency !== 'TWD' && rate > 0 && (
                  <span className="ml-1 font-mono text-ink-500">
                    ≈ {Math.round(s.price / rate).toLocaleString()} {currencyName(currency)}
                  </span>
                )}
              </p>
            )}
            {s.note && <p className="text-[11px] text-ink-500">{s.note}</p>}
            {noteLinks(s.url).length > 0 && (
              <ul className="mt-0.5 space-y-0.5">
                {noteLinks(s.url).map((url) => (
                  <li key={url}>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex max-w-full items-center gap-1 text-[11px] font-semibold text-brand-700 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3 shrink-0" />
                      <span className="truncate">{hostOf(url)}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            onClick={() => setFormState({ kind: 'shopping', editing: s })}
            className="shrink-0 rounded-lg p-1 text-ink-300 hover:bg-ink-100 hover:text-ink-700"
            aria-label={`編輯 ${s.title}`}
          >
            <Pencil className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm(`確定刪除「${s.title}」？`)) void onDelete(s.id);
            }}
            className="shrink-0 rounded-lg p-1 text-ink-300 hover:bg-rose-50 hover:text-rose-600"
            aria-label={`刪除 ${s.title}`}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
          {canDrag && (
            <button
              type="button"
              ref={handle.setActivatorNodeRef}
              {...handle.attributes}
              {...handle.listeners}
              title="按住拖曳調整順序，也可以拖到別的地點"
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
      {/* 「我是」：備忘錄和購物清單一起切；打包清單另外記 */}
      <div className="space-y-2 rounded-2xl border bg-white px-4 py-2.5 shadow-xs">
        <label className="flex items-center gap-2">
          <UserRound className="h-4 w-4 shrink-0 text-ink-700" />
          <span className="shrink-0 text-xs font-bold text-ink-700">我是</span>
          <select
            value={pickerValue}
            onChange={(e) => (onPacking ? setPackingOwner : setOwner)(e.target.value)}
            className="min-w-0 flex-1 rounded-xl border border-ink-200 bg-ink-50 px-3 py-1.5 text-sm font-bold text-ink-900 focus:border-brand-600 focus:outline-none"
          >
            {pickerOptions.map(({ value, label }) => (
              <option key={value || '__shared'} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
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

          <DndContext
            sensors={dragSensors}
            collisionDetection={shoppingCollision}
            onDragStart={handleShoppingDragStart}
            onDragOver={handleShoppingDragOver}
            onDragEnd={handleShoppingDragEnd}
            onDragCancel={() => setDragGroups(null)}
          >
          {displayShoppingGroups.map(({ place, items, bought }) => (
            <PlaceSection key={place} place={place}>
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
                    <SortableContext items={list.map((s) => s.id)} strategy={verticalListSortingStrategy}>
                      <ul className="divide-y divide-dashed divide-ink-200">
                        {list.map((s) => (
                          <SortableItem key={s.id} id={s.id}>
                            {(handle) => renderShoppingItem(s, handle, canDragShopping)}
                          </SortableItem>
                        ))}
                      </ul>
                    </SortableContext>
                  </div>
                );
              })}
            </PlaceSection>
          ))}
          </DndContext>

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
