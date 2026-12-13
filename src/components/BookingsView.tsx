import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Coffee,
  Copy,
  Edit3,
  Globe,
  KeyRound,
  MessageCircle,
  Monitor,
  Plus,
  Receipt,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  Users,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import {
  addDaysISO,
  BOOKING_STATUS_LABELS,
  buildWhatsAppUrl,
  calcNights,
  formatMoney,
  formatTimestampHHMM,
  formatTimestampShortDateTime,
  getMealLogPortionCount,
  getRoomTypeLabel,
  getRoomTypeOptions,
  getTodayISO,
  hasBookingMealsMarked,
  isBookingNewCheckInToday,
  needsDiningCardClosureBeforeCheckout,
  PAYMENT_METHOD_LABELS,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  ROOM_STATUS_LABELS,
  summarizeBookingMeals,
  type Booking,
  type BookingStatus,
  type CurrencyCode,
  type Floor,
  type HotelBuilding,
  type HotelSettings,
  type MealLog,
  type OnlineBooking,
  type PaymentMethod,
  type Room,
  type RoomStatus,
  type RoomTypeConfig,
} from '../types/hotel';
import {
  cancelBooking,
  cancelBookingWithPenaltyAndRefund,
  checkInBooking,
  checkOutBookingAndSettle,
  confirmOnlineBooking,
  createBookingWithSync,
  createGroupBookingWithSync,
  rejectOnlineBooking,
  setBookingDiningChecklistClosed,
  updateBookingDetails,
  updateBookingMeals,
} from '../lib/hotelService';
import {
  publishCustomerDisplayBill,
  publishCustomerDisplayPenaltyBill,
  type CustomerDisplayPenaltyBill,
  type CustomerDisplayPenaltyItem,
} from '../lib/customerDisplay';
import { FormattedNumberInput } from './FormattedNumberInput';
import { DraggableModal } from './DraggableModal';
import { BookingTimelineBadges } from './BookingTimelineBadges';
import { FinalBillModal } from './FinalBillModal';
import { PenaltyBillModal } from './PenaltyBillModal';

interface BookingsViewProps {
  floors: Floor[];
  rooms: Room[];
  roomTypes?: RoomTypeConfig[];
  bookings: Booking[];
  onlineBookings: OnlineBooking[];
  mealLogs?: MealLog[];
  hotelSettings?: HotelSettings | null;
  currency: CurrencyCode;
  isAdmin?: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
  externalOpenNewModal?: boolean;
  onCloseExternalNewModal?: () => void;
  onOpenOnlinePortal?: () => void;
}

const ROOM_STATUS_CHIP_STYLES: Record<
  RoomStatus,
  { card: string; badge: string; dot: string }
> = {
  available: {
    card: 'bg-emerald-50 border-emerald-400 text-emerald-950 hover:bg-emerald-100',
    badge: 'bg-emerald-600 text-white',
    dot: 'bg-emerald-500',
  },
  occupied: {
    card: 'bg-sky-100/90 border-sky-500 text-sky-950 hover:bg-sky-200/70',
    badge: 'bg-sky-600 text-white',
    dot: 'bg-sky-600',
  },
  reserved: {
    card: 'bg-amber-100/90 border-amber-500 text-amber-950 hover:bg-amber-200/70',
    badge: 'bg-amber-600 text-white',
    dot: 'bg-amber-500',
  },
  cleaning: {
    card: 'bg-violet-100/90 border-violet-500 text-violet-950 hover:bg-violet-200/70',
    badge: 'bg-violet-600 text-white',
    dot: 'bg-violet-600',
  },
  maintenance: {
    card: 'bg-rose-100/90 border-rose-500 text-rose-950 hover:bg-rose-200/70',
    badge: 'bg-rose-600 text-white',
    dot: 'bg-rose-600',
  },
};

function getBookingActivitySeconds(bk: Booking): number {
  const ts = bk.updatedAt ?? bk.createdAt;
  return ts && typeof ts.seconds === 'number' ? ts.seconds : 0;
}

function getBookingActivityDate(bk: Booking): string {
  const ts = bk.updatedAt ?? bk.createdAt;
  if (ts && typeof ts.seconds === 'number') {
    const dt = new Date(ts.seconds * 1000);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  return bk.checkOutDate || bk.checkInDate;
}

export function BookingsView({
  floors,
  rooms,
  roomTypes = [],
  bookings,
  onlineBookings,
  mealLogs = [],
  hotelSettings = null,
  currency,
  isAdmin = false,
  uid,
  userName,
  staffUids,
  externalOpenNewModal,
  onCloseExternalNewModal,
  onOpenOnlinePortal,
}: BookingsViewProps) {
  const roomTypeOptions = useMemo(() => getRoomTypeOptions(roomTypes), [roomTypes]);

  const allBuildings = useMemo(() => resolveHotelBuildings(hotelSettings), [hotelSettings]);
  const buildingById = useMemo(
    () => new Map<string, HotelBuilding>(allBuildings.map((b) => [b.id, b])),
    [allBuildings]
  );
  const buildingOrderMap = useMemo(
    () => new Map<string, number>(allBuildings.map((b, idx) => [b.id, idx])),
    [allBuildings]
  );
  const floorBuildingMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const fl of floors) {
      map.set(fl.id, resolveRecordBuildingId(fl.buildingId));
    }
    return map;
  }, [floors]);
  const roomBuildingMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of rooms) {
      map.set(r.id, resolveRecordBuildingId(r.buildingId ?? floorBuildingMap.get(r.floorId)));
    }
    return map;
  }, [rooms, floorBuildingMap]);

  function getBuildingInfo(
    explicitBuildingId?: string | null,
    roomId?: string,
    floorId?: string
  ): HotelBuilding {
    const bid = resolveRecordBuildingId(
      explicitBuildingId ??
        (roomId ? roomBuildingMap.get(roomId) : undefined) ??
        (floorId ? floorBuildingMap.get(floorId) : undefined)
    );
    return (
      buildingById.get(bid) ?? {
        id: bid,
        name: bid,
        code: bid.toUpperCase(),
        active: true,
      }
    );
  }

  const sortedFloorsByBuilding = useMemo(() => {
    return [...floors].sort((a, b) => {
      const ba = buildingOrderMap.get(resolveRecordBuildingId(a.buildingId)) ?? 99;
      const bb = buildingOrderMap.get(resolveRecordBuildingId(b.buildingId)) ?? 99;
      if (ba !== bb) return ba - bb;
      return a.floorNumber - b.floorNumber;
    });
  }, [floors, buildingOrderMap]);

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [roomStatusBoardFilter, setRoomStatusBoardFilter] = useState<'all' | RoomStatus>('all');
  const [showRoomStatusBoard, setShowRoomStatusBoard] = useState(true);
  const [showHistoryList, setShowHistoryList] = useState(true);
  const [localNewModal, setLocalNewModal] = useState(false);
  const [checkoutTarget, setCheckoutTarget] = useState<Booking | null>(null);
  const [finalBillState, setFinalBillState] = useState<{
    booking: Booking;
    pendingSettle?: number;
    isConfirmed?: boolean;
  } | null>(null);
  const [penaltyBillState, setPenaltyBillState] = useState<CustomerDisplayPenaltyBill | null>(null);
  const [showConfirmCheckoutPopup, setShowConfirmCheckoutPopup] = useState(false);
  const [showConfirmPenaltyPopup, setShowConfirmPenaltyPopup] = useState(false);
  const [earlyCheckInTarget, setEarlyCheckInTarget] = useState<Booking | null>(null);
  const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);
  const [penaltyCancelTarget, setPenaltyCancelTarget] = useState<Booking | null>(null);
  const [penaltyMode, setPenaltyMode] = useState<'amount' | 'percent'>('amount');
  const [penaltyAmountInput, setPenaltyAmountInput] = useState(0);
  const [penaltyPercentInput, setPenaltyPercentInput] = useState(0);
  const [penaltyItems, setPenaltyItems] = useState<CustomerDisplayPenaltyItem[]>([]);
  const [newPenaltyLabel, setNewPenaltyLabel] = useState('');
  const [newPenaltyAmount, setNewPenaltyAmount] = useState(0);
  const [refundAmountInput, setRefundAmountInput] = useState(0);
  const [extraPenaltyCollectInput, setExtraPenaltyCollectInput] = useState(0);
  const [cancelPayMethod, setCancelPayMethod] = useState<PaymentMethod>('cash');
  const [cancelReasonInput, setCancelReasonInput] = useState(
    'ແຂກຂໍຍ້າຍບ່ອນພັກ / ຍົກເລີກກ່ອນເຂົ້າພັກ'
  );
  const [cancelMarkCleaning, setCancelMarkCleaning] = useState(false);
  const [confirmOnlineTarget, setConfirmOnlineTarget] = useState<OnlineBooking | null>(null);
  const [onlineReplyText, setOnlineReplyText] = useState('');
  const [lastConfirmedWa, setLastConfirmedWa] = useState<{
    guestName: string;
    guestPhone: string;
    roomNumber: string;
    message: string;
  } | null>(null);
  const [copiedWaNotice, setCopiedWaNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  function formatActionError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) {
        const permHint = parsed.error.includes('Missing or insufficient permissions')
          ? ' — ກະລຸນາກົດ Deploy firestore.rules ໃໝ່ໃນແຖບ ຕັ້ງຄ່າ'
          : '';
        return `ບໍ່ສາມາດບັນທຶກຂໍ້ມູນໄດ້: ${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}${permHint}`;
      }
    } catch {
      // plain string
    }
    return `ບໍ່ສາມາດບັນທຶກຂໍ້ມູນໄດ້: ${raw}`;
  }

  // Edit Guest / Booking History Modal State
  const [editTarget, setEditTarget] = useState<Booking | null>(null);
  const [edGuestName, setEdGuestName] = useState('');
  const [edGuestPhone, setEdGuestPhone] = useState('');
  const [edGuestIdNumber, setEdGuestIdNumber] = useState('');
  const [edGuestsCount, setEdGuestsCount] = useState(1);
  const [edCheckInDate, setEdCheckInDate] = useState('');
  const [edCheckOutDate, setEdCheckOutDate] = useState('');
  const [edNightlyRate, setEdNightlyRate] = useState(0);
  const [edExtraCharges, setEdExtraCharges] = useState(0);
  const [edDiscountAmount, setEdDiscountAmount] = useState(0);
  const [edPaidAmount, setEdPaidAmount] = useState(0);
  const [edIncludeBreakfast, setEdIncludeBreakfast] = useState(false);
  const [edFreeBreakfast, setEdFreeBreakfast] = useState(false);
  const [edIncludeLunch, setEdIncludeLunch] = useState(false);
  const [edFreeLunch, setEdFreeLunch] = useState(false);
  const [edIncludeDinner, setEdIncludeDinner] = useState(false);
  const [edFreeDinner, setEdFreeDinner] = useState(false);
  const [edNotes, setEdNotes] = useState('');

  const pendingOnlineRequests = useMemo(
    () =>
      onlineBookings
        .filter((ob) => ob.status === 'pending')
        .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)),
    [onlineBookings]
  );

  const roomsById = useMemo(() => new Map(rooms.map((r) => [r.id, r])), [rooms]);

  const mealCountsByBooking = useMemo(() => {
    const map = new Map<string, { breakfast: number; lunch: number; dinner: number; total: number }>();
    for (const log of mealLogs) {
      const cur = map.get(log.bookingId) ?? { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
      const portions = getMealLogPortionCount(log);
      cur[log.mealType] += portions;
      cur.total += portions;
      map.set(log.bookingId, cur);
    }
    return map;
  }, [mealLogs]);

  const showNewModal = localNewModal || Boolean(externalOpenNewModal);
  const closeNewModal = () => {
    setLocalNewModal(false);
    onCloseExternalNewModal?.();
  };

  // New Booking Form
  const availableRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.status === 'available')
        .sort((a, b) => a.floorNumber - b.floorNumber || a.roomNumber.localeCompare(b.roomNumber)),
    [rooms]
  );

  const bookableRooms = useMemo(
    () =>
      rooms
        .filter((r) => r.status !== 'maintenance')
        .sort((a, b) => a.floorNumber - b.floorNumber || a.roomNumber.localeCompare(b.roomNumber)),
    [rooms]
  );

  const today = getTodayISO();
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestIdNumber, setGuestIdNumber] = useState('');
  const [guestsCount, setGuestsCount] = useState(1);
  const [checkInDate, setCheckInDate] = useState(today);
  const [checkOutDate, setCheckOutDate] = useState(addDaysISO(today, 1));
  const [nightlyRate, setNightlyRate] = useState(0);
  const [discountInput, setDiscountInput] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [immediateCheckIn, setImmediateCheckIn] = useState(true);
  const [recordAsCheckedOut, setRecordAsCheckedOut] = useState(false);
  const [includeBreakfast, setIncludeBreakfast] = useState(false);
  const [freeBreakfast, setFreeBreakfast] = useState(false);
  const [hotelDining, setHotelDining] = useState(false);
  const [includeLunch, setIncludeLunch] = useState(false);
  const [freeLunch, setFreeLunch] = useState(false);
  const [includeDinner, setIncludeDinner] = useState(false);
  const [freeDinner, setFreeDinner] = useState(false);
  const [notes, setNotes] = useState('');

  // Group / Tour Multi-Room Booking Modal
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [groupSuccessCode, setGroupSuccessCode] = useState<string | null>(null);
  const [groupName, setGroupName] = useState('');
  const [groupGuestName, setGroupGuestName] = useState('');
  const [groupPhone, setGroupPhone] = useState('');
  const [groupIdNumber, setGroupIdNumber] = useState('');
  const [groupCheckInDate, setGroupCheckInDate] = useState(today);
  const [groupCheckOutDate, setGroupCheckOutDate] = useState(addDaysISO(today, 1));
  const [groupSelectedIds, setGroupSelectedIds] = useState<string[]>([]);
  const [typeRequests, setTypeRequests] = useState<Record<string, number>>({});
  const [groupShortfallNotes, setGroupShortfallNotes] = useState<string[]>([]);
  const [groupDiscountMode, setGroupDiscountMode] = useState<'fixed' | 'percent'>('fixed');
  const [groupDiscountValue, setGroupDiscountValue] = useState(0);
  const [groupPaidAmount, setGroupPaidAmount] = useState(0);
  const [groupPaidManuallyEdited, setGroupPaidManuallyEdited] = useState(false);
  const [groupPaymentMethod, setGroupPaymentMethod] = useState<PaymentMethod>('cash');
  const [groupImmediateCheckIn, setGroupImmediateCheckIn] = useState(false);
  const [groupIncludeBreakfast, setGroupIncludeBreakfast] = useState(false);
  const [groupFreeBreakfast, setGroupFreeBreakfast] = useState(false);
  const [groupHotelDining, setGroupHotelDining] = useState(false);
  const [groupIncludeLunch, setGroupIncludeLunch] = useState(false);
  const [groupFreeLunch, setGroupFreeLunch] = useState(false);
  const [groupIncludeDinner, setGroupIncludeDinner] = useState(false);
  const [groupFreeDinner, setGroupFreeDinner] = useState(false);
  const [groupNotes, setGroupNotes] = useState('');

  // Checkout Modal State
  const [settleAmount, setSettleAmount] = useState(0);
  const [settleMethod, setSettleMethod] = useState<PaymentMethod>('cash');
  const [markCleaning, setMarkCleaning] = useState(true);
  const [coIncludeBreakfast, setCoIncludeBreakfast] = useState(false);
  const [coFreeBreakfast, setCoFreeBreakfast] = useState(false);
  const [coIncludeLunch, setCoIncludeLunch] = useState(false);
  const [coFreeLunch, setCoFreeLunch] = useState(false);
  const [coIncludeDinner, setCoIncludeDinner] = useState(false);
  const [coFreeDinner, setCoFreeDinner] = useState(false);
  const [coDiningClosedId, setCoDiningClosedId] = useState<string | null>(null);
  const [coDiningBusy, setCoDiningBusy] = useState(false);

  const selectedRoom = useMemo(
    () =>
      bookableRooms.find((r) => r.id === selectedRoomId) ||
      availableRooms[0] ||
      bookableRooms[0] ||
      null,
    [availableRooms, bookableRooms, selectedRoomId]
  );

  const effectiveRate = nightlyRate > 0 ? nightlyRate : selectedRoom?.nightlyRate ?? 0;
  const nights = calcNights(checkInDate, checkOutDate);
  const computedTotal = Math.max(0, nights * effectiveRate - discountInput);

  const availableCountByType = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const opt of roomTypeOptions) {
      counts[opt.code] = 0;
    }
    for (const r of availableRooms) {
      counts[r.roomType] = (counts[r.roomType] ?? 0) + 1;
    }
    return counts;
  }, [availableRooms, roomTypeOptions]);

  const groupSelectedRooms = useMemo(
    () => availableRooms.filter((r) => groupSelectedIds.includes(r.id)),
    [availableRooms, groupSelectedIds]
  );
  const groupNights = calcNights(groupCheckInDate, groupCheckOutDate);
  const groupGrossTotal = useMemo(
    () => groupSelectedRooms.reduce((sum, r) => sum + r.nightlyRate * groupNights, 0),
    [groupSelectedRooms, groupNights]
  );
  const groupComputedDiscount = useMemo(() => {
    if (groupGrossTotal <= 0 || groupDiscountValue <= 0) return 0;
    if (groupDiscountMode === 'percent') {
      const pct = Math.min(100, Math.max(0, groupDiscountValue));
      return Math.round((groupGrossTotal * pct) / 100);
    }
    return Math.min(groupGrossTotal, Math.max(0, groupDiscountValue));
  }, [groupGrossTotal, groupDiscountMode, groupDiscountValue]);
  const groupNetTotal = Math.max(0, groupGrossTotal - groupComputedDiscount);

  useEffect(() => {
    if (showNewModal && !paidManuallyEdited) {
      setPaidAmount(computedTotal);
    }
  }, [showNewModal, computedTotal, paidManuallyEdited]);

  useEffect(() => {
    if (showGroupModal && !groupPaidManuallyEdited) {
      setGroupPaidAmount(groupNetTotal);
    }
  }, [showGroupModal, groupNetTotal, groupPaidManuallyEdited]);

  const latestActivityDate = useMemo(() => {
    let latest = '';
    for (const bk of bookings) {
      const act = getBookingActivityDate(bk);
      if (act && act <= today && act > latest) latest = act;
      if (bk.checkOutDate && bk.checkOutDate <= today && bk.checkOutDate > latest) {
        latest = bk.checkOutDate;
      }
    }
    return latest || today;
  }, [bookings, today]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...bookings]
      .sort((a, b) => b.checkInDate.localeCompare(a.checkInDate))
      .filter((b) => statusFilter === 'all' || b.status === statusFilter)
      .filter((b) => {
        if (!q) return true;
        const bldg = getBuildingInfo(b.buildingId, b.roomId, b.floorId);
        return (
          b.guestName.toLowerCase().includes(q) ||
          b.bookingCode.toLowerCase().includes(q) ||
          b.roomNumber.toLowerCase().includes(q) ||
          b.guestPhone.toLowerCase().includes(q) ||
          bldg.name.toLowerCase().includes(q) ||
          bldg.code.toLowerCase().includes(q)
        );
      });
  }, [bookings, searchQuery, statusFilter, buildingById, roomBuildingMap, floorBuildingMap]);

  const { activeBoxBookings, historyListBookings } = useMemo(() => {
    const sortLatestFirst = (a: Booking, b: Booking) => {
      const secDiff = getBookingActivitySeconds(b) - getBookingActivitySeconds(a);
      if (secDiff !== 0) return secDiff;
      const outDiff = b.checkOutDate.localeCompare(a.checkOutDate);
      if (outDiff !== 0) return outDiff;
      const inDiff = b.checkInDate.localeCompare(a.checkInDate);
      if (inDiff !== 0) return inDiff;
      return a.roomNumber.localeCompare(b.roomNumber);
    };

    if (statusFilter === 'checked_out' || statusFilter === 'cancelled') {
      return {
        activeBoxBookings: [] as Booking[],
        historyListBookings: [...filteredBookings].sort(sortLatestFirst),
      };
    }

    const active: Booking[] = [];
    const history: Booking[] = [];

    for (const bk of filteredBookings) {
      if (bk.status === 'checked_in' || bk.status === 'confirmed') {
        active.push(bk);
      } else {
        history.push(bk);
      }
    }

    active.sort((a, b) => {
      const aLatest = getBookingActivityDate(a) === latestActivityDate ? 0 : 1;
      const bLatest = getBookingActivityDate(b) === latestActivityDate ? 0 : 1;
      if (aLatest !== bLatest) return aLatest - bLatest;
      const rankStatus = (st: BookingStatus) => (st === 'checked_in' ? 0 : 1);
      const rankDiff = rankStatus(a.status) - rankStatus(b.status);
      if (rankDiff !== 0) return rankDiff;
      return sortLatestFirst(a, b);
    });

    history.sort(sortLatestFirst);

    return {
      activeBoxBookings: active,
      historyListBookings: history,
    };
  }, [filteredBookings, statusFilter, latestActivityDate]);

  // Per-status + per-floor/building summary blocks
  const statusFloorSummary = useMemo(() => {
    type FloorSlot = { key: string; buildingId: string; buildingCode: string; floorNumber: number };
    const slotMap = new Map<string, FloorSlot>();
    const buildingIdsInView = new Set<string>();

    for (const f of floors) {
      const bid = resolveRecordBuildingId(f.buildingId);
      buildingIdsInView.add(bid);
      const key = `${bid}::${f.floorNumber}`;
      if (!slotMap.has(key)) {
        slotMap.set(key, {
          key,
          buildingId: bid,
          buildingCode: buildingById.get(bid)?.code || bid,
          floorNumber: f.floorNumber,
        });
      }
    }
    for (const bk of bookings) {
      if (bk.floorNumber > 0) {
        const bid = resolveRecordBuildingId(
          bk.buildingId ?? roomBuildingMap.get(bk.roomId) ?? floorBuildingMap.get(bk.floorId)
        );
        buildingIdsInView.add(bid);
        const key = `${bid}::${bk.floorNumber}`;
        if (!slotMap.has(key)) {
          slotMap.set(key, {
            key,
            buildingId: bid,
            buildingCode: buildingById.get(bid)?.code || bid,
            floorNumber: bk.floorNumber,
          });
        }
      }
    }

    const multiBuildingInView = buildingIdsInView.size > 1;
    const sortedSlots = Array.from(slotMap.values()).sort((a, b) => {
      const oa = buildingOrderMap.get(a.buildingId) ?? 99;
      const ob = buildingOrderMap.get(b.buildingId) ?? 99;
      if (oa !== ob) return oa - ob;
      return a.floorNumber - b.floorNumber;
    });

    const defs: {
      key: 'all' | BookingStatus;
      label: string;
      accent: string;
      idleCard: string;
      activeCard: string;
    }[] = [
      {
        key: 'all',
        label: 'ທັງໝົດ',
        accent: 'text-teal-950',
        idleCard: 'bg-gradient-to-br from-teal-50/85 via-white to-emerald-50/75 border-teal-200 hover:border-teal-400',
        activeCard: 'bg-gradient-to-br from-teal-100/90 via-emerald-50 to-sky-100/90 border-teal-500 ring-1 ring-teal-400/40',
      },
      {
        key: 'confirmed',
        label: 'ຈອງລ່ວງໜ້າ',
        accent: 'text-amber-800',
        idleCard: 'bg-gradient-to-br from-amber-50/85 via-white to-orange-50/70 border-amber-200 hover:border-amber-400',
        activeCard: 'bg-gradient-to-br from-amber-100/90 via-amber-50 to-orange-50 border-amber-500 ring-1 ring-amber-400/40',
      },
      {
        key: 'checked_in',
        label: 'ກຳລັງພັກ',
        accent: 'text-sky-800',
        idleCard: 'bg-gradient-to-br from-sky-50/85 via-white to-cyan-50/70 border-sky-200 hover:border-sky-400',
        activeCard: 'bg-gradient-to-br from-sky-100/90 via-cyan-50 to-teal-50 border-sky-500 ring-1 ring-sky-400/40',
      },
      {
        key: 'checked_out',
        label: 'ເຊັກເອົາແລ້ວ',
        accent: 'text-emerald-800',
        idleCard: 'bg-gradient-to-br from-emerald-50/85 via-white to-green-50/70 border-emerald-200 hover:border-emerald-400',
        activeCard: 'bg-gradient-to-br from-emerald-100/90 via-teal-50 to-green-50 border-emerald-500 ring-1 ring-emerald-400/40',
      },
      {
        key: 'cancelled',
        label: 'ຍົກເລີກ',
        accent: 'text-rose-700',
        idleCard: 'bg-gradient-to-br from-rose-50/80 via-white to-pink-50/65 border-rose-200 hover:border-rose-300',
        activeCard: 'bg-gradient-to-br from-rose-100/80 via-pink-50 to-slate-50 border-rose-400 ring-1 ring-rose-300/40',
      },
    ];

    return defs.map((def) => {
      const matching =
        def.key === 'all' ? bookings : bookings.filter((b) => b.status === def.key);
      const countsBySlot = new Map<string, number>();
      for (const s of sortedSlots) countsBySlot.set(s.key, 0);
      for (const b of matching) {
        const bid = resolveRecordBuildingId(
          b.buildingId ?? roomBuildingMap.get(b.roomId) ?? floorBuildingMap.get(b.floorId)
        );
        const key = `${bid}::${b.floorNumber}`;
        countsBySlot.set(key, (countsBySlot.get(key) ?? 0) + 1);
      }
      const floorText = sortedSlots
        .map((s) =>
          multiBuildingInView
            ? `ຊັ້ນ${s.floorNumber}(${s.buildingCode})/${countsBySlot.get(s.key) ?? 0}`
            : `ຊັ້ນ${s.floorNumber}/${countsBySlot.get(s.key) ?? 0}`
        )
        .join(' · ');
      return {
        ...def,
        total: matching.length,
        floorText,
      };
    });
  }, [bookings, floors, buildingById, buildingOrderMap, roomBuildingMap, floorBuildingMap]);

  function openEditBookingModal(bk: Booking) {
    setEditTarget(bk);
    setEdGuestName(bk.guestName);
    setEdGuestPhone(bk.guestPhone || '');
    setEdGuestIdNumber(bk.guestIdNumber || '');
    setEdGuestsCount(bk.guestsCount || 1);
    setEdCheckInDate(bk.checkInDate);
    setEdCheckOutDate(bk.checkOutDate);
    setEdNightlyRate(bk.nightlyRate || 0);
    setEdExtraCharges(bk.extraCharges || 0);
    setEdDiscountAmount(bk.discountAmount || 0);
    setEdPaidAmount(bk.paidAmount || 0);
    setEdIncludeBreakfast(Boolean(bk.includeBreakfast));
    setEdFreeBreakfast(Boolean(bk.freeBreakfast));
    setEdIncludeLunch(Boolean(bk.includeLunch || bk.hotelDining));
    setEdFreeLunch(Boolean(bk.freeLunch));
    setEdIncludeDinner(Boolean(bk.includeDinner));
    setEdFreeDinner(Boolean(bk.freeDinner));
    setEdNotes(bk.notes || '');
  }

  function openNewBookingForRoom(targetRoom?: Room) {
    const first =
      targetRoom && targetRoom.status !== 'maintenance'
        ? targetRoom
        : availableRooms[0] || bookableRooms[0];
    setSelectedRoomId(first?.id ?? '');
    setNightlyRate(first?.nightlyRate ?? 0);
    setDiscountInput(0);
    setPaidAmount(first?.nightlyRate ?? 0);
    setPaidManuallyEdited(false);
    setGuestName('');
    setGuestPhone('');
    setGuestIdNumber('');
    setGuestsCount(1);
    setCheckInDate(today);
    setCheckOutDate(addDaysISO(today, 1));
    setImmediateCheckIn(true);
    setRecordAsCheckedOut(false);
    setIncludeBreakfast(false);
    setFreeBreakfast(false);
    setHotelDining(false);
    setIncludeLunch(false);
    setFreeLunch(false);
    setIncludeDinner(false);
    setFreeDinner(false);
    setNotes('');
    setLocalNewModal(true);
  }

  function openNewBooking() {
    openNewBookingForRoom();
  }

  function openGroupBookingModal() {
    setGroupName('');
    setGroupGuestName('');
    setGroupPhone('');
    setGroupIdNumber('');
    setGroupCheckInDate(today);
    setGroupCheckOutDate(addDaysISO(today, 1));
    setGroupSelectedIds([]);
    setTypeRequests({});
    setGroupShortfallNotes([]);
    setGroupDiscountMode('fixed');
    setGroupDiscountValue(0);
    setGroupPaidAmount(0);
    setGroupPaidManuallyEdited(false);
    setGroupPaymentMethod('cash');
    setGroupImmediateCheckIn(false);
    setGroupIncludeBreakfast(false);
    setGroupFreeBreakfast(false);
    setGroupHotelDining(false);
    setGroupIncludeLunch(false);
    setGroupFreeLunch(false);
    setGroupIncludeDinner(false);
    setGroupFreeDinner(false);
    setGroupNotes('');
    setShowGroupModal(true);
  }

  function handleAutoPickByRoomType() {
    const picked: string[] = [];
    const warnings: string[] = [];
    roomTypeOptions.forEach((opt) => {
      const rt = opt.code;
      const want = Math.max(0, Math.round(typeRequests[rt] || 0));
      if (want === 0) return;
      const matches = availableRooms.filter((r) => r.roomType === rt).slice(0, want);
      matches.forEach((m) => picked.push(m.id));
      if (matches.length < want) {
        warnings.push(
          `${opt.name}: ຕ້ອງການ ${want} ຫ້ອງ ແຕ່ມີຫ້ອງວ່າງພຽງ ${matches.length} ຫ້ອງ (ຂາດ ${want - matches.length} ຫ້ອງ)`
        );
      }
    });
    setGroupSelectedIds(picked);
    setGroupShortfallNotes(warnings);
  }

  function toggleGroupRoomId(roomId: string) {
    setGroupSelectedIds((prev) =>
      prev.includes(roomId) ? prev.filter((id) => id !== roomId) : [...prev, roomId]
    );
  }

  async function handleCreateBooking(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRoom) return;
    setBusy(true);
    setActionError(null);
    try {
      await createBookingWithSync({
        room: selectedRoom,
        guestName,
        guestPhone,
        guestIdNumber,
        guestsCount,
        checkInDate,
        checkOutDate,
        nightlyRate: effectiveRate,
        discountAmount: discountInput,
        paidAmount,
        paymentMethod,
        immediateCheckIn,
        recordAsCheckedOut,
        includeBreakfast,
        freeBreakfast,
        hotelDining,
        includeLunch,
        freeLunch,
        includeDinner,
        freeDinner,
        notes,
        uid,
        userName,
        staffUids,
      });
      closeNewModal();
    } catch (err) {
      setActionError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateGroupBooking(e: React.FormEvent) {
    e.preventDefault();
    if (groupSelectedRooms.length === 0) return;
    setBusy(true);
    setActionError(null);
    try {
      const code = await createGroupBookingWithSync({
        rooms: groupSelectedRooms,
        groupName: groupName || groupGuestName,
        guestName: groupGuestName || groupName,
        guestPhone,
        guestIdNumber,
        checkInDate: groupCheckInDate,
        checkOutDate: groupCheckOutDate,
        groupDiscountAmount: groupComputedDiscount,
        paidAmount: groupPaidAmount,
        paymentMethod: groupPaymentMethod,
        immediateCheckIn: groupImmediateCheckIn,
        includeBreakfast: groupIncludeBreakfast,
        freeBreakfast: groupFreeBreakfast,
        hotelDining: groupHotelDining,
        includeLunch: groupIncludeLunch,
        freeLunch: groupFreeLunch,
        includeDinner: groupIncludeDinner,
        freeDinner: groupFreeDinner,
        notes: groupNotes,
        uid,
        userName,
        staffUids,
      });
      setGroupSuccessCode(code);
      setShowGroupModal(false);
    } catch (err) {
      setActionError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function openCheckoutModal(bk: Booking) {
    setActionError(null);
    setShowConfirmCheckoutPopup(false);
    setCheckoutTarget(bk);
    const due = Math.max(0, bk.totalAmount - bk.paidAmount);
    setSettleAmount(due);
    setCoIncludeBreakfast(Boolean(bk.includeBreakfast));
    setCoFreeBreakfast(Boolean(bk.freeBreakfast));
    setCoIncludeLunch(Boolean(bk.includeLunch || bk.hotelDining));
    setCoFreeLunch(Boolean(bk.freeLunch));
    setCoIncludeDinner(Boolean(bk.includeDinner));
    setCoFreeDinner(Boolean(bk.freeDinner));
    setCoDiningClosedId(bk.diningChecklistClosed ? bk.id : null);
    void publishCustomerDisplayBill({
      booking: bk,
      mealLogs,
      currency,
      hotelSettings,
      pendingSettleAmount: 0,
      isConfirmed: false,
    });
  }

  async function handleConfirmCloseDiningAtCheckout(bk: Booking) {
    setCoDiningBusy(true);
    setActionError(null);
    try {
      await updateBookingMeals(bk.id, {
        includeBreakfast: coIncludeBreakfast,
        freeBreakfast: coIncludeBreakfast ? coFreeBreakfast : false,
        hotelDining: coIncludeLunch,
        includeLunch: coIncludeLunch,
        freeLunch: coIncludeLunch ? coFreeLunch : false,
        includeDinner: coIncludeDinner,
        freeDinner: coIncludeDinner ? coFreeDinner : false,
      });
      await setBookingDiningChecklistClosed(bk.id, true);
      setCoDiningClosedId(bk.id);
    } catch (err) {
      setActionError(formatActionError(err));
    } finally {
      setCoDiningBusy(false);
    }
  }

  useEffect(() => {
    if (checkoutTarget) {
      void publishCustomerDisplayBill({
        booking: checkoutTarget,
        mealLogs,
        currency,
        hotelSettings,
        pendingSettleAmount: 0,
        isConfirmed: false,
      });
    }
  }, [checkoutTarget, mealLogs, currency, hotelSettings]);

  function buildPenaltyBillSnapshot(bk: Booking, confirmed: boolean): CustomerDisplayPenaltyBill {
    const origPaid = bk.paidAmount;
    const netRetained = Math.max(0, origPaid - refundAmountInput + extraPenaltyCollectInput);
    const bookingMealLogs = mealLogs.filter((m) => m.bookingId === bk.id);
    const mealTotalFromLogs = bookingMealLogs.reduce((s, m) => s + (m.totalCharge ?? 0), 0);
    const resolvedMealCharges = Math.max(bk.mealCharges ?? 0, mealTotalFromLogs);
    const mealParts: string[] = [];
    const bfCount = bookingMealLogs.filter((m) => m.mealType === 'breakfast').length;
    const lnCount = bookingMealLogs.filter((m) => m.mealType === 'lunch').length;
    const dnCount = bookingMealLogs.filter((m) => m.mealType === 'dinner').length;
    if (bfCount > 0) mealParts.push(`ເຊົ້າ ${bfCount} ຄັ້ງ`);
    if (lnCount > 0) mealParts.push(`ທ່ຽງ ${lnCount} ຄັ້ງ`);
    if (dnCount > 0) mealParts.push(`ແລງ ${dnCount} ຄັ້ງ`);
    return {
      bookingId: bk.id,
      bookingCode: bk.bookingCode,
      roomNumber: bk.roomNumber,
      floorNumber: bk.floorNumber,
      guestName: bk.guestName,
      guestPhone: bk.guestPhone,
      checkInDate: bk.checkInDate,
      checkOutDate: bk.checkOutDate,
      nights: bk.nights,
      originalTotal: bk.totalAmount,
      originalPaid: origPaid,
      mealCharges: resolvedMealCharges,
      mealDetailText: mealParts.join(' · '),
      penaltyAmount: penaltyAmountInput,
      refundAmount: refundAmountInput,
      extraPenaltyCollected: extraPenaltyCollectInput,
      netRetained,
      paymentMethod: cancelPayMethod,
      reason: cancelReasonInput.trim() || 'ຍົກເລີກການພັກ / ປັບໃໝ',
      items: penaltyItems,
      confirmed,
    };
  }

  useEffect(() => {
    if (penaltyCancelTarget) {
      void publishCustomerDisplayPenaltyBill({
        penaltyBill: buildPenaltyBillSnapshot(penaltyCancelTarget, false),
        currency,
        hotelSettings,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    penaltyCancelTarget,
    penaltyAmountInput,
    refundAmountInput,
    extraPenaltyCollectInput,
    cancelPayMethod,
    cancelReasonInput,
    penaltyItems,
    currency,
    hotelSettings,
  ]);

  function handleCheckoutSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutTarget) return;
    if (
      needsDiningCardClosureBeforeCheckout(checkoutTarget) &&
      coDiningClosedId !== checkoutTarget.id
    ) {
      setActionError('ຫ້ອງນີ້ມີບັດອາຫານ — ກະລຸນາຢືນຢັນ ຟຣີ ຫຼື ຈ່າຍ ແລະ ກົດປິດບັດອາຫານກ່ອນ Check-Out');
      return;
    }
    setActionError(null);
    setShowConfirmCheckoutPopup(true);
  }

  async function executeConfirmedCheckout() {
    if (!checkoutTarget) return;
    const settledSnapshot: Booking = {
      ...checkoutTarget,
      status: 'checked_out',
      paidAmount: checkoutTarget.paidAmount + Math.max(0, settleAmount),
    };
    setBusy(true);
    setActionError(null);
    try {
      await checkOutBookingAndSettle({
        booking: checkoutTarget,
        settlementAmount: settleAmount,
        paymentMethod: settleMethod,
        markRoomCleaning: markCleaning,
        uid,
        userName,
        staffUids,
      });
      void publishCustomerDisplayBill({
        booking: settledSnapshot,
        mealLogs,
        currency,
        hotelSettings,
        pendingSettleAmount: 0,
        isConfirmed: true,
      });
      setShowConfirmCheckoutPopup(false);
      setCheckoutTarget(null);
      setFinalBillState({ booking: settledSnapshot, isConfirmed: true });
    } catch (err) {
      setActionError(formatActionError(err));
      setShowConfirmCheckoutPopup(false);
    } finally {
      setBusy(false);
    }
  }

  function applyPenaltyForTarget(penaltyAmt: number, paidAmt: number) {
    const cleanPen = Math.max(0, Math.round(penaltyAmt));
    setPenaltyAmountInput(cleanPen);
    setRefundAmountInput(Math.max(0, paidAmt - cleanPen));
    setExtraPenaltyCollectInput(Math.max(0, cleanPen - paidAmt));
  }

  function addPenaltyDetailItem(labelOverride?: string, amountOverride?: number) {
    if (!penaltyCancelTarget) return;
    const label = (labelOverride ?? newPenaltyLabel).trim();
    const amt = Math.max(0, Math.round(amountOverride ?? newPenaltyAmount));
    if (!label || amt <= 0) return;
    const nextItems: CustomerDisplayPenaltyItem[] = [
      ...penaltyItems,
      { id: `pen_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, label, amount: amt },
    ];
    setPenaltyItems(nextItems);
    const totalFromItems = nextItems.reduce((s, item) => s + item.amount, 0);
    setPenaltyMode('amount');
    setPenaltyPercentInput(0);
    applyPenaltyForTarget(totalFromItems, penaltyCancelTarget.paidAmount);
    setNewPenaltyLabel('');
    setNewPenaltyAmount(0);
  }

  function removePenaltyDetailItem(id: string) {
    if (!penaltyCancelTarget) return;
    const nextItems = penaltyItems.filter((item) => item.id !== id);
    setPenaltyItems(nextItems);
    const totalFromItems = nextItems.reduce((s, item) => s + item.amount, 0);
    applyPenaltyForTarget(totalFromItems, penaltyCancelTarget.paidAmount);
  }

  function openPenaltyCancelModal(bk: Booking) {
    setActionError(null);
    setPenaltyCancelTarget(bk);
    setPenaltyMode('amount');
    setPenaltyPercentInput(0);
    setPenaltyItems([]);
    setNewPenaltyLabel('');
    setNewPenaltyAmount(0);
    setShowConfirmPenaltyPopup(false);
    applyPenaltyForTarget(0, bk.paidAmount);
    setCancelPayMethod('cash');
    setCancelReasonInput('ແຂກຂໍຍ້າຍບ່ອນພັກ / ຍົກເລີກກ່ອນເຂົ້າພັກ');
    setCancelMarkCleaning(false);
  }

  function handlePenaltyCancelSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!penaltyCancelTarget) return;
    setActionError(null);
    setShowConfirmPenaltyPopup(true);
  }

  async function executeConfirmedPenaltyCancel() {
    if (!penaltyCancelTarget) return;
    const itemsSummary =
      penaltyItems.length > 0
        ? penaltyItems.map((it) => `${it.label} ${formatMoney(it.amount, currency)}`).join(', ')
        : '';
    const fullReason = itemsSummary
      ? `${cancelReasonInput.trim() || 'ປັບໃໝຍົກເລີກ'} [${itemsSummary}]`
      : cancelReasonInput.trim();
    const confirmedBill = buildPenaltyBillSnapshot(penaltyCancelTarget, true);
    setBusy(true);
    setActionError(null);
    try {
      await cancelBookingWithPenaltyAndRefund({
        booking: penaltyCancelTarget,
        penaltyAmount: penaltyAmountInput,
        refundAmount: refundAmountInput,
        extraPenaltyCollected: extraPenaltyCollectInput,
        paymentMethod: cancelPayMethod,
        reason: fullReason,
        markRoomCleaning: cancelMarkCleaning,
        uid,
        userName,
        staffUids,
      });
      void publishCustomerDisplayPenaltyBill({
        penaltyBill: confirmedBill,
        currency,
        hotelSettings,
      });
      setShowConfirmPenaltyPopup(false);
      setPenaltyCancelTarget(null);
      setPenaltyBillState(confirmedBill);
    } catch (err) {
      setActionError(formatActionError(err));
      setShowConfirmPenaltyPopup(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">ການຈອງ ແລະ ແຂກເຂົ້າພັກ</h2>
          <p className="text-xs text-slate-500 mt-1">
            ຈັດການການຈອງລ່ວງໜ້າ, Check-In, Check-Out ແລະ ຕິດຕາມຍອດຄ້າງຊຳລະຂອງແຂກ
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {onOpenOnlinePortal && (
            <button
              type="button"
              onClick={onOpenOnlinePortal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-pink-50 to-purple-50 text-fuchsia-950 text-xs font-semibold rounded-lg hover:border-fuchsia-400 whitespace-nowrap cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-fuchsia-700" />
              <span>ເປີດໜ້າຈອງອອນລາຍ</span>
            </button>
          )}
          <button
            type="button"
            onClick={openGroupBookingModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-teal-600 bg-teal-50 text-teal-900 text-xs font-semibold rounded-lg hover:bg-teal-100 whitespace-nowrap cursor-pointer"
          >
            <Users className="w-4 h-4 text-teal-700" />
            <span>ຈອງແບບທົວ / ຫຼາຍຫ້ອງ</span>
          </button>
          <button
            type="button"
            onClick={openNewBooking}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>ສ້າງການຈອງ / Check-In</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError(null)}
            className="text-rose-700 hover:text-rose-950 font-semibold cursor-pointer shrink-0"
          >
            ປິດ
          </button>
        </div>
      )}

      {/* 5 Clickable Status Summary Blocks with Per-Floor Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {statusFloorSummary.map((item) => {
          const isSelected = statusFilter === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setStatusFilter(item.key)}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
                isSelected ? `${item.activeCard} shadow-xs` : item.idleCard
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className={`text-sm font-semibold ${item.accent}`}>{item.label}</span>
                <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                  {item.total}
                </span>
              </div>
              <div className="text-[11px] font-mono text-slate-600 leading-relaxed tabular-nums">
                {item.floorText || 'ຍັງບໍ່ມີຂໍ້ມູນຊັ້ນ'}
              </div>
            </button>
          );
        })}
      </div>

      {/* Distinct Color Room Status Overview Board */}
      {rooms.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                ສີສະຖານະແຕ່ລະຫ້ອງພັກ ({rooms.length} ຫ້ອງ)
              </h3>
              <span className="text-[11px] text-slate-500">
                ກົດຫ້ອງສີຂຽວເພື່ອຈອງ/Check-In · ກົດຫ້ອງມີແຂກ/ຈອງແລ້ວເພື່ອຄົ້ນຫາລາຍການ
              </span>
            </div>
            <button
              type="button"
              onClick={() => setShowRoomStatusBoard((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              {showRoomStatusBoard ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>ຫຍໍ້ຜັງຫ້ອງ</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>ສະແດງຜັງຫ້ອງ</span>
                </>
              )}
            </button>
          </div>

          {/* Clickable 5-Status Color Legend */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRoomStatusBoardFilter('all')}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                roomStatusBoardFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              ທັງໝົດ ({rooms.length})
            </button>
            {(
              ['available', 'occupied', 'reserved', 'cleaning', 'maintenance'] as RoomStatus[]
            ).map((st) => {
              const cnt = rooms.filter((r) => r.status === st).length;
              const style = ROOM_STATUS_CHIP_STYLES[st];
              const active = roomStatusBoardFilter === st;
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    setRoomStatusBoardFilter((prev) => (prev === st ? 'all' : st))
                  }
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                    style.card
                  } ${active ? 'ring-2 ring-slate-800 shadow-xs' : ''}`}
                >
                  <span className={`w-2.5 h-2.5 rounded-sm ${style.dot}`} />
                  <span>
                    {ROOM_STATUS_LABELS[st]} ({cnt})
                  </span>
                </button>
              );
            })}
          </div>

          {showRoomStatusBoard && (
            <div className="space-y-2.5 pt-1">
              {sortedFloorsByBuilding.map((fl) => {
                  const floorRooms = rooms
                    .filter(
                      (r) =>
                        r.floorId === fl.id &&
                        (roomStatusBoardFilter === 'all' || r.status === roomStatusBoardFilter)
                    )
                    .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));
                  if (floorRooms.length === 0) return null;
                  const flBuilding = getBuildingInfo(fl.buildingId, undefined, fl.id);
                  return (
                    <div
                      key={fl.id}
                      className="rounded-xl border border-slate-100 bg-slate-50/60 p-2.5 space-y-2"
                    >
                      <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-slate-700">
                        <span>ຊັ້ນ {fl.floorNumber}</span>
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-900 font-semibold text-[10px]">
                          <Building2 className="w-3 h-3 text-teal-700 shrink-0" />
                          <span>{flBuilding.name}</span>
                        </span>
                        <span className="text-slate-500 font-normal">({floorRooms.length} ຫ້ອງ)</span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-1.5">
                        {floorRooms.map((r) => {
                          const style = ROOM_STATUS_CHIP_STYLES[r.status] || ROOM_STATUS_CHIP_STYLES.available;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => {
                                if (r.status === 'available') {
                                  openNewBookingForRoom(r);
                                } else {
                                  setStatusFilter('all');
                                  setSearchQuery((prev) =>
                                    prev.trim() === r.roomNumber ? '' : r.roomNumber
                                  );
                                }
                              }}
                              title={`${r.roomNumber} · ${ROOM_STATUS_LABELS[r.status]}${
                                r.currentGuestName ? ` (${r.currentGuestName})` : ''
                              }`}
                              className={`text-left rounded-lg border px-2 py-1.5 transition-all cursor-pointer ${style.card}`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-mono font-bold text-xs">{r.roomNumber}</span>
                                {r.status === 'available' && (
                                  <CheckCircle2 className="w-3 h-3 text-emerald-700 shrink-0" />
                                )}
                                {r.status === 'occupied' && (
                                  <UserCheck className="w-3 h-3 text-sky-800 shrink-0" />
                                )}
                                {r.status === 'reserved' && (
                                  <KeyRound className="w-3 h-3 text-amber-800 shrink-0" />
                                )}
                                {r.status === 'cleaning' && (
                                  <Sparkles className="w-3 h-3 text-violet-700 shrink-0" />
                                )}
                                {r.status === 'maintenance' && (
                                  <Wrench className="w-3 h-3 text-rose-700 shrink-0" />
                                )}
                              </div>
                              <div className="text-[10px] truncate opacity-85 mt-0.5">
                                {r.currentGuestName
                                  ? r.currentGuestName
                                  : ROOM_STATUS_LABELS[r.status]}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </section>
      )}

      {groupSuccessCode && (
        <div className="rounded-xl border border-teal-300 bg-teal-50/80 px-4 py-3 flex items-center justify-between gap-3 text-xs text-teal-950">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
            <span>
              ບັນທຶກການຈອງແບບທົວ / ຫຼາຍຫ້ອງສຳເລັດ! ລະຫັດກຸ່ມ: <strong className="font-mono">{groupSuccessCode}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGroupSuccessCode(null)}
            className="text-teal-700 hover:text-teal-950 font-semibold cursor-pointer"
          >
            ປິດ
          </button>
        </div>
      )}

      <DraggableModal
        open={Boolean(lastConfirmedWa)}
        onClose={() => setLastConfirmedWa(null)}
        title={
          lastConfirmedWa
            ? `ຢືນຢັນຫ້ອງ ${lastConfirmedWa.roomNumber} ສຳເລັດແລ້ວ`
            : ''
        }
        subtitle="ສົ່ງຂໍ້ຄວາມແຈ້ງຢືນຢັນເຂົ້າ WhatsApp ລູກຄ້າ"
        icon={<CheckCircle2 className="w-5 h-5 text-emerald-600" />}
        maxWidthClass="max-w-md"
      >
        {lastConfirmedWa && (() => {
          const waHref = buildWhatsAppUrl(lastConfirmedWa.guestPhone, lastConfirmedWa.message);
          return (
            <div className="p-6 space-y-4 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/80 p-3.5 space-y-1.5 text-emerald-950">
                <div className="font-semibold">
                  ບັນທຶກການຈອງຫ້ອງ <span className="font-mono">{lastConfirmedWa.roomNumber}</span> ສຳລັບທ່ານ{' '}
                  {lastConfirmedWa.guestName} ໃນລະບົບແລ້ວ!
                </div>
                <p className="text-[11px] text-emerald-800 leading-relaxed">
                  ກົດປຸ່ມສີຂຽວດ້ານລຸ່ມເພື່ອເປີດແອບ WhatsApp (ພິມຂໍ້ຄວາມ ແລະ ເບີລູກຄ້າໄວ້ໃຫ້ອັດຕະໂນມັດ) ແລ້ວກົດສົ່ງຫາລູກຄ້າໂດຍກົງໄດ້ເລີຍ.
                </p>
              </div>

              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-slate-700 leading-relaxed whitespace-pre-wrap">
                {lastConfirmedWa.message}
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {waHref ? (
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>
                      ເປີດ WhatsApp ສົ່ງຫາ {lastConfirmedWa.guestName}{' '}
                      {lastConfirmedWa.guestPhone ? `(${lastConfirmedWa.guestPhone})` : ''}
                    </span>
                  </a>
                ) : (
                  <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] text-amber-900">
                    ບໍ່ພົບເບີໂທ WhatsApp ຂອງລູກຄ້າ ຫຼື ເບີໂທບໍ່ຄົບ — ກະລຸນາກົດຄັດລອກຂໍ້ຄວາມເພື່ອສົ່ງເອງ.
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(lastConfirmedWa.message);
                      setCopiedWaNotice(true);
                      setTimeout(() => setCopiedWaNotice(false), 2000);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-white border border-slate-300 text-slate-800 font-semibold rounded-lg hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>{copiedWaNotice ? 'ຄັດລອກແລ້ວ ✓' : 'ຄັດລອກຂໍ້ຄວາມ'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setLastConfirmedWa(null)}
                    className="px-4 py-2 border border-slate-200 text-slate-600 font-medium rounded-lg hover:bg-slate-100 cursor-pointer"
                  >
                    ປິດ
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </DraggableModal>

      {/* Pending Online Bookings Panel */}
      {pendingOnlineRequests.length > 0 && (
        <section className="rounded-xl border-2 border-fuchsia-400 bg-gradient-to-br from-fuchsia-50 via-pink-50/70 to-purple-50 p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-fuchsia-950 font-semibold text-sm">
              <Globe className="w-4 h-4 text-fuchsia-700" />
              <span>ຄຳຂໍຈອງອອນລາຍລໍຖ້າຢືນຢັນ ({pendingOnlineRequests.length})</span>
            </div>
            <span className="text-xs text-fuchsia-800">
              ກົດ &quot;ຢືນຢັນ &amp; ສົ່ງຂໍ້ຄວາມ&quot; ຫຼື ສົ່ງຕອບກັບຜ່ານ WhatsApp ຫາແຂກໄດ້ທັນທີ
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-3 gap-y-6 pt-5">
            {pendingOnlineRequests.map((req) => {
              const waQuickMsg = `ສະບາຍດີທ່ານ ${req.guestName}, ໂຮງແຮມ ຖາວອນ ແກລນ ໄດ້ຮັບຄຳຂໍຈອງຫ້ອງ ${req.roomNumber} (ຊັ້ນ ${req.floorNumber}) ວັນທີ ${req.checkInDate} → ${req.checkOutDate} ລະຫັດ ${req.requestCode} ແລ້ວ.`;
              const waHref = buildWhatsAppUrl(req.guestPhone, waQuickMsg);
              const reqHHMM = formatTimestampHHMM(req.createdAt);
              const reqShortTime = formatTimestampShortDateTime(req.createdAt);
              return (
                <div
                  key={req.id}
                  className="relative bg-white border border-fuchsia-300 rounded-xl p-4 flex flex-col justify-between gap-3"
                >
                  <span className="pointer-events-none absolute -top-6 right-2 z-10 inline-flex items-center gap-1.5 text-xs leading-none font-extrabold text-rose-600 whitespace-nowrap floating-bell-label">
                    <Bell className="w-4 h-4 text-rose-600 fill-rose-100 animate-bell-ring shrink-0" />
                    <span>{reqHHMM ? `ຈອງອອນລາຍ ${reqHHMM}` : 'ຈອງອອນລາຍ'}</span>
                  </span>
                  <div className="space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="font-mono font-bold text-sm text-fuchsia-950">
                          ຫ້ອງ {req.roomNumber}
                        </span>
                        <span className="text-slate-500">
                          · ຊັ້ນ {req.floorNumber} ·{' '}
                          <span className="font-semibold text-teal-800">
                            {getBuildingInfo(undefined, req.roomId, req.floorId).name}
                          </span>
                        </span>
                      </div>
                      <span className="font-mono text-[11px] text-fuchsia-700">[{req.requestCode}]</span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900">ແຂກ: {req.guestName}</span>
                      {req.guestPhone && (
                        <span className="font-mono text-slate-600">{req.guestPhone}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 font-mono text-slate-700 tabular-nums">
                      <span>
                        {req.checkInDate} → {req.checkOutDate} ({req.nights} ຄືນ)
                      </span>
                      <span className="font-semibold text-slate-950">
                        {formatMoney(req.totalAmount, currency)}
                      </span>
                    </div>
                    {reqShortTime && (
                      <div className="text-[11px] font-mono text-fuchsia-900/90 tabular-nums">
                        ເວລາຈອງ: {reqShortTime} · ລໍຖ້າອະນຸມັດ
                      </div>
                    )}
                    {req.notes && (
                      <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-md">
                        ໝາຍເຫດ: {req.notes}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-fuchsia-100">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setActionError(null);
                        try {
                          await rejectOnlineBooking({
                            onlineBooking: req,
                            replyMessage: `ຂໍອະໄພ: ຫ້ອງ ${req.roomNumber} ບໍ່ວ່າງໃນຊ່ວງວັນທີ ${req.checkInDate} → ${req.checkOutDate}.`,
                            staffUids,
                          });
                        } catch (err) {
                          setActionError(formatActionError(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 border border-rose-200 text-rose-700 text-xs font-medium rounded-lg hover:bg-rose-50 cursor-pointer"
                    >
                      ປະຕິເສດ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        setConfirmOnlineTarget(req);
                        setOnlineReplyText(
                          `ຢືນຢັນການຈອງສຳເລັດ: ຫ້ອງ ${req.roomNumber} (ຊັ້ນ ${req.floorNumber}) ຂອງທ່ານ ${req.guestName} (${req.checkInDate} → ${req.checkOutDate}) ຖືກຈອງໄດ້ແລ້ວ! ລະຫັດ: ${req.requestCode}`
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white text-xs font-semibold rounded-lg hover:from-fuchsia-800 hover:to-purple-800 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ຢືນຢັນ &amp; ສົ່ງຂໍ້ຄວາມຕອບກັບ</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Search Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ຄົ້ນຫາຊື່ແຂກ, ເລກຫ້ອງ, ເບີໂທ, ລະຫັດ..."
            className="w-full pl-9 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span>
            ກຳລັງເຄື່ອນໄຫວ {activeBoxBookings.length} ຫ້ອງ · ປະຫວັດອອກແລ້ວ {historyListBookings.length} ລາຍການ
          </span>
          {statusFilter !== 'all' && (
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className="text-teal-700 hover:underline font-medium cursor-pointer"
            >
              ສະແດງທັງໝົດ
            </button>
          )}
        </div>
      </div>

      {/* Active & Latest-Day Room Boxes Grid */}
      {statusFilter !== 'checked_out' && statusFilter !== 'cancelled' && (
        <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                ຫ້ອງທີ່ກຳລັງພັກ &amp; ຈອງລ່ວງໜ້າ ({activeBoxBookings.length})
              </h3>
              <span className="text-[11px] text-slate-500 font-mono">
                (ສະແດງສະເພາະຫ້ອງທີ່ຍັງເຄື່ອນໄຫວ · ອັບເດດລ້າສຸດ {latestActivityDate})
              </span>
            </div>
          </div>
          {activeBoxBookings.length === 0 ? (
            <div className="p-8 text-center">
              <CalendarCheck2 className="w-8 h-8 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-medium text-slate-800">
                ບໍ່ພົບລາຍການຫ້ອງທີ່ກຳລັງເຄື່ອນໄຫວ
              </p>
              <p className="text-xs text-slate-500 mt-1">
                ກົດປຸ່ມດ້ານເທິງເພື່ອຮັບແຂກ Check-In ຫຼື ເບິ່ງລາຍການປະຫວັດດ້ານລຸ່ມ
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-2.5 gap-y-7 pt-5">
              {activeBoxBookings.map((bk) => {
              const balance = Math.max(0, bk.totalAmount - bk.paidAmount);
              const isDueUnpaid =
                bk.status !== 'cancelled' && bk.checkOutDate <= today && balance > 0;
              const isDueOrOverdueCheckout =
                bk.status === 'checked_in' && bk.checkOutDate <= today;
              const isNewCheckIn =
                bk.status === 'checked_in' && isBookingNewCheckInToday(bk, today);
              const isContinuingStay =
                bk.status === 'checked_in' && !isDueOrOverdueCheckout && !isNewCheckIn;
              const checkInHHMM = formatTimestampHHMM(bk.checkedInAt ?? bk.createdAt);
              const bookedHHMM = formatTimestampHHMM(bk.bookedAt ?? bk.createdAt);
              const bookedPrefix = bookedHHMM ? `ຈອງ ${bookedHHMM}/` : '';

              let cardAlertLabel: string | null = null;
              let cardAlertSubTime: string | null = null;
              let cardAlertTone: 'urgent' | 'checkin' | 'waiting' = 'urgent';

              if (isDueUnpaid) {
                const baseLabel =
                  bk.checkOutDate < today ? 'ກາຍກຳນົດ·ຄ້າງຊຳລະ' : 'ຮອດມື້ຊຳລະ';
                cardAlertLabel =
                  bk.status === 'confirmed' ? `${bookedPrefix}${baseLabel}` : baseLabel;
              } else if (bk.status === 'checked_in' && bk.checkOutDate < today) {
                cardAlertLabel = 'ກາຍມື້ອອກ';
              } else if (bk.status === 'checked_in' && bk.checkOutDate === today) {
                cardAlertLabel = 'ອອກມື້ນີ້';
              } else if (isNewCheckIn) {
                cardAlertLabel = checkInHHMM ? `ເຂົ້າຫ້ອງ ${checkInHHMM}` : 'ເຂົ້າຫ້ອງມື້ນີ້';
                cardAlertTone = 'checkin';
              } else if (bk.status === 'confirmed' && bk.checkInDate < today) {
                cardAlertLabel = `${bookedPrefix}ກາຍມື້ເຂົ້າ`;
              } else if (bk.status === 'confirmed' && bk.checkInDate === today) {
                cardAlertLabel = `${bookedPrefix}ເຂົ້າມື້ນີ້`;
              } else if (bk.status === 'confirmed' && bk.checkInDate > today) {
                cardAlertLabel = `${bookedPrefix}ເຂົ້າມື້ຖັດໄປ`;
                cardAlertTone = 'waiting';
              }

              if (isDueOrOverdueCheckout && isNewCheckIn && checkInHHMM) {
                cardAlertSubTime = `ເຂົ້າ ${checkInHHMM}`;
              }

              const waHref = bk.guestPhone
                ? buildWhatsAppUrl(
                    bk.guestPhone,
                    `ສະບາຍດີທ່ານ ${bk.guestName}, ຂໍ້ມູນການຈອງຫ້ອງ ${bk.roomNumber} (${bk.checkInDate} → ${bk.checkOutDate}) ລະຫັດ ${bk.bookingCode} ທີ່ໂຮງແຮມ ຖາວອນ ແກລນ`
                  )
                : '';
              const cardTheme = isDueUnpaid
                ? 'bg-gradient-to-br from-rose-100/95 via-orange-50/80 to-amber-50 border-rose-400 border-l-4 border-l-rose-600 ring-1 ring-rose-200'
                : isNewCheckIn && !isDueOrOverdueCheckout
                ? 'bg-gradient-to-br from-emerald-50 via-teal-50/90 to-cyan-100/80 border-emerald-400 border-l-4 border-l-emerald-600'
                : bk.status === 'checked_in'
                ? 'bg-gradient-to-br from-sky-100/80 via-sky-50/70 to-cyan-50/80 border-sky-300 border-l-4 border-l-sky-600'
                : bk.status === 'confirmed'
                ? 'bg-gradient-to-br from-amber-100/75 via-amber-50/65 to-yellow-50/80 border-amber-300 border-l-4 border-l-amber-500'
                : bk.status === 'checked_out'
                ? 'bg-gradient-to-br from-emerald-100/70 via-emerald-50/60 to-teal-50/70 border-emerald-300 border-l-4 border-l-emerald-600'
                : 'bg-slate-100/80 border-slate-300 border-l-4 border-l-rose-400';
              const statusBadgeText =
                isNewCheckIn && !isDueOrOverdueCheckout
                  ? 'ກຳລັງເຂົ້າພັກ'
                  : isContinuingStay
                  ? 'ພັກມາແລ້ວ'
                  : BOOKING_STATUS_LABELS[bk.status];
              return (
                <div
                  key={bk.id}
                  className={`relative rounded-xl border p-2.5 flex flex-col justify-between gap-1.5 text-xs ${cardTheme}`}
                >
                  {cardAlertLabel && (
                    <span
                      className={`pointer-events-none absolute right-1.5 z-10 inline-flex items-start gap-1 leading-none font-extrabold whitespace-nowrap floating-bell-label ${
                        cardAlertSubTime ? '-top-6' : '-top-4'
                      } ${
                        cardAlertTone === 'checkin'
                          ? 'text-emerald-700'
                          : cardAlertTone === 'waiting'
                            ? 'text-amber-700'
                            : 'text-rose-600'
                      }`}
                    >
                      <Bell
                        className={`w-3.5 h-3.5 animate-bell-ring shrink-0 mt-0.5 ${
                          cardAlertTone === 'checkin'
                            ? 'text-emerald-600 fill-emerald-100'
                            : cardAlertTone === 'waiting'
                              ? 'text-amber-600 fill-amber-100'
                              : 'text-rose-600 fill-rose-100'
                        }`}
                      />
                      <span className="flex flex-col items-end leading-tight">
                        <span className="text-[10px]">{cardAlertLabel}</span>
                        {cardAlertSubTime && (
                          <span
                            className={`text-[9px] font-mono font-bold tabular-nums mt-0.5 ${
                              cardAlertTone === 'checkin' ? 'text-emerald-800' : 'text-fuchsia-700'
                            }`}
                          >
                            {cardAlertSubTime}
                          </span>
                        )}
                      </span>
                    </span>
                  )}
                  <div className="space-y-1">
                    {/* Top Row: Room + Badges + Status */}
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1 min-w-0 flex-wrap">
                        <span className="font-mono font-bold text-sm text-slate-950">
                          {bk.roomNumber}
                        </span>
                        <span className="text-[10px] text-slate-600">
                          ຊັ້ນ {bk.floorNumber} ·{' '}
                          <span className="font-semibold text-teal-800">
                            {getBuildingInfo(bk.buildingId, bk.roomId, bk.floorId).name}
                          </span>
                        </span>
                        {bk.groupCode && (
                          <span className="px-1 py-0.5 rounded bg-teal-100 text-teal-900 text-[9px] font-semibold">
                            ທົວ
                          </span>
                        )}
                        {bk.source === 'online' && (
                          <span className="px-1 py-0.5 rounded bg-fuchsia-100 text-fuchsia-800 text-[9px] font-semibold">
                            ອອນລາຍ
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                          isNewCheckIn && !isDueOrOverdueCheckout
                            ? 'bg-emerald-600 text-white'
                            : bk.status === 'checked_in'
                            ? 'bg-sky-600 text-white'
                            : bk.status === 'confirmed'
                            ? 'bg-amber-500 text-white'
                            : bk.status === 'checked_out'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-rose-600 text-white'
                        }`}
                      >
                        {statusBadgeText}
                      </span>
                    </div>

                    {/* Guest + Phone + WhatsApp */}
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="font-semibold text-slate-900 truncate">
                        {bk.guestName}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {bk.guestPhone && (
                          <span className="text-[10px] font-mono text-slate-500">
                            {bk.guestPhone}
                          </span>
                        )}
                        {waHref && (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 px-1.5 py-0.5 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded text-[10px] font-semibold hover:bg-emerald-100"
                            title="ສົ່ງ WhatsApp"
                          >
                            <MessageCircle className="w-2.5 h-2.5" />
                            <span>WA</span>
                          </a>
                        )}
                      </div>
                    </div>

                    {/* Dates + Compact Meals */}
                    <div className="flex items-center justify-between gap-1.5 flex-wrap">
                      <span className="font-mono text-[10px] text-slate-600 tabular-nums">
                        {bk.checkInDate.slice(5)} → {bk.checkOutDate.slice(5)} ({bk.nights}ຄ)
                      </span>
                      {(() => {
                        const bkMeals = mealCountsByBooking.get(bk.id);
                        const showAny =
                          bk.includeBreakfast ||
                          bk.includeLunch ||
                          bk.includeDinner ||
                          bk.hotelDining ||
                          (bkMeals?.total ?? 0) > 0;
                        if (!showAny) return null;
                        return (
                          <div className="flex items-center gap-1 flex-wrap">
                            {(bk.includeBreakfast || (bkMeals?.breakfast ?? 0) > 0) && (
                              <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[9px] font-semibold">
                                <Coffee className="w-2.5 h-2.5" />
                                <span>
                                  ເຂົ້າເຊົ້າ{bk.freeBreakfast ? 'ຟຣີ' : ''}
                                  {bkMeals?.breakfast ? ` (${bkMeals.breakfast} ຄັ້ງ)` : ''}
                                </span>
                              </span>
                            )}
                            {(bk.includeLunch || bk.hotelDining || (bkMeals?.lunch ?? 0) > 0) && (
                              <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-teal-50 border border-teal-300 text-teal-900 text-[9px] font-semibold">
                                <UtensilsCrossed className="w-2.5 h-2.5" />
                                <span>
                                  ເຂົ້າທ່ຽງ{bk.freeLunch ? 'ຟຣີ' : ''}
                                  {bkMeals?.lunch ? ` (${bkMeals.lunch} ຄັ້ງ)` : ''}
                                </span>
                              </span>
                            )}
                            {(bk.includeDinner || (bkMeals?.dinner ?? 0) > 0) && (
                              <span className="inline-flex items-center gap-0.5 px-1 py-0.5 rounded bg-indigo-50 border border-indigo-300 text-indigo-900 text-[9px] font-semibold">
                                <UtensilsCrossed className="w-2.5 h-2.5" />
                                <span>
                                  ເຂົ້າແລງ{bk.freeDinner ? 'ຟຣີ' : ''}
                                  {bkMeals?.dinner ? ` (${bkMeals.dinner} ຄັ້ງ)` : ''}
                                </span>
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </div>

                    {/* Compact Single-Line Financials */}
                    <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-lg bg-white/75 border border-slate-200/70 font-mono text-[11px] tabular-nums">
                      <span className="font-bold text-slate-900" title="ຍອດລວມ">
                        {formatMoney(bk.totalAmount, currency)}
                      </span>
                      <div className="flex items-center gap-1.5 text-[10px]">
                        <span className="font-semibold text-emerald-700" title="ຊຳລະແລ້ວ">
                          ຈ່າຍ {formatMoney(bk.paidAmount, currency)}
                        </span>
                        {balance > 0 && bk.status !== 'cancelled' && (
                          <span className="font-bold text-rose-600" title="ຍອດຄ້າງ">
                            ຄ້າງ {formatMoney(balance, currency)}
                          </span>
                        )}
                      </div>
                    </div>

                    <BookingTimelineBadges booking={bk} variant="compact" />
                  </div>

                  {/* Compact Actions */}
                  <div className="flex flex-wrap items-center justify-end gap-1 pt-1 border-t border-slate-200/70 text-[11px]">
                    <button
                      type="button"
                      onClick={() => openEditBookingModal(bk)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 border border-slate-200 bg-white text-slate-700 rounded hover:bg-slate-100 cursor-pointer"
                      title="ແກ້ໄຂຂໍ້ມູນແຂກ, ວັນທີເຂົ້າ-ອອກ & ປະຫວັດ"
                    >
                      <Edit3 className="w-2.5 h-2.5" />
                      <span>ແກ້ໄຂ</span>
                    </button>
                    {bk.status === 'confirmed' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          if (bk.checkInDate !== today) {
                            setEarlyCheckInTarget(bk);
                            return;
                          }
                          setBusy(true);
                          setActionError(null);
                          try {
                            await checkInBooking(bk);
                          } catch (err) {
                            setActionError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-2 py-0.5 bg-sky-700 text-white rounded hover:bg-sky-800 cursor-pointer font-medium"
                      >
                        Check-In
                      </button>
                    )}
                    {(bk.status === 'checked_in' || bk.status === 'confirmed') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setFinalBillState({ booking: bk })}
                          className="inline-flex items-center gap-1 px-2 py-0.5 border border-sky-200 bg-sky-50 text-sky-900 rounded hover:bg-sky-100 cursor-pointer font-medium"
                          title="ເບິ່ງ / ພິມໃບບິນສຸດທ້າຍ"
                        >
                          <Receipt className="w-2.5 h-2.5" />
                          <span>ໃບບິນ</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openCheckoutModal(bk)}
                          className="px-2 py-0.5 bg-teal-700 text-white rounded hover:bg-teal-800 cursor-pointer font-medium"
                        >
                          Check-Out
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => openPenaltyCancelModal(bk)}
                      className="inline-flex items-center gap-0.5 px-2 py-0.5 bg-rose-50 border border-rose-300 text-rose-800 rounded hover:bg-rose-100 cursor-pointer font-semibold"
                      title="ຍົກເລີກ (ປັບໃໝ/ຄືນເງິນ)"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>ຍົກເລີກ/ປັບ</span>
                    </button>
                    {bk.status === 'confirmed' && bk.paidAmount === 0 &&
                      (cancelTargetId === bk.id ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            setBusy(true);
                            setActionError(null);
                            try {
                              await cancelBooking(bk);
                              setCancelTargetId(null);
                            } catch (err) {
                              setActionError(formatActionError(err));
                            } finally {
                              setBusy(false);
                            }
                          }}
                          className="px-2 py-0.5 bg-rose-600 text-white rounded hover:bg-rose-700 cursor-pointer"
                        >
                          ຢືນຢັນຍົກເລີກ
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setCancelTargetId(bk.id)}
                          className="px-2 py-0.5 border border-slate-200 bg-white text-rose-600 rounded hover:bg-rose-50 cursor-pointer"
                        >
                          ຍົກເລີກດ່ວນ
                        </button>
                      ))}
                  </div>
                </div>
              );
            })}
            </div>
          )}
        </div>
      )}

      {/* Plain History List for Checked-out / Cancelled Bookings */}
      {historyListBookings.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-sm font-semibold text-slate-900">
                ປະຫວັດລາຍການທີ່ອອກແລ້ວ &amp; ຍົກເລີກ ({historyListBookings.length} ລາຍການ)
              </h3>
              <p className="text-[11px] text-slate-500">
                ສະແດງເປັນລິດລາຍການທຳມະດາ ເພື່ອບໍ່ໃຫ້ປົນກັບບັອກຫ້ອງທີ່ກຳລັງເຄື່ອນໄຫວ
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowHistoryList((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              {showHistoryList || searchQuery.trim() !== '' || statusFilter === 'checked_out' || statusFilter === 'cancelled' ? (
                <>
                  <ChevronUp className="w-3.5 h-3.5" />
                  <span>ຫຍໍ້ປະຫວັດ</span>
                </>
              ) : (
                <>
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>ເປີດເບິ່ງປະຫວັດ ({historyListBookings.length})</span>
                </>
              )}
            </button>
          </div>

          {(showHistoryList ||
            searchQuery.trim() !== '' ||
            statusFilter === 'checked_out' ||
            statusFilter === 'cancelled') && (
            <div className="overflow-x-auto max-h-96 overflow-y-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600 z-10">
                  <tr>
                    <th className="text-left px-3 py-2.5 font-medium">ຫ້ອງ / ລະຫັດ</th>
                    <th className="text-left px-3 py-2.5 font-medium">ຊື່ແຂກ &amp; ເບີໂທ</th>
                    <th className="text-left px-3 py-2.5 font-medium">ວັນທີເຂົ້າ → ອອກ</th>
                    <th className="text-right px-3 py-2.5 font-medium">ຍອດລວມ / ຈ່າຍແລ້ວ</th>
                    <th className="text-center px-3 py-2.5 font-medium">ສະຖານະ</th>
                    <th className="text-right px-3 py-2.5 font-medium">ຈັດການ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {historyListBookings.map((bk) => {
                    const balance = Math.max(0, bk.totalAmount - bk.paidAmount);
                    const waHref = bk.guestPhone
                      ? buildWhatsAppUrl(
                          bk.guestPhone,
                          `ສະບາຍດີທ່ານ ${bk.guestName}, ຂໍ້ມູນການພັກຫ້ອງ ${bk.roomNumber} (${bk.checkInDate} → ${bk.checkOutDate}) ລະຫັດ ${bk.bookingCode} ທີ່ໂຮງແຮມ ຖາວອນ ແກລນ`
                        )
                      : '';
                    return (
                      <tr key={bk.id} className="hover:bg-slate-50/70">
                        <td className="px-3 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-mono font-bold text-slate-900">
                              {bk.roomNumber}
                            </span>
                            <span className="text-[10px] text-slate-600">
                              ຊັ້ນ {bk.floorNumber} ·{' '}
                              <span className="font-semibold text-teal-800">
                                {getBuildingInfo(bk.buildingId, bk.roomId, bk.floorId).name}
                              </span>
                            </span>
                            {bk.groupCode && (
                              <span className="px-1 py-0.5 rounded bg-teal-100 text-teal-900 text-[9px] font-semibold">
                                ທົວ
                              </span>
                            )}
                            {bk.source === 'online' && (
                              <span className="px-1 py-0.5 rounded bg-fuchsia-100 text-fuchsia-800 text-[9px] font-semibold">
                                ອອນລາຍ
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] font-mono text-slate-400">
                            {bk.bookingCode}
                          </div>
                        </td>
                        <td className="px-3 py-2">
                          <div className="font-medium text-slate-900">{bk.guestName}</div>
                          {bk.guestPhone && (
                            <div className="text-[11px] font-mono text-slate-500">
                              {bk.guestPhone}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap font-mono text-slate-700 tabular-nums">
                          <div>
                            {bk.checkInDate} → {bk.checkOutDate}{' '}
                            <span className="text-slate-400">({bk.nights} ຄືນ)</span>
                          </div>
                          <BookingTimelineBadges booking={bk} variant="table" />
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap font-mono tabular-nums">
                          <div className="font-semibold text-slate-900">
                            {formatMoney(bk.totalAmount, currency)}
                          </div>
                          <div className="text-[10px] text-emerald-700">
                            ຈ່າຍ {formatMoney(bk.paidAmount, currency)}
                            {balance > 0 && bk.status !== 'cancelled' && (
                              <span className="text-rose-600 font-semibold ml-1.5">
                                (ຄ້າງ {formatMoney(balance, currency)})
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-2 text-center whitespace-nowrap">
                          <span
                            className={`inline-block text-[10px] font-semibold px-2 py-0.5 rounded ${
                              bk.status === 'checked_out'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-rose-100 text-rose-800'
                            }`}
                          >
                            {BOOKING_STATUS_LABELS[bk.status]}
                          </span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          <div className="inline-flex flex-wrap items-center justify-end gap-1">
                            {bk.status === 'checked_out' && (
                              <button
                                type="button"
                                onClick={() => setFinalBillState({ booking: bk })}
                                className="inline-flex items-center gap-1 px-2 py-1 border border-sky-200 bg-sky-50 text-sky-900 rounded hover:bg-sky-100 cursor-pointer text-[11px] font-semibold"
                                title="ເບິ່ງ / ພິມໃບບິນສຸດທ້າຍ"
                              >
                                <Receipt className="w-3 h-3" />
                                <span>ໃບບິນ</span>
                              </button>
                            )}
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-0.5 px-2 py-1 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded hover:bg-emerald-100 text-[10px] font-semibold"
                                title="ສົ່ງ WhatsApp"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>WA</span>
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => openEditBookingModal(bk)}
                              className="inline-flex items-center gap-1 px-2 py-1 border border-slate-200 bg-white text-slate-700 rounded hover:bg-slate-100 cursor-pointer text-[11px]"
                              title="ແກ້ໄຂຂໍ້ມູນແຂກ, ວັນທີເຂົ້າ-ອອກ & ປະຫວັດ"
                            >
                              <Edit3 className="w-3 h-3" />
                              <span>ແກ້ໄຂ</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                if (bk.checkInDate !== today) {
                                  setEarlyCheckInTarget(bk);
                                  return;
                                }
                                setBusy(true);
                                setActionError(null);
                                try {
                                  await checkInBooking(bk);
                                } catch (err) {
                                  setActionError(formatActionError(err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-2 py-1 bg-sky-700 text-white rounded hover:bg-sky-800 cursor-pointer text-[11px] font-medium"
                              title="ເປີດ Check-In ຄືນ / Check-In ນຳຫຼັງ"
                            >
                              Check-In
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setActionError(null);
                                setCheckoutTarget(bk);
                                setSettleAmount(Math.max(0, bk.totalAmount - bk.paidAmount));
                              }}
                              className="px-2 py-1 bg-teal-700 text-white rounded hover:bg-teal-800 cursor-pointer text-[11px] font-medium"
                              title="Check-Out / ຊຳລະເງິນເພີ່ມ"
                            >
                              Check-Out
                            </button>
                            {(bk.status !== 'cancelled' || bk.paidAmount > 0) && (
                              <button
                                type="button"
                                onClick={() => openPenaltyCancelModal(bk)}
                                className="inline-flex items-center gap-0.5 px-2 py-1 bg-rose-50 border border-rose-300 text-rose-800 rounded hover:bg-rose-100 cursor-pointer text-[11px] font-semibold"
                                title="ຍົກເລີກການຈອງ / ປັບໃໝ / ສົ່ງເງິນຄືນ"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>ຍົກເລີກ/ປັບ</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal: Group / Tour Multi-Room Booking + Combined Discount */}
      <DraggableModal
        open={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        title="ຈອງແບບທົວ / ຫຼາຍຫ້ອງພ້ອມກັນ & ສ່ວນຫຼຸດແບບລວມ"
        subtitle="ເລືອກຫຼາຍຫ້ອງຕາມປະເພດຕຽງ (ຕຽງດຽວ, ສອງຕຽງ, VIP...) ຫຼື ຕິກເລືອກຕາມຊັ້ນ ແລ້ວປ້ອນສ່ວນຫຼຸດລວມໄດ້ທັນທີ"
        icon={<Users className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-3xl"
      >
        <div className="p-6 space-y-5">

            {availableRooms.length === 0 ? (
              <div className="py-8 text-center space-y-4">
                <p className="text-sm text-slate-600">
                  ຂະນະນີ້ບໍ່ມີຫ້ອງວ່າງໃນໂຮງແຮມ. ທ່ານສາມາດໄປທີ່ໜ້າ &quot;ຊັ້ນ &amp; ຫ້ອງພັກ&quot; ແລ້ວກົດ &quot;ເພີ່ມຫຼາຍຫ້ອງ&quot; ຫຼື &quot;ເພີ່ມຊັ້ນໃໝ່&quot; ກ່ອນໄດ້.
                </p>
                <button
                  type="button"
                  onClick={() => setShowGroupModal(false)}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ປິດໜ້າຕ່າງ
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCreateGroupBooking(e)} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຊື່ກຸ່ມທົວ / ບໍລິສັດ *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={groupName}
                      onChange={(e) => setGroupName(e.target.value)}
                      placeholder="ເຊັ່ນ: ທົວນັກທ່ອງທ່ຽວວຽງຈັນ"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຊື່ຫົວໜ້າກຸ່ມ / ຜູ້ຕິດຕໍ່ *
                    </label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={groupGuestName}
                      onChange={(e) => setGroupGuestName(e.target.value)}
                      placeholder="ຊື່ຜູ້ປະສານງານ"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທ / WhatsApp</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={groupPhone}
                      onChange={(e) => setGroupPhone(e.target.value)}
                      placeholder="020 xxxx xxxx"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີ Check-In</label>
                    <input
                      type="date"
                      required
                      value={groupCheckInDate}
                      onChange={(e) => setGroupCheckInDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີ Check-Out</label>
                    <input
                      type="date"
                      required
                      value={groupCheckOutDate}
                      onChange={(e) => setGroupCheckOutDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ເລກບັດ / ໝາຍເຫດກຸ່ມ</label>
                    <input
                      type="text"
                      maxLength={300}
                      value={groupNotes}
                      onChange={(e) => setGroupNotes(e.target.value)}
                      placeholder="ຂໍ້ມູນເພີ່ມເຕີມຂອງທົວ..."
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>

                {/* Quick Room Type Request + Auto-Pick */}
                <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-teal-950">
                      1) ກຳນົດຈຳນວນຫ້ອງຕາມປະເພດຕຽງ (ລະບົບຈັດຫ້ອງວ່າງໃຫ້ອັດຕະໂນມັດ):
                    </div>
                    <button
                      type="button"
                      onClick={handleAutoPickByRoomType}
                      className="px-3 py-1.5 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer"
                    >
                      ຈັດຫ້ອງວ່າງອັດຕະໂນມັດ
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {roomTypeOptions.map((opt) => (
                      <div
                        key={opt.code}
                        className="bg-white border border-slate-200 rounded-lg px-2.5 py-2 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-[11px] font-semibold text-slate-900 truncate">
                            {opt.name}
                          </div>
                          <div className="text-[10px] font-mono text-emerald-700">
                            ວ່າງ {availableCountByType[opt.code] ?? 0} ຫ້ອງ
                          </div>
                        </div>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          value={typeRequests[opt.code] || 0}
                          onChange={(e) =>
                            setTypeRequests((prev) => ({
                              ...prev,
                              [opt.code]: Math.max(0, Number(e.target.value)),
                            }))
                          }
                          className="w-14 px-2 py-1 text-xs font-mono border border-slate-300 rounded text-center"
                        />
                      </div>
                    ))}
                  </div>
                  {groupShortfallNotes.length > 0 && (
                    <div className="rounded-lg bg-amber-50 border border-amber-300 p-2.5 text-[11px] text-amber-950 space-y-1">
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>ແຈ້ງເຕືອນຈຳນວນຫ້ອງວ່າງບໍ່ພໍຕາມທີ່ລະບຸ:</span>
                      </div>
                      {groupShortfallNotes.map((msg, idx) => (
                        <div key={idx}>• {msg}</div>
                      ))}
                      <div className="text-amber-800">
                        ຄຳແນະນຳ: ທ່ານສາມາດໄປທີ່ໜ້າ &quot;ຊັ້ນ &amp; ຫ້ອງພັກ&quot; → ກົດ &quot;ເພີ່ມຫຼາຍຫ້ອງ&quot; ເພື່ອເພີ່ມຫ້ອງປະເພດທີ່ຕ້ອງການກ່ອນ ຫຼື ເລືອກຫ້ອງປະເພດອື່ນທົດແທນດ້ານລຸ່ມ.
                      </div>
                    </div>
                  )}
                </div>

                {/* Manual Checkboxes grouped by floor */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-800">
                      2) ເລືອກ / ປັບປ່ຽນຫ້ອງພັກທີ່ວ່າງ ({groupSelectedRooms.length} ຫ້ອງທີ່ເລືອກ)
                    </span>
                    {groupSelectedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setGroupSelectedIds([]);
                          setGroupShortfallNotes([]);
                        }}
                        className="text-rose-600 hover:underline cursor-pointer"
                      >
                        ລ້າງການເລືອກ
                      </button>
                    )}
                  </div>
                  <div className="max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-3 space-y-3 bg-slate-50/50">
                    {sortedFloorsByBuilding.map((fl) => {
                        const flRooms = availableRooms.filter((r) => r.floorId === fl.id);
                        if (flRooms.length === 0) return null;
                        const flBuilding = getBuildingInfo(fl.buildingId, undefined, fl.id);
                        return (
                          <div key={fl.id} className="space-y-1.5">
                            <div className="text-[11px] font-semibold text-slate-700 flex items-center gap-1.5">
                              <span>{fl.name}</span>
                              <span className="text-teal-800">· {flBuilding.name}</span>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-1.5">
                              {flRooms.map((r) => {
                                const checked = groupSelectedIds.includes(r.id);
                                return (
                                  <label
                                    key={r.id}
                                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-[11px] cursor-pointer transition-colors ${
                                      checked
                                        ? 'bg-teal-100 border-teal-600 text-teal-950 font-semibold'
                                        : 'bg-white border-slate-200 text-slate-700 hover:border-teal-300'
                                    }`}
                                  >
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => toggleGroupRoomId(r.id)}
                                    />
                                    <span className="font-mono">{r.roomNumber}</span>
                                    <span className="truncate text-[10px] text-slate-500">
                                      {getRoomTypeLabel(r.roomType, roomTypes).split(' ')[0]}
                                    </span>
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>

                {/* Combined Group Discount & Payment */}
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                    <div>
                      <label className="block text-xs font-semibold text-slate-800 mb-1">
                        3) ສ່ວນຫຼຸດແບບລວມ (Combined Discount)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setGroupDiscountMode('fixed')}
                          className={`flex-1 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                            groupDiscountMode === 'fixed'
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          ຈຳນວນເງິນ
                        </button>
                        <button
                          type="button"
                          onClick={() => setGroupDiscountMode('percent')}
                          className={`flex-1 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                            groupDiscountMode === 'percent'
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          ເປີເຊັນ (%)
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        {groupDiscountMode === 'percent' ? 'ສ່ວນຫຼຸດ (%)' : 'ຈຳນວນເງິນສ່ວນຫຼຸດລວມ'}
                      </label>
                      {groupDiscountMode === 'percent' ? (
                        <input
                          type="number"
                          min={0}
                          max={100}
                          value={groupDiscountValue}
                          onChange={(e) => setGroupDiscountValue(Math.max(0, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                        />
                      ) : (
                        <FormattedNumberInput
                          min={0}
                          allowDecimal={currency === 'USD'}
                          value={groupDiscountValue}
                          onChange={(v) => setGroupDiscountValue(Math.max(0, v))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                        />
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ຊ່ອງທາງຮັບເງິນ
                      </label>
                      <select
                        value={groupPaymentMethod}
                        onChange={(e) => setGroupPaymentMethod(e.target.value as PaymentMethod)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200 items-center">
                    <div className="space-y-1 text-xs font-mono tabular-nums">
                      <div className="flex justify-between text-slate-600">
                        <span>
                          ລາຄາເຕັມ ({groupSelectedRooms.length} ຫ້ອງ × {groupNights} ຄືນ):
                        </span>
                        <span>{formatMoney(groupGrossTotal, currency)}</span>
                      </div>
                      <div className="flex justify-between text-teal-800">
                        <span>ສ່ວນຫຼຸດແບບລວມ:</span>
                        <span>-{formatMoney(groupComputedDiscount, currency)}</span>
                      </div>
                      <div className="flex justify-between text-sm font-bold text-slate-950 pt-1 border-t border-slate-200">
                        <span>ຍອດສຸດທິທັງໝົດ:</span>
                        <span>{formatMoney(groupNetTotal, currency)}</span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">
                        ຮັບເງິນມັດຈຳ / ຊຳລະທັນທີ
                      </label>
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={groupPaidAmount}
                        onChange={(v) => {
                          setGroupPaidManuallyEdited(true);
                          setGroupPaidAmount(Math.max(0, v));
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                      />
                    </div>
                  </div>
                </div>

                {/* Group Meal Options */}
                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                  <div className="text-xs font-semibold text-amber-950">
                    ບໍລິການອາຫານ (ທຸກຫ້ອງໃນກຸ່ມ):
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={groupIncludeBreakfast}
                          onChange={(e) => {
                            setGroupIncludeBreakfast(e.target.checked);
                            if (!e.target.checked) setGroupFreeBreakfast(false);
                          }}
                        />
                        <Coffee className="w-3.5 h-3.5 text-amber-700" />
                        <span>ອາຫານເຊົ້າ</span>
                      </label>
                      {groupIncludeBreakfast && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={groupFreeBreakfast}
                            onChange={(e) => setGroupFreeBreakfast(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານເຊົ້າ</span>
                        </label>
                      )}
                    </div>

                    <div className="rounded-lg border border-teal-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={groupIncludeLunch}
                          onChange={(e) => {
                            setGroupIncludeLunch(e.target.checked);
                            setGroupHotelDining(e.target.checked);
                            if (!e.target.checked) setGroupFreeLunch(false);
                          }}
                        />
                        <UtensilsCrossed className="w-3.5 h-3.5 text-teal-700" />
                        <span>ອາຫານທ່ຽງ (ສວຍ)</span>
                      </label>
                      {groupIncludeLunch && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={groupFreeLunch}
                            onChange={(e) => setGroupFreeLunch(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານທ່ຽງ</span>
                        </label>
                      )}
                    </div>

                    <div className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={groupIncludeDinner}
                          onChange={(e) => {
                            setGroupIncludeDinner(e.target.checked);
                            if (!e.target.checked) setGroupFreeDinner(false);
                          }}
                        />
                        <UtensilsCrossed className="w-3.5 h-3.5 text-indigo-700" />
                        <span>ອາຫານແລງ</span>
                      </label>
                      {groupIncludeDinner && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={groupFreeDinner}
                            onChange={(e) => setGroupFreeDinner(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານແລງ</span>
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        checked={!groupImmediateCheckIn}
                        onChange={() => setGroupImmediateCheckIn(false)}
                      />
                      <span>ຈອງລ່ວງໜ້າ (Confirmed)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        checked={groupImmediateCheckIn}
                        onChange={() => setGroupImmediateCheckIn(true)}
                      />
                      <span>Check-In ເຂົ້າພັກທັນທີທຸກຫ້ອງ</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowGroupModal(false)}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                    >
                      ຍົກເລີກ
                    </button>
                    <button
                      type="submit"
                      disabled={busy || groupSelectedRooms.length === 0}
                      className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-50 cursor-pointer"
                    >
                      {busy
                        ? 'ກຳລັງບັນທຶກ...'
                        : `ຢືນຢັນຈອງທົວ (${groupSelectedRooms.length} ຫ້ອງ)`}
                    </button>
                  </div>
                </div>
              </form>
            )}
        </div>
      </DraggableModal>

      {/* Modal: New Booking / Walk-in Check-In */}
      <DraggableModal
        open={showNewModal}
        onClose={closeNewModal}
        title="ສ້າງການຈອງ / ຮັບແຂກເຂົ້າພັກ"
        icon={<CalendarCheck2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-xl"
      >
        <div className="p-6">

            {bookableRooms.length === 0 ? (
              <div className="py-8 text-center space-y-4">
                <p className="text-sm text-slate-600">
                  ຂະນະນີ້ບໍ່ມີຫ້ອງພັກທີ່ພ້ອມໃຊ້ງານ. ກະລຸນາກວດສອບສະຖານະຫ້ອງໃນໜ້າ &quot;ຈັດການຊັ້ນ &amp; ຫ້ອງພັກ&quot;.
                </p>
                <button
                  type="button"
                  onClick={closeNewModal}
                  className="px-4 py-2 text-xs font-semibold border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ປິດໜ້າຕ່າງ
                </button>
              </div>
            ) : (
              <form onSubmit={(e) => void handleCreateBooking(e)} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ເລືອກຫ້ອງພັກ *
                  </label>
                  <select
                    value={selectedRoom?.id ?? ''}
                    onChange={(e) => {
                      const rm = bookableRooms.find((r) => r.id === e.target.value);
                      setSelectedRoomId(e.target.value);
                      if (rm) {
                        setNightlyRate(rm.nightlyRate);
                        setPaidAmount(Math.max(0, rm.nightlyRate * nights - discountInput));
                      }
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {sortedFloorsByBuilding.map((fl) => {
                        const flRooms = bookableRooms.filter((r) => r.floorId === fl.id);
                        if (flRooms.length === 0) return null;
                        const flBuilding = getBuildingInfo(fl.buildingId, undefined, fl.id);
                        return (
                          <optgroup key={fl.id} label={`${fl.name} · ${flBuilding.name}`}>
                            {flRooms.map((r) => (
                              <option key={r.id} value={r.id}>
                                ຫ້ອງ {r.roomNumber} ({formatMoney(r.nightlyRate, currency)}/ຄືນ)
                                {r.status !== 'available' ? ` · [${ROOM_STATUS_LABELS[r.status]}]` : ''}
                              </option>
                            ))}
                          </optgroup>
                        );
                      })}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ແຂກ *</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທລະສັບ</label>
                    <input
                      type="text"
                      maxLength={40}
                      value={guestPhone}
                      onChange={(e) => setGuestPhone(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີ Check-In</label>
                    <input
                      type="date"
                      required
                      value={checkInDate}
                      onChange={(e) => setCheckInDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີ Check-Out</label>
                    <input
                      type="date"
                      required
                      value={checkOutDate}
                      onChange={(e) => setCheckOutDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນແຂກ</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={guestsCount}
                      onChange={(e) => setGuestsCount(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ລາຄາ/ຄືນ</label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={effectiveRate}
                      onChange={setNightlyRate}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ສ່ວນຫຼຸດ</label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={discountInput}
                      onChange={(v) => setDiscountInput(Math.max(0, v))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຮັບເງິນ ({formatMoney(computedTotal, currency)})
                    </label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={paidAmount}
                      onChange={(v) => {
                        setPaidManuallyEdited(true);
                        setPaidAmount(v);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຊຳລະ</label>
                    <select
                      value={paymentMethod}
                      onChange={(e) => setPaymentMethod(e.target.value as PaymentMethod)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກບັດ/Passport ຫຼື ໝາຍເຫດ</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={guestIdNumber}
                    onChange={(e) => setGuestIdNumber(e.target.value)}
                    placeholder="ເລກບັດປະຈຳຕົວ / Passport (ຖ້າມີ)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <div className="text-xs font-semibold text-amber-950">
                      ບໍລິການອາຫານ (ເຊົ້າ / ສວຍ / ແລງ):
                    </div>
                    <span className="text-[10px] text-amber-800">
                      ສວຍ/ແລງ ເສີບໄດ້ຕັ້ງແຕ່ມື້ເຂົ້າ · ເຊົ້າເສີບມື້ຖັດໄປຈົນຮອດມື້ອອກ
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeBreakfast}
                          onChange={(e) => {
                            setIncludeBreakfast(e.target.checked);
                            if (!e.target.checked) setFreeBreakfast(false);
                          }}
                        />
                        <Coffee className="w-3.5 h-3.5 text-amber-700" />
                        <span>ອາຫານເຊົ້າ</span>
                      </label>
                      {includeBreakfast && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={freeBreakfast}
                            onChange={(e) => setFreeBreakfast(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານເຊົ້າ</span>
                        </label>
                      )}
                    </div>

                    <div className="rounded-lg border border-teal-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeLunch}
                          onChange={(e) => {
                            setIncludeLunch(e.target.checked);
                            setHotelDining(e.target.checked);
                            if (!e.target.checked) setFreeLunch(false);
                          }}
                        />
                        <UtensilsCrossed className="w-3.5 h-3.5 text-teal-700" />
                        <span>ອາຫານທ່ຽງ (ສວຍ)</span>
                      </label>
                      {includeLunch && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={freeLunch}
                            onChange={(e) => setFreeLunch(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານທ່ຽງ</span>
                        </label>
                      )}
                    </div>

                    <div className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2 space-y-1">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeDinner}
                          onChange={(e) => {
                            setIncludeDinner(e.target.checked);
                            if (!e.target.checked) setFreeDinner(false);
                          }}
                        />
                        <UtensilsCrossed className="w-3.5 h-3.5 text-indigo-700" />
                        <span>ອາຫານແລງ</span>
                      </label>
                      {includeDinner && (
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={freeDinner}
                            onChange={(e) => setFreeDinner(e.target.checked)}
                          />
                          <span>ຟຣີອາຫານແລງ</span>
                        </label>
                      )}
                    </div>
                  </div>
                </div>

                <div className="space-y-2 pt-1">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        checked={immediateCheckIn && !recordAsCheckedOut}
                        onChange={() => {
                          setImmediateCheckIn(true);
                          setRecordAsCheckedOut(false);
                        }}
                      />
                      <span>Check-In ເຂົ້າພັກທັນທີ</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="radio"
                        checked={!immediateCheckIn && !recordAsCheckedOut}
                        onChange={() => {
                          setImmediateCheckIn(false);
                          setRecordAsCheckedOut(false);
                        }}
                      />
                      <span>ຈອງລ່ວງໜ້າ (Confirmed)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-xs text-emerald-800 font-medium cursor-pointer">
                      <input
                        type="radio"
                        checked={recordAsCheckedOut}
                        onChange={() => {
                          setRecordAsCheckedOut(true);
                          setImmediateCheckIn(false);
                        }}
                      />
                      <span>ບັນທຶກຍ້ອນຫຼັງ (ເຊັກເອົາແລ້ວ)</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    ປ້ອນຂໍ້ມູນຍ້ອນຫຼັງ ຫຼື ລ່ວງໜ້າໄດ້ທຸກວັນ — ຫາກເລືອກ &quot;ບັນທຶກຍ້ອນຫຼັງ&quot; ລະບົບຈະບັນທຶກປະຫວັດ ແລະ ລາຍຮັບໂດຍບໍ່ປິດສະຖານະຫ້ອງປັດຈຸບັນ.
                  </p>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={closeNewModal}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                  >
                    {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນ'}
                  </button>
                </div>
              </form>
            )}
        </div>
      </DraggableModal>

      {/* Modal: Checkout from Bookings table */}
      <DraggableModal
        open={Boolean(checkoutTarget)}
        onClose={() => setCheckoutTarget(null)}
        title={checkoutTarget ? `Check-Out ຫ້ອງ ${checkoutTarget.roomNumber}` : ''}
        icon={<CheckCircle2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
      >
        {checkoutTarget && (() => {
          const roomRentOnly = checkoutTarget.nights * checkoutTarget.nightlyRate;
          const mealAmt = checkoutTarget.mealCharges ?? 0;
          const otherExtra = Math.max(0, (checkoutTarget.extraCharges ?? 0) - mealAmt);
          const discountAmt = checkoutTarget.discountAmount ?? 0;
          const remainingDue = Math.max(0, checkoutTarget.totalAmount - checkoutTarget.paidAmount);
          const isSameDayCheckIn = checkoutTarget.checkInDate >= today;
          const isEarlyCheckout = today < checkoutTarget.checkOutDate;
          const hasMealsSelected = hasBookingMealsMarked(checkoutTarget);
          const mealCardGuardBlocked =
            needsDiningCardClosureBeforeCheckout(checkoutTarget) &&
            coDiningClosedId !== checkoutTarget.id;
          return (
          <div className="p-6">
            <form onSubmit={(e) => void handleCheckoutSubmit(e)} className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-700">
                  ລາຍລະອຽດຍອດ Check-Out
                </span>
                <a
                  href="/?display=customer"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-800 text-[11px] font-semibold hover:bg-indigo-100"
                >
                  <Monitor className="w-3.5 h-3.5" />
                  <span>ເປີດຈໍບິນລູກຄ້າ</span>
                </a>
              </div>
              {actionError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {actionError}
                </div>
              )}
              {isSameDayCheckIn && (
                <div className="rounded-xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-rose-50/70 to-orange-50 p-3 text-xs space-y-2">
                  <div className="flex items-start gap-2 text-amber-950 font-semibold">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      ແຂກ Check-In ວັນທີ {checkoutTarget.checkInDate} (ມື້ນີ້) — ຖ້າແຂກຂໍຍ້າຍບ່ອນພັກ ຫຼື ຍົກເລີກກ່ອນເຂົ້າພັກ ກະລຸນາໃຊ້ປຸ່ມຍົກເລີກ (ປັບໃໝ/ຄືນເງິນ) ແທນ!
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const target = checkoutTarget;
                      setCheckoutTarget(null);
                      openPenaltyCancelModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white font-semibold rounded-lg hover:bg-rose-700 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>ປ່ຽນໄປ ຍົກເລີກ (ປັບໃໝ / ສົ່ງເງິນຄືນ)</span>
                  </button>
                </div>
              )}
              {isEarlyCheckout && (
                <div className="rounded-xl border border-sky-300 bg-sky-50/90 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                  <span className="text-sky-950 font-medium">
                    ແຂກອອກກ່ອນກຳນົດ? (ກຳນົດອອກ {checkoutTarget.checkOutDate}) ສາມາດແກ້ໄຂວັນ Check-Out ແລະ ຄິດໄລ່ຄືນໄດ້.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      const target = checkoutTarget;
                      setCheckoutTarget(null);
                      openEditBookingModal(target);
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-sky-700 text-white font-semibold rounded-lg hover:bg-sky-800 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>ແກ້ໄຂວັນ Check-Out / ຄິດໄລ່ຄືນ</span>
                  </button>
                </div>
              )}
              {hasMealsSelected && (
                mealCardGuardBlocked ? (
                  <div className="rounded-xl border-2 border-amber-400 bg-amber-50/90 p-3.5 text-xs space-y-2.5">
                    <div className="flex items-start gap-2 text-amber-950 font-semibold">
                      <UtensilsCrossed className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                      <span>
                        ຫ້ອງນີ້ມີບັດອາຫານ — ກະລຸນາກວດສອບ ຟຣີ ຫຼື ຈ່າຍ ແລະ ກົດປິດບັດອາຫານກ່ອນຈຶ່ງຈະສາມາດ Check-Out ໄດ້
                      </span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div className="rounded-lg border border-amber-200 bg-white px-2.5 py-2 space-y-1">
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coIncludeBreakfast}
                            onChange={(e) => {
                              setCoIncludeBreakfast(e.target.checked);
                              if (!e.target.checked) setCoFreeBreakfast(false);
                            }}
                          />
                          <span>ອາຫານເຊົ້າ</span>
                        </label>
                        {coIncludeBreakfast && (
                          <label className="flex items-center gap-1.5 pl-4 text-[11px] font-medium text-emerald-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={coFreeBreakfast}
                              onChange={(e) => setCoFreeBreakfast(e.target.checked)}
                            />
                            <span>ຟຣີ (Free)</span>
                          </label>
                        )}
                      </div>
                      <div className="rounded-lg border border-teal-200 bg-white px-2.5 py-2 space-y-1">
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coIncludeLunch}
                            onChange={(e) => {
                              setCoIncludeLunch(e.target.checked);
                              if (!e.target.checked) setCoFreeLunch(false);
                            }}
                          />
                          <span>ອາຫານທ່ຽງ</span>
                        </label>
                        {coIncludeLunch && (
                          <label className="flex items-center gap-1.5 pl-4 text-[11px] font-medium text-emerald-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={coFreeLunch}
                              onChange={(e) => setCoFreeLunch(e.target.checked)}
                            />
                            <span>ຟຣີ (Free)</span>
                          </label>
                        )}
                      </div>
                      <div className="rounded-lg border border-indigo-200 bg-white px-2.5 py-2 space-y-1">
                        <label className="inline-flex items-center gap-1.5 font-medium text-slate-800 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={coIncludeDinner}
                            onChange={(e) => {
                              setCoIncludeDinner(e.target.checked);
                              if (!e.target.checked) setCoFreeDinner(false);
                            }}
                          />
                          <span>ອາຫານແລງ</span>
                        </label>
                        {coIncludeDinner && (
                          <label className="flex items-center gap-1.5 pl-4 text-[11px] font-medium text-emerald-800 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={coFreeDinner}
                              onChange={(e) => setCoFreeDinner(e.target.checked)}
                            />
                            <span>ຟຣີ (Free)</span>
                          </label>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={coDiningBusy}
                      onClick={() => void handleConfirmCloseDiningAtCheckout(checkoutTarget)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-amber-700 text-white font-semibold rounded-lg hover:bg-amber-800 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>
                        {coDiningBusy
                          ? 'ກຳລັງບັນທຶກ...'
                          : 'ຢືນຢັນ & ປິດບັດອາຫານ (ປົດລ໋ອກ Check-Out)'}
                      </span>
                    </button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 font-medium flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>ກວດສອບ &amp; ປິດບັດອາຫານແລ້ວ — ພ້ອມຢືນຢັນ Check-Out</span>
                  </div>
                )
              )}
              <BookingTimelineBadges booking={checkoutTarget} variant="detail" />
              <div className="bg-gradient-to-br from-slate-50 via-white to-teal-50/40 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-500">ແຂກ:</span>
                  <span className="font-semibold text-slate-900">{checkoutTarget.guestName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ຄ່າຫ້ອງພັກ ({checkoutTarget.nights} ຄືນ):</span>
                  <span className="font-mono text-slate-800">{formatMoney(roomRentOnly, currency)}</span>
                </div>
                {otherExtra > 0 && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">ຄ່າບໍລິການອື່ນໆ:</span>
                    <span className="font-mono text-slate-800">{formatMoney(otherExtra, currency)}</span>
                  </div>
                )}
                {(() => {
                  const coMeals = mealCountsByBooking.get(checkoutTarget.id);
                  const coMealSummary = summarizeBookingMeals(checkoutTarget, mealLogs);
                  const hasCoMealLogs = (coMeals?.total ?? 0) > 0;
                  if (mealAmt <= 0 && !hasMealsSelected && !hasCoMealLogs) return null;
                  const personRows =
                    checkoutTarget.guestsCount > 1
                      ? coMealSummary.perPerson.filter((p) => p.total > 0 || p.isExempt)
                      : [];
                  return (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                      <div className="flex justify-between text-amber-900 font-medium">
                        <span>ຄ່າອາຫານ (ບັນທຶກແຍກໝວດອາຫານ):</span>
                        <span className="font-mono">{formatMoney(mealAmt, currency)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <div className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-semibold text-center">
                          ເຂົ້າເຊົ້າ {coMeals?.breakfast ?? 0} ຄັ້ງ
                          {checkoutTarget.freeBreakfast ? ' (ຟຣີ)' : ''}
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-teal-50 border border-teal-300 text-teal-950 text-[11px] font-semibold text-center">
                          ເຂົ້າທ່ຽງ {coMeals?.lunch ?? 0} ຄັ້ງ
                          {checkoutTarget.freeLunch ? ' (ຟຣີ)' : ''}
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-300 text-indigo-950 text-[11px] font-semibold text-center">
                          ເຂົ້າແລງ {coMeals?.dinner ?? 0} ຄັ້ງ
                          {checkoutTarget.freeDinner ? ' (ຟຣີ)' : ''}
                        </div>
                      </div>
                      {personRows.length > 0 && (
                        <div className="rounded-lg bg-slate-50 border border-slate-200 px-2.5 py-1.5 space-y-0.5 text-[10px] text-slate-700">
                          <div className="font-semibold text-slate-600">ສະຫຼຸບລາຍຄົນ:</div>
                          {personRows.map((p) => (
                            <div key={p.name} className="flex items-center justify-between gap-2">
                              <span className="truncate font-medium">
                                {p.name}
                                {p.isExempt ? ' (ຟຣີ/ຍົກເວັ້ນ)' : ''}
                              </span>
                              <span className="font-mono shrink-0">
                                ເຊົ້າ {p.breakfast} · ທ່ຽງ {p.lunch} · ແລງ {p.dinner}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })()}
                {discountAmt > 0 && (
                  <div className="flex justify-between text-teal-800">
                    <span>ສ່ວນຫຼຸດ:</span>
                    <span className="font-mono">-{formatMoney(discountAmt, currency)}</span>
                  </div>
                )}
                <div className="flex justify-between pt-1.5 border-t border-slate-200">
                  <span className="font-semibold text-slate-700">ຍອດລວມທັງໝົດ:</span>
                  <span className="font-mono font-bold text-slate-950">{formatMoney(checkoutTarget.totalAmount, currency)}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">ຊຳລະແລ້ວ:</span>
                  <span className="font-mono text-emerald-700">{formatMoney(checkoutTarget.paidAmount, currency)}</span>
                </div>
                <div className="flex justify-between font-bold text-rose-700">
                  <span>ຄົງເຫຼືອຕ້ອງຊຳລະ:</span>
                  <span className="font-mono">{formatMoney(remainingDue, currency)}</span>
                </div>
              </div>
              {mealAmt > 0 && (
                <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  ໝາຍເຫດ: ເວລາກົດຢືນຢັນ Check-Out ລະບົບຈະແຍກຍອດຄ່າອາຫານ ({formatMoney(mealAmt, currency)}) ເຂົ້າໝວດ &quot;ອາຫານເຊົ້າ &amp; ຫ້ອງອາຫານ&quot; ໂດຍບໍ່ປົນກັບຄ່າຫ້ອງພັກ.
                </div>
              )}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຮັບເງິນເພີ່ມ</label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={settleAmount}
                    onChange={setSettleAmount}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຊຳລະ</label>
                  <select
                    value={settleMethod}
                    onChange={(e) => setSettleMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markCleaning}
                  onChange={(e) => setMarkCleaning(e.target.checked)}
                />
                <span>ຕັ້ງສະຖານະຫ້ອງເປັນ &quot;ກຳລັງອະນາໄມ&quot;</span>
              </label>
              {actionError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                  {actionError}
                </div>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setFinalBillState({
                      booking: checkoutTarget,
                      pendingSettle: 0,
                      isConfirmed: false,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-sky-300 bg-sky-50 text-sky-900 rounded-lg hover:bg-sky-100 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>ເບິ່ງບິນສຸດທ້າຍ (ກ່ອນຢືນຢັນ)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy || mealCardGuardBlocked}
                  title={
                    mealCardGuardBlocked
                      ? 'ກະລຸນາກົດ ຢືນຢັນ & ປິດບັດອາຫານ ກ່ອນ Check-Out'
                      : undefined
                  }
                  className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {busy ? 'ກຳລັງດຳເນີນການ...' : 'ຢືນຢັນ Check-Out & ອອກບິນ'}
                </button>
              </div>
            </form>
          </div>
          );
        })()}
      </DraggableModal>

      {/* Modal: Edit Guest & Booking History */}
      <DraggableModal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={editTarget ? `ແກ້ໄຂຂໍ້ມູນຜູ້ເຊົ່າ — ຫ້ອງ ${editTarget.roomNumber}` : ''}
        subtitle={editTarget ? `ລະຫັດ ${editTarget.bookingCode}` : undefined}
        icon={<Edit3 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-xl"
      >
        {editTarget && (() => {
          const edNights = calcNights(edCheckInDate, edCheckOutDate);
          const edGross = edNights * edNightlyRate + edExtraCharges;
          const edTotal = Math.max(0, edGross - edDiscountAmount);
          return (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setActionError(null);
                try {
                  await updateBookingDetails(editTarget, {
                    guestName: edGuestName,
                    guestPhone: edGuestPhone,
                    guestIdNumber: edGuestIdNumber,
                    guestsCount: edGuestsCount,
                    checkInDate: edCheckInDate,
                    checkOutDate: edCheckOutDate,
                    nightlyRate: edNightlyRate,
                    extraCharges: edExtraCharges,
                    discountAmount: edDiscountAmount,
                    paidAmount: edPaidAmount,
                    includeBreakfast: edIncludeBreakfast,
                    freeBreakfast: edFreeBreakfast,
                    includeLunch: edIncludeLunch,
                    freeLunch: edFreeLunch,
                    includeDinner: edIncludeDinner,
                    freeDinner: edFreeDinner,
                    notes: edNotes,
                  });
                  setEditTarget(null);
                } catch (err) {
                  setActionError(formatActionError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="p-6 space-y-3.5 text-xs"
            >
              {actionError && (
                <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                  {actionError}
                </div>
              )}
              <BookingTimelineBadges booking={editTarget} variant="detail" />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຊື່ຜູ້ເຊົ່າ / ແຂກ *</label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={edGuestName}
                    onChange={(e) => setEdGuestName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ເບີໂທ / WhatsApp</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={edGuestPhone}
                    onChange={(e) => setEdGuestPhone(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ເລກບັດ / Passport</label>
                  <input
                    type="text"
                    maxLength={60}
                    value={edGuestIdNumber}
                    onChange={(e) => setEdGuestIdNumber(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຈຳນວນແຂກ</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={edGuestsCount}
                    onChange={(e) => setEdGuestsCount(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ລາຄາ / ຄືນ</label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={edNightlyRate}
                    onChange={setEdNightlyRate}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ວັນທີ Check-In</label>
                  <input
                    type="date"
                    required
                    value={edCheckInDate}
                    onChange={(e) => setEdCheckInDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ວັນທີ Check-Out</label>
                  <input
                    type="date"
                    required
                    value={edCheckOutDate}
                    onChange={(e) => setEdCheckOutDate(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຄ່າບໍລິການເພີ່ມ</label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={edExtraCharges}
                    onChange={setEdExtraCharges}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ສ່ວນຫຼຸດ</label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={edDiscountAmount}
                    onChange={setEdDiscountAmount}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຊຳລະແລ້ວ</label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={edPaidAmount}
                    onChange={setEdPaidAmount}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 space-y-2">
                <div className="font-semibold text-amber-950">ອາຫານປະຈຳຫ້ອງ:</div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div className="bg-white rounded-lg border border-amber-200 p-2 space-y-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={edIncludeBreakfast}
                        onChange={(e) => {
                          setEdIncludeBreakfast(e.target.checked);
                          if (!e.target.checked) setEdFreeBreakfast(false);
                        }}
                      />
                      <span>ອາຫານເຊົ້າ</span>
                    </label>
                    {edIncludeBreakfast && (
                      <label className="flex items-center gap-1.5 pl-4 text-[11px] text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={edFreeBreakfast}
                          onChange={(e) => setEdFreeBreakfast(e.target.checked)}
                        />
                        <span>ຟຣີ</span>
                      </label>
                    )}
                  </div>
                  <div className="bg-white rounded-lg border border-teal-200 p-2 space-y-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={edIncludeLunch}
                        onChange={(e) => {
                          setEdIncludeLunch(e.target.checked);
                          if (!e.target.checked) setEdFreeLunch(false);
                        }}
                      />
                      <span>ອາຫານທ່ຽງ (ສວຍ)</span>
                    </label>
                    {edIncludeLunch && (
                      <label className="flex items-center gap-1.5 pl-4 text-[11px] text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={edFreeLunch}
                          onChange={(e) => setEdFreeLunch(e.target.checked)}
                        />
                        <span>ຟຣີ</span>
                      </label>
                    )}
                  </div>
                  <div className="bg-white rounded-lg border border-indigo-200 p-2 space-y-1">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={edIncludeDinner}
                        onChange={(e) => {
                          setEdIncludeDinner(e.target.checked);
                          if (!e.target.checked) setEdFreeDinner(false);
                        }}
                      />
                      <span>ອາຫານແລງ</span>
                    </label>
                    {edIncludeDinner && (
                      <label className="flex items-center gap-1.5 pl-4 text-[11px] text-emerald-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={edFreeDinner}
                          onChange={(e) => setEdFreeDinner(e.target.checked)}
                        />
                        <span>ຟຣີ</span>
                      </label>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">ໝາຍເຫດ</label>
                <input
                  type="text"
                  maxLength={500}
                  value={edNotes}
                  onChange={(e) => setEdNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between font-mono">
                <span>ຈຳນວນ {edNights} ຄືນ · ຍອດລວມໃໝ່:</span>
                <span className="font-bold text-slate-950">{formatMoney(edTotal, currency)}</span>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກການແກ້ໄຂ'}
                </button>
              </div>
            </form>
          );
        })()}
      </DraggableModal>

      {/* Modal: Confirm Online Booking & Send Reply Message */}
      <DraggableModal
        open={Boolean(confirmOnlineTarget)}
        onClose={() => setConfirmOnlineTarget(null)}
        title={
          confirmOnlineTarget
            ? `ຢືນຢັນການຈອງອອນລາຍ — ຫ້ອງ ${confirmOnlineTarget.roomNumber}`
            : ''
        }
        icon={<CheckCircle2 className="w-5 h-5 text-fuchsia-700" />}
        maxWidthClass="max-w-lg"
      >
        {confirmOnlineTarget && (
          <div className="p-6">
            {actionError && (
              <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {actionError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const room = roomsById.get(confirmOnlineTarget.roomId);
                if (!room) return;
                setBusy(true);
                setActionError(null);
                try {
                  await confirmOnlineBooking({
                    onlineBooking: confirmOnlineTarget,
                    room,
                    replyMessage: onlineReplyText,
                    uid,
                    staffUids,
                  });
                  setLastConfirmedWa({
                    guestName: confirmOnlineTarget.guestName,
                    guestPhone: confirmOnlineTarget.guestPhone,
                    roomNumber: confirmOnlineTarget.roomNumber,
                    message: onlineReplyText,
                  });
                  setConfirmOnlineTarget(null);
                } catch (err) {
                  setActionError(formatActionError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-4"
            >
              <div className="rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-3.5 text-xs space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-600">ແຂກຜູ້ຈອງ:</span>
                  <span className="font-semibold text-slate-900">{confirmOnlineTarget.guestName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ເບີໂທ:</span>
                  <span className="font-mono text-slate-800">{confirmOnlineTarget.guestPhone || '-'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ໄລຍະພັກ:</span>
                  <span className="font-mono tabular-nums">
                    {confirmOnlineTarget.checkInDate} → {confirmOnlineTarget.checkOutDate} ({confirmOnlineTarget.nights} ຄືນ)
                  </span>
                </div>
                {confirmOnlineTarget.createdAt && (
                  <div className="flex justify-between">
                    <span className="text-slate-600">ເວລາສົ່ງຄຳຂໍຈອງ:</span>
                    <span className="font-mono font-semibold text-fuchsia-800 tabular-nums">
                      {formatTimestampShortDateTime(confirmOnlineTarget.createdAt)}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  ຂໍ້ຄວາມຕອບກັບຫາແຂກ (ແຈ້ງວ່າຫ້ອງທີ່ຈອງໄດ້ແລ້ວ):
                </label>
                <textarea
                  rows={3}
                  required
                  maxLength={500}
                  value={onlineReplyText}
                  onChange={(e) => setOnlineReplyText(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2">
                {(() => {
                  const waHref = buildWhatsAppUrl(confirmOnlineTarget.guestPhone, onlineReplyText);
                  return waHref ? (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-emerald-600 text-white rounded-lg hover:bg-emerald-700"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>ເປີດ WhatsApp ສົ່ງຂໍ້ຄວາມນີ້</span>
                    </a>
                  ) : null;
                })()}
                <button
                  type="button"
                  onClick={() => setConfirmOnlineTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white rounded-lg hover:from-fuchsia-800 hover:to-purple-800 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{busy ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນ & ສົ່ງຂໍ້ຄວາມຕອບກັບ'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Early / Date-Mismatch Check-In Confirmation */}
      <DraggableModal
        open={Boolean(earlyCheckInTarget)}
        onClose={() => setEarlyCheckInTarget(null)}
        title={
          earlyCheckInTarget
            ? `ແຈ້ງເຕືອນວັນທີ Check-In — ຫ້ອງ ${earlyCheckInTarget.roomNumber}`
            : ''
        }
        icon={<Bell className="w-5 h-5 text-rose-600" />}
        maxWidthClass="max-w-md"
      >
        {earlyCheckInTarget && (
          <div className="p-6 space-y-4 text-xs">
            {actionError && (
              <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {actionError}
              </div>
            )}
            <div className="rounded-xl border border-amber-300 bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 p-4 space-y-2 text-amber-950">
              <div className="font-semibold">
                ວັນທີ Check-In ບໍ່ກົງກັບວັນຈອງ!
              </div>
              <p className="leading-relaxed">
                ແຂກ <strong>{earlyCheckInTarget.guestName}</strong> ຈອງຫ້ອງ{' '}
                <strong className="font-mono">{earlyCheckInTarget.roomNumber}</strong> ໄວ້ວັນທີ{' '}
                <span className="font-mono font-semibold">{earlyCheckInTarget.checkInDate}</span> →{' '}
                <span className="font-mono font-semibold">{earlyCheckInTarget.checkOutDate}</span> ແຕ່ມື້ນີ້ແມ່ນ{' '}
                <span className="font-mono font-semibold">{today}</span>.
              </p>
              <p>
                ທ່ານສາມາດເລືອກກົດ Check-In ນຳຫຼັງຕາມວັນທີເດີມ (ກໍລະນີລືມກົດໃນມື້ເຂົ້າພັກ) ຫຼື ປັບວັນທີ Check-In ເປັນມື້ນີ້ ({today}) ໄດ້:
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setActionError(null);
                  try {
                    await checkInBooking(earlyCheckInTarget);
                    setEarlyCheckInTarget(null);
                  } catch (err) {
                    setActionError(formatActionError(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full px-4 py-2.5 bg-sky-700 text-white font-semibold rounded-lg hover:bg-sky-800 cursor-pointer"
              >
                Check-In ນຳຫຼັງ / ເຂົ້າພັກຕາມວັນຈອງເດີມ ({earlyCheckInTarget.checkInDate})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  setActionError(null);
                  try {
                    await checkInBooking(earlyCheckInTarget, { adjustCheckInToToday: true });
                    setEarlyCheckInTarget(null);
                  } catch (err) {
                    setActionError(formatActionError(err));
                  } finally {
                    setBusy(false);
                  }
                }}
                className="w-full px-4 py-2.5 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
              >
                ປັບວັນທີ Check-In ເປັນ {today} &amp; ຄິດໄລ່ຄືນໃໝ່
              </button>
              <button
                type="button"
                onClick={() => setEarlyCheckInTarget(null)}
                className="w-full px-4 py-2 border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
            </div>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Cancel with Penalty & Partial Refund */}
      <DraggableModal
        open={Boolean(penaltyCancelTarget)}
        onClose={() => setPenaltyCancelTarget(null)}
        title={
          penaltyCancelTarget
            ? `ຍົກເລີກຫ້ອງ ${penaltyCancelTarget.roomNumber} (ປັບໃໝ / ສົ່ງເງິນຄືນ)`
            : ''
        }
        subtitle={
          penaltyCancelTarget
            ? `${penaltyCancelTarget.guestName} · ${penaltyCancelTarget.bookingCode}`
            : undefined
        }
        icon={<RotateCcw className="w-5 h-5 text-rose-600" />}
        maxWidthClass="max-w-lg"
        headerClassName="bg-gradient-to-r from-rose-50 via-white to-amber-50"
      >
        {penaltyCancelTarget && (() => {
          const origPaid = penaltyCancelTarget.paidAmount;
          const baseRate = penaltyCancelTarget.totalAmount || penaltyCancelTarget.nightlyRate;
          return (
            <form onSubmit={(e) => void handlePenaltyCancelSubmit(e)} className="p-6 space-y-4">
              {actionError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {actionError}
                </div>
              )}
              <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-amber-50/50 p-3.5 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">ແຂກ / ຜູ້ຈອງ:</span>
                  <span className="font-semibold text-slate-900">{penaltyCancelTarget.guestName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ຍອດຈອງລວມ:</span>
                  <span className="font-mono text-slate-800">
                    {formatMoney(penaltyCancelTarget.totalAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-emerald-800">
                  <span>ຊຳລະມາແລ້ວທັງໝົດ:</span>
                  <span className="font-mono">{formatMoney(origPaid, currency)}</span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-slate-700">ຄ່າປັບໃໝຍົກເລີກ:</label>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setPenaltyMode('amount')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        penaltyMode === 'amount' ? 'bg-rose-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      ປ້ອນຈຳນວນເງິນ
                    </button>
                    <button
                      type="button"
                      onClick={() => setPenaltyMode('percent')}
                      className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                        penaltyMode === 'percent' ? 'bg-rose-600 text-white' : 'text-slate-600'
                      }`}
                    >
                      ຄິດເປັນ %
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: 'ບໍ່ປັບ (ຄືນເຕັມ)', amt: 0, pct: 0 },
                    { label: 'ປັບ 20%', amt: Math.round(baseRate * 0.2), pct: 20 },
                    { label: 'ປັບ 50%', amt: Math.round(baseRate * 0.5), pct: 50 },
                    { label: 'ປັບ 1 ຄືນ', amt: penaltyCancelTarget.nightlyRate, pct: 0 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setPenaltyPercentInput(preset.pct);
                        applyPenaltyForTarget(preset.amt, origPaid);
                      }}
                      className="px-2.5 py-1 text-[11px] font-semibold border border-slate-300 bg-white hover:bg-rose-50 hover:border-rose-300 text-slate-700 rounded-lg cursor-pointer"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>

                {penaltyMode === 'amount' ? (
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={penaltyAmountInput}
                    onChange={(val) => applyPenaltyForTarget(val, origPaid)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={penaltyPercentInput}
                      onChange={(e) => {
                        const pct = Math.min(100, Math.max(0, Number(e.target.value) || 0));
                        setPenaltyPercentInput(pct);
                        const refAmt = origPaid > 0 ? origPaid : baseRate;
                        applyPenaltyForTarget(Math.round((refAmt * pct) / 100), origPaid);
                      }}
                      className="w-28 px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                    <span className="text-xs text-slate-600 font-mono">
                      % = {formatMoney(penaltyAmountInput, currency)}
                    </span>
                  </div>
                )}
              </div>

              {/* Itemized Penalty Details Builder */}
              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-bold text-rose-950">
                    ລາຍການລະອຽດປັບໃໝ (ສະແດງເທິງບິນ &amp; ຈໍລູກຄ້າ):
                  </span>
                  <span className="text-[10px] text-rose-700 font-medium">
                    {penaltyItems.length} ລາຍການ
                  </span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {[
                    'ຄ່າປັບໃໝຍົກເລີກຫ້ອງ',
                    'ອຸປະກອນໃນຫ້ອງເສຍຫາຍ',
                    'ກະແຈ / ຄີກາດເສຍ',
                    'ເຊັກອາວຊ້າເກີນກຳນົດ',
                    'ຜ້າປູ / ຜ້າເຊັດຕົວເປື້ອນ/ຂາດ',
                  ].map((presetLabel) => (
                    <button
                      key={presetLabel}
                      type="button"
                      onClick={() => setNewPenaltyLabel(presetLabel)}
                      className="px-2 py-0.5 text-[10px] font-medium rounded-md border border-rose-200 bg-white text-rose-900 hover:bg-rose-100 cursor-pointer"
                    >
                      + {presetLabel}
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    type="text"
                    maxLength={120}
                    placeholder="ຊື່ລາຍການປັບໃໝ (ເຊັ່ນ: ແກ້ວແຕກ, ກະແຈເສຍ...)"
                    value={newPenaltyLabel}
                    onChange={(e) => setNewPenaltyLabel(e.target.value)}
                    className="sm:col-span-6 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={newPenaltyAmount}
                    onChange={setNewPenaltyAmount}
                    placeholder="ຈຳນວນເງິນ"
                    className="sm:col-span-4 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white font-mono tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => addPenaltyDetailItem()}
                    disabled={!newPenaltyLabel.trim() || newPenaltyAmount <= 0}
                    className="sm:col-span-2 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>ເພີ່ມ</span>
                  </button>
                </div>
                {penaltyItems.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {penaltyItems.map((item, idx) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-rose-200 text-xs"
                      >
                        <span className="font-medium text-slate-900 truncate">
                          {idx + 1}. {item.label}
                        </span>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-rose-800">
                            {formatMoney(item.amount, currency)}
                          </span>
                          <button
                            type="button"
                            onClick={() => removePenaltyDetailItem(item.id)}
                            className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                            title="ລຶບລາຍການປັບໃໝນີ້"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ສົ່ງເງິນຄືນແຂກ (ສູງສຸດ {formatMoney(origPaid, currency)})
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={refundAmountInput}
                    onChange={(val) =>
                      setRefundAmountInput(Math.min(origPaid, Math.max(0, val)))
                    }
                    className="w-full px-3 py-2 text-sm border border-emerald-300 bg-emerald-50/40 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ເກັບຄ່າປັບໃໝເພີ່ມ (ຖ້າຍັງບໍ່ຈ່າຍ)
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={extraPenaltyCollectInput}
                    onChange={(val) => setExtraPenaltyCollectInput(Math.max(0, val))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຊ່ອງທາງສົ່ງເງິນຄືນ / ຮັບເງິນ
                  </label>
                  <select
                    value={cancelPayMethod}
                    onChange={(e) => setCancelPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ເຫດຜົນການຍົກເລີກ / ປັບໃໝ
                  </label>
                  <input
                    type="text"
                    maxLength={160}
                    value={cancelReasonInput}
                    onChange={(e) => setCancelReasonInput(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cancelMarkCleaning}
                  onChange={(e) => setCancelMarkCleaning(e.target.checked)}
                />
                <span>ປ່ຽນຫ້ອງເປັນ &quot;ກຳລັງອະນາໄມ&quot; (ບໍ່ຕິກ = ຫວ່າງພ້ອມຮັບແຂກທັນທີ)</span>
              </label>

              {actionError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                  {actionError}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() =>
                    setPenaltyBillState(buildPenaltyBillSnapshot(penaltyCancelTarget, false))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-sky-300 bg-sky-50 text-sky-900 rounded-lg hover:bg-sky-100 cursor-pointer"
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>ເບິ່ງບິນປັບໃໝ (ກ່ອນຢືນຢັນ)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPenaltyCancelTarget(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ປິດ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຍົກເລີກ & ບັນທຶກບັນຊີ'}
                </button>
              </div>
            </form>
          );
        })()}
      </DraggableModal>

      {/* Confirmation Popup: Check-Out & Payment Settlement */}
      <DraggableModal
        open={showConfirmCheckoutPopup && Boolean(checkoutTarget)}
        onClose={() => !busy && setShowConfirmCheckoutPopup(false)}
        title={
          checkoutTarget ? `ຢືນຢັນການ Check-Out & ຊຳລະເງິນ — ຫ້ອງ ${checkoutTarget.roomNumber}` : ''
        }
        icon={<CheckCircle2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
        zIndexClass="z-[70]"
      >
        {checkoutTarget && (() => {
          const finalPaid = checkoutTarget.paidAmount + Math.max(0, settleAmount);
          const finalRemaining = Math.max(0, checkoutTarget.totalAmount - finalPaid);
          return (
            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">ແຂກ / ຫ້ອງ:</span>
                  <span className="font-bold text-slate-900">
                    {checkoutTarget.guestName} · ຫ້ອງ {checkoutTarget.roomNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ຍອດລວມທັງໝົດ:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(checkoutTarget.totalAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ຊຳລະແລ້ວກ່ອນໜ້າ:</span>
                  <span className="font-mono text-emerald-700">
                    {formatMoney(checkoutTarget.paidAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between font-bold text-teal-900">
                  <span>ຮັບຊຳລະເພີ່ມຕອນນີ້ ({PAYMENT_METHOD_LABELS[settleMethod]}):</span>
                  <span className="font-mono">{formatMoney(settleAmount, currency)}</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-teal-200 font-bold text-sm">
                  <span className={finalRemaining > 0 ? 'text-rose-700' : 'text-emerald-800'}>
                    ສະຖານະຫຼັງຢືນຢັນ:
                  </span>
                  <span className={finalRemaining > 0 ? 'text-rose-700' : 'text-emerald-800'}>
                    {finalRemaining > 0
                      ? `ຄົງເຫຼືອ ${formatMoney(finalRemaining, currency)}`
                      : 'ຊຳລະຄົບແລ້ວ ✓'}
                  </span>
                </div>
              </div>
              <p className="text-[11px] text-slate-600 leading-relaxed">
                ເມື່ອກົດຢືນຢັນ ລະບົບຈະບັນທຶກການຮັບເງິນເຂົ້າບັນຊີ, ປ່ຽນສະຖານະໜ້າຈໍລູກຄ້າເປັນ &quot;ຊຳລະຄົບແລ້ວ&quot; ແລະ ອອກໃບບິນສຸດທ້າຍທັນທີ.
              </p>
              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowConfirmCheckoutPopup(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ກັບຄືນແກ້ໄຂ
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void executeConfirmedCheckout()}
                  className="px-4 py-2 text-xs font-bold bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຊຳລະ & Check-Out ທັນທີ'}
                </button>
              </div>
            </div>
          );
        })()}
      </DraggableModal>

      {/* Confirmation Popup: Cancel Booking with Penalty & Accounting Entry */}
      <DraggableModal
        open={showConfirmPenaltyPopup && Boolean(penaltyCancelTarget)}
        onClose={() => !busy && setShowConfirmPenaltyPopup(false)}
        title={
          penaltyCancelTarget
            ? `ຢືນຢັນການຍົກເລີກ & ບັນທຶກບັນຊີ — ຫ້ອງ ${penaltyCancelTarget.roomNumber}`
            : ''
        }
        icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-rose-50 via-white to-amber-50"
        zIndexClass="z-[70]"
      >
        {penaltyCancelTarget && (
          <div className="p-5 space-y-4 text-xs">
            <div className="rounded-xl border-2 border-rose-200 bg-rose-50/60 p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">ແຂກ / ຫ້ອງ:</span>
                <span className="font-bold text-slate-900">
                  {penaltyCancelTarget.guestName} · ຫ້ອງ {penaltyCancelTarget.roomNumber}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">ເຫດຜົນ:</span>
                <span className="font-semibold text-rose-900 text-right max-w-[65%]">
                  {cancelReasonInput || '-'}
                </span>
              </div>
              {penaltyItems.length > 0 && (
                <div className="pt-1.5 border-t border-rose-200 space-y-1">
                  <div className="text-[11px] font-bold text-rose-950">ລາຍການປັບໃໝລະອຽດ:</div>
                  {penaltyItems.map((it, idx) => (
                    <div key={it.id} className="flex justify-between text-[11px] text-slate-800">
                      <span>
                        {idx + 1}. {it.label}
                      </span>
                      <span className="font-mono font-semibold">{formatMoney(it.amount, currency)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex justify-between pt-1.5 border-t border-rose-200 font-bold text-rose-800">
                <span>ຄ່າປັບໃໝລວມ:</span>
                <span className="font-mono">{formatMoney(penaltyAmountInput, currency)}</span>
              </div>
              {refundAmountInput > 0 && (
                <div className="flex justify-between font-bold text-emerald-800">
                  <span>ສົ່ງເງິນຄືນແຂກ (ບັນທຶກລາຍຈ່າຍບັນຊີ):</span>
                  <span className="font-mono">{formatMoney(refundAmountInput, currency)}</span>
                </div>
              )}
              {extraPenaltyCollectInput > 0 && (
                <div className="flex justify-between font-bold text-amber-900">
                  <span>ເກັບປັບໃໝເພີ່ມ (ບັນທຶກລາຍຮັບບັນຊີ):</span>
                  <span className="font-mono">{formatMoney(extraPenaltyCollectInput, currency)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>ຊ່ອງທາງຮັບ / ຈ່າຍ:</span>
                <span className="font-semibold text-slate-900">
                  {PAYMENT_METHOD_LABELS[cancelPayMethod]}
                </span>
              </div>
            </div>
            <p className="text-[11px] text-rose-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 leading-relaxed">
              ກະລຸນາກວດສອບຕົວເລກໃຫ້ຖືກຕ້ອງ! ເມື່ອກົດຢືນຢັນ ລະບົບຈະຍົກເລີກການຈອງ, ບັນທຶກລາຍການລົງບັນຊີອັດຕະໂນມັດ ແລະ ອອກໃບບິນປັບໃໝທັນທີ.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={busy}
                onClick={() => setShowConfirmPenaltyPopup(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                ກັບຄືນແກ້ໄຂ
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void executeConfirmedPenaltyCancel()}
                className="px-4 py-2 text-xs font-bold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
              >
                {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຍົກເລີກ & ບັນທຶກບັນຊີທັນທີ'}
              </button>
            </div>
          </div>
        )}
      </DraggableModal>

      <FinalBillModal
        open={Boolean(finalBillState)}
        onClose={() => setFinalBillState(null)}
        booking={finalBillState?.booking ?? null}
        mealLogs={mealLogs}
        currency={currency}
        hotelSettings={hotelSettings}
        roomTypes={roomTypes}
        pendingSettleAmount={finalBillState?.pendingSettle ?? 0}
        isConfirmed={finalBillState?.isConfirmed}
      />

      <PenaltyBillModal
        open={Boolean(penaltyBillState)}
        onClose={() => setPenaltyBillState(null)}
        penaltyBill={penaltyBillState}
        currency={currency}
        hotelSettings={hotelSettings}
      />
    </div>
  );
}
