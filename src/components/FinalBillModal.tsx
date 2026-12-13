import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Coffee,
  MessageCircle,
  Monitor,
  Printer,
  Receipt,
  UtensilsCrossed,
} from 'lucide-react';
import {
  BOOKING_STATUS_LABELS,
  buildWhatsAppUrl,
  formatMoney,
  formatTimestampShortDateTime,
  summarizeBookingMeals,
  type Booking,
  type CurrencyCode,
  type HotelSettings,
  type MealLog,
  type MealType,
  type MealTypeBreakdown,
  type RoomTypeConfig,
} from '../types/hotel';
import {
  parseExtraChargeItemsFromNotes,
  publishCustomerDisplayBill,
} from '../lib/customerDisplay';
import { DraggableModal } from './DraggableModal';

interface FinalBillModalProps {
  open: boolean;
  onClose: () => void;
  booking: Booking | null;
  mealLogs: MealLog[];
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
  roomTypes?: RoomTypeConfig[];
  pendingSettleAmount?: number;
  isConfirmed?: boolean;
}

export function FinalBillModal({
  open,
  onClose,
  booking,
  mealLogs,
  currency,
  hotelSettings,
  pendingSettleAmount = 0,
  isConfirmed,
}: FinalBillModalProps) {
  const [pushedToDisplay, setPushedToDisplay] = useState(false);

  const resolvedConfirmed = Boolean(
    typeof isConfirmed === 'boolean' ? isConfirmed : booking?.status === 'checked_out'
  );

  const billData = useMemo(() => {
    if (!booking) return null;

    const mealSummary = summarizeBookingMeals(booking, mealLogs);
    const { breakfast, lunch, dinner, totalPortions, perPerson } = mealSummary;

    const roomRentOnly = booking.nights * booking.nightlyRate;
    const mealAmt = booking.mealCharges ?? 0;
    const loggedMealsSum = breakfast.charge + lunch.charge + dinner.charge;
    const mealAdjustment = Math.max(0, mealAmt - loggedMealsSum);
    const otherExtra = Math.max(0, (booking.extraCharges ?? 0) - mealAmt);
    const extraDetailItems = parseExtraChargeItemsFromNotes(booking.notes);
    const extraItemsSum = extraDetailItems.reduce((s, item) => s + item.amount, 0);
    const otherExtraRemainder = Math.max(0, otherExtra - extraItemsSum);
    const discountAmt = booking.discountAmount ?? 0;
    const effectivePaid =
      booking.paidAmount + (resolvedConfirmed ? Math.max(0, pendingSettleAmount) : 0);
    const remainingDue = Math.max(0, booking.totalAmount - effectivePaid);
    const hasPerPersonDetails =
      booking.guestsCount > 1 && perPerson.some((p) => p.total > 0 || p.isExempt);

    return {
      breakfast,
      lunch,
      dinner,
      totalMealCount: totalPortions,
      perPerson,
      hasPerPersonDetails,
      roomRentOnly,
      mealAmt,
      mealAdjustment,
      otherExtra,
      extraDetailItems,
      otherExtraRemainder,
      discountAmt,
      effectivePaid,
      remainingDue,
    };
  }, [booking, mealLogs, pendingSettleAmount, resolvedConfirmed]);

  useEffect(() => {
    if (!open || !booking) return;
    void publishCustomerDisplayBill({
      booking,
      mealLogs,
      currency,
      hotelSettings,
      pendingSettleAmount: resolvedConfirmed ? pendingSettleAmount : 0,
      isConfirmed: resolvedConfirmed,
    });
    setPushedToDisplay(true);
  }, [open, booking, mealLogs, currency, hotelSettings, pendingSettleAmount, resolvedConfirmed]);

  if (!booking || !billData) return null;

  const hotelName = hotelSettings?.hotelName || 'Xayxana Hotel LTD';
  const hotelAddress =
    hotelSettings?.address || 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ';
  const hotelPhone = hotelSettings?.phone || '020 22248543';
  const hotelEmail = hotelSettings?.email || '';

  const perPersonWaLines = billData.hasPerPersonDetails
    ? billData.perPerson
        .filter((p) => p.total > 0 || p.isExempt)
        .map(
          (p) =>
            `  - ${p.name}${p.isExempt ? ' (ຟຣີ/ບໍ່ຄິດເງິນ)' : ''}: ເຊົ້າ ${p.breakfast} · ທ່ຽງ ${p.lunch} · ແລງ ${p.dinner}`
        )
    : [];

  const waHref = booking.guestPhone
    ? buildWhatsAppUrl(
        booking.guestPhone,
        [
          `ໃບບິນສຸດທ້າຍ - ${hotelName}`,
          `ລະຫັດ: ${booking.bookingCode} | ຫ້ອງ ${booking.roomNumber}`,
          `ແຂກ: ${booking.guestName}`,
          `ໄລຍະພັກ: ${booking.checkInDate} → ${booking.checkOutDate} (${booking.nights} ຄືນ)`,
          `ຄ່າຫ້ອງ: ${formatMoney(billData.roomRentOnly, currency)}`,
          `ອາຫານ: ເຂົ້າເຊົ້າ ${billData.breakfast.portions} ຄັ້ງ, ເຂົ້າທ່ຽງ ${billData.lunch.portions} ຄັ້ງ, ເຂົ້າແລງ ${billData.dinner.portions} ຄັ້ງ (${formatMoney(billData.mealAmt, currency)})`,
          ...perPersonWaLines,
          ...(billData.otherExtra > 0
            ? [`ຄ່າບໍລິການອື່ນໆ: ${formatMoney(billData.otherExtra, currency)}`]
            : []),
          ...(billData.discountAmt > 0
            ? [`ສ່ວນຫຼຸດ: -${formatMoney(billData.discountAmt, currency)}`]
            : []),
          `ຍອດລວມທັງໝົດ: ${formatMoney(booking.totalAmount, currency)}`,
          `ຊຳລະແລ້ວ: ${formatMoney(billData.effectivePaid, currency)}`,
          billData.remainingDue > 0
            ? `ຄົງເຫຼືອ: ${formatMoney(billData.remainingDue, currency)}`
            : `ສະຖານະ: ຊຳລະຄົບແລ້ວ`,
        ].join('\n')
      )
    : '';

  const mealRows: {
    key: MealType;
    label: string;
    data: MealTypeBreakdown;
    colorClass: string;
    icon: typeof Coffee;
  }[] = [
    {
      key: 'breakfast',
      label: 'ເຂົ້າເຊົ້າ',
      data: billData.breakfast,
      colorClass: 'text-amber-900 bg-amber-50/70 border-amber-200',
      icon: Coffee,
    },
    {
      key: 'lunch',
      label: 'ເຂົ້າທ່ຽງ',
      data: billData.lunch,
      colorClass: 'text-teal-900 bg-teal-50/70 border-teal-200',
      icon: UtensilsCrossed,
    },
    {
      key: 'dinner',
      label: 'ເຂົ້າແລງ',
      data: billData.dinner,
      colorClass: 'text-indigo-900 bg-indigo-50/70 border-indigo-200',
      icon: UtensilsCrossed,
    },
  ];

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      title={`ໃບບິນສຸດທ້າຍ — ຫ້ອງ ${booking.roomNumber}`}
      subtitle={`ລະຫັດ ${booking.bookingCode} · ${booking.guestName}`}
      icon={<Receipt className="w-5 h-5 text-teal-700" />}
      maxWidthClass="max-w-xl"
      headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50 print-hidden"
      zIndexClass="z-[60]"
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="printable-final-bill bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
          {/* Hotel Receipt Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-200">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Building2 className="w-4 h-4 text-teal-700 shrink-0" />
                <span>{hotelName}</span>
              </div>
              {hotelAddress && <div className="text-[11px] text-slate-600">{hotelAddress}</div>}
              <div className="text-[11px] text-slate-600 font-mono">
                {hotelPhone && <span>ໂທ: {hotelPhone}</span>}
                {hotelPhone && hotelEmail && <span> · </span>}
                {hotelEmail && <span>{hotelEmail}</span>}
              </div>
            </div>

            <div className="text-right space-y-1">
              <div className="text-sm font-bold text-teal-900">ໃບບິນສຸດທ້າຍ / ໃບເກັບເງິນ</div>
              <div className="font-mono text-[11px] text-slate-700">
                ເລກທີ: <strong>{booking.bookingCode}</strong>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                  resolvedConfirmed && billData.remainingDue === 0
                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {resolvedConfirmed && billData.remainingDue === 0 ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                {resolvedConfirmed && billData.remainingDue === 0
                  ? 'ຊຳລະຄົບແລ້ວ'
                  : !resolvedConfirmed
                  ? billData.remainingDue > 0
                    ? 'ລໍຖ້າຊຳລະ & ຢືນຢັນ Check-Out'
                    : 'ລໍຖ້າຢືນຢັນ Check-Out'
                  : BOOKING_STATUS_LABELS[booking.status]}
              </span>
            </div>
          </div>

          {!resolvedConfirmed && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-center gap-2 font-medium print-hidden">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                ໃບບິນນີ້ຍັງຢູ່ໃນຂັ້ນຕອນກວດສອບກ່ອນ Check-Out — ສະຖານະຈະປ່ຽນເປັນ &quot;ຊຳລະຄົບແລ້ວ&quot; ຫຼັງຈາກກົດຢືນຢັນ Check-Out.
              </span>
            </div>
          )}

          {/* Guest & Stay Details */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div>
              <span className="text-slate-500">ຊື່ແຂກ: </span>
              <span className="font-semibold text-slate-900">{booking.guestName}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500">ຫ້ອງພັກ: </span>
              <span className="font-mono font-bold text-slate-900">
                ຫ້ອງ {booking.roomNumber} (ຊັ້ນ {booking.floorNumber})
              </span>
            </div>
            <div>
              <span className="text-slate-500">ເບີໂທ: </span>
              <span className="font-mono text-slate-800">{booking.guestPhone || '—'}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500">ຈຳນວນ: </span>
              <span className="font-semibold text-slate-800">
                {booking.guestsCount} ຄົນ · {booking.nights} ຄືນ
              </span>
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
              <div>
                <span className="text-slate-500">ໄລຍະພັກ: </span>
                <span className="font-mono font-medium text-slate-800">
                  {booking.checkInDate} → {booking.checkOutDate}
                </span>
              </div>
              {booking.checkedOutAt && (
                <div>
                  <span className="text-slate-500">ເວລາ Check-Out: </span>
                  <span className="font-mono text-slate-700">
                    {formatTimestampShortDateTime(booking.checkedOutAt)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Line Items */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-100/80 border-b border-slate-200 text-slate-700">
                  <th className="text-left px-3 py-2 font-semibold">ລາຍການ</th>
                  <th className="text-center px-3 py-2 font-semibold">ຈຳນວນ</th>
                  <th className="text-right px-3 py-2 font-semibold">ເປັນເງິນ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="px-3 py-2.5">
                    <div className="font-semibold text-slate-900">
                      ຄ່າຫ້ອງພັກ ຫ້ອງ {booking.roomNumber}
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {formatMoney(booking.nightlyRate, currency)} / ຄືນ
                    </div>
                  </td>
                  <td className="px-3 py-2.5 text-center font-mono text-slate-700 whitespace-nowrap">
                    {booking.nights} ຄືນ
                  </td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap">
                    {formatMoney(billData.roomRentOnly, currency)}
                  </td>
                </tr>

                {/* Meal Breakdown Header + All 3 Meal Types */}
                <tr className="bg-amber-50/40">
                  <td colSpan={3} className="px-3 py-1.5 font-semibold text-amber-950 text-[11px]">
                    ລາຍລະອຽດການກິນອາຫານ (ລວມທັງໝົດ {billData.totalMealCount} ຄັ້ງ)
                  </td>
                </tr>
                {mealRows.map((row) => {
                  const Icon = row.icon;
                  return (
                    <tr key={row.key} className="hover:bg-slate-50/50">
                      <td className="px-3 py-2 pl-5">
                        <div className="flex flex-wrap items-center gap-1.5 font-medium text-slate-800">
                          <Icon className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          <span>{row.label}</span>
                          {row.data.dates.length > 0 && (
                            <span className="text-[10px] font-mono text-slate-500">
                              ({row.data.dates.join(', ')})
                            </span>
                          )}
                          {row.data.portions > 0 &&
                            row.data.paidPortions < row.data.portions &&
                            !row.data.isFreeAll && (
                              <span className="text-[10px] text-emerald-700 font-medium">
                                · ຄິດເງິນ {row.data.paidPortions}/{row.data.portions}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border font-mono font-bold text-[11px] ${
                            row.data.portions > 0
                              ? row.colorClass
                              : 'bg-slate-50 border-slate-200 text-slate-400'
                          }`}
                        >
                          {row.data.portions} ຄັ້ງ
                        </span>
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums whitespace-nowrap text-slate-800">
                        {row.data.portions === 0
                          ? formatMoney(0, currency)
                          : row.data.isFreeAll
                          ? 'ຟຣີ'
                          : formatMoney(row.data.charge, currency)}
                      </td>
                    </tr>
                  );
                })}

                {billData.hasPerPersonDetails && (
                  <tr className="bg-slate-50/70">
                    <td colSpan={3} className="px-3 py-2 pl-5">
                      <div className="text-[10px] font-semibold text-slate-600 mb-1">
                        ສະຫຼຸບຈຳນວນຄັ້ງລາຍຄົນ:
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[10px]">
                        {billData.perPerson
                          .filter((p) => p.total > 0 || p.isExempt)
                          .map((p) => (
                            <div
                              key={p.name}
                              className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2 py-1"
                            >
                              <span className="font-medium text-slate-800 truncate">
                                {p.name}
                                {p.isExempt ? ' (ຟຣີ/ຍົກເວັ້ນ)' : ''}
                              </span>
                              <span className="font-mono text-slate-700 shrink-0 tabular-nums">
                                ເຊົ້າ {p.breakfast} · ທ່ຽງ {p.lunch} · ແລງ {p.dinner}
                              </span>
                            </div>
                          ))}
                      </div>
                    </td>
                  </tr>
                )}

                {billData.mealAdjustment > 0 && (
                  <tr>
                    <td className="px-3 py-2 pl-5 text-slate-700">ຄ່າອາຫານເພີ່ມເຕີມ</td>
                    <td className="px-3 py-2 text-center text-slate-500">—</td>
                    <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-800">
                      {formatMoney(billData.mealAdjustment, currency)}
                    </td>
                  </tr>
                )}

                {billData.otherExtra > 0 && (
                  <>
                    {billData.extraDetailItems.length > 0 ? (
                      <>
                        <tr className="bg-rose-50/50">
                          <td colSpan={3} className="px-3 py-1.5 font-semibold text-rose-950 text-[11px]">
                            ລາຍລະອຽດຄ່າບໍລິການເພີ່ມ / ຄ່າປັບໃໝ ({billData.extraDetailItems.length} ລາຍການ)
                          </td>
                        </tr>
                        {billData.extraDetailItems.map((item, idx) => (
                          <tr key={`${item.label}-${idx}`}>
                            <td className="px-3 py-2 pl-5 font-medium text-slate-900">
                              {idx + 1}. {item.label}
                            </td>
                            <td className="px-3 py-2 text-center text-slate-500">1 ລາຍການ</td>
                            <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                              {formatMoney(item.amount, currency)}
                            </td>
                          </tr>
                        ))}
                        {billData.otherExtraRemainder > 0 && (
                          <tr>
                            <td className="px-3 py-2 pl-5 font-medium text-slate-700">
                              ຄ່າບໍລິການອື່ນໆເພີ່ມເຕີມ
                            </td>
                            <td className="px-3 py-2 text-center text-slate-500">ລວມ</td>
                            <td className="px-3 py-2 text-right font-mono font-medium text-slate-900 tabular-nums whitespace-nowrap">
                              {formatMoney(billData.otherExtraRemainder, currency)}
                            </td>
                          </tr>
                        )}
                      </>
                    ) : (
                      <tr>
                        <td className="px-3 py-2.5 font-medium text-slate-900">
                          ຄ່າບໍລິການອື່ນໆ / ຄ່າປັບໃໝ
                        </td>
                        <td className="px-3 py-2.5 text-center text-slate-500">1 ລາຍການ</td>
                        <td className="px-3 py-2.5 text-right font-mono font-medium text-slate-900 tabular-nums">
                          {formatMoney(billData.otherExtra, currency)}
                        </td>
                      </tr>
                    )}
                  </>
                )}

                {billData.discountAmt > 0 && (
                  <tr className="text-teal-800 bg-teal-50/30">
                    <td className="px-3 py-2 font-medium">ສ່ວນຫຼຸດ</td>
                    <td className="px-3 py-2 text-center">—</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold tabular-nums">
                      -{formatMoney(billData.discountAmt, currency)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Summary Totals */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex justify-between text-slate-700">
              <span>ຄ່າຫ້ອງພັກ + ຄ່າບໍລິການ + ອາຫານ:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatMoney(booking.totalAmount, currency)}
              </span>
            </div>
            <div className="flex justify-between text-emerald-800 font-medium">
              <span>ຊຳລະແລ້ວທັງໝົດ:</span>
              <span className="font-mono font-semibold">
                {formatMoney(billData.effectivePaid, currency)}
              </span>
            </div>
            <div className="flex justify-between pt-1.5 border-t border-slate-200 text-sm font-bold">
              <span
                className={
                  billData.remainingDue > 0
                    ? 'text-rose-700'
                    : resolvedConfirmed
                    ? 'text-emerald-800'
                    : 'text-amber-800'
                }
              >
                {billData.remainingDue > 0 ? 'ຍອດຄົງເຫຼືອຕ້ອງຊຳລະ:' : 'ສະຖານະການຊຳລະ:'}
              </span>
              <span
                className={`font-mono ${
                  billData.remainingDue > 0
                    ? 'text-rose-700'
                    : resolvedConfirmed
                    ? 'text-emerald-800'
                    : 'text-amber-800'
                }`}
              >
                {billData.remainingDue > 0
                  ? formatMoney(billData.remainingDue, currency)
                  : resolvedConfirmed
                  ? 'ຊຳລະຄົບແລ້ວ ✓'
                  : 'ລໍຖ້າຢືນຢັນ Check-Out'}
              </span>
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-400 pt-1">
            ຂອບໃຈທີ່ໃຊ້ບໍລິການ {hotelName}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="print-hidden flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              void publishCustomerDisplayBill({
                booking,
                mealLogs,
                currency,
                hotelSettings,
                pendingSettleAmount: resolvedConfirmed ? pendingSettleAmount : 0,
                isConfirmed: resolvedConfirmed,
              });
              setPushedToDisplay(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-sky-300 bg-sky-50 text-sky-900 text-xs font-semibold rounded-lg hover:bg-sky-100 cursor-pointer"
          >
            <Monitor className="w-3.5 h-3.5" />
            <span>{pushedToDisplay ? 'ສົ່ງຂຶ້ນຈໍລູກຄ້າແລ້ວ ✓' : 'ສົ່ງຂຶ້ນຈໍລູກຄ້າ'}</span>
          </button>
          <a
            href="/?display=customer"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50"
            title="ເປີດໜ້າຕ່າງຈໍລູກຄ້າ"
          >
            <Monitor className="w-3.5 h-3.5 text-sky-700" />
            <span>ເປີດຈໍລູກຄ້າ</span>
          </a>
          {waHref && (
            <a
              href={waHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>ສົ່ງບິນທາງ WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>ພິມໃບບິນ / PDF</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            ປິດໜ້າຕ່າງ
          </button>
        </div>
      </div>
    </DraggableModal>
  );
}
