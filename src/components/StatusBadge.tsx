import React from 'react';
import {
  AlertCircle,
  ArrowLeftRight,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  UserCheck,
} from 'lucide-react';
import { PickupStatus, STATUS_META } from '../types';

export const STATUS_VISUAL: Record<
  PickupStatus,
  {
    icon: React.ComponentType<{ className?: string }>;
    badgeClass: string;
  }
> = {
  pending: {
    icon: Clock,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  assigned: {
    icon: UserCheck,
    badgeClass: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  on_the_way: {
    icon: Navigation,
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  arrived: {
    icon: MapPin,
    badgeClass: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  picked_up: {
    icon: CheckCircle2,
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  failed: {
    icon: AlertCircle,
    badgeClass: 'bg-red-50 text-red-800 border-red-200',
  },
  reassigned_needed: {
    icon: ArrowLeftRight,
    badgeClass: 'bg-orange-50 text-orange-800 border-orange-200',
  },
};

interface StatusBadgeProps {
  status: PickupStatus;
  compact?: boolean;
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  compact = false,
  className = '',
}) => {
  const meta = STATUS_META[status];
  const visual = STATUS_VISUAL[status];
  const Icon = visual.icon;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border font-semibold whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${visual.badgeClass} ${className}`}
    >
      <Icon className={compact ? 'w-3 h-3 shrink-0' : 'w-3.5 h-3.5 shrink-0'} />
      <span>{meta.label}</span>
    </span>
  );
};
