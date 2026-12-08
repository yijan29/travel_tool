import { useState } from 'react';
import { UserPlus, X } from 'lucide-react';
import { parseNames } from '../utils/split';

interface TripMembersEditorProps {
  members: string[];
  onChange: (next: string[]) => void;
  /** 移除前的確認文字；不給就用預設句子 */
  getRemoveMessage?: (name: string) => string;
}

/** 旅伴名單（存在旅程的 members 欄位），記帳和打包清單共用同一份 */
export function TripMembersEditor({ members, onChange, getRemoveMessage }: TripMembersEditorProps) {
  const [newMember, setNewMember] = useState('');

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const names = parseNames(newMember).filter((n) => !members.includes(n));
    if (names.length === 0) return;
    onChange([...members, ...names]);
    setNewMember('');
  };

  const handleRemove = (name: string) => {
    const msg = getRemoveMessage?.(name) ?? `確定從旅伴名單移除「${name}」？`;
    if (window.confirm(msg)) {
      onChange(members.filter((n) => n !== name));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {members.map((name) => (
        <span
          key={name}
          className="inline-flex items-center gap-1 rounded-full bg-brand-50 py-1 pl-3 pr-1.5 text-xs font-semibold text-brand-800"
        >
          {name}
          <button
            type="button"
            onClick={() => handleRemove(name)}
            className="rounded-full p-0.5 text-brand-500 hover:bg-brand-100 hover:text-brand-800"
            aria-label={`移除旅伴 ${name}`}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <form onSubmit={handleAdd} className="flex items-center gap-1">
        <input
          type="text"
          value={newMember}
          onChange={(e) => setNewMember(e.target.value)}
          placeholder={members.length === 0 ? '輸入旅伴名字，例：小明,小華' : '新增旅伴'}
          aria-label="新增旅伴名字"
          className="w-40 rounded-full border border-ink-200 px-3 py-1 text-xs focus:border-brand-600 focus:outline-none"
        />
        <button
          type="submit"
          className="rounded-full bg-ink-900 p-1.5 text-white hover:bg-ink-700"
          aria-label="新增旅伴"
        >
          <UserPlus className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
