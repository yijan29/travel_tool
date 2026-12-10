import type { ReactNode } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

export type DragHandleProps = Pick<
  ReturnType<typeof useSortable>,
  'attributes' | 'listeners' | 'setActivatorNodeRef'
>;

/** 可拖曳的一項（<li>）；只有把手能拖，其他地方照常點擊與捲動。購物清單、打包清單共用 */
export function SortableItem({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: (handle: DragHandleProps) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  return (
    <li
      ref={setNodeRef}
      className={className}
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
