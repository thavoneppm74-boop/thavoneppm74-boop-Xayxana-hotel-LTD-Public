import { useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  Check,
  CheckCircle2,
  Copy,
  CreditCard,
  ExternalLink,
  Film,
  Globe,
  HelpCircle,
  Maximize2,
  Monitor,
  Plus,
  Printer,
  QrCode,
  Receipt,
  RefreshCw,
  ShoppingBag,
  Trash2,
  Tv,
  UserCheck,
  Users,
  Wifi,
} from 'lucide-react';
import QRCode from 'qrcode';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  PAYMENT_METHOD_LABELS,
  formatMoney,
  getTodayISO,
  type Booking,
  type CurrencyCode,
  type HotelSettings,
  type MealLog,
  type PaymentMethod,
} from '../types/hotel';
import { addExtraChargeToBooking, createTransaction } from '../lib/hotelService';
import {
  clearCustomerDisplayBill,
  publishCustomerDisplayBill,
  publishCustomerDisplayCheckoutReady,
  publishCustomerDisplayMinibar,
  publishVideoDisplayConfig,
  readStoredVideoDisplayConfig,
  type CustomerDisplayMinibarItem,
  type HotelVideoDisplayConfig,
} from '../lib/customerDisplay';
import { DraggableModal } from './DraggableModal';
import { FormattedNumberInput } from './FormattedNumberInput';

interface CatalogProduct {
  id: string;
  name: string;
  price: number;
  category: string;
}

const DEFAULT_MINIMART_CATALOG: CatalogProduct[] = [
  { id: 'water_s', name: 'ນ້ຳດື່ມຂວດນ້ອຍ', price: 10000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'water_l', name: 'ນ້ຳດື່ມຂວດໃຫຍ່', price: 15000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'beerlao_can', name: 'ເບຍລາວ (ກະປ໋ອງ)', price: 25000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'beerlao_btl', name: 'ເບຍລາວ (ຂວດໃຫຍ່)', price: 30000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'soft_drink', name: 'ນ້ຳອັດລົມ (Pepsi / Coke / 7Up)', price: 15000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'energy_drink', name: 'ເຄື່ອງດື່ມຊູກຳລັງ', price: 15000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'coffee_tea', name: 'ກາເຟ / ຊາ ຮ້ອນ-ເຢັນ', price: 25000, category: 'ເຄື່ອງດື່ມ' },
  { id: 'noodle_cup', name: 'ໝີ່ກຶ່ງສຳເລັດຮູບ (ຈອກ)', price: 15000, category: 'ຂະໜົມ & ອາຫານ' },
  { id: 'snack_pack', name: 'ຂະໜົມຂົບຄ້ຽວ / ຖົ່ວ', price: 20000, category: 'ຂະໜົມ & ອາຫານ' },
  { id: 'toothbrush', name: 'ຊຸດແປງສີຟັນ / ຂອງໃຊ້ສ່ວນຕົວ', price: 15000, category: 'ຂອງໃຊ້' },
];

const CATALOG_STORAGE_KEY = 'model_app_hotel_minibar_catalog_v1';

function loadCatalog(): CatalogProduct[] {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return DEFAULT_MINIMART_CATALOG;
    const parsed = JSON.parse(raw) as CatalogProduct[];
    if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    return DEFAULT_MINIMART_CATALOG;
  } catch {
    return DEFAULT_MINIMART_CATALOG;
  }
}

interface CustomerBillingHubModalProps {
  open: boolean;
  onClose: () => void;
  bookings: Booking[];
  mealLogs: MealLog[];
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
  uid: string;
  userName: string;
  staffUids: string[];
  activeBuildingId?: string;
  onGoToBookings?: () => void;
}

type HubTab = 'minimart' | 'checkout' | 'screens' | 'guide';

export function CustomerBillingHubModal({
  open,
  onClose,
  bookings,
  mealLogs,
  currency,
  hotelSettings,
  uid,
  userName,
  staffUids,
  activeBuildingId,
  onGoToBookings,
}: CustomerBillingHubModalProps) {
  const [activeTab, setActiveTab] = useState<HubTab>('minimart');

  // Minimart POS state
  const [catalog, setCatalog] = useState<CatalogProduct[]>(() => loadCatalog());
  const [customerType, setCustomerType] = useState<'guest' | 'walkin'>('walkin');
  const [selectedBookingId, setSelectedBookingId] = useState('');
  const [walkinName, setWalkinName] = useState('ລູກຄ້າພາຍນອກ');
  const [settlementMode, setSettlementMode] = useState<'pay_now' | 'charge_to_room'>('pay_now');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [discount, setDiscount] = useState(0);
  const [cart, setCart] = useState<CustomerDisplayMinibarItem[]>([]);
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState(0);
  const [saveToCatalog, setSaveToCatalog] = useState(false);
  const [savingSale, setSavingSale] = useState(false);
  const [showConfirmMinimartPopup, setShowConfirmMinimartPopup] = useState(false);
  const [saleCode, setSaleCode] = useState(() => `MM-${Date.now().toString().slice(-6)}`);
  const [lastCompletedReceipt, setLastCompletedReceipt] = useState<{
    saleCode: string;
    guestName: string;
    roomNumber?: string;
    items: CustomerDisplayMinibarItem[];
    subtotal: number;
    discount: number;
    totalAmount: number;
    statusLabel: string;
    dateLabel: string;
  } | null>(null);

  // Room Check-Out quick bill push state
  const [pushedCheckoutId, setPushedCheckoutId] = useState<string | null>(null);

  // Screen 2 & Screen 3 wireless/video config state
  const projectId = (
    (firebaseConfig as { projectId?: string }).projectId || 'model-apps-all-hotel'
  ).trim();
  const firebaseAppBase = `https://${projectId}.firebaseapp.com`;
  const webAppBase = `https://${projectId}.web.app`;
  const currentOrigin =
    typeof window !== 'undefined' ? window.location.origin.replace(/\/+$/, '') : firebaseAppBase;
  const isLocalOrTempOrigin =
    !currentOrigin ||
    currentOrigin.includes('run.app') ||
    currentOrigin.includes('localhost') ||
    currentOrigin.includes('127.0.0.1') ||
    currentOrigin.includes('googleusercontent');
  const isCustomPublicOrigin =
    !isLocalOrTempOrigin && currentOrigin !== firebaseAppBase && currentOrigin !== webAppBase;

  const [qrDomainMode, setQrDomainMode] = useState<'firebaseapp' | 'webapp' | 'current'>(() =>
    isCustomPublicOrigin ? 'current' : 'firebaseapp'
  );
  const [qrScreen2, setQrScreen2] = useState('');
  const [qrScreen3, setQrScreen3] = useState('');
  const [enlargedQr, setEnlargedQr] = useState<{
    title: string;
    subtitle: string;
    url: string;
    dataUrl: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [videoConfig, setVideoConfig] = useState<HotelVideoDisplayConfig>(() =>
    readStoredVideoDisplayConfig()
  );
  const [savingVideo, setSavingVideo] = useState(false);

  // Unified feedback banner & live Screen 2 status indicator
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [needsRulesHint, setNeedsRulesHint] = useState(false);
  const [screen2LiveLabel, setScreen2LiveLabel] = useState('ພ້ອມສະແດງບິນ');
  const [screen2CloudOk, setScreen2CloudOk] = useState(false);
  const [screen2ManuallyCleared, setScreen2ManuallyCleared] = useState(false);

  const effectiveOrigin =
    qrDomainMode === 'webapp'
      ? webAppBase
      : qrDomainMode === 'current' && !isLocalOrTempOrigin
      ? currentOrigin
      : firebaseAppBase;

  const screen2Url = `${effectiveOrigin}/?display=customer`;
  const screen3Url = `${effectiveOrigin}/?display=video`;

  const checkedInBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'checked_in')
        .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })),
    [bookings]
  );

  const selectedBooking = useMemo(
    () => checkedInBookings.find((b) => b.id === selectedBookingId) || null,
    [checkedInBookings, selectedBookingId]
  );

  useEffect(() => {
    if (!open) return;
    setVideoConfig(readStoredVideoDisplayConfig());
    setFeedback(null);
    setScreen2ManuallyCleared(false);
    setEnlargedQr(null);
  }, [open]);

  useEffect(() => {
    if (customerType === 'guest' && !selectedBookingId && checkedInBookings.length > 0) {
      setSelectedBookingId(checkedInBookings[0].id);
    }
    if (customerType === 'walkin' && settlementMode === 'charge_to_room') {
      setSettlementMode('pay_now');
    }
  }, [customerType, selectedBookingId, checkedInBookings, settlementMode]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const qrOptions = {
      width: 520,
      margin: 3,
      errorCorrectionLevel: 'M' as const,
      color: { dark: '#000000', light: '#ffffff' },
    };

    void QRCode.toDataURL(screen2Url, qrOptions)
      .then((url) => {
        if (!cancelled) setQrScreen2(url);
      })
      .catch(() => {
        if (!cancelled) setQrScreen2('');
      });

    void QRCode.toDataURL(screen3Url, qrOptions)
      .then((url) => {
        if (!cancelled) setQrScreen3(url);
      })
      .catch(() => {
        if (!cancelled) setQrScreen3('');
      });

    return () => {
      cancelled = true;
    };
  }, [open, screen2Url, screen3Url]);

  const subtotal = useMemo(() => cart.reduce((s, item) => s + item.total, 0), [cart]);
  const safeDiscount = Math.min(Math.max(0, discount), subtotal);
  const totalAmount = Math.max(0, subtotal - safeDiscount);

  // REAL-TIME auto-switch Screen 2 immediately when opening/switching Minimart or Check-Out tab!
  useEffect(() => {
    if (!open || screen2ManuallyCleared) return;

    if (activeTab === 'minimart') {
      // Do not overwrite the just-paid green receipt on Screen 2 until staff starts adding new items
      if (cart.length === 0 && lastCompletedReceipt) return;

      void publishCustomerDisplayMinibar({
        currency,
        hotelSettings,
        minibarSale: {
          saleCode,
          customerType,
          roomNumber: customerType === 'guest' ? selectedBooking?.roomNumber : undefined,
          guestName:
            customerType === 'guest'
              ? selectedBooking?.guestName || 'ແຂກພາຍໃນ'
              : walkinName.trim() || 'ລູກຄ້າພາຍນອກ',
          items: cart,
          subtotal,
          discount: safeDiscount,
          totalAmount,
          paidAmount: 0,
          paymentMethod,
          status: 'draft',
        },
      }).then((res) => {
        setScreen2CloudOk(res.cloudSynced);
        if (res.needsRulesDeploy) setNeedsRulesHint(true);
        setScreen2LiveLabel(
          cart.length === 0
            ? 'ບິນຂາຍມິນິມາກ (ກຽມເພີ່ມສິນຄ້າ)'
            : `ບິນຂາຍມິນິມາກ (${cart.reduce((s, i) => s + i.qty, 0)} ຊິ້ນ · ${formatMoney(totalAmount, currency)})`
        );
      });
      return;
    }

    if (activeTab === 'checkout') {
      const activePushed = pushedCheckoutId
        ? checkedInBookings.find((b) => b.id === pushedCheckoutId)
        : null;
      if (activePushed) {
        void publishCustomerDisplayBill({
          booking: activePushed,
          mealLogs,
          currency,
          hotelSettings,
          pendingSettleAmount: 0,
          isConfirmed: activePushed.status === 'checked_out',
        }).then((res) => {
          setScreen2CloudOk(res.cloudSynced);
          if (res.needsRulesDeploy) setNeedsRulesHint(true);
          setScreen2LiveLabel(`ບິນ Check-Out ຫ້ອງ ${activePushed.roomNumber}`);
        });
      } else {
        void publishCustomerDisplayCheckoutReady(hotelSettings, currency).then((res) => {
          setScreen2CloudOk(res.cloudSynced);
          if (res.needsRulesDeploy) setNeedsRulesHint(true);
          setScreen2LiveLabel('ກຽມສະແດງບິນ Check-Out ຫ້ອງພັກ');
        });
      }
    }
  }, [
    open,
    activeTab,
    cart,
    lastCompletedReceipt,
    saleCode,
    customerType,
    selectedBooking,
    walkinName,
    subtotal,
    safeDiscount,
    totalAmount,
    paymentMethod,
    currency,
    hotelSettings,
    pushedCheckoutId,
    checkedInBookings,
    mealLogs,
    screen2ManuallyCleared,
  ]);

  const addProductToCart = (product: { id: string; name: string; price: number }) => {
    setFeedback(null);
    setLastCompletedReceipt(null);
    setScreen2ManuallyCleared(false);
    setCart((prev) => {
      const existing = prev.find((item) => item.id === product.id);
      if (existing) {
        return prev.map((item) =>
          item.id === product.id
            ? { ...item, qty: item.qty + 1, total: (item.qty + 1) * item.unitPrice }
            : item
        );
      }
      return [
        ...prev,
        {
          id: product.id,
          name: product.name,
          qty: 1,
          unitPrice: product.price,
          total: product.price,
        },
      ];
    });
  };

  const updateCartQty = (id: string, delta: number) => {
    setLastCompletedReceipt(null);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.id !== id) return item;
          const nextQty = item.qty + delta;
          if (nextQty <= 0) return null;
          return { ...item, qty: nextQty, total: nextQty * item.unitPrice };
        })
        .filter((x): x is CustomerDisplayMinibarItem => Boolean(x))
    );
  };

  const handleAddCustomItem = () => {
    const trimmed = customName.trim();
    if (!trimmed || customPrice <= 0) return;
    const itemId = `custom_${Date.now()}`;
    addProductToCart({ id: itemId, name: trimmed, price: customPrice });
    if (saveToCatalog) {
      const nextCatalog = [
        ...catalog,
        { id: itemId, name: trimmed, price: customPrice, category: 'ອື່ນໆ' },
      ];
      setCatalog(nextCatalog);
      try {
        localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(nextCatalog));
      } catch {
        // ignore storage errors
      }
    }
    setCustomName('');
    setCustomPrice(0);
  };

  const handleRequestConfirmMinimartSale = () => {
    if (cart.length === 0) {
      setFeedback({ type: 'err', text: 'ກະລຸນາເລືອກສິນຄ້າຢ່າງໜ້ອຍ 1 ລາຍການ.' });
      return;
    }
    if (customerType === 'guest' && !selectedBooking) {
      setFeedback({ type: 'err', text: 'ກະລຸນາເລືອກຫ້ອງພັກຂອງແຂກ.' });
      return;
    }
    if (totalAmount <= 0) {
      setFeedback({ type: 'err', text: 'ຍອດລວມຕ້ອງຫຼາຍກວ່າ 0.' });
      return;
    }
    setFeedback(null);
    setShowConfirmMinimartPopup(true);
  };

  const handleConfirmMinimartSale = async () => {
    if (cart.length === 0) return;
    if (customerType === 'guest' && !selectedBooking) return;
    if (totalAmount <= 0) return;

    setShowConfirmMinimartPopup(false);
    setSavingSale(true);
    setFeedback(null);
    const itemsSummary = cart.map((i) => `${i.name} ×${i.qty}`).join(', ');
    const chargeToRoom = customerType === 'guest' && settlementMode === 'charge_to_room';
    const guestDisplayName =
      customerType === 'guest'
        ? selectedBooking?.guestName || 'ແຂກພາຍໃນ'
        : walkinName.trim() || 'ລູກຄ້າພາຍນອກ';

    try {
      if (customerType === 'guest' && selectedBooking) {
        await addExtraChargeToBooking({
          booking: selectedBooking,
          chargeAmount: totalAmount,
          description: `ມິນິມາກ/ຂາຍເຄື່ອງ (${itemsSummary})`,
          category: 'fnb',
          payNow: !chargeToRoom,
          paymentMethod,
          uid,
          userName,
          staffUids,
        });
      } else {
        await createTransaction({
          type: 'income',
          category: 'fnb',
          itemName: cart.length === 1 ? cart[0].name : 'ຂາຍເຄື່ອງມິນິມາກ',
          quantity: cart.reduce((sum, i) => sum + i.qty, 0),
          unitLabel: 'ລາຍການ',
          amount: totalAmount,
          date: getTodayISO(),
          description: `ຂາຍມິນິມາກ (${guestDisplayName}): ${itemsSummary}`,
          paymentMethod,
          roomNumber: '',
          floorNumber: 0,
          referenceNo: saleCode,
          buildingId:
            activeBuildingId && activeBuildingId !== 'all' ? activeBuildingId : undefined,
          uid,
          userName,
          staffUids,
        });
      }

      const syncRes = await publishCustomerDisplayMinibar({
        currency,
        hotelSettings,
        minibarSale: {
          saleCode,
          customerType,
          roomNumber: customerType === 'guest' ? selectedBooking?.roomNumber : undefined,
          guestName: guestDisplayName,
          items: cart,
          subtotal,
          discount: safeDiscount,
          totalAmount,
          paidAmount: chargeToRoom ? 0 : totalAmount,
          paymentMethod,
          status: chargeToRoom ? 'charged_to_room' : 'paid',
        },
      });
      setScreen2CloudOk(syncRes.cloudSynced);
      if (syncRes.needsRulesDeploy) setNeedsRulesHint(true);
      setScreen2LiveLabel(
        chargeToRoom
          ? `ບິນມິນິມາກ ➔ ລົງບິນຫ້ອງ ${selectedBooking?.roomNumber || ''} ແລ້ວ ✓`
          : `ບິນມິນິມາກ (${formatMoney(totalAmount, currency)}) ຊຳລະແລ້ວ ✓`
      );

      setLastCompletedReceipt({
        saleCode,
        guestName: guestDisplayName,
        roomNumber: customerType === 'guest' ? selectedBooking?.roomNumber : undefined,
        items: [...cart],
        subtotal,
        discount: safeDiscount,
        totalAmount,
        statusLabel: chargeToRoom
          ? `ລົງບິນຫ້ອງ ${selectedBooking?.roomNumber || ''} ແລ້ວ`
          : `ຊຳລະແລ້ວ (${PAYMENT_METHOD_LABELS[paymentMethod]})`,
        dateLabel: new Date().toLocaleString('lo-LA'),
      });

      setFeedback({
        type: 'ok',
        text: chargeToRoom
          ? `ລົງບິນມິນິມາກເຂົ້າຫ້ອງ ${selectedBooking?.roomNumber} ແລະ ສະແດງເທິງຈໍທີ 2 ສຳເລັດ!`
          : `ບັນທຶກການຂາຍມິນິມາກ (${formatMoney(totalAmount, currency)}) ແລະ ສະແດງເທິງຈໍທີ 2 ສຳເລັດ!`,
      });
      setCart([]);
      setDiscount(0);
      setSaleCode(`MM-${Date.now().toString().slice(-6)}`);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'ບໍ່ສາມາດບັນທຶກການຂາຍໄດ້.',
      });
    } finally {
      setSavingSale(false);
    }
  };

  const handlePushRoomCheckoutBill = async (booking: Booking) => {
    setFeedback(null);
    setScreen2ManuallyCleared(false);
    const res = await publishCustomerDisplayBill({
      booking,
      mealLogs,
      currency,
      hotelSettings,
      pendingSettleAmount: 0,
      isConfirmed: booking.status === 'checked_out',
    });
    setScreen2CloudOk(res.cloudSynced);
    if (res.needsRulesDeploy) setNeedsRulesHint(true);
    setPushedCheckoutId(booking.id);
    setScreen2LiveLabel(`ບິນ Check-Out ຫ້ອງ ${booking.roomNumber} (${booking.guestName})`);
    setFeedback({
      type: 'ok',
      text: `ສົ່ງບິນ Check-Out ຫ້ອງ ${booking.roomNumber} (${booking.guestName}) ຂຶ້ນຈໍທີ 2 ແບບ Real-time ແລ້ວ!`,
    });
  };

  const handleClearScreen2 = async () => {
    setScreen2ManuallyCleared(true);
    setCart([]);
    setDiscount(0);
    setPushedCheckoutId(null);
    setLastCompletedReceipt(null);
    const res = await clearCustomerDisplayBill(hotelSettings, currency);
    setScreen2CloudOk(res.cloudSynced);
    if (res.needsRulesDeploy) setNeedsRulesHint(true);
    setScreen2LiveLabel('ໜ້າຕ້ອນຮັບ (ລ້າງບິນແລ້ວ)');
    setFeedback({
      type: 'ok',
      text: 'ລ້າງໜ້າຈໍທີ 2 ກັບສູ່ໜ້າຕ້ອນຮັບສຳເລັດ!',
    });
  };

  const handleSaveScreen3 = async () => {
    setSavingVideo(true);
    setFeedback(null);
    const res = await publishVideoDisplayConfig({
      mode: videoConfig.videoUrl.trim() ? videoConfig.mode : 'slideshow',
      videoUrl: videoConfig.videoUrl.trim(),
      title: videoConfig.title.trim(),
      subtitle: videoConfig.subtitle.trim(),
      tickerText: videoConfig.tickerText.trim(),
      muted: videoConfig.muted,
      showQr: videoConfig.showQr,
    });
    setSavingVideo(false);
    if (res.needsRulesDeploy) setNeedsRulesHint(true);
    setFeedback({
      type: 'ok',
      text: res.cloudSynced
        ? 'ບັນທຶກ & ສົ່ງວິດີໂອໄປຈໍທີ 3 ສຳເລັດ (ທັງ HDMI & ໄຮ້ສາຍ Wi-Fi)!'
        : 'ບັນທຶກ & ສົ່ງວິດີໂອໄປຈໍທີ 3 ໃນເຄື່ອງນີ້ສຳເລັດ!',
    });
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  if (!open) return null;

  const hotelName = hotelSettings?.hotelName || 'Model App Hotel';
  const hotelPhone = hotelSettings?.phone || '020 22248543';

  return (
    <DraggableModal
      open={open}
      onClose={onClose}
      maxWidthClass="max-w-5xl"
      title={
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-teal-100 text-teal-800 flex items-center justify-center shrink-0">
            <Monitor className="w-4 h-4" />
          </div>
          <div>
            <div className="text-base font-bold text-slate-900">
              ຈໍບິນລູກຄ້າ — ຂາຍມິນິມາກ · ບິນ Check-Out (ຈໍ 2) · ວິດີໂອໂຮງແຮມ (ຈໍ 3)
            </div>
            <div className="text-xs text-slate-500">
              ລວມທຸກລະບົບໜ້າຈໍລູກຄ້າໄວ້ຈຸດດຽວ — ສົ່ງບິນຂາຍເຄື່ອງ &amp; Check-Out ຂຶ້ນຈໍທີ 2 ແບບ Real-time
            </div>
          </div>
        </div>
      }
    >
      <div className="p-4 sm:p-5 space-y-4">
        {/* Always-Visible Top Launch Strip for HDMI / USB-C Screen 2 & Screen 3 */}
        <div className="rounded-2xl bg-gradient-to-r from-teal-900 via-slate-900 to-sky-950 text-white p-3.5 space-y-2.5 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-teal-100">
              <Tv className="w-4 h-4 text-amber-300 shrink-0" />
              <span>ເປີດໜ້າຕ່າງຈໍແຍກ (ເພື່ອລາກຍ້າຍໄປໃສ່ຈໍທີ 2 / ຈໍທີ 3):</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <a
                href="/?display=customer"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shadow-sm transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                <span>ເປີດໜ້າຕ່າງຈໍທີ 2 (ລາກຍ້າຍໄປຈໍ 2)</span>
              </a>
              <a
                href="/?display=video"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-bold shadow-xs transition-colors"
              >
                <Film className="w-3.5 h-3.5 shrink-0" />
                <span>ເປີດໜ້າຕ່າງຈໍທີ 3 (ລາກຍ້າຍໄປຈໍ 3)</span>
              </a>
              <button
                type="button"
                onClick={() => void handleClearScreen2()}
                className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-semibold cursor-pointer"
                title="ລ້າງບິນເທິງຈໍທີ 2 ກັບໜ້າຕ້ອນຮັບ"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>ລ້າງຈໍ 2</span>
              </button>
            </div>
          </div>
          <div className="text-[11px] text-teal-100/90 bg-white/10 border border-white/10 rounded-xl px-3 py-1.5">
            ວິທີໃຊ້: ສຽບສາຍ HDMI / USB-C ➔ ກົດ <strong className="text-amber-300">Win + P</strong> ເລືອກ <strong className="text-white">Extend</strong> ➔ ກົດປຸ່ມ <strong className="text-amber-300">ເປີດໜ້າຕ່າງຈໍທີ 2</strong> ແລ້ວຈັບແຖບເທິງລາກຍ້າຍໄປໃສ່ຈໍທີ 2 ➔ ກົດປຸ່ມ <strong className="text-white">ເຕັມຈໍ (F11)</strong>.
          </div>
        </div>

        {/* Live Screen 2 Sync Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
          <div className="flex items-center gap-2 font-bold text-emerald-950">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
            <span>ຈໍທີ 2 ກຳລັງສະແດງ: {screen2LiveLabel}</span>
          </div>
          <span className="text-[11px] font-semibold text-emerald-800">
            {screen2CloudOk ? 'ຊິ້ງ Real-time (HDMI & Wi-Fi) ພ້ອມ ✓' : 'ຊິ້ງ Real-time ໃນເຄື່ອງນີ້ (HDMI) ✓'}
          </span>
        </div>

        {/* Unified Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setScreen2ManuallyCleared(false);
                setActiveTab('minimart');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'minimart'
                  ? 'bg-amber-500 text-slate-950 shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span>ຂາຍເຄື່ອງມິນິມາກ (Real-time ➔ ຈໍ 2)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setScreen2ManuallyCleared(false);
                setActiveTab('checkout');
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'checkout'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <BedDouble className="w-3.5 h-3.5" />
              <span>ບິນ Check-Out ຫ້ອງ ({checkedInBookings.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('screens')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'screens'
                  ? 'bg-sky-700 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Film className="w-3.5 h-3.5" />
              <span>ຈໍ 3 ວິດີໂອ &amp; QR ໄຮ້ສາຍ Wi-Fi</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('guide')}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                activeTab === 'guide'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>ວິທີຕໍ່ຈໍ</span>
            </button>
          </div>
        </div>

        {feedback && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-50 border border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border border-rose-200 text-rose-900'
            }`}
          >
            {feedback.type === 'ok' && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{feedback.text}</span>
          </div>
        )}

        {needsRulesHint && (
          <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs leading-relaxed">
            <strong>ສຳລັບການເຊື່ອມຕໍ່ໄຮ້ສາຍຂ້າມເຄື່ອງ (iPad / ໂທລະສັບ / TV):</strong>{' '}
            ການຕໍ່ສາຍ HDMI ໃຊ້ໄດ້ທັນທີ, ແຕ່ຖ້າຕ້ອງການຊິ້ງໄຮ້ສາຍຂ້າມ Wi-Fi ໃຫ້ໄປທີ່{' '}
            <strong>ຕັ້ງຄ່າ ➔ ກົດ Deploy firestore.rules ອັດຕະໂນມັດ</strong> 1 ຄັ້ງ.
          </div>
        )}

        {/* TAB 1: MINIMART / MINIBAR REAL-TIME POS */}
        {activeTab === 'minimart' && (
          <div className="space-y-3.5">
            {/* Customer Type Selector */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end bg-slate-50 p-3 rounded-2xl border border-slate-200">
              <div className="md:col-span-5 space-y-1.5">
                <label className="text-xs font-bold text-slate-700">ປະເພດລູກຄ້າ</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCustomerType('walkin')}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      customerType === 'walkin'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>ລູກຄ້າພາຍນອກ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomerType('guest')}
                    className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                      customerType === 'guest'
                        ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>ແຂກພັກພາຍໃນ</span>
                  </button>
                </div>
              </div>

              {customerType === 'guest' ? (
                <div className="md:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">ເລືອກຫ້ອງແຂກທີ່ກຳລັງພັກ</label>
                    <select
                      value={selectedBookingId}
                      onChange={(e) => setSelectedBookingId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                    >
                      {checkedInBookings.length === 0 ? (
                        <option value="">ບໍ່ມີຫ້ອງທີ່ກຳລັງເຂົ້າພັກ</option>
                      ) : (
                        checkedInBookings.map((b) => (
                          <option key={b.id} value={b.id}>
                            ຫ້ອງ {b.roomNumber} — {b.guestName}
                          </option>
                        ))
                      )}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-slate-700">ຮູບແບບການຄິດໄລ່</label>
                    <select
                      value={settlementMode}
                      onChange={(e) =>
                        setSettlementMode(e.target.value as 'pay_now' | 'charge_to_room')
                      }
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900"
                    >
                      <option value="pay_now">ຊຳລະເງິນທັນທີ</option>
                      <option value="charge_to_room">ລົງບິນຫ້ອງພັກ (ຈ່າຍຕອນ Check-Out)</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="md:col-span-7 space-y-1">
                  <label className="text-xs font-bold text-slate-700">ຊື່ລູກຄ້າ (ບໍ່ບັງຄັບ)</label>
                  <input
                    type="text"
                    value={walkinName}
                    onChange={(e) => setWalkinName(e.target.value)}
                    placeholder="ລູກຄ້າພາຍນອກ"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-medium text-slate-900"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left: Product Quick-Pick + Custom Item */}
              <div className="lg:col-span-7 space-y-3">
                <div className="text-xs font-bold text-slate-700">
                  ກົດເລືອກສິນຄ້າມິນິມາກ (ກົດແລ້ວຂຶ້ນຈໍທີ 2 ທັນທີ Real-time)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                  {catalog.map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => addProductToCart(prod)}
                      className="text-left p-2.5 rounded-xl border border-slate-200 bg-white hover:border-teal-500 hover:bg-teal-50/50 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-bold text-slate-900 line-clamp-2">{prod.name}</div>
                      <div className="text-xs font-mono font-bold text-teal-800 mt-1 tabular-nums">
                        {formatMoney(prod.price, currency)}
                      </div>
                    </button>
                  ))}
                </div>

                {/* Add Custom Product */}
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3 space-y-2">
                  <div className="text-xs font-bold text-slate-700">ເພີ່ມສິນຄ້າອື່ນໆ (ກຳນົດຊື່ &amp; ລາຄາເອງ)</div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <input
                      type="text"
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="ຊື່ສິນຄ້າ ຫຼື ເຄື່ອງດື່ມ..."
                      className="sm:col-span-6 px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                    />
                    <div className="sm:col-span-4">
                      <FormattedNumberInput
                        value={customPrice}
                        onChange={setCustomPrice}
                        placeholder="ລາຄາ"
                        className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono text-slate-900"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={handleAddCustomItem}
                      className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>ເພີ່ມ</span>
                    </button>
                  </div>
                  <label className="inline-flex items-center gap-2 text-[11px] text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveToCatalog}
                      onChange={(e) => setSaveToCatalog(e.target.checked)}
                      className="rounded border-slate-300 text-teal-700"
                    />
                    <span>ບັນທຶກໄວ້ໃນລາຍການດ່ວນເພື່ອໃຊ້ຄັ້ງຕໍ່ໄປ</span>
                  </label>
                </div>
              </div>

              {/* Right: Live Real-time Cart + Print Receipt */}
              <div className="lg:col-span-5 rounded-2xl border border-teal-200 bg-white p-3.5 flex flex-col justify-between space-y-3">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-900">
                      ບິນມິນິມາກ ({cart.reduce((s, i) => s + i.qty, 0)} ຊິ້ນ)
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>Real-time ຈໍ 2</span>
                    </span>
                  </div>

                  {cart.length === 0 ? (
                    <div className="py-7 text-center text-xs text-slate-400 border border-dashed border-slate-200 rounded-xl">
                      ກົດເລືອກສິນຄ້າດ້ານຊ້າຍ — ລາຍການ, ຈຳນວນ ແລະ ລາຄາ ຈະຂຶ້ນຈໍທີ 2 ທັນທີ
                    </div>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                      {cart.map((item) => (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 border border-slate-200/80 text-xs"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-slate-900 truncate">{item.name}</div>
                            <div className="text-[11px] font-mono text-slate-600">
                              {formatMoney(item.unitPrice, currency)} × {item.qty} ={' '}
                              <strong className="text-teal-900">
                                {formatMoney(item.total, currency)}
                              </strong>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, -1)}
                              className="w-6 h-6 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                            >
                              -
                            </button>
                            <span className="w-6 text-center font-mono font-bold">{item.qty}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, 1)}
                              className="w-6 h-6 rounded-lg bg-white border border-slate-300 text-slate-700 font-bold cursor-pointer"
                            >
                              +
                            </button>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, -item.qty)}
                              className="p-1 text-rose-600 hover:bg-rose-50 rounded-lg cursor-pointer"
                              title="ລຶບ"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-2.5 pt-2 border-t border-slate-200">
                  <div className="grid grid-cols-2 gap-2 items-center">
                    <label className="text-xs font-semibold text-slate-600">ສ່ວນຫຼຸດ:</label>
                    <FormattedNumberInput
                      value={discount}
                      onChange={setDiscount}
                      placeholder="0"
                      className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-right text-xs font-mono"
                    />
                  </div>

                  {settlementMode === 'pay_now' && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {(['cash', 'bank_transfer', 'card'] as PaymentMethod[]).map((method) => (
                        <button
                          key={method}
                          type="button"
                          onClick={() => setPaymentMethod(method)}
                          className={`px-2 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer ${
                            paymentMethod === method
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {PAYMENT_METHOD_LABELS[method]}
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200">
                    <span className="text-xs font-bold text-slate-700">ຍອດສຸດທິ:</span>
                    <span className="text-lg font-mono font-extrabold text-teal-900 tabular-nums">
                      {formatMoney(totalAmount, currency)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={savingSale || cart.length === 0}
                      onClick={handleRequestConfirmMinimartSale}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
                    >
                      <CreditCard className="w-4 h-4" />
                      <span>
                        {savingSale
                          ? 'ກຳລັງບັນທຶກ...'
                          : customerType === 'guest' && settlementMode === 'charge_to_room'
                          ? 'ຢືນຢັນລົງບິນຫ້ອງ'
                          : 'ຢືນຢັນຊຳລະເງິນ'}
                      </span>
                    </button>
                    {lastCompletedReceipt && (
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                        title="ພິມໃບບິນມິນິມາກລ່າສຸດ"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>ພິມບິນ</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Printable Minimart Receipt (hidden on screen, visible when clicking Print) */}
            {lastCompletedReceipt && (
              <div className="printable-final-bill hidden print:block bg-white text-slate-900 p-4 rounded-xl border border-slate-300 text-xs space-y-2">
                <div className="text-center border-b border-slate-300 pb-2">
                  <div className="text-base font-bold">{hotelName}</div>
                  <div>ໂທ: {hotelPhone}</div>
                  <div className="font-bold mt-1">ໃບບິນຂາຍເຄື່ອງມິນິມາກ ({lastCompletedReceipt.saleCode})</div>
                  <div>{lastCompletedReceipt.dateLabel}</div>
                </div>
                <div className="flex justify-between">
                  <span>ລູກຄ້າ: {lastCompletedReceipt.guestName}</span>
                  {lastCompletedReceipt.roomNumber && (
                    <span>ຫ້ອງ: {lastCompletedReceipt.roomNumber}</span>
                  )}
                </div>
                <table className="w-full border-t border-b border-slate-300">
                  <thead>
                    <tr className="text-left border-b border-slate-200">
                      <th className="py-1">ລາຍການ</th>
                      <th className="py-1 text-center">ຈຳນວນ</th>
                      <th className="py-1 text-right">ລາຄາ</th>
                      <th className="py-1 text-right">ລວມ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {lastCompletedReceipt.items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-1">{item.name}</td>
                        <td className="py-1 text-center">{item.qty}</td>
                        <td className="py-1 text-right font-mono">
                          {formatMoney(item.unitPrice, currency)}
                        </td>
                        <td className="py-1 text-right font-mono">
                          {formatMoney(item.total, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div className="space-y-1 text-right font-mono">
                  <div>ລວມຍ່ອຍ: {formatMoney(lastCompletedReceipt.subtotal, currency)}</div>
                  {lastCompletedReceipt.discount > 0 && (
                    <div>ສ່ວນຫຼຸດ: -{formatMoney(lastCompletedReceipt.discount, currency)}</div>
                  )}
                  <div className="text-sm font-bold">
                    ຍອດສຸດທິ: {formatMoney(lastCompletedReceipt.totalAmount, currency)}
                  </div>
                  <div className="text-[11px]">{lastCompletedReceipt.statusLabel}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: QUICK ROOM CHECK-OUT BILL PUSHER TO SCREEN 2 */}
        {activeTab === 'checkout' && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-teal-950 leading-relaxed">
                <strong>ກົດເລືອກຫ້ອງເພື່ອສົ່ງບິນ Check-Out ຂຶ້ນຈໍທີ 2 ທັນທີກ່ອນພິມ</strong> —
                ແລະ ເວລາພະນັກງານກົດ <strong>Check-Out</strong> ຢູ່ໜ້າ <em>ຫ້ອງພັກ</em> ຫຼື <em>ການຈອງ</em>,
                ບິນຫ້ອງນັ້ນກໍ່ຈະເດັ້ງຂຶ້ນຈໍທີ 2 ແບບ Real-time ອັດຕະໂນມັດເຊັ່ນກັນ.
              </div>
              {onGoToBookings && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onGoToBookings();
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>ໄປໜ້າ Check-Out &amp; ພິມບິນ</span>
                </button>
              )}
            </div>

            {checkedInBookings.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-2xl">
                ຍັງບໍ່ມີຫ້ອງທີ່ກຳລັງເຂົ້າພັກໃນຂະນະນີ້
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-80 overflow-y-auto pr-1">
                {checkedInBookings.map((bk) => {
                  const remainingDue = Math.max(0, bk.totalAmount - bk.paidAmount);
                  const isPushed = pushedCheckoutId === bk.id;
                  return (
                    <div
                      key={bk.id}
                      className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-colors ${
                        isPushed
                          ? 'border-teal-500 bg-teal-50/70 shadow-xs'
                          : 'border-slate-200 bg-white hover:border-teal-300'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold text-teal-950 font-mono">
                            ຫ້ອງ {bk.roomNumber}
                          </span>
                          <span className="text-[11px] font-mono px-2 py-0.5 rounded-lg bg-slate-100 text-slate-700">
                            {bk.nights} ຄືນ
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {bk.guestName}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {bk.checkInDate} → {bk.checkOutDate}
                        </div>
                        <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between text-xs">
                          <span className="text-slate-500">ຄົງເຫຼືອຕ້ອງຊຳລະ:</span>
                          <span
                            className={`font-mono font-extrabold tabular-nums ${
                              remainingDue > 0 ? 'text-rose-600' : 'text-emerald-700'
                            }`}
                          >
                            {remainingDue > 0 ? formatMoney(remainingDue, currency) : 'ຊຳລະຄົບແລ້ວ'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handlePushRoomCheckoutBill(bk)}
                        className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold cursor-pointer ${
                          isPushed
                            ? 'bg-emerald-600 text-white'
                            : 'bg-teal-700 hover:bg-teal-800 text-white'
                        }`}
                      >
                        <Monitor className="w-3.5 h-3.5" />
                        <span>{isPushed ? 'ກຳລັງສະແດງເທິງຈໍ 2 ✓' : 'ສະແດງບິນຫ້ອງນີ້ເທິງຈໍ 2'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: SCREEN 3 VIDEO CONFIG + WIRELESS WI-FI QR CODES */}
        {activeTab === 'screens' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {/* Screen 3 Video Config */}
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-3">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Film className="w-4 h-4 text-sky-700" />
                <span>ຕັ້ງຄ່າວິດີໂອ &amp; ພາບໂຄສະນາໂຮງແຮມ (ຈໍທີ 3)</span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setVideoConfig((p) => ({ ...p, mode: 'video' }))}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    videoConfig.mode === 'video'
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  ສາຍວິດີໂອ (YouTube / Drive / MP4)
                </button>
                <button
                  type="button"
                  onClick={() => setVideoConfig((p) => ({ ...p, mode: 'slideshow' }))}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer ${
                    videoConfig.mode === 'slideshow'
                      ? 'bg-sky-700 text-white border-sky-700'
                      : 'bg-white text-slate-700 border-slate-200'
                  }`}
                >
                  ສະໄລ້ພາບໂຮງແຮມອັດຕະໂນມັດ
                </button>
              </div>

              {videoConfig.mode === 'video' && (
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">
                    ລິ້ງວິດີໂອ (YouTube, Google Drive ຫຼື ລິ້ງໄຟລ໌ .mp4)
                  </label>
                  <input
                    type="url"
                    value={videoConfig.videoUrl}
                    onChange={(e) =>
                      setVideoConfig((p) => ({ ...p, videoUrl: e.target.value }))
                    }
                    placeholder="https://www.youtube.com/watch?v=... ຫຼື https://.../hotel.mp4"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">ຫົວຂໍ້ຕ້ອນຮັບ</label>
                  <input
                    type="text"
                    value={videoConfig.title}
                    onChange={(e) => setVideoConfig((p) => ({ ...p, title: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-slate-700">ຂໍ້ຄວາມຮອງ</label>
                  <input
                    type="text"
                    value={videoConfig.subtitle}
                    onChange={(e) => setVideoConfig((p) => ({ ...p, subtitle: e.target.value }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-slate-700">ຂໍ້ຄວາມແຖບດ້ານລຸ່ມ</label>
                <input
                  type="text"
                  value={videoConfig.tickerText}
                  onChange={(e) => setVideoConfig((p) => ({ ...p, tickerText: e.target.value }))}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={videoConfig.muted}
                    onChange={(e) => setVideoConfig((p) => ({ ...p, muted: e.target.checked }))}
                    className="rounded border-slate-300 text-sky-700"
                  />
                  <span>ປິດສຽງເລີ່ມຕົ້ນ (ຫຼິ້ນອັດຕະໂນມັດ)</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={videoConfig.showQr}
                    onChange={(e) => setVideoConfig((p) => ({ ...p, showQr: e.target.checked }))}
                    className="rounded border-slate-300 text-sky-700"
                  />
                  <span>ສະແດງ QR ຈອງຫ້ອງ</span>
                </label>
              </div>

              <button
                type="button"
                disabled={savingVideo}
                onClick={() => void handleSaveScreen3()}
                className="w-full py-2.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-50 text-white text-xs font-bold shadow-xs cursor-pointer"
              >
                {savingVideo ? 'ກຳລັງສົ່ງຂຶ້ນຈໍທີ 3...' : 'ບັນທຶກ & ສົ່ງຂຶ້ນຈໍທີ 3 ທັນທີ'}
              </button>
            </div>

            {/* Wireless Wi-Fi QR Codes for Both Screen 2 & Screen 3 */}
            <div className="lg:col-span-5 space-y-3">
              {/* Domain Switcher (firebaseapp.com recommended for Laos / mobile scanners) */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-700">
                  <Globe className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <span>ເລືອກໂດເມນ QR (ຖ້າເປີດບໍ່ໄດ້ ໃຫ້ສະຫຼັບລອງອີກລິ້ງ):</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQrDomainMode('firebaseapp')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      qrDomainMode === 'firebaseapp'
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    firebaseapp.com (ແນະນຳ)
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrDomainMode('webapp')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      qrDomainMode === 'webapp'
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    web.app
                  </button>
                  {isCustomPublicOrigin && (
                    <button
                      type="button"
                      onClick={() => setQrDomainMode('current')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                        qrDomainMode === 'current'
                          ? 'bg-teal-700 text-white border-teal-700'
                          : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      ໂດເມນປັດຈຸບັນ
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-2xl border border-teal-200 bg-teal-50/40 p-3 flex flex-col items-center text-center space-y-2">
                  <div className="text-xs font-bold text-teal-950">QR ຈໍ 2 (ບິນລູກຄ້າ)</div>
                  {qrScreen2 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setEnlargedQr({
                          title: 'QR ຈໍ 2 — ຈໍສະແດງບິນລູກຄ້າ',
                          subtitle: 'ສະແກນດ້ວຍ iPad / ແທັບເລັດ / ໂທລະສັບ ເພື່ອເປີດຈໍ 2 ແບບໄຮ້ສາຍ',
                          url: screen2Url,
                          dataUrl: qrScreen2,
                        })
                      }
                      className="group relative rounded-xl bg-white p-2 border border-slate-200 shadow-xs hover:border-teal-500 transition-colors cursor-pointer"
                      title="ກົດເພື່ອຂະຫຍາຍ QR ໃຫ້ໃຫຍ່ຂຶ້ນ"
                    >
                      <img
                        src={qrScreen2}
                        alt="QR Screen 2"
                        className="w-40 h-40 object-contain"
                      />
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-teal-700 group-hover:underline">
                        <Maximize2 className="w-3 h-3" />
                        ກົດຂະຫຍາຍໃຫຍ່
                      </span>
                    </button>
                  ) : (
                    <QrCode className="w-24 h-24 text-slate-400" />
                  )}
                  <div
                    className="w-full text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1 truncate"
                    title={screen2Url}
                  >
                    {screen2Url}
                  </div>
                  <div className="w-full grid grid-cols-2 gap-1.5">
                    <a
                      href={screen2Url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-[11px] font-bold"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>ເປີດທົດສອບ</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopy('s2', screen2Url)}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {copiedKey === 's2' ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" />
                      )}
                      <span>{copiedKey === 's2' ? 'ສຳເນົາແລ້ວ' : 'ສຳເນົາລິ້ງ'}</span>
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-200 bg-sky-50/40 p-3 flex flex-col items-center text-center space-y-2">
                  <div className="text-xs font-bold text-sky-950">QR ຈໍ 3 (ວິດີໂອ)</div>
                  {qrScreen3 ? (
                    <button
                      type="button"
                      onClick={() =>
                        setEnlargedQr({
                          title: 'QR ຈໍ 3 — ຈໍວິດີໂອ & ສະໄລ້ໂຊໂຮງແຮມ',
                          subtitle: 'ສະແກນດ້ວຍ Smart TV / ແທັບເລັດ / ໂທລະສັບ ເພື່ອເປີດຈໍ 3 ແບບໄຮ້ສາຍ',
                          url: screen3Url,
                          dataUrl: qrScreen3,
                        })
                      }
                      className="group relative rounded-xl bg-white p-2 border border-slate-200 shadow-xs hover:border-sky-500 transition-colors cursor-pointer"
                      title="ກົດເພື່ອຂະຫຍາຍ QR ໃຫ້ໃຫຍ່ຂຶ້ນ"
                    >
                      <img
                        src={qrScreen3}
                        alt="QR Screen 3"
                        className="w-40 h-40 object-contain"
                      />
                      <span className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-sky-700 group-hover:underline">
                        <Maximize2 className="w-3 h-3" />
                        ກົດຂະຫຍາຍໃຫຍ່
                      </span>
                    </button>
                  ) : (
                    <QrCode className="w-24 h-24 text-slate-400" />
                  )}
                  <div
                    className="w-full text-[10px] font-mono text-slate-600 bg-white border border-slate-200 rounded-lg px-2 py-1 truncate"
                    title={screen3Url}
                  >
                    {screen3Url}
                  </div>
                  <div className="w-full grid grid-cols-2 gap-1.5">
                    <a
                      href={screen3Url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-[11px] font-bold"
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span>ເປີດທົດສອບ</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopy('s3', screen3Url)}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {copiedKey === 's3' ? (
                        <Check className="w-3 h-3 shrink-0" />
                      ) : (
                        <Copy className="w-3 h-3 shrink-0" />
                      )}
                      <span>{copiedKey === 's3' ? 'ສຳເນົາແລ້ວ' : 'ສຳເນົາລິ້ງ'}</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5 text-[11px] text-slate-600 text-center">
                ກົດທີ່ຮູບ QR ເພື່ອຂະຫຍາຍໃຫຍ່ ແລ້ວສະແກນດ້ວຍ iPad / ແທັບເລັດ / ໂທລະສັບ / Smart TV ເພື່ອເຊື່ອມຕໍ່ແບບໄຮ້ສາຍຜ່ານ Wi-Fi ທັນທີ
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: HDMI & WI-FI SETUP GUIDE */}
        {activeTab === 'guide' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 space-y-2.5">
              <div className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Monitor className="w-4 h-4 text-teal-700" />
                <span>ວິທີທີ 1: ຕໍ່ສາຍ HDMI / USB-C (Win + P ➔ Extend)</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                <li>
                  ສຽບສາຍ HDMI / USB-C, ກົດ <kbd className="px-1.5 py-0.5 rounded bg-white border border-slate-300 font-mono">Win + P</kbd> ແລ້ວເລືອກ{' '}
                  <strong>Extend (ຂະຫຍາຍໜ້າຈໍ)</strong>.
                </li>
                <li>
                  ກົດປຸ່ມ <strong>&quot;ເປີດຈໍທີ 2&quot;</strong> (ຫຼື <strong>&quot;ເປີດຈໍທີ 3&quot;</strong>) ຢູ່ແຖບສີເຂັ້ມດ້ານເທິງ.
                </li>
                <li>
                  ຈັບແຖບໜ້າຕ່າງ Browser ທີ່ເປີດຂຶ້ນມາ <strong>ລາກຂ້າມໄປວາງຢູ່ຈໍທີ 2 / ຈໍທີ 3</strong> ແລ້ວກົດ{' '}
                  <strong>ເຕັມຈໍ (F11)</strong>.
                </li>
                <li>
                  ເມື່ອພະນັກງານກົດ <strong>Check-Out ຫ້ອງ</strong> ຫຼື <strong>ກົດຂາຍມິນິມາກ</strong>, ບິນຈະອັບເດດຂຶ້ນຈໍທີ 2 ແບບ Real-time ທັນທີ!
                </li>
              </ol>
            </div>

            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 space-y-2.5">
              <div className="text-sm font-bold text-teal-950 flex items-center gap-2">
                <Wifi className="w-4 h-4 text-teal-700" />
                <span>ວິທີທີ 2: ເຊື່ອມຕໍ່ໄຮ້ສາຍຜ່ານ Wi-Fi (ບໍ່ຕ້ອງໃຊ້ສາຍ)</span>
              </div>
              <ol className="list-decimal pl-5 space-y-1.5 text-slate-700">
                <li>
                  ເຂົ້າແຖບ <strong>&quot;ຈໍ 3 ວິດີໂອ &amp; QR ໄຮ້ສາຍ Wi-Fi&quot;</strong> ໃນໜ້າຕ່າງນີ້.
                </li>
                <li>
                  ໃຊ້ iPad / ແທັບເລັດ / ໂທລະສັບ ຕັ້ງໜ້າເຄົາເຕີ ສະແກນ <strong>QR ຈໍ 2</strong> ເພື່ອຮັບບິນ Check-Out &amp; ມິນິມາກ ແບບ Real-time.
                </li>
                <li>
                  ເປີດ <strong>QR / ລິ້ງຈໍ 3</strong> ໃນ Smart TV ເພື່ອສາຍວິດີໂອໂຮງແຮມເຕັມຈໍ.
                </li>
              </ol>
            </div>
          </div>
        )}
      </div>

      {/* Confirmation Popup Before Recording Mini-Mart Payment / Room Charge */}
      <DraggableModal
        open={showConfirmMinimartPopup}
        onClose={() => {
          if (!savingSale) setShowConfirmMinimartPopup(false);
        }}
        title={
          customerType === 'guest' && settlementMode === 'charge_to_room'
            ? 'ຢືນຢັນການລົງບິນຫ້ອງ (ມິນິມາກ)'
            : 'ຢືນຢັນການຮັບເງິນ (ມິນິມາກ)'
        }
        subtitle={`ລະຫັດບິນ ${saleCode} · ກະລຸນາກວດສອບລາຍການກ່ອນຢືນຢັນ`}
        icon={<CheckCircle2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-emerald-50 to-amber-50"
        zIndexClass="z-[75]"
      >
        <div className="p-5 space-y-4 text-xs">
          <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-amber-950 font-medium leading-relaxed">
            ກະລຸນາກວດສອບລາຍການສິນຄ້າ, ຈຳນວນເງິນ ແລະ ຊ່ອງທາງການຊຳລະໃຫ້ແນ່ໃຈກ່ອນກົດຢືນຢັນ. ຫຼັງກົດຢືນຢັນລະບົບຈະບັນທຶກບັນຊີ ແລະ ແຈ້ງສະຖານະຊຳລະແລ້ວຂຶ້ນຈໍທີ 2 ທັນທີ.
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">ປະເພດລູກຄ້າ:</span>
              <span className="font-bold text-slate-900">
                {customerType === 'guest' && selectedBooking
                  ? `ແຂກພາຍໃນ · ຫ້ອງ ${selectedBooking.roomNumber} (${selectedBooking.guestName})`
                  : walkinName.trim() || 'ລູກຄ້າພາຍນອກ'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-500">ຮູບແບບການຊຳລະ:</span>
              <span className="font-bold text-teal-900">
                {customerType === 'guest' && settlementMode === 'charge_to_room'
                  ? `ລົງບິນຫ້ອງ ${selectedBooking?.roomNumber || ''} (ຈ່າຍຕອນ Check-Out)`
                  : `ຊຳລະທັນທີ · ${PAYMENT_METHOD_LABELS[paymentMethod]}`}
              </span>
            </div>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="bg-slate-100 px-3 py-2 font-bold text-slate-800 flex justify-between">
              <span>ລາຍການສິນຄ້າ ({cart.reduce((s, i) => s + i.qty, 0)} ຊິ້ນ)</span>
              <span>ລວມ</span>
            </div>
            <div className="divide-y divide-slate-100 max-h-44 overflow-y-auto">
              {cart.map((item) => (
                <div key={item.id} className="px-3 py-2 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 truncate">{item.name}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {formatMoney(item.unitPrice, currency)} × {item.qty}
                    </div>
                  </div>
                  <div className="font-mono font-bold text-slate-900 shrink-0 tabular-nums">
                    {formatMoney(item.total, currency)}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3.5 space-y-1.5">
            <div className="flex justify-between text-slate-600">
              <span>ຍອດລວມສິນຄ້າ:</span>
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {formatMoney(subtotal, currency)}
              </span>
            </div>
            {safeDiscount > 0 && (
              <div className="flex justify-between text-rose-700">
                <span>ສ່ວນຫຼຸດ:</span>
                <span className="font-mono font-semibold tabular-nums">
                  -{formatMoney(safeDiscount, currency)}
                </span>
              </div>
            )}
            <div className="flex justify-between items-center pt-2 border-t border-teal-200 text-sm font-extrabold text-teal-950">
              <span>ຍອດສຸດທິທີ່ຕ້ອງຮັບ:</span>
              <span className="text-lg font-mono tabular-nums">
                {formatMoney(totalAmount, currency)}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={savingSale}
              onClick={() => setShowConfirmMinimartPopup(false)}
              className="px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-700 font-semibold hover:bg-slate-50 cursor-pointer"
            >
              ກັບຄືນແກ້ໄຂ
            </button>
            <button
              type="button"
              disabled={savingSale}
              onClick={() => void handleConfirmMinimartSale()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 disabled:opacity-60 text-white font-bold shadow-xs cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>
                {savingSale
                  ? 'ກຳລັງບັນທຶກ...'
                  : customerType === 'guest' && settlementMode === 'charge_to_room'
                  ? 'ຢືນຢັນລົງບິນຫ້ອງທັນທີ'
                  : 'ຢືນຢັນຮັບເງິນ & ບັນທຶກ'}
              </span>
            </button>
          </div>
        </div>
      </DraggableModal>

      {/* Enlarged QR Code Modal for Effortless Scanning */}
      <DraggableModal
        open={Boolean(enlargedQr)}
        onClose={() => setEnlargedQr(null)}
        title={enlargedQr?.title || 'QR Code'}
        maxWidthClass="max-w-md"
      >
        {enlargedQr && (
          <div className="p-5 flex flex-col items-center text-center space-y-4">
            <p className="text-xs text-slate-600">{enlargedQr.subtitle}</p>
            <div className="rounded-2xl bg-white p-4 border-2 border-slate-200 shadow-sm">
              <img
                src={enlargedQr.dataUrl}
                alt={enlargedQr.title}
                className="w-72 h-72 object-contain"
              />
            </div>
            <div className="w-full rounded-xl bg-slate-50 border border-slate-200 px-3 py-2 text-xs font-mono text-slate-700 break-all">
              {enlargedQr.url}
            </div>
            <div className="w-full grid grid-cols-2 gap-2">
              <a
                href={enlargedQr.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold"
              >
                <ExternalLink className="w-4 h-4" />
                <span>ເປີດທົດສອບ</span>
              </a>
              <button
                type="button"
                onClick={() => void handleCopy('enlarged', enlargedQr.url)}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
              >
                {copiedKey === 'enlarged' ? (
                  <Check className="w-4 h-4" />
                ) : (
                  <Copy className="w-4 h-4" />
                )}
                <span>{copiedKey === 'enlarged' ? 'ສຳເນົາແລ້ວ' : 'ສຳເນົາລິ້ງ'}</span>
              </button>
            </div>
          </div>
        )}
      </DraggableModal>
    </DraggableModal>
  );
}
