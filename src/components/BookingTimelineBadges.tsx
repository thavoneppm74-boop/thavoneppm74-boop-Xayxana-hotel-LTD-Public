import React from 'react';
import { Booking, formatTimestampShortDateTime } from '../types/hotel';

interface BookingTimelineBadgesProps {
  booking: Booking;
  variant?: 'compact' | 'table' | 'detail';
  className?: string;
}

export const BookingTimelineBadges: React.FC<BookingTimelineBadgesProps> = ({
  booking,
  variant = 'compact',
  className = '',
}) => {
  const bookedStr =
    formatTimestampShortDateTime(booking.bookedAt ?? booking.createdAt) || booking.checkInDate;

  const approvedStr = booking.approvedAt
    ? formatTimestampShortDateTime(booking.approvedAt)
    : booking.source === 'online'
      ? formatTimestampShortDateTime(booking.createdAt) || '—'
      : formatTimestampShortDateTime(booking.createdAt) || 'ໜ້າເຄົາເຕີ';

  const checkedInStr = booking.checkedInAt
    ? formatTimestampShortDateTime(booking.checkedInAt)
    : booking.status === 'checked_in' || booking.status === 'checked_out'
      ? booking.checkInDate
      : 'ລໍຖ້າ';

  const cancelledTimeStr = formatTimestampShortDateTime(booking.updatedAt);
  const checkedOutStr = booking.checkedOutAt
    ? formatTimestampShortDateTime(booking.checkedOutAt)
    : booking.status === 'checked_out'
      ? booking.checkOutDate
      : booking.status === 'cancelled'
        ? cancelledTimeStr
          ? `ຍົກເລີກ ${cancelledTimeStr}`
          : 'ຍົກເລີກ'
        : 'ລໍຖ້າ';

  const items = [
    {
      label: 'ຈອງ',
      value: bookedStr,
      tone: 'bg-slate-100/90 text-slate-700 border-slate-200/90',
    },
    {
      label: 'ອະນຸມັດ',
      value: approvedStr,
      tone: 'bg-indigo-50/90 text-indigo-800 border-indigo-200/80',
    },
    {
      label: 'ເຊັກເຂົ້າ',
      value: checkedInStr,
      tone:
        booking.checkedInAt || booking.status === 'checked_in' || booking.status === 'checked_out'
          ? 'bg-emerald-50/90 text-emerald-800 border-emerald-200/90'
          : 'bg-amber-50/80 text-amber-800 border-amber-200/70',
    },
    {
      label: 'ເຊັກອອກ',
      value: checkedOutStr,
      tone:
        booking.status === 'checked_out'
          ? 'bg-sky-50/90 text-sky-800 border-sky-200/90'
          : booking.status === 'cancelled'
            ? 'bg-rose-50/90 text-rose-700 border-rose-200/90'
            : 'bg-slate-50 text-slate-500 border-slate-200/70',
    },
  ];

  if (variant === 'detail') {
    return (
      <div
        className={`grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-slate-50/90 border border-slate-200 p-2.5 ${className}`}
      >
        {items.map((item) => (
          <div
            key={item.label}
            className={`rounded-lg border px-2.5 py-1.5 ${item.tone}`}
          >
            <p className="text-[10px] font-bold opacity-75">{item.label}</p>
            <p className="text-xs font-extrabold tabular-nums mt-0.5 truncate">{item.value}</p>
          </div>
        ))}
      </div>
    );
  }

  if (variant === 'table') {
    return (
      <div className={`grid grid-cols-2 gap-1 mt-1.5 max-w-[270px] ${className}`}>
        {items.map((item) => (
          <div
            key={item.label}
            className={`inline-flex items-center justify-between gap-1 rounded border px-1.5 py-0.5 text-[10px] leading-tight ${item.tone}`}
          >
            <span className="font-semibold opacity-80 shrink-0">{item.label}:</span>
            <span className="font-bold tabular-nums truncate">{item.value}</span>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className={`grid grid-cols-2 gap-1 mt-2 ${className}`}>
      {items.map((item) => (
        <div
          key={item.label}
          className={`flex items-center justify-between gap-1 rounded-md border px-1.5 py-0.5 text-[10px] leading-tight ${item.tone}`}
        >
          <span className="font-semibold opacity-80 shrink-0">{item.label}:</span>
          <span className="font-bold tabular-nums truncate">{item.value}</span>
        </div>
      ))}
    </div>
  );
};
