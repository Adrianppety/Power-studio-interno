import { cn } from '../utils/formatters';

export interface BadgeProps {
  children: React.ReactNode;
  className?: string;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info';
  size?: 'sm' | 'md';
}

export function Badge({ children, className, variant = 'default', size = 'md' }: BadgeProps) {
  const variants = {
    default: 'bg-surface-100 text-surface-700',
    success: 'bg-green-100 text-green-700',
    warning: 'bg-yellow-100 text-yellow-700',
    danger: 'bg-red-100 text-red-700',
    info: 'bg-blue-100 text-blue-700',
  };

  const sizes = {
    sm: 'px-2 py-0.5 text-xs',
    md: 'px-2.5 py-0.5 text-sm',
  };

  return (
    <span
      className={cn(
        'inline-flex items-center font-medium rounded-full',
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </span>
  );
}

export interface StatusBadgeProps {
  status: string | null;
  type: 'class' | 'attendance' | 'payment';
}

export function StatusBadge({ status, type }: StatusBadgeProps) {
  if (!status) return <Badge variant="default">—</Badge>;

  const configs: Record<string, Record<string, { label: string; variant: BadgeProps['variant'] }>> = {
    class: {
      scheduled: { label: 'Agendada', variant: 'default' },
      attended: { label: 'Foi', variant: 'success' },
      missed: { label: 'Faltou', variant: 'danger' },
      cancelled: { label: 'Cancelada', variant: 'warning' },
    },
    attendance: {
      present: { label: 'Presente', variant: 'success' },
      absent: { label: 'Ausente', variant: 'danger' },
    },
    payment: {
      paid: { label: 'Pago', variant: 'success' },
      pending: { label: 'Pendente', variant: 'warning' },
    },
  };

  const config = configs[type]?.[status] || { label: status, variant: 'default' };
  return <Badge variant={config.variant}>{config.label}</Badge>;
}