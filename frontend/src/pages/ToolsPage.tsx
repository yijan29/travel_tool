import { useState } from 'react';
import { CheckSquare, Languages, Wallet } from 'lucide-react';
import { PhraseCards } from '../components/PhraseCards';
import type { NoteDraft } from '../components/NoteFormModal';
import type {
  AccommodationItem,
  ChecklistItem,
  ExpenseItem,
  NoteItem,
  TripItem,
} from '../types/travel';
import { BudgetPage } from './BudgetPage';
import { PackingPage } from './PackingPage';

type ToolTab = 'phrase' | 'budget' | 'packing';

const TOOL_TABS: { key: ToolTab; label: string; icon: typeof Languages }[] = [
  { key: 'phrase', label: '會話卡', icon: Languages },
  { key: 'budget', label: '記帳', icon: Wallet },
  { key: 'packing', label: '打包清單', icon: CheckSquare },
];

interface ToolsPageProps {
  activeTrip: TripItem;
  selectedDay: number;
  accommodations: AccommodationItem[];
  phrases: NoteItem[];
  expenses: ExpenseItem[];
  checklist: ChecklistItem[];
  onCreateNote: (draft: NoteDraft) => Promise<void>;
  onUpdateNote: (item: NoteItem) => Promise<void>;
  onDeleteNote: (id: string) => Promise<void>;
  onUploadNoteImage: (file: File) => Promise<string>;
  onCreateExpense: (item: Omit<ExpenseItem, 'id' | 'trip_id'>) => Promise<void>;
  onUpdateExpense: (item: ExpenseItem) => Promise<void>;
  onDeleteExpense: (id: string) => Promise<void>;
  onCreateChecklist: (item: Omit<ChecklistItem, 'id' | 'trip_id'>) => Promise<void>;
  onToggleChecklist: (item: ChecklistItem) => Promise<void>;
  onToggleChecklistMember: (item: ChecklistItem, name: string) => Promise<void>;
  onDeleteChecklist: (id: string) => Promise<void>;
  onUpdateTrip: (trip: TripItem) => Promise<void>;
}

/** 小工具：會話卡（含住宿地址）、記帳（個人／分帳）、打包清單 */
export function ToolsPage(props: ToolsPageProps) {
  const [tab, setTab] = useState<ToolTab>('phrase');
  const { activeTrip } = props;

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label="小工具"
        className="grid grid-cols-3 rounded-2xl bg-ink-200/75 p-1 text-xs font-bold"
      >
        {TOOL_TABS.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex flex-col items-center justify-center gap-0.5 rounded-xl py-1.5 transition ${
              tab === key ? 'bg-white text-brand-800 shadow-xs' : 'text-ink-600'
            }`}
          >
            <Icon className="h-4 w-4" />
            {label}
          </button>
        ))}
      </div>

      {tab === 'phrase' && (
        <PhraseCards
          activeTrip={activeTrip}
          phrases={props.phrases}
          accommodations={props.accommodations}
          onCreate={props.onCreateNote}
          onUpdate={props.onUpdateNote}
          onDelete={props.onDeleteNote}
          onUploadImage={props.onUploadNoteImage}
        />
      )}

      {tab === 'budget' && (
        <BudgetPage
          activeTrip={activeTrip}
          expenses={props.expenses}
          selectedDay={props.selectedDay}
          onCreate={props.onCreateExpense}
          onUpdate={props.onUpdateExpense}
          onDelete={props.onDeleteExpense}
          onUpdateTrip={props.onUpdateTrip}
        />
      )}

      {tab === 'packing' && (
        <PackingPage
          activeTrip={activeTrip}
          checklist={props.checklist}
          onCreateChecklist={props.onCreateChecklist}
          onToggleChecklist={props.onToggleChecklist}
          onToggleChecklistMember={props.onToggleChecklistMember}
          onUpdateTrip={props.onUpdateTrip}
          onDeleteChecklist={props.onDeleteChecklist}
        />
      )}
    </div>
  );
}
