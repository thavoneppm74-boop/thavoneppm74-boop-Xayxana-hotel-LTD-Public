import { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Coffee,
  Maximize2,
  Minimize2,
  Monitor,
  Phone,
  QrCode,
  Receipt,
  ShoppingBag,
  Sparkles,
  UtensilsCrossed,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  BOOKING_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  formatMoney,
  type CurrencyCode,
  type PublicHotelInfo,
} from '../types/hotel';
import { db } from '../lib/firebase';
import {
  parseExtraChargeItemsFromNotes,
  readStoredCustomerDisplayBill,
  subscribeCustomerDisplayBill,
  type CustomerDisplayPayload,
} from '../lib/customerDisplay';

export function CustomerDisplayView() {
  const [payload, setPayload] = useState<CustomerDisplayPayload | null>(() =>
    readStoredCustomerDisplayBill()
  );
  const [liveHotelInfo, setLiveHotelInfo] = useState<PublicHotelInfo | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [bookingQrUrl, setBookingQrUrl] = useState('');

  useEffect(() => {
    const unsubBill = subscribeCustomerDisplayBill(
      (next) => {
        setPayload(next);
      },
      (connected) => {
        setCloudConnected(connected);
      }
    );

    const unsubHotel = onSnapshot(
      doc(db, 'publicHotelInfo', 'main'),
      (snap) => {
        if (snap.exists()) {
          setLiveHotelInfo(snap.data() as PublicHotelInfo);
        }
      },
      () => {
        // fallback to payload/default info silently
      }
    );

    const timer = window.setInterval(() => setNow(new Date()), 15000);
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      unsubBill();
      unsubHotel();
      window.clearInterval(timer);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const projectId = (
      (firebaseConfig as { projectId?: string }).projectId || 'xayxana-hotel-sonelay-ltd'
    ).trim();
    const firebaseAppBase = `https://${projectId}.firebaseapp.com`;
    const webAppBase = `https://${projectId}.web.app`;
    const currentOrigin = window.location.origin.replace(/\/+$/, '');
    const isLocalOrTemp =
      !currentOrigin ||
      currentOrigin.includes('run.app') ||
      currentOrigin.includes('localhost') ||
      currentOrigin.includes('127.0.0.1') ||
      currentOrigin.includes('googleusercontent');
    const publicOrigin =
      isLocalOrTemp || currentOrigin === webAppBase || currentOrigin === firebaseAppBase
        ? firebaseAppBase
        : currentOrigin;

    const onlineUrl = `${publicOrigin}/?section=booking`;
    void QRCode.toDataURL(onlineUrl, {
      width: 360,
      margin: 3,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#ffffff' },
    })
      .then((url) => setBookingQrUrl(url))
      .catch(() => setBookingQrUrl(''));
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // ignore if fullscreen blocked by browser/iframe
    }
  };

  // Prioritize live Firestore hotel info so changes in Settings reflect immediately
  const hotelName =
    liveHotelInfo?.hotelName || payload?.hotel?.hotelName || 'Xayxana Hotel LTD';
  const hotelAddress =
    liveHotelInfo?.address ||
    payload?.hotel?.hotelAddress ||
    'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ';
  const hotelPhone = liveHotelInfo?.phone || payload?.hotel?.hotelPhone || '020 22248543';
  const bankName = payload?.hotel?.bankName || '';
  const bankAccount = payload?.hotel?.bankAccount || '';
  const bankAccountName = payload?.hotel?.bankAccountName || '';
  const currency: CurrencyCode = payload?.currency ?? liveHotelInfo?.currency ?? 'LAK';

  const dateStr = now.toLocaleDateString('lo-LA', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const timeStr = now.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const activeBooking = payload?.mode === 'bill' ? payload.booking : undefined;
  const activeMinibar = payload?.mode === 'minibar' ? payload.minibarSale : undefined;
  const activePenalty = payload?.mode === 'penalty' ? payload.penaltyBill : undefined;
  const isCheckoutReady = payload?.mode === 'checkout_ready';
  const mealSummary = payload?.mealSummary;
  const pendingSettle = payload?.pendingSettleAmount ?? 0;

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-teal-950 to-slate-950 text-white flex flex-col">
      {/* Top Customer Screen Header */}
      <header className="border-b border-white/10 bg-white/5 backdrop-blur-md px-4 sm:px-8 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <img
            src="/pwa-192x192.png?v=2"
            alt={hotelName}
            className="w-11 h-11 rounded-2xl object-cover shadow-lg shrink-0 border border-white/25"
          />
          <div className="min-w-0">
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-white truncate">
              {hotelName}
            </h1>
            <p className="text-xs sm:text-sm text-teal-200/90 truncate">
              {hotelAddress} · ໂທ: {hotelPhone}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3 sm:gap-5">
          {cloudConnected && (
            <div className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold">
              <Wifi className="w-3.5 h-3.5" />
              <span>Real-time Sync ພ້ອມໃຊ້</span>
            </div>
          )}

          <div className="text-right">
            <div className="inline-flex items-center gap-1.5 text-lg sm:text-2xl font-mono font-bold text-amber-300 tabular-nums">
              <Clock className="w-4 h-4 sm:w-5 sm:h-5 text-amber-300" />
              <span>{timeStr}</span>
            </div>
            <div className="text-[11px] sm:text-xs text-slate-300">{dateStr}</div>
          </div>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold cursor-pointer transition-colors ${
              isFullscreen
                ? 'border border-white/20 bg-white/10 hover:bg-white/20 text-white'
                : 'bg-amber-400 hover:bg-amber-300 text-slate-950 shadow-md'
            }`}
            title={isFullscreen ? 'ອອກຈາກເຕັມຈໍ' : 'ລາກໄປຈໍ 2 ແລ້ວກົດ ເຕັມຈໍ (F11)'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 shrink-0" /> : <Maximize2 className="w-4 h-4 shrink-0" />}
            <span>{isFullscreen ? 'ຫຍໍ້ຈໍ' : 'ລາກໄປຈໍ 2 ແລ້ວກົດ ເຕັມຈໍ (F11)'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 p-4 sm:p-8 flex items-center justify-center">
        {activePenalty ? (
          (() => {
            const itemizedRows =
              activePenalty.items.length > 0
                ? activePenalty.items
                : [
                    {
                      id: 'default-penalty',
                      label:
                        activePenalty.penaltyAmount > 0
                          ? 'ຄ່າປັບໃໝຍົກເລີກຫ້ອງພັກ'
                          : 'ຍົກເລີກຫ້ອງພັກ (ບໍ່ມີຄ່າປັບໃໝ)',
                      detail: activePenalty.reason || 'ຍົກເລີກການພັກ',
                      amount: activePenalty.penaltyAmount,
                    },
                  ];
            const itemsSum = itemizedRows.reduce((s, item) => s + item.amount, 0);
            const adjustmentAmt =
              activePenalty.items.length > 0
                ? Math.max(0, activePenalty.penaltyAmount - itemsSum)
                : 0;
            const statusBadge = activePenalty.confirmed
              ? activePenalty.penaltyAmount > 0
                ? 'ຢືນຢັນປັບໃໝ & ຊຳລະຄົບແລ້ວ ✓'
                : 'ຢືນຢັນຍົກເລີກແລ້ວ ✓'
              : 'ລໍຖ້າຢືນຢັນປັບໃໝ / ຍົກເລີກ';

            return (
              <div className="w-full max-w-5xl rounded-3xl bg-white text-slate-900 shadow-2xl overflow-hidden border border-white/20">
                <div className="bg-gradient-to-r from-rose-700 via-rose-800 to-amber-800 text-white px-5 sm:px-8 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <AlertTriangle className="w-6 h-6 sm:w-7 sm:h-7 text-amber-200 shrink-0" />
                    <div>
                      <div className="text-base sm:text-xl font-bold">
                        ໃບບິນປັບໃໝ / ຍົກເລີກຫ້ອງພັກ (ລາຍລະອຽດປັບໃໝ)
                      </div>
                      <div className="text-xs sm:text-sm text-rose-100 font-mono">
                        ລະຫັດ: {activePenalty.bookingCode} · ຫ້ອງ {activePenalty.roomNumber} (ຊັ້ນ{' '}
                        {activePenalty.floorNumber})
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold ${
                      activePenalty.confirmed
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-amber-300 text-slate-950'
                    }`}
                  >
                    {activePenalty.confirmed ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                    <span>{statusBadge}</span>
                  </span>
                </div>

                {/* Guest & Reason Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 px-5 sm:px-8 py-4 bg-slate-50 border-b border-slate-200 text-xs sm:text-sm">
                  <div>
                    <div className="text-slate-500 text-xs">ຊື່ແຂກ</div>
                    <div className="font-bold text-slate-950 text-sm sm:text-base truncate">
                      {activePenalty.guestName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ຫ້ອງພັກ</div>
                    <div className="font-mono font-bold text-rose-900 text-sm sm:text-base">
                      ຫ້ອງ {activePenalty.roomNumber} (ຊັ້ນ {activePenalty.floorNumber})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ໄລຍະຈອງເດີມ</div>
                    <div className="font-mono font-semibold text-slate-800 text-xs sm:text-sm">
                      {activePenalty.checkInDate} → {activePenalty.checkOutDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ຊ່ອງທາງຮັບ / ຄືນເງິນ</div>
                    <div className="font-semibold text-slate-800 text-sm sm:text-base">
                      {PAYMENT_METHOD_LABELS[activePenalty.paymentMethod]}
                    </div>
                  </div>
                  {activePenalty.reason && (
                    <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200 text-xs sm:text-sm">
                      <span className="text-slate-500">ເຫດຜົນການປັບໃໝ / ຍົກເລີກ: </span>
                      <span className="font-bold text-rose-900">{activePenalty.reason}</span>
                    </div>
                  )}
                </div>

                {/* Two-Column Breakdown + Financial Summary */}
                <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 border border-rose-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-rose-50 border-b border-rose-200 text-rose-950">
                          <th className="text-left px-4 py-3 font-bold">ລາຍການລະອຽດປັບໃໝ</th>
                          <th className="text-right px-4 py-3 font-bold">ຈຳນວນເງິນ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {itemizedRows.map((item, idx) => (
                          <tr key={item.id || idx}>
                            <td className="px-4 py-3">
                              <div className="font-semibold text-slate-900">
                                {idx + 1}. {item.label}
                              </div>
                              {item.detail && (
                                <div className="text-xs text-slate-500 mt-0.5">{item.detail}</div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-rose-800 tabular-nums whitespace-nowrap">
                              {formatMoney(item.amount, currency)}
                            </td>
                          </tr>
                        ))}
                        {adjustmentAmt > 0 && (
                          <tr>
                            <td className="px-4 py-3 text-slate-700 font-medium">
                              ຄ່າປັບໃໝເພີ່ມເຕີມ / ສ່ວນຕ່າງ
                            </td>
                            <td className="px-4 py-3 text-right font-mono font-bold text-rose-800 tabular-nums whitespace-nowrap">
                              {formatMoney(adjustmentAmt, currency)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-2xl border-2 border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-amber-50/60 p-5 sm:p-6 space-y-3">
                      <div className="flex items-center justify-between text-sm text-slate-600">
                        <span>ຍອດຈອງເດີມ:</span>
                        <span className="font-mono font-semibold text-slate-900 tabular-nums">
                          {formatMoney(activePenalty.originalTotal, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm text-slate-700">
                        <span>ຊຳລະມາກ່ອນໜ້າ:</span>
                        <span className="font-mono font-bold text-slate-950 tabular-nums">
                          {formatMoney(activePenalty.originalPaid, currency)}
                        </span>
                      </div>
                      {(activePenalty.mealCharges ?? 0) > 0 && (
                        <div className="flex items-center justify-between gap-2 text-sm text-orange-700">
                          <div>
                            <span className="font-semibold">ຄ່າອາຫານ:</span>
                            {activePenalty.mealDetailText && (
                              <span className="text-xs text-orange-600 ml-1.5">
                                ({activePenalty.mealDetailText})
                              </span>
                            )}
                          </div>
                          <span className="font-mono font-semibold text-orange-700 tabular-nums shrink-0">
                            {formatMoney(activePenalty.mealCharges ?? 0, currency)}
                          </span>
                        </div>
                      )}
                      <div className="flex items-center justify-between text-base text-rose-800 font-bold">
                        <span>ຄ່າປັບໃໝລວມ:</span>
                        <span className="font-mono text-lg tabular-nums">
                          {formatMoney(activePenalty.penaltyAmount, currency)}
                        </span>
                      </div>
                      {activePenalty.refundAmount > 0 && (
                        <div className="flex items-center justify-between text-sm sm:text-base text-emerald-800 font-bold">
                          <span>ສົ່ງເງິນຄືນແຂກ:</span>
                          <span className="font-mono text-base sm:text-lg tabular-nums">
                            {formatMoney(activePenalty.refundAmount, currency)}
                          </span>
                        </div>
                      )}
                      {activePenalty.extraPenaltyCollected > 0 && (
                        <div className="flex items-center justify-between text-sm sm:text-base text-amber-900 font-bold">
                          <span>
                            {activePenalty.confirmed
                              ? 'ເກັບຄ່າປັບໃໝເພີ່ມແລ້ວ:'
                              : 'ຍອດປັບໃໝຕ້ອງຊຳລະເພີ່ມ:'}
                          </span>
                          <span className="font-mono text-base sm:text-lg tabular-nums">
                            {formatMoney(activePenalty.extraPenaltyCollected, currency)}
                          </span>
                        </div>
                      )}

                      <div className="pt-3 border-t-2 border-slate-200 space-y-1">
                        <div className="text-xs sm:text-sm font-semibold text-slate-600">
                          {activePenalty.confirmed
                            ? 'ສະຖານະການຢືນຢັນ'
                            : activePenalty.extraPenaltyCollected > 0
                            ? 'ຍອດປັບໃໝຄ້າງຊຳລະ (ລໍຖ້າຢືນຢັນ)'
                            : 'ສະຖານະໃບບິນປັບໃໝ'}
                        </div>
                        <div
                          className={`text-xl sm:text-3xl font-mono font-extrabold tracking-tight tabular-nums ${
                            activePenalty.confirmed
                              ? 'text-emerald-700'
                              : activePenalty.extraPenaltyCollected > 0
                              ? 'text-rose-600'
                              : 'text-amber-700'
                          }`}
                        >
                          {activePenalty.confirmed
                            ? statusBadge
                            : activePenalty.extraPenaltyCollected > 0
                            ? formatMoney(activePenalty.extraPenaltyCollected, currency)
                            : 'ລໍຖ້າພະນັກງານຢືນຢັນ'}
                        </div>
                      </div>
                    </div>

                    {bankAccount && !activePenalty.confirmed && activePenalty.extraPenaltyCollected > 0 && (
                      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs sm:text-sm space-y-1">
                        <div className="font-bold text-sky-950">ຂໍ້ມູນບັນຊີໂອນຊຳລະ:</div>
                        {bankName && <div className="text-slate-700">{bankName}</div>}
                        <div className="font-mono font-bold text-slate-950 text-base">
                          {bankAccount}
                        </div>
                        {bankAccountName && <div className="text-slate-600">{bankAccountName}</div>}
                      </div>
                    )}

                    <div className="text-center text-xs sm:text-sm text-slate-500 pt-1">
                      ຂອບໃຈທີ່ໃຊ້ບໍລິການ {hotelName} · ໂທ {hotelPhone}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : activeMinibar ? (
          (() => {
            const isPaid = activeMinibar.status === 'paid';
            const isChargedToRoom = activeMinibar.status === 'charged_to_room';
            const remaining = isPaid || isChargedToRoom ? 0 : activeMinibar.totalAmount;

            return (
              <div className="w-full max-w-5xl rounded-3xl bg-white text-slate-900 shadow-2xl overflow-hidden border border-white/20">
                <div className="bg-gradient-to-r from-amber-600 via-teal-700 to-emerald-800 text-white px-5 sm:px-8 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <ShoppingBag className="w-6 h-6 sm:w-7 sm:h-7 text-amber-200 shrink-0" />
                    <div>
                      <div className="text-base sm:text-xl font-bold">
                        ໃບບິນຂາຍເຄື່ອງມິນິມາກ (Real-time)
                      </div>
                      <div className="text-xs sm:text-sm text-amber-100 font-mono">
                        ລະຫັດ: {activeMinibar.saleCode} ·{' '}
                        {activeMinibar.customerType === 'guest' && activeMinibar.roomNumber
                          ? `ແຂກຫ້ອງ ${activeMinibar.roomNumber}`
                          : 'ລູກຄ້າພາຍນອກ (Walk-in)'}
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold ${
                      isPaid || isChargedToRoom
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-amber-300 text-slate-950'
                    }`}
                  >
                    {(isPaid || isChargedToRoom) && <CheckCircle2 className="w-4 h-4" />}
                    {isPaid
                      ? 'ຊຳລະຄົບແລ້ວ'
                      : isChargedToRoom
                      ? `ລົງບິນຫ້ອງ ${activeMinibar.roomNumber || ''} ແລ້ວ`
                      : activeMinibar.items.length === 0
                      ? 'ກຳລັງເປີດບິນຂາຍມິນິມາກ...'
                      : 'ກຳລັງຄິດໄລ່ · ລໍຖ້າຊຳລະ'}
                  </span>
                </div>

                {/* Customer Info */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 px-5 sm:px-8 py-4 bg-slate-50 border-b border-slate-200 text-xs sm:text-sm">
                  <div>
                    <div className="text-slate-500 text-xs">ລູກຄ້າ</div>
                    <div className="font-bold text-slate-950 text-sm sm:text-base truncate">
                      {activeMinibar.guestName || 'ລູກຄ້າທົ່ວໄປ'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ປະເພດລູກຄ້າ</div>
                    <div className="font-semibold text-teal-900 text-sm sm:text-base">
                      {activeMinibar.customerType === 'guest' && activeMinibar.roomNumber
                        ? `ແຂກພັກພາຍໃນ (ຫ້ອງ ${activeMinibar.roomNumber})`
                        : 'ລູກຄ້າພາຍນອກ'}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ຊ່ອງທາງຊຳລະ</div>
                    <div className="font-semibold text-slate-800 text-sm sm:text-base">
                      {isChargedToRoom
                        ? 'ລົງບິນຫ້ອງພັກ'
                        : PAYMENT_METHOD_LABELS[activeMinibar.paymentMethod] || 'ເງິນສົດ'}
                    </div>
                  </div>
                </div>

                {/* Items + Totals */}
                <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                          <th className="text-left px-4 py-3 font-semibold">ລາຍການສິນຄ້າ</th>
                          <th className="text-center px-3 py-3 font-semibold">ຈຳນວນ</th>
                          <th className="text-right px-3 py-3 font-semibold">ລາຄາ/ໜ່ວຍ</th>
                          <th className="text-right px-4 py-3 font-semibold">ລວມເປັນເງິນ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeMinibar.items.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="px-4 py-10 text-center text-slate-500">
                              ກຳລັງກຽມບິນຂາຍເຄື່ອງມິນິມາກ — ເມື່ອພະນັກງານກົດເລືອກສິນຄ້າ ລາຍການຈະສະແດງຂຶ້ນທີ່ນີ້ທັນທີ...
                            </td>
                          </tr>
                        ) : (
                          activeMinibar.items.map((item) => (
                            <tr key={item.id}>
                              <td className="px-4 py-3 font-semibold text-slate-900">
                                {item.name}
                              </td>
                              <td className="px-3 py-3 text-center font-mono font-bold text-slate-800 whitespace-nowrap">
                                ×{item.qty}
                              </td>
                              <td className="px-3 py-3 text-right font-mono text-slate-600 tabular-nums whitespace-nowrap">
                                {formatMoney(item.unitPrice, currency)}
                              </td>
                              <td className="px-4 py-3 text-right font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                                {formatMoney(item.total, currency)}
                              </td>
                            </tr>
                          ))
                        )}
                        {activeMinibar.discount > 0 && (
                          <tr className="bg-teal-50/40 text-teal-800">
                            <td colSpan={3} className="px-4 py-2.5 font-semibold">
                              ສ່ວນຫຼຸດ
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                              -{formatMoney(activeMinibar.discount, currency)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-2xl border-2 border-teal-200 bg-gradient-to-br from-slate-50 via-white to-teal-50/70 p-5 sm:p-6 space-y-3">
                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
                        <span>ຈຳນວນສິນຄ້າທັງໝົດ:</span>
                        <span className="font-mono font-bold text-slate-800">
                          {activeMinibar.items.reduce((sum, i) => sum + i.qty, 0)} ຊິ້ນ ({activeMinibar.items.length} ລາຍການ)
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm sm:text-base text-slate-700">
                        <span>ລວມຍ່ອຍ:</span>
                        <span className="font-mono font-bold text-slate-900 tabular-nums">
                          {formatMoney(activeMinibar.subtotal, currency)}
                        </span>
                      </div>
                      {activeMinibar.discount > 0 && (
                        <div className="flex items-center justify-between text-sm sm:text-base text-teal-700">
                          <span>ສ່ວນຫຼຸດ:</span>
                          <span className="font-mono font-bold tabular-nums">
                            -{formatMoney(activeMinibar.discount, currency)}
                          </span>
                        </div>
                      )}
                      <div className="pt-3 border-t-2 border-slate-200 space-y-1">
                        <div className="text-xs sm:text-sm font-semibold text-slate-600">
                          {isPaid || isChargedToRoom ? 'ສະຖານະການຊຳລະ' : 'ຍອດທີ່ຕ້ອງຊຳລະ'}
                        </div>
                        <div
                          className={`text-2xl sm:text-4xl font-mono font-extrabold tracking-tight tabular-nums ${
                            isPaid || isChargedToRoom
                              ? 'text-emerald-700'
                              : remaining > 0
                              ? 'text-rose-600'
                              : 'text-slate-900'
                          }`}
                        >
                          {isChargedToRoom
                            ? 'ລົງບິນຫ້ອງແລ້ວ ✓'
                            : isPaid
                            ? 'ຊຳລະຄົບແລ້ວ ✓'
                            : formatMoney(remaining, currency)}
                        </div>
                      </div>
                    </div>

                    {bankAccount && !isChargedToRoom && (
                      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs sm:text-sm space-y-1">
                        <div className="font-bold text-sky-950">ຂໍ້ມູນບັນຊີໂອນຊຳລະ:</div>
                        {bankName && <div className="text-slate-700">{bankName}</div>}
                        <div className="font-mono font-bold text-slate-950 text-base">
                          {bankAccount}
                        </div>
                        {bankAccountName && (
                          <div className="text-slate-600">{bankAccountName}</div>
                        )}
                      </div>
                    )}

                    <div className="text-center text-xs sm:text-sm text-slate-500 pt-1">
                      ຂອບໃຈທີ່ໃຊ້ບໍລິການ {hotelName} · ໂທ {hotelPhone}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        ) : isCheckoutReady ? (
          <div className="w-full max-w-4xl rounded-3xl bg-white text-slate-900 shadow-2xl overflow-hidden border border-white/20">
            <div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 text-white px-6 sm:px-8 py-5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Receipt className="w-7 h-7 text-amber-300 shrink-0" />
                <div>
                  <div className="text-lg sm:text-2xl font-bold">
                    ໜ້າຈໍກຽມສະແດງໃບບິນ Check-Out ຫ້ອງພັກ
                  </div>
                  <div className="text-xs sm:text-sm text-teal-100">
                    ກຳລັງລໍຖ້າພະນັກງານເລືອກຫ້ອງເພື່ອສະແດງລາຍລະອຽດບິນ...
                  </div>
                </div>
              </div>
              <span className="px-3.5 py-1.5 rounded-xl bg-amber-300 text-slate-950 text-xs sm:text-sm font-bold">
                ກຽມ Check-Out
              </span>
            </div>
            <div className="p-8 sm:p-12 text-center space-y-3">
              <div className="w-16 h-16 mx-auto rounded-2xl bg-teal-50 border border-teal-200 text-teal-700 flex items-center justify-center">
                <Receipt className="w-8 h-8" />
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900">
                ພ້ອມສະແດງບິນ Check-Out ຫ້ອງພັກທັນທີ
              </h2>
              <p className="text-sm text-slate-600 max-w-xl mx-auto">
                ເມື່ອພະນັກງານກົດ <strong>Check-Out</strong> ຫ້ອງໃດ ລາຍລະອຽດຄ່າຫ້ອງ, ຄ່າອາຫານ, ມິນິມາກ ແລະ ຍອດທີ່ຕ້ອງຊຳລະຂອງຫ້ອງນັ້ນຈະສະແດງຂຶ້ນທີ່ໜ້າຈໍນີ້ທັນທີກ່ອນພິມໃບບິນ.
              </p>
              <div className="text-xs text-slate-500 pt-2">
                {hotelName} · ໂທ: <span className="font-mono font-semibold">{hotelPhone}</span>
              </div>
            </div>
          </div>
        ) : !activeBooking ? (
          <div className="w-full max-w-5xl rounded-3xl border border-white/15 bg-white/10 backdrop-blur-md p-6 sm:p-10 shadow-2xl grid grid-cols-1 md:grid-cols-12 gap-6 sm:gap-8 items-center">
            <div className="md:col-span-8 space-y-5">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-teal-400/20 border border-teal-300/30 text-teal-200 text-xs sm:text-sm font-semibold">
                <Monitor className="w-4 h-4" />
                <span>ຈໍບິນລູກຄ້າ (HDMI / USB-C &amp; Wi-Fi Real-time)</span>
              </div>
              <h2 className="text-2xl sm:text-4xl font-bold leading-snug text-white">
                ຍິນດີຕ້ອນຮັບສູ່ {hotelName}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl bg-white/10 border border-teal-300/30 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                    <Receipt className="w-4 h-4" />
                    <span>ບິນ Check-Out ຫ້ອງພັກ</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    ເມື່ອພະນັກງານກົດ Check-Out ຫ້ອງໃດ ລາຍລະອຽດບິນຫ້ອງນັ້ນ ແລະ ຍອດຕ້ອງຊຳລະຈະຂຶ້ນສະແດງທັນທີກ່ອນພິມໃບບິນ.
                  </p>
                </div>
                <div className="rounded-2xl bg-white/10 border border-amber-300/30 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-sm font-bold text-amber-300">
                    <ShoppingBag className="w-4 h-4" />
                    <span>ບິນຂາຍເຄື່ອງມິນິມາກ (Real-time)</span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    ເມື່ອພະນັກງານກົດຂາຍສິນຄ້າ ລາຍການສິນຄ້າ · ຈຳນວນ · ລາຄາ ແລະ ຍອດລວມ ຈະສະແດງຂຶ້ນແບບ Real-time ທັນທີ.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-1 text-xs sm:text-sm text-teal-200">
                <span className="inline-flex items-center gap-1.5">
                  <Phone className="w-4 h-4 text-amber-300" />
                  <span className="font-mono font-semibold">{hotelPhone}</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-amber-300" />
                  <span>ບໍລິການຫ້ອງພັກ · ມິນິມາກ · ຫ້ອງປະຊຸມ · ອາຫານ</span>
                </span>
              </div>
            </div>

            <div className="md:col-span-4 flex flex-col items-center justify-center rounded-2xl bg-white text-slate-900 p-5 text-center space-y-2.5 shadow-lg">
              {bookingQrUrl ? (
                <img
                  src={bookingQrUrl}
                  alt="QR ຈອງຫ້ອງອອນລາຍ"
                  className="w-36 h-36 sm:w-44 sm:h-44 rounded-lg"
                />
              ) : (
                <QrCode className="w-28 h-28 text-slate-400" />
              )}
              <div className="text-xs font-bold text-slate-900">ສະແກນເພື່ອເບິ່ງຫ້ອງ &amp; ຈອງອອນລາຍ</div>
              <div className="text-[11px] text-slate-500">{hotelName}</div>
            </div>
          </div>
        ) : (
          (() => {
            const billConfirmed = Boolean(
              typeof payload?.isConfirmed === 'boolean'
                ? payload.isConfirmed
                : activeBooking.status === 'checked_out'
            );
            const roomRentOnly = activeBooking.nights * activeBooking.nightlyRate;
            const mealAmt = activeBooking.mealCharges ?? 0;
            const otherExtra = Math.max(0, (activeBooking.extraCharges ?? 0) - mealAmt);
            const extraDetailItems = parseExtraChargeItemsFromNotes(activeBooking.notes);
            const extraItemsSum = extraDetailItems.reduce((s, item) => s + item.amount, 0);
            const otherExtraRemainder = Math.max(0, otherExtra - extraItemsSum);
            const discountAmt = activeBooking.discountAmount ?? 0;
            const effectivePaid =
              activeBooking.paidAmount + (billConfirmed ? Math.max(0, pendingSettle) : 0);
            const remainingDue = Math.max(0, activeBooking.totalAmount - effectivePaid);
            const breakfast = mealSummary?.breakfast;
            const lunch = mealSummary?.lunch;
            const dinner = mealSummary?.dinner;
            const loggedMealsSum =
              (breakfast?.charge ?? 0) + (lunch?.charge ?? 0) + (dinner?.charge ?? 0);
            const mealAdjustment = Math.max(0, mealAmt - loggedMealsSum);

            return (
              <div className="w-full max-w-5xl rounded-3xl bg-white text-slate-900 shadow-2xl overflow-hidden border border-white/20">
                {/* Bill Title Strip */}
                <div className="bg-gradient-to-r from-teal-700 via-emerald-700 to-teal-800 text-white px-5 sm:px-8 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Receipt className="w-6 h-6 sm:w-7 sm:h-7 text-amber-300 shrink-0" />
                    <div>
                      <div className="text-base sm:text-xl font-bold">
                        ລາຍລະອຽດໃບບິນ Check-Out / ສະຫຼຸບຄ່າໃຊ້ຈ່າຍ
                      </div>
                      <div className="text-xs sm:text-sm text-teal-100 font-mono">
                        ລະຫັດບິນ: {activeBooking.bookingCode} · ຫ້ອງ {activeBooking.roomNumber} (ຊັ້ນ{' '}
                        {activeBooking.floorNumber})
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs sm:text-sm font-bold ${
                      billConfirmed && remainingDue === 0
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-amber-300 text-slate-950'
                    }`}
                  >
                    {billConfirmed && remainingDue === 0 ? (
                      <CheckCircle2 className="w-4 h-4" />
                    ) : (
                      <Clock className="w-4 h-4" />
                    )}
                    {billConfirmed && remainingDue === 0
                      ? 'ຊຳລະຄົບແລ້ວ'
                      : !billConfirmed
                      ? remainingDue > 0
                        ? 'ລໍຖ້າຊຳລະ & ຢືນຢັນ Check-Out'
                        : 'ລໍຖ້າຢືນຢັນ Check-Out'
                      : BOOKING_STATUS_LABELS[activeBooking.status]}
                  </span>
                </div>

                {/* Guest Info Bar */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4 px-5 sm:px-8 py-4 bg-slate-50 border-b border-slate-200 text-xs sm:text-sm">
                  <div>
                    <div className="text-slate-500 text-xs">ຊື່ແຂກ</div>
                    <div className="font-bold text-slate-950 text-sm sm:text-base truncate">
                      {activeBooking.guestName}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ຫ້ອງພັກ</div>
                    <div className="font-mono font-bold text-teal-900 text-sm sm:text-base">
                      ຫ້ອງ {activeBooking.roomNumber} (ຊັ້ນ {activeBooking.floorNumber})
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ວັນທີເຂົ້າ → ອອກ</div>
                    <div className="font-mono font-semibold text-slate-800 text-xs sm:text-sm">
                      {activeBooking.checkInDate} → {activeBooking.checkOutDate}
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-500 text-xs">ຈຳນວນ</div>
                    <div className="font-semibold text-slate-800 text-sm sm:text-base">
                      {activeBooking.nights} ຄືນ · {activeBooking.guestsCount} ຄົນ
                    </div>
                  </div>
                </div>

                {/* Two-Column Breakdown + Financial Summary */}
                <div className="p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7 border border-slate-200 rounded-2xl overflow-hidden">
                    <table className="w-full text-xs sm:text-sm">
                      <thead>
                        <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                          <th className="text-left px-4 py-3 font-semibold">ລາຍການ</th>
                          <th className="text-center px-3 py-3 font-semibold">ຈຳນວນ</th>
                          <th className="text-right px-4 py-3 font-semibold">ເປັນເງິນ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        <tr>
                          <td className="px-4 py-3">
                            <div className="font-semibold text-slate-900">
                              ຄ່າຫ້ອງພັກ ຫ້ອງ {activeBooking.roomNumber}
                            </div>
                            <div className="text-xs text-slate-500 font-mono">
                              {formatMoney(activeBooking.nightlyRate, currency)} / ຄືນ
                            </div>
                          </td>
                          <td className="px-3 py-3 text-center font-mono text-slate-700 whitespace-nowrap">
                            {activeBooking.nights} ຄືນ
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold text-slate-950 tabular-nums whitespace-nowrap">
                            {formatMoney(roomRentOnly, currency)}
                          </td>
                        </tr>

                        {(mealAmt > 0 ||
                          activeBooking.includeBreakfast ||
                          activeBooking.includeLunch ||
                          activeBooking.includeDinner ||
                          (mealSummary?.totalPortions ?? 0) > 0) && (
                          <>
                            <tr className="bg-amber-50/60">
                              <td colSpan={3} className="px-4 py-2 text-xs font-bold text-amber-950">
                                ລາຍການອາຫານ (ລວມ {mealSummary?.totalPortions ?? 0} ຄັ້ງ)
                              </td>
                            </tr>
                            {[
                              {
                                key: 'b',
                                label: 'ເຂົ້າເຊົ້າ',
                                icon: Coffee,
                                data: breakfast,
                                freeFlag: activeBooking.freeBreakfast,
                              },
                              {
                                key: 'l',
                                label: 'ເຂົ້າທ່ຽງ (ສວຍ)',
                                icon: UtensilsCrossed,
                                data: lunch,
                                freeFlag: activeBooking.freeLunch,
                              },
                              {
                                key: 'd',
                                label: 'ເຂົ້າແລງ',
                                icon: UtensilsCrossed,
                                data: dinner,
                                freeFlag: activeBooking.freeDinner,
                              },
                            ].map((row) => {
                              const Icon = row.icon;
                              const portions = row.data?.portions ?? 0;
                              const isFree = row.data?.isFreeAll ?? Boolean(row.freeFlag);
                              const charge = row.data?.charge ?? 0;
                              return (
                                <tr key={row.key}>
                                  <td className="px-4 py-2.5 pl-6">
                                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-800">
                                      <Icon className="w-3.5 h-3.5 text-slate-500" />
                                      <span>{row.label}</span>
                                    </span>
                                  </td>
                                  <td className="px-3 py-2.5 text-center font-mono text-slate-700">
                                    {portions} ຄັ້ງ
                                  </td>
                                  <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                                    {portions === 0
                                      ? formatMoney(0, currency)
                                      : isFree
                                      ? 'ຟຣີ'
                                      : formatMoney(charge, currency)}
                                  </td>
                                </tr>
                              );
                            })}
                            {mealAdjustment > 0 && (
                              <tr>
                                <td className="px-4 py-2.5 pl-6 text-slate-700">
                                  ຄ່າອາຫານເພີ່ມເຕີມ
                                </td>
                                <td className="px-3 py-2.5 text-center text-slate-500">—</td>
                                <td className="px-4 py-2.5 text-right font-mono tabular-nums">
                                  {formatMoney(mealAdjustment, currency)}
                                </td>
                              </tr>
                            )}
                          </>
                        )}

                        {otherExtra > 0 && (
                          <>
                            {extraDetailItems.length > 0 ? (
                              <>
                                <tr className="bg-rose-50/60">
                                  <td colSpan={3} className="px-4 py-2 text-xs font-bold text-rose-950">
                                    ລາຍລະອຽດຄ່າບໍລິການເພີ່ມ / ຄ່າປັບໃໝ ({extraDetailItems.length} ລາຍການ)
                                  </td>
                                </tr>
                                {extraDetailItems.map((item, idx) => (
                                  <tr key={`${item.label}-${idx}`}>
                                    <td className="px-4 py-2.5 pl-6 font-medium text-slate-900">
                                      {idx + 1}. {item.label}
                                    </td>
                                    <td className="px-3 py-2.5 text-center text-slate-500">1 ລາຍການ</td>
                                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                                      {formatMoney(item.amount, currency)}
                                    </td>
                                  </tr>
                                ))}
                                {otherExtraRemainder > 0 && (
                                  <tr>
                                    <td className="px-4 py-2.5 pl-6 font-medium text-slate-700">
                                      ຄ່າບໍລິການອື່ນໆ / ມິນິບາ
                                    </td>
                                    <td className="px-3 py-2.5 text-center text-slate-500">ລວມ</td>
                                    <td className="px-4 py-2.5 text-right font-mono font-semibold tabular-nums whitespace-nowrap">
                                      {formatMoney(otherExtraRemainder, currency)}
                                    </td>
                                  </tr>
                                )}
                              </>
                            ) : (
                              <tr>
                                <td className="px-4 py-3 font-medium text-slate-900">
                                  ຄ່າບໍລິການອື່ນໆ / ມິນິບາ / ປັບໃໝ
                                </td>
                                <td className="px-3 py-3 text-center text-slate-500">ລວມ</td>
                                <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                                  {formatMoney(otherExtra, currency)}
                                </td>
                              </tr>
                            )}
                          </>
                        )}

                        {discountAmt > 0 && (
                          <tr className="bg-teal-50/40 text-teal-800">
                            <td className="px-4 py-2.5 font-semibold">ສ່ວນຫຼຸດ</td>
                            <td className="px-3 py-2.5 text-center">—</td>
                            <td className="px-4 py-2.5 text-right font-mono font-bold tabular-nums">
                              -{formatMoney(discountAmt, currency)}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* Right: Big Clear Payment Summary */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="rounded-2xl border-2 border-teal-200 bg-gradient-to-br from-slate-50 via-white to-teal-50/70 p-5 sm:p-6 space-y-3">
                      <div className="flex items-center justify-between text-sm sm:text-base text-slate-700">
                        <span>ຍອດລວມທັງໝົດ:</span>
                        <span className="font-mono font-bold text-slate-950 text-base sm:text-lg tabular-nums">
                          {formatMoney(activeBooking.totalAmount, currency)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-sm sm:text-base text-emerald-800 font-medium">
                        <span>ຊຳລະແລ້ວ:</span>
                        <span className="font-mono font-bold text-base sm:text-lg tabular-nums">
                          {formatMoney(effectivePaid, currency)}
                        </span>
                      </div>

                      <div className="pt-3 border-t-2 border-slate-200 space-y-1">
                        <div className="text-xs sm:text-sm font-semibold text-slate-600">
                          {remainingDue > 0
                            ? 'ຍອດຄົງເຫຼືອຕ້ອງຊຳລະ'
                            : billConfirmed
                            ? 'ສະຖານະການຊຳລະ'
                            : 'ສະຖານະກວດສອບກ່ອນ Check-Out'}
                        </div>
                        <div
                          className={`text-2xl sm:text-4xl font-mono font-extrabold tracking-tight tabular-nums ${
                            remainingDue > 0
                              ? 'text-rose-600'
                              : billConfirmed
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {remainingDue > 0
                            ? formatMoney(remainingDue, currency)
                            : billConfirmed
                            ? 'ຊຳລະຄົບແລ້ວ ✓'
                            : 'ລໍຖ້າພະນັກງານຢືນຢັນ'}
                        </div>
                        {!billConfirmed && (
                          <div className="text-xs text-amber-800 font-medium pt-0.5">
                            {remainingDue > 0
                              ? 'ກະລຸນາຊຳລະຍອດຄົງເຫຼືອ ແລະ ລໍຖ້າພະນັກງານກົດຢືນຢັນ Check-Out'
                              : 'ກຳລັງກວດສອບໃບບິນ — ລໍຖ້າພະນັກງານກົດຢືນຢັນ Check-Out'}
                          </div>
                        )}
                      </div>
                    </div>

                    {bankAccount && (
                      <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 text-xs sm:text-sm space-y-1">
                        <div className="font-bold text-sky-950">ຂໍ້ມູນບັນຊີໂອນຊຳລະ:</div>
                        {bankName && <div className="text-slate-700">{bankName}</div>}
                        <div className="font-mono font-bold text-slate-950 text-base">
                          {bankAccount}
                        </div>
                        {bankAccountName && (
                          <div className="text-slate-600">{bankAccountName}</div>
                        )}
                      </div>
                    )}

                    <div className="text-center text-xs sm:text-sm text-slate-500 pt-1">
                      ຂອບໃຈທີ່ໃຊ້ບໍລິການ {hotelName} · ໂທ {hotelPhone}
                    </div>
                  </div>
                </div>
              </div>
            );
          })()
        )}
      </main>
    </div>
  );
}
