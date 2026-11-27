import { cn } from '../utils/formatters';
import { Badge, type BadgeProps } from './Badge';
import { StatusBadge } from './Badge';
import { formatBRL, formatDateBR, formatTime } from '../utils/formatters';

export interface Column<T> {
  key: string;
  header: string;
  render?: (row: T, index: number) => React.ReactNode;
  className?: string;
  headerClassName?: string;
}

export interface TableProps<T> {
  columns: Column<T>[];
  data: T[];
  keyExtractor: (row: T) => string;
  emptyMessage?: string;
  className?: string;
  striped?: boolean;
  hoverable?: boolean;
  onRowClick?: (row: T) => void;
}

export function Table<T>({
  columns,
  data,
  keyExtractor,
  emptyMessage = 'Nenhum registro encontrado',
  className,
  striped = true,
  hoverable = true,
  onRowClick,
}: TableProps<T>) {
  if (data.length === 0) {
    return (
      <div className="text-center py-12 text-surface-500">
        {emptyMessage}
      </div>
    );
  }

  return (
    <div className={cn('overflow-x-auto', className)}>
      <table className="w-full text-sm" role="grid">
        <thead>
          <tr className="bg-surface-50 border-b border-surface-200">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={cn(
                  'px-4 py-3 text-left font-medium text-surface-600 uppercase tracking-wider',
                  col.headerClassName
                )}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-surface-100">
          {data.map((row, rowIndex) => (
            <tr
              key={keyExtractor(row)}
              className={cn(
                'transition-colors',
                striped && rowIndex % 2 === 1 && 'bg-surface-50',
                hoverable && 'hover:bg-surface-50/50',
                onRowClick && 'cursor-pointer'
              )}
              onClick={() => onRowClick?.(row)}
            >
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={cn('px-4 py-3 text-surface-900', col.className)}
                >
                  {col.render ? col.render(row, rowIndex) : String((row as Record<string, unknown>)[col.key] ?? '')}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// Helpers comuns para renderização
export const TableRenderers = {
  badge: (variant: BadgeProps['variant']) => (value: string) => (
    <Badge variant={variant}>{value}</Badge>
  ),

  statusBadge: (type: 'class' | 'attendance' | 'payment') => (value: string | null) => (
    <StatusBadge status={value} type={type} />
  ),

  currency: (cents: number | null | undefined) => (
    <span className="font-mono tabular-nums">{cents !== null && cents !== undefined ? formatBRL(cents) : '—'}</span>
  ),

  dateBR: (date: string | null | undefined) => (
    <span>{date ? formatDateBR(date) : '—'}</span>
  ),

  time: (time: string | null | undefined) => (
    <span>{time ? formatTime(time) : '—'}</span>
  ),

  actions: <T,>(
    actions: Array<{
      label: string;
      onClick: (row: T) => void;
      variant?: 'primary' | 'secondary' | 'danger' | 'ghost';
      icon?: React.ReactNode;
      disabled?: (row: T) => boolean;
    }>
  ) => (row: T) => (
    <div className="flex items-center gap-2">
      {actions.map((action, i) => {
        const baseClasses = 'p-1.5 rounded-lg transition-colors disabled:opacity-50';
        let variantClasses = '';
        if (action.variant === 'ghost') variantClasses = 'text-surface-500 hover:text-surface-700 hover:bg-surface-100';
        else if (action.variant === 'primary') variantClasses = 'text-primary-600 hover:bg-primary-50';
        else if (action.variant === 'danger') variantClasses = 'text-red-600 hover:bg-red-50';

        return (
          <button
            key={i}
            onClick={(e) => {
              e.stopPropagation();
              action.onClick(row);
            }}
            disabled={action.disabled?.(row)}
            className={cn(baseClasses, variantClasses)}
            aria-label={action.label}
          >
            {action.icon || action.label}
          </button>
        );
      })}
    </div>
  ),
};