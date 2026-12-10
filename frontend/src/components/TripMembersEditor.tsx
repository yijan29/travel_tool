import { useState } from 'react';
import { Check, UserPlus, X } from 'lucide-react';
import { parseNames } from '../utils/split';

interface TripMembersEditorProps {
  members: string[];
  onChange: (next: string[]) => void;
  /** 移除前的確認文字；不給就用預設句子 */
  getRemoveMessage?: (name: string) => string;
  /** 移除旅伴（連同他的資料一起處理）；不給就只從名單拿掉 */
  onRemove?: (name: string) => void;
  /** 改名（連同舊資料一起換）；不給就不能改名 */
  onRename?: (oldName: string, newName: string) => void;
}

/** 旅伴名單（存在旅程的 members 欄位），記帳和打包清單共用同一份 */
export function TripMembersEditor({
  members,
  onChange,
  getRemoveMessage,
  onRemove,
  onRename,
}: TripMembersEditorProps) {
  const [newMember, setNewMember] = useState('');
  // 點名字就地改名
  const [editingName, setEditingName] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [renameError, setRenameError] = useState('');

  const startRename = (name: string) => {
    setEditingName(name);
    setDraftName(name);
    setRenameError('');
  };

  // 不用 <form>：這個元件會放在旅程表單裡，巢狀表單按 Enter 會送出整個旅程
  const submitRename = () => {
    if (!editingName) return;
    const next = draftName.trim().replace(/[,，、]/g, '');
    if (next && next !== editingName) {
      if (members.includes(next)) {
        setRenameError(`已經有「${next}」了`);
        return;
      }
      onRename?.(editingName, next);
    }
    setEditingName(null);
  };

  const handleAdd = () => {
    const names = parseNames(newMember).filter((n) => !members.includes(n));
    if (names.length === 0) return;
    onChange([...members, ...names]);
    setNewMember('');
  };

  const handleRemove = (name: string) => {
    const msg = getRemoveMessage?.(name) ?? `確定從旅伴名單移除「${name}」？`;
    if (window.confirm(msg)) {
      if (onRemove) onRemove(name);
      else onChange(members.filter((n) => n !== name));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {members.map((name) =>
        editingName === name ? (
          <span key={name} className="inline-flex items-center gap-1">
            <input
              autoFocus
              value={draftName}
              onChange={(e) => {
                setDraftName(e.target.value);
                setRenameError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  submitRename();
                }
                if (e.key === 'Escape') setEditingName(null);
              }}
              aria-label={`${name} 的新名字`}
              className="w-24 rounded-full border border-brand-600 px-3 py-1 text-xs focus:outline-none"
            />
            <button
              type="button"
              onClick={submitRename}
              className="rounded-full bg-brand-700 p-1.5 text-white hover:bg-brand-800"
              aria-label="確定改名"
            >
              <Check className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => setEditingName(null)}
              className="rounded-full p-1.5 text-ink-500 hover:bg-ink-100"
              aria-label="取消改名"
            >
              <X className="h-3 w-3" />
            </button>
            {renameError && <span className="text-[11px] font-semibold text-rose-600">{renameError}</span>}
          </span>
        ) : (
        <span
          key={name}
          className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-xs font-semibold text-brand-800"
        >
          {onRename ? (
            <button
              type="button"
              onClick={() => startRename(name)}
              title="點一下改名"
              aria-label={`幫 ${name} 改名`}
              className="hover:underline"
            >
              {name}
            </button>
          ) : (
            name
          )}
          <button
            type="button"
            onClick={() => handleRemove(name)}
            className="rounded-full p-0.5 text-brand-500 hover:bg-brand-100 hover:text-brand-800"
            aria-label={`移除旅伴 ${name}`}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
        )
      )}
      <span className="flex items-center gap-1">
        <input
          type="text"
          value={newMember}
          onChange={(e) => setNewMember(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              handleAdd();
            }
          }}
          placeholder={members.length === 0 ? '輸入旅伴名字，例：小明,小華' : '新增旅伴'}
          aria-label="新增旅伴名字"
          className="w-40 rounded-full border border-ink-200 px-3 py-1 text-xs focus:border-brand-600 focus:outline-none"
        />
        <button
          type="button"
          onClick={handleAdd}
          className="rounded-full bg-ink-900 p-1.5 text-white hover:bg-ink-700"
          aria-label="新增旅伴"
        >
          <UserPlus className="h-3.5 w-3.5" />
        </button>
      </span>
    </div>
  );
}
