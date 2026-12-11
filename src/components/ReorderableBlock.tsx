import React, { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';

interface ReorderableBlockProps {
  id: string;
  group: string;
  label: string;
  index: number;
  total: number;
  editMode: boolean;
  onMove: (direction: -1 | 1) => void;
  onDropReorder: (draggedId: string, targetId: string) => void;
  className?: string;
  children: React.ReactNode;
}

export function ReorderableBlock({
  id,
  group,
  label,
  index,
  total,
  editMode,
  onMove,
  onDropReorder,
  className = '',
  children,
}: ReorderableBlockProps) {
  const [isDragOver, setIsDragOver] = useState(false);

  if (!editMode) {
    return className ? <div className={className}>{children}</div> : <>{children}</>;
  }

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.stopPropagation();
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('application/x-meteorun-dnd', JSON.stringify({ group, id }));
        e.dataTransfer.setData('text/plain', `${group}:${id}`);
      }}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes('application/x-meteorun-dnd')) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'move';
        if (!isDragOver) setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        e.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setIsDragOver(false);
        try {
          const raw = e.dataTransfer.getData('application/x-meteorun-dnd');
          if (!raw) return;
          const parsed = JSON.parse(raw) as { group?: string; id?: string };
          if (parsed.group === group && parsed.id && parsed.id !== id) {
            onDropReorder(parsed.id, id);
          }
        } catch {
          // ignore invalid drag payload
        }
      }}
      className={`group relative rounded-2xl transition-all ${
        isDragOver
          ? 'ring-2 ring-[var(--accent)] ring-offset-2 ring-offset-transparent'
          : 'ring-1 ring-dashed ring-[var(--border-strong)]/80'
      } ${className}`}
    >
      <div className="mb-1.5 flex items-center justify-between gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-xs shadow-xs">
        <div className="flex min-w-0 cursor-grab items-center gap-1.5 font-semibold text-[var(--text-primary)] active:cursor-grabbing">
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" />
          <span className="truncate">{label}</span>
          <span className="font-mono-num shrink-0 text-xs font-normal text-[var(--text-muted)]">
            ({index + 1}/{total})
          </span>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMove(-1);
            }}
            aria-label={`Przesuń ${label} wyżej`}
            title="Przesuń wyżej / wcześniej"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowUp className="h-3 w-3" />
          </button>
          <button
            type="button"
            disabled={index >= total - 1}
            onClick={(e) => {
              e.stopPropagation();
              onMove(1);
            }}
            aria-label={`Przesuń ${label} niżej`}
            title="Przesuń niżej / dalej"
            className="flex h-6 w-6 items-center justify-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-muted)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-35"
          >
            <ArrowDown className="h-3 w-3" />
          </button>
        </div>
      </div>

      {children}
    </div>
  );
}
