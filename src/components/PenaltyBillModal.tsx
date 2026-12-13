import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  MessageCircle,
  Monitor,
  Printer,
  Receipt,
} from 'lucide-react';
import {
  PAYMENT_METHOD_LABELS,
  buildWhatsAppUrl,
  formatMoney,
  type CurrencyCode,
  type HotelSettings,
} from '../types/hotel';
import {
  publishCustomerDisplayPenaltyBill,
  type CustomerDisplayPenaltyBill,
} from '../lib/customerDisplay';
import { DraggableModal } from './DraggableModal';

interface PenaltyBillModalProps {
  open: boolean;
  onClose: () => void;
  penaltyBill: CustomerDisplayPenaltyBill | null;
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
}

export function PenaltyBillModal({
  open,
  onClose,
  penaltyBill,
  currency,
  hotelSettings,
}: PenaltyBillModalProps) {
  const [pushedToDisplay, setPushedToDisplay] = useState(false);

  useEffect(() => {
    if (!open || !penaltyBill) return;
    void publishCustomerDisplayPenaltyBill({
      penaltyBill,
      currency,
      hotelSettings,
    });
    setPushedToDisplay(true);
  }, [open, penaltyBill, currency, hotelSettings]);

  if (!penaltyBill) return null;

  const hotelName = hotelSettings?.hotelName || 'Xayxana Hotel LTD';
  const hotelAddress =
    hotelSettings?.address || 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ';
  const hotelPhone = hotelSettings?.phone || '020 22248543';
  const hotelEmail = hotelSettings?.email || '';

  const itemizedRows =
    penaltyBill.items.length > 0
      ? penaltyBill.items
      : [
          {
            id: 'default-penalty',
            label:
              penaltyBill.penaltyAmount > 0
                ? 'ຄ່າປັບໃໝຍົກເລີກຫ້ອງພັກ'
                : 'ຍົກເລີກຫ້ອງພັກ (ບໍ່ມີຄ່າປັບໃໝ)',
            detail: penaltyBill.reason || 'ຍົກເລີກການພັກ',
            amount: penaltyBill.penaltyAmount,
          },
        ];

  const itemsSum = itemizedRows.reduce((s, item) => s + item.amount, 0);
  const adjustmentAmt =
    penaltyBill.items.length > 0 ? Math.max(0, penaltyBill.penaltyAmount - itemsSum) : 0;

  const statusText = penaltyBill.confirmed
    ? penaltyBill.penaltyAmount > 0
      ? 'ຢືນຢັນປັບໃໝ & ຊຳລະຄົບແລ້ວ ✓'
      : 'ຢືນຢັນຍົກເລີກແລ້ວ ✓'
    : 'ລໍຖ້າຢືນຢັນປັບໃໝ / ຍົກເລີກ';

  const waHref = penaltyBill.guestPhone
    ? buildWhatsAppUrl(
        penaltyBill.guestPhone,
        [
          `ໃບບິນປັບໃໝ / ຍົກເລີກຫ້ອງ - ${hotelName}`,
          `ລະຫັດ: ${penaltyBill.bookingCode} | ຫ້ອງ ${penaltyBill.roomNumber}`,
          `ແຂກ: ${penaltyBill.guestName}`,
          `ໄລຍະຈອງເດີມ: ${penaltyBill.checkInDate} → ${penaltyBill.checkOutDate} (${penaltyBill.nights} ຄືນ)`,
          `ເຫດຜົນ: ${penaltyBill.reason || '-'}`,
          `ລາຍລະອຽດປັບໃໝ:`,
          ...itemizedRows.map(
            (item, idx) =>
              `  ${idx + 1}. ${item.label}${item.detail ? ` (${item.detail})` : ''}: ${formatMoney(item.amount, currency)}`
          ),
          ...(adjustmentAmt > 0
            ? [`  - ຄ່າປັບໃໝເພີ່ມເຕີມ: ${formatMoney(adjustmentAmt, currency)}`]
            : []),
          `ຄ່າປັບໃໝລວມ: ${formatMoney(penaltyBill.penaltyAmount, currency)}`,
          `ຊຳລະມາກ່ອນໜ້າ: ${formatMoney(penaltyBill.originalPaid, currency)}`,
          ...((penaltyBill.mealCharges ?? 0) > 0
            ? [
                `ຄ່າອາຫານ${penaltyBill.mealDetailText ? ` (${penaltyBill.mealDetailText})` : ''}: ${formatMoney(penaltyBill.mealCharges ?? 0, currency)}`,
              ]
            : []),
          ...(penaltyBill.refundAmount > 0
            ? [`ສົ່ງເງິນຄືນແຂກ: ${formatMoney(penaltyBill.refundAmount, currency)}`]
            : []),
          ...(penaltyBill.extraPenaltyCollected > 0
            ? [`ເກັບຄ່າປັບໃໝເພີ່ມ: ${formatMoney(penaltyBill.extraPenaltyCollected, currency)}`]
            : []),
          `ຊ່ອງທາງ: ${PAYMENT_METHOD_LABELS[penaltyBill.paymentMethod]}`,
          `ສະຖານະ: ${statusText}`,
        ].join('\n')
      )
    : '';

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      title={`ໃບບິນປັບໃໝ / ຍົກເລີກ — ຫ້ອງ ${penaltyBill.roomNumber}`}
      subtitle={`ລະຫັດ ${penaltyBill.bookingCode} · ${penaltyBill.guestName}`}
      icon={<Receipt className="w-5 h-5 text-rose-700" />}
      maxWidthClass="max-w-xl"
      headerClassName="bg-gradient-to-r from-rose-50 via-white to-amber-50 print-hidden"
      zIndexClass="z-[65]"
    >
      <div className="p-5 sm:p-6 space-y-4">
        <div className="printable-final-bill bg-white border border-slate-200 rounded-2xl p-5 space-y-4 text-xs">
          {/* Header */}
          <div className="flex flex-wrap items-start justify-between gap-3 pb-3.5 border-b border-slate-200">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-bold text-slate-900">
                <Building2 className="w-4 h-4 text-rose-700 shrink-0" />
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
              <div className="text-sm font-bold text-rose-900">ໃບບິນປັບໃໝ / ຍົກເລີກຫ້ອງ</div>
              <div className="font-mono text-[11px] text-slate-700">
                ເລກທີ: <strong>{penaltyBill.bookingCode}</strong>
              </div>
              <span
                className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-[10px] font-bold ${
                  penaltyBill.confirmed
                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                    : 'bg-amber-100 text-amber-900 border border-amber-300'
                }`}
              >
                {penaltyBill.confirmed ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : (
                  <Clock className="w-3 h-3" />
                )}
                <span>{statusText}</span>
              </span>
            </div>
          </div>

          {!penaltyBill.confirmed && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] text-amber-950 flex items-center gap-2 font-medium print-hidden">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                ບິນນີ້ຍັງເປັນການກວດສອບກ່ອນຢືນຢັນ — ກະລຸນາກົດປຸ່ມຢືນຢັນໃນໜ້າຍົກເລີກເພື່ອປິດຍອດ &amp; ບັນທຶກບັນຊີ.
              </span>
            </div>
          )}

          {/* Guest Info */}
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-xl bg-slate-50 border border-slate-200/80 p-3">
            <div>
              <span className="text-slate-500">ຊື່ແຂກ: </span>
              <span className="font-semibold text-slate-900">{penaltyBill.guestName}</span>
            </div>
            <div className="text-right">
              <span className="text-slate-500">ຫ້ອງພັກ: </span>
              <span className="font-mono font-bold text-slate-900">
                ຫ້ອງ {penaltyBill.roomNumber} (ຊັ້ນ {penaltyBill.floorNumber})
              </span>
            </div>
            <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200/70 text-[11px]">
              <div>
                <span className="text-slate-500">ໄລຍະຈອງເດີມ: </span>
                <span className="font-mono font-medium text-slate-800">
                  {penaltyBill.checkInDate} → {penaltyBill.checkOutDate} ({penaltyBill.nights} ຄືນ)
                </span>
              </div>
              <div>
                <span className="text-slate-500">ຊ່ອງທາງ: </span>
                <span className="font-semibold text-slate-800">
                  {PAYMENT_METHOD_LABELS[penaltyBill.paymentMethod]}
                </span>
              </div>
            </div>
            {penaltyBill.reason && (
              <div className="col-span-2 pt-1 border-t border-slate-200/70 text-[11px]">
                <span className="text-slate-500">ເຫດຜົນການປັບໃໝ / ຍົກເລີກ: </span>
                <span className="font-semibold text-rose-900">{penaltyBill.reason}</span>
              </div>
            )}
          </div>

          {/* Itemized Penalty Table */}
          <div className="border border-rose-200 rounded-xl overflow-hidden">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-rose-50 border-b border-rose-200 text-rose-950">
                  <th className="text-left px-3 py-2 font-semibold">ລາຍການລະອຽດປັບໃໝ</th>
                  <th className="text-right px-3 py-2 font-semibold">ຈຳນວນເງິນ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {itemizedRows.map((item, index) => (
                  <tr key={item.id || index}>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-900">
                        {index + 1}. {item.label}
                      </div>
                      {item.detail && (
                        <div className="text-[11px] text-slate-500 mt-0.5">{item.detail}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono font-semibold text-rose-800 tabular-nums whitespace-nowrap">
                      {formatMoney(item.amount, currency)}
                    </td>
                  </tr>
                ))}
                {adjustmentAmt > 0 && (
                  <tr>
                    <td className="px-3 py-2 text-slate-700">ຄ່າປັບໃໝເພີ່ມເຕີມ / ປັບສ່ວນຕ່າງ</td>
                    <td className="px-3 py-2 text-right font-mono font-semibold text-rose-800 tabular-nums whitespace-nowrap">
                      {formatMoney(adjustmentAmt, currency)}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Summary Box */}
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5">
            <div className="flex justify-between text-slate-600">
              <span>ຍອດຈອງຫ້ອງເດີມ:</span>
              <span className="font-mono text-slate-800">
                {formatMoney(penaltyBill.originalTotal, currency)}
              </span>
            </div>
            <div className="flex justify-between text-slate-700">
              <span>ແຂກຊຳລະມາກ່ອນໜ້າ:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatMoney(penaltyBill.originalPaid, currency)}
              </span>
            </div>
            {(penaltyBill.mealCharges ?? 0) > 0 && (
              <div className="flex items-center justify-between gap-2 text-orange-700">
                <div className="min-w-0">
                  <span className="font-semibold">ຄ່າອາຫານ:</span>
                  {penaltyBill.mealDetailText && (
                    <span className="text-[11px] text-orange-600 ml-1">
                      ({penaltyBill.mealDetailText})
                    </span>
                  )}
                </div>
                <span className="font-mono font-semibold text-orange-700 shrink-0 tabular-nums">
                  {formatMoney(penaltyBill.mealCharges ?? 0, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-bold text-rose-800">
              <span>ຄ່າປັບໃໝລວມທັງໝົດ:</span>
              <span className="font-mono">{formatMoney(penaltyBill.penaltyAmount, currency)}</span>
            </div>
            {penaltyBill.refundAmount > 0 && (
              <div className="flex justify-between font-semibold text-emerald-800">
                <span>ສົ່ງເງິນຄືນແຂກ:</span>
                <span className="font-mono">
                  {formatMoney(penaltyBill.refundAmount, currency)}
                </span>
              </div>
            )}
            {penaltyBill.extraPenaltyCollected > 0 && (
              <div className="flex justify-between font-semibold text-amber-900">
                <span>
                  {penaltyBill.confirmed ? 'ເກັບຄ່າປັບໃໝເພີ່ມແລ້ວ:' : 'ຍອດປັບໃໝຕ້ອງເກັບເພີ່ມ:'}
                </span>
                <span className="font-mono">
                  {formatMoney(penaltyBill.extraPenaltyCollected, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between pt-2 border-t border-slate-200 text-sm font-bold">
              <span className={penaltyBill.confirmed ? 'text-emerald-800' : 'text-amber-800'}>
                ສະຖານະໃບບິນ:
              </span>
              <span className={penaltyBill.confirmed ? 'text-emerald-800' : 'text-amber-800'}>
                {statusText}
              </span>
            </div>
          </div>

          <div className="text-center text-[10px] text-slate-400 pt-1">
            ຂອບໃຈທີ່ໃຊ້ບໍລິການ {hotelName}
          </div>
        </div>

        {/* Actions */}
        <div className="print-hidden flex flex-wrap items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={() => {
              void publishCustomerDisplayPenaltyBill({
                penaltyBill,
                currency,
                hotelSettings,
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
              <span>ສົ່ງທາງ WhatsApp</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-rose-700 text-white text-xs font-semibold rounded-lg hover:bg-rose-800 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>ພິມໃບບິນປັບໃໝ / PDF</span>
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
