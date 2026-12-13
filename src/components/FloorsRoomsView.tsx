import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Bell,
  Building2,
  CheckCircle2,
  Coffee,
  Copy,
  Edit3,
  Globe,
  KeyRound,
  Layers,
  MessageCircle,
  Monitor,
  Plus,
  Receipt,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  UserCheck,
  UtensilsCrossed,
  Wrench,
} from 'lucide-react';
import {
  addDaysISO,
  buildWhatsAppUrl,
  calcNights,
  formatMoney,
  formatTimestampHHMM,
  formatTimestampShortDateTime,
  getMealLogPortionCount,
  getRoomTypeDefaults,
  getRoomTypeLabel,
  getRoomTypeOptions,
  getTodayISO,
  hasBookingMealsMarked,
  INCOME_CATEGORIES,
  isBookingNewCheckInToday,
  needsDiningCardClosureBeforeCheckout,
  PAYMENT_METHOD_LABELS,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  ROOM_STATUS_LABELS,
  ROOM_TYPE_DEFAULTS,
  summarizeBookingMeals,
  type Booking,
  type CurrencyCode,
  type Floor,
  type HotelBuilding,
  type HotelSettings,
  type MealLog,
  type OnlineBooking,
  type PaymentMethod,
  type Room,
  type RoomStatus,
  type RoomType,
  type RoomTypeConfig,
  type TransactionCategory,
} from '../types/hotel';
import { BookingTimelineBadges } from './BookingTimelineBadges';
import {
  addExtraChargeToBooking,
  cancelBooking,
  cancelBookingWithPenaltyAndRefund,
  checkInBooking,
  checkOutBookingAndSettle,
  confirmOnlineBooking,
  createBookingWithSync,
  createBulkRoomsOnFloor,
  createFloorWithOptionalRooms,
  createRoom,
  deleteFloorWithRooms,
  deleteRoom,
  markFloorCleaningAvailable,
  rejectOnlineBooking,
  setBookingDiningChecklistClosed,
  updateBookingDetails,
  updateBookingMeals,
  updateFloor,
  updateRoomDetails,
  updateRoomStatus,
} from '../lib/hotelService';
import {
  publishCustomerDisplayBill,
  publishCustomerDisplayPenaltyBill,
  type CustomerDisplayPenaltyBill,
  type CustomerDisplayPenaltyItem,
} from '../lib/customerDisplay';
import { FormattedNumberInput } from './FormattedNumberInput';
import { DraggableModal } from './DraggableModal';
import { DragScrollContainer } from './DragScrollContainer';
import { FinalBillModal } from './FinalBillModal';
import { PenaltyBillModal } from './PenaltyBillModal';

interface FloorsRoomsViewProps {
  floors: Floor[];
  rooms: Room[];
  roomTypes?: RoomTypeConfig[];
  bookings: Booking[];
  onlineBookings: OnlineBooking[];
  mealLogs?: MealLog[];
  hotelSettings?: HotelSettings | null;
  currency: CurrencyCode;
  isAdmin: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
  initialFloorId?: string;
  activeBuildingId?: string;
  roomJumpTarget?: { roomId?: string; roomNumber?: string; floorId?: string; nonce: number };
  onConsumeRoomJumpTarget?: () => void;
}

const STATUS_STYLE: Record<
  RoomStatus,
  { badge: string; border: string; divider: string }
> = {
  available: {
    badge: 'text-emerald-900',
    border: 'bg-gradient-to-br from-white via-emerald-50/40 to-teal-50/60 border-emerald-300 hover:border-emerald-500',
    divider: 'border-emerald-100',
  },
  occupied: {
    badge: 'text-sky-950',
    border: 'bg-gradient-to-br from-sky-50 via-cyan-50/80 to-sky-100 border-sky-400 hover:border-sky-600',
    divider: 'border-sky-200',
  },
  reserved: {
    badge: 'bg-gradient-to-br text-amber-950',
    border: 'bg-gradient-to-br from-amber-50 via-yellow-50/80 to-amber-100 border-amber-400 hover:border-amber-600',
    divider: 'border-amber-200',
  },
  cleaning: {
    badge: 'text-violet-900',
    border: 'bg-gradient-to-br from-violet-50 via-purple-50/70 to-indigo-50 border-violet-300 hover:border-violet-500',
    divider: 'border-violet-200',
  },
  maintenance: {
    badge: 'text-rose-900',
    border: 'bg-gradient-to-br from-rose-50 via-pink-50/70 to-rose-100 border-rose-300 hover:border-rose-500',
    divider: 'border-rose-200',
  },
};

function StatusIcon({ status }: { status: RoomStatus }) {
  switch (status) {
    case 'available':
      return <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />;
    case 'occupied':
      return <UserCheck className="w-4 h-4 text-sky-800 shrink-0" />;
    case 'reserved':
      return <KeyRound className="w-4 h-4 text-amber-800 shrink-0" />;
    case 'cleaning':
      return <Sparkles className="w-4 h-4 text-violet-700 shrink-0" />;
    case 'maintenance':
      return <Wrench className="w-4 h-4 text-rose-700 shrink-0" />;
  }
}

export function FloorsRoomsView({
  floors,
  rooms,
  roomTypes = [],
  bookings,
  onlineBookings,
  mealLogs = [],
  hotelSettings = null,
  currency,
  isAdmin,
  uid,
  userName,
  staffUids,
  initialFloorId,
  roomJumpTarget,
  onConsumeRoomJumpTarget,
  activeBuildingId,
}: FloorsRoomsViewProps) {
  const roomTypeOptions = useMemo(() => getRoomTypeOptions(roomTypes), [roomTypes]);
  const [selectedFloorId, setSelectedFloorId] = useState<string>(initialFloorId || 'all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'online' | RoomStatus>('all');
  const [busy, setBusy] = useState(false);
  const [onlineReplyText, setOnlineReplyText] = useState('');
  const [copiedWaNotice, setCopiedWaNotice] = useState(false);
  const [lastConfirmedWa, setLastConfirmedWa] = useState<{
    guestName: string;
    guestPhone: string;
    roomNumber: string;
    message: string;
  } | null>(null);
  const [finalBillState, setFinalBillState] = useState<{
    booking: Booking;
    pendingSettle?: number;
    isConfirmed?: boolean;
  } | null>(null);
  const [penaltyBillState, setPenaltyBillState] = useState<CustomerDisplayPenaltyBill | null>(null);
  const [showConfirmCheckoutPopup, setShowConfirmCheckoutPopup] = useState(false);
  const [showConfirmPenaltyPopup, setShowConfirmPenaltyPopup] = useState(false);
  const [penaltyItems, setPenaltyItems] = useState<CustomerDisplayPenaltyItem[]>([]);
  const [newPenaltyLabel, setNewPenaltyLabel] = useState('');
  const [newPenaltyAmount, setNewPenaltyAmount] = useState(0);

  // Add Floor Modal
  const [showAddFloor, setShowAddFloor] = useState(false);
  const nextFloorNumber = useMemo(
    () => (floors.length > 0 ? Math.max(...floors.map((f) => f.floorNumber)) + 1 : 1),
    [floors]
  );
  const [floorNumberInput, setFloorNumberInput] = useState(6);
  const [floorNameInput, setFloorNameInput] = useState('');
  const [floorDescInput, setFloorDescInput] = useState('');
  const [autoRoomsCount, setAutoRoomsCount] = useState(6);
  const [autoRoomType, setAutoRoomType] = useState<RoomType>('deluxe');
  const [autoRoomRate, setAutoRoomRate] = useState(750000);
  const [autoRoomCap, setAutoRoomCap] = useState(2);

  // Edit Floor Modal
  const [editingFloor, setEditingFloor] = useState<Floor | null>(null);
  const [editFloorName, setEditFloorName] = useState('');
  const [editFloorDesc, setEditFloorDesc] = useState('');
  const [confirmDeleteFloorId, setConfirmDeleteFloorId] = useState<string | null>(null);

  // Add Room Modal
  const [addRoomFloor, setAddRoomFloor] = useState<Floor | null>(null);
  const [newRoomNum, setNewRoomNum] = useState('');
  const [newRoomType, setNewRoomType] = useState<RoomType>('standard');
  const [newRoomRate, setNewRoomRate] = useState(500000);
  const [newRoomCap, setNewRoomCap] = useState(2);
  const [newRoomNotes, setNewRoomNotes] = useState('');

  // Bulk Add Rooms Modal
  const [bulkFloor, setBulkFloor] = useState<Floor | null>(null);
  const [bulkRoomType, setBulkRoomType] = useState<RoomType>('single');
  const [bulkCount, setBulkCount] = useState(8);
  const [bulkStartNum, setBulkStartNum] = useState(101);
  const [bulkRate, setBulkRate] = useState(ROOM_TYPE_DEFAULTS.single.rate);
  const [bulkCap, setBulkCap] = useState(ROOM_TYPE_DEFAULTS.single.cap);
  const [bulkNotes, setBulkNotes] = useState('');

  // Room Detail & Action Modal
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const activeRoom = useMemo(
    () => (activeRoomId ? rooms.find((r) => r.id === activeRoomId) ?? null : null),
    [activeRoomId, rooms]
  );
  const [pageError, setPageError] = useState<string | null>(null);
  const [roomModalMode, setRoomModalMode] = useState<
    'overview' | 'checkin' | 'edit' | 'edit_guest' | 'charge' | 'checkout' | 'cancel_penalty'
  >('overview');
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);
  const [confirmQuickCancel, setConfirmQuickCancel] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  // Edit Guest Booking State (inside Room Modal)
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

  // Check-in / Booking Form inside Room Modal
  const today = getTodayISO();
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestIdNumber, setGuestIdNumber] = useState('');
  const [guestsCount, setGuestsCount] = useState(1);
  const [checkInDate, setCheckInDate] = useState(today);
  const [checkOutDate, setCheckOutDate] = useState(addDaysISO(today, 1));
  const [nightlyRateInput, setNightlyRateInput] = useState(500000);
  const [discountInput, setDiscountInput] = useState(0);
  const [paidAmountInput, setPaidAmountInput] = useState(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [paymentMethodInput, setPaymentMethodInput] = useState<PaymentMethod>('cash');
  const [immediateCheckIn, setImmediateCheckIn] = useState(true);
  const [recordAsCheckedOut, setRecordAsCheckedOut] = useState(false);
  const [includeBreakfast, setIncludeBreakfast] = useState(false);
  const [freeBreakfast, setFreeBreakfast] = useState(false);
  const [hotelDining, setHotelDining] = useState(false);
  const [includeLunch, setIncludeLunch] = useState(false);
  const [freeLunch, setFreeLunch] = useState(false);
  const [includeDinner, setIncludeDinner] = useState(false);
  const [freeDinner, setFreeDinner] = useState(false);
  const [bookingNotes, setBookingNotes] = useState('');
  const [confirmEarlyCheckIn, setConfirmEarlyCheckIn] = useState(false);

  // Edit Room Form
  const [editRoomNum, setEditRoomNum] = useState('');
  const [editRoomType, setEditRoomType] = useState<RoomType>('standard');
  const [editRoomRate, setEditRoomRate] = useState(500000);
  const [editRoomCap, setEditRoomCap] = useState(2);
  const [editRoomStatus, setEditRoomStatus] = useState<RoomStatus>('available');
  const [editRoomNotes, setEditRoomNotes] = useState('');

  // Extra charge form
  const [extraAmount, setExtraAmount] = useState(50000);
  const [extraDesc, setExtraDesc] = useState('ອາຫານ ແລະ ເຄື່ອງດື່ມ');
  const [extraCat, setExtraCat] = useState<TransactionCategory>('fnb');
  const [extraPayNow, setExtraPayNow] = useState(true);
  const [extraPayMethod, setExtraPayMethod] = useState<PaymentMethod>('cash');

  // Checkout form & meal card guard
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

  // Cancel with Penalty / Refund form
  const [penaltyMode, setPenaltyMode] = useState<'amount' | 'percent'>('amount');
  const [penaltyAmountInput, setPenaltyAmountInput] = useState(0);
  const [penaltyPercentInput, setPenaltyPercentInput] = useState(0);
  const [refundAmountInput, setRefundAmountInput] = useState(0);
  const [extraPenaltyCollectInput, setExtraPenaltyCollectInput] = useState(0);
  const [cancelPayMethod, setCancelPayMethod] = useState<PaymentMethod>('cash');
  const [cancelReasonInput, setCancelReasonInput] = useState(
    'ແຂກຂໍຍ້າຍບ່ອນພັກ / ຍົກເລີກກ່ອນເຂົ້າພັກ'
  );
  const [cancelMarkCleaning, setCancelMarkCleaning] = useState(false);

  const resolvedBuildings = useMemo(
    () => resolveHotelBuildings(hotelSettings),
    [hotelSettings]
  );

  const buildingMap = useMemo(() => {
    const m = new Map<string, HotelBuilding>();
    resolvedBuildings.forEach((b) => m.set(b.id, b));
    return m;
  }, [resolvedBuildings]);

  const buildingOrderMap = useMemo(() => {
    const m = new Map<string, number>();
    resolvedBuildings.forEach((b, idx) => m.set(b.id, idx));
    return m;
  }, [resolvedBuildings]);

  const floorByIdMap = useMemo(() => {
    const m = new Map<string, Floor>();
    floors.forEach((f) => m.set(f.id, f));
    return m;
  }, [floors]);

  const getBuildingName = (buildingId?: string | null): string => {
    const id = resolveRecordBuildingId(buildingId);
    return buildingMap.get(id)?.name || 'ຫຼັງທີ 1 (ຕຶກຫຼັກ)';
  };

  const sortedFloors = useMemo(
    () =>
      [...floors].sort(
        (a, b) =>
          (buildingOrderMap.get(resolveRecordBuildingId(a.buildingId)) ?? 999) -
            (buildingOrderMap.get(resolveRecordBuildingId(b.buildingId)) ?? 999) ||
          a.floorNumber - b.floorNumber
      ),
    [floors, buildingOrderMap]
  );

  const visibleFloors = useMemo(() => {
    if (selectedFloorId === 'all') return sortedFloors;
    return sortedFloors.filter((f) => f.id === selectedFloorId);
  }, [sortedFloors, selectedFloorId]);

  const bookingsById = useMemo(() => {
    return new Map(bookings.map((b) => [b.id, b]));
  }, [bookings]);

  const activeBookingByRoomId = useMemo(() => {
    const map = new Map<string, Booking>();
    for (const b of bookings) {
      if (b.status !== 'checked_in' && b.status !== 'confirmed') continue;
      const existing = map.get(b.roomId);
      if (!existing) {
        map.set(b.roomId, b);
        continue;
      }
      if (existing.status !== 'checked_in' && b.status === 'checked_in') {
        map.set(b.roomId, b);
      } else if (existing.status === b.status && b.checkInDate > existing.checkInDate) {
        map.set(b.roomId, b);
      }
    }
    return map;
  }, [bookings]);

  function resolveRoomBooking(room: Room | null): Booking | null {
    if (!room) return null;
    const linked = room.currentBookingId ? bookingsById.get(room.currentBookingId) : undefined;
    const fallbackActive = activeBookingByRoomId.get(room.id) ?? null;
    if (linked) {
      if (
        (room.status === 'occupied' || room.status === 'reserved') &&
        (linked.status === 'checked_out' || linked.status === 'cancelled') &&
        fallbackActive
      ) {
        return fallbackActive;
      }
      return linked;
    }
    if (room.status === 'occupied' || room.status === 'reserved') {
      return fallbackActive;
    }
    return null;
  }

  const activeBooking = useMemo(
    () => resolveRoomBooking(activeRoom),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeRoom, bookingsById, activeBookingByRoomId]
  );

  const activeBookingMealCounts = useMemo(() => {
    const counts = { breakfast: 0, lunch: 0, dinner: 0, total: 0 };
    if (!activeBooking) return counts;
    for (const log of mealLogs) {
      if (log.bookingId !== activeBooking.id) continue;
      const portions = getMealLogPortionCount(log);
      counts[log.mealType] += portions;
      counts.total += portions;
    }
    return counts;
  }, [mealLogs, activeBooking]);

  const pendingOnlineByRoomId = useMemo(() => {
    const map = new Map<string, OnlineBooking>();
    for (const ob of onlineBookings) {
      if (ob.status === 'pending' && !map.has(ob.roomId)) {
        map.set(ob.roomId, ob);
      }
    }
    return map;
  }, [onlineBookings]);

  const activePendingOnline = useMemo(() => {
    if (!activeRoom) return null;
    return pendingOnlineByRoomId.get(activeRoom.id) ?? null;
  }, [activeRoom, pendingOnlineByRoomId]);

  const onlineRoomCount = useMemo(() => {
    let count = 0;
    for (const r of rooms) {
      const b = r.currentBookingId ? bookingsById.get(r.currentBookingId) : undefined;
      if (pendingOnlineByRoomId.has(r.id) || (b?.source === 'online' && r.status === 'reserved')) {
        count++;
      }
    }
    return count;
  }, [rooms, bookingsById, pendingOnlineByRoomId]);

  const statusCounts = useMemo(() => {
    const counts: Record<RoomStatus, number> = {
      available: 0,
      occupied: 0,
      reserved: 0,
      cleaning: 0,
      maintenance: 0,
    };
    for (const r of rooms) {
      counts[r.status]++;
    }
    return counts;
  }, [rooms]);

  const floorSummaries = useMemo(() => {
    return sortedFloors.map((floor) => {
      const floorRooms = rooms.filter((r) => r.floorId === floor.id);
      const counts: Record<RoomStatus, number> = {
        available: 0,
        occupied: 0,
        reserved: 0,
        cleaning: 0,
        maintenance: 0,
      };
      let onlineCount = 0;
      for (const r of floorRooms) {
        counts[r.status]++;
        const b = r.currentBookingId ? bookingsById.get(r.currentBookingId) : undefined;
        if (pendingOnlineByRoomId.has(r.id) || (b?.source === 'online' && r.status === 'reserved')) {
          onlineCount++;
        }
      }
      return { floor, total: floorRooms.length, counts, onlineCount };
    });
  }, [sortedFloors, rooms, bookingsById, pendingOnlineByRoomId]);

  function openAddFloorModal() {
    setFloorNumberInput(nextFloorNumber);
    setFloorNameInput(`ຊັ້ນ ${nextFloorNumber} — ຫ້ອງພັກໃໝ່`);
    setFloorDescInput('');
    setAutoRoomsCount(6);
    setAutoRoomType('deluxe');
    setAutoRoomRate(750000);
    setAutoRoomCap(2);
    setShowAddFloor(true);
  }

  async function handleCreateFloor(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setPageError(null);
    try {
      await createFloorWithOptionalRooms({
        floorNumber: floorNumberInput,
        name: floorNameInput || `ຊັ້ນ ${floorNumberInput}`,
        description: floorDescInput,
        buildingId: activeBuildingId && activeBuildingId !== 'all' ? activeBuildingId : undefined,
        autoGenerateCount: autoRoomsCount,
        defaultRoomType: autoRoomType,
        defaultNightlyRate: autoRoomRate,
        defaultCapacity: autoRoomCap,
        uid,
        staffUids,
      });
      setShowAddFloor(false);
    } catch (err) {
      setPageError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function openAddRoomModal(floor: Floor) {
    const floorRooms = rooms.filter((r) => r.floorId === floor.id);
    const nextIdx = floorRooms.length + 1;
    setAddRoomFloor(floor);
    setNewRoomNum(`${floor.floorNumber}${String(nextIdx).padStart(2, '0')}`);
    setNewRoomType('deluxe');
    const defs = getRoomTypeDefaults('deluxe', roomTypes);
    setNewRoomRate(defs.rate);
    setNewRoomCap(defs.cap);
    setNewRoomNotes('');
  }

  function openBulkAddModal(floor: Floor) {
    const floorRooms = rooms.filter((r) => r.floorId === floor.id);
    const numericSuffixes = floorRooms
      .map((r) => Number(r.roomNumber))
      .filter((n) => Number.isFinite(n) && n >= floor.floorNumber * 100 && n < (floor.floorNumber + 1) * 100);
    const nextStart =
      numericSuffixes.length > 0
        ? Math.max(...numericSuffixes) + 1
        : floor.floorNumber * 100 + floorRooms.length + 1;
    setBulkFloor(floor);
    setBulkRoomType('single');
    setBulkCount(8);
    setBulkStartNum(nextStart);
    const defs = getRoomTypeDefaults('single', roomTypes);
    setBulkRate(defs.rate);
    setBulkCap(defs.cap);
    setBulkNotes('');
  }

  async function handleCreateBulkRooms(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkFloor) return;
    setBusy(true);
    setPageError(null);
    try {
      await createBulkRoomsOnFloor({
        floor: bulkFloor,
        roomType: bulkRoomType,
        count: bulkCount,
        startRoomNumber: bulkStartNum,
        nightlyRate: bulkRate,
        capacity: bulkCap,
        notes: bulkNotes,
        existingRoomNumbers: rooms.map((r) => r.roomNumber),
        uid,
        staffUids,
      });
      setBulkFloor(null);
    } catch (err) {
      setPageError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    if (!addRoomFloor) return;
    setBusy(true);
    setPageError(null);
    try {
      await createRoom({
        floor: addRoomFloor,
        roomNumber: newRoomNum,
        roomType: newRoomType,
        nightlyRate: newRoomRate,
        capacity: newRoomCap,
        notes: newRoomNotes,
        uid,
        staffUids,
      });
      setAddRoomFloor(null);
    } catch (err) {
      setPageError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function openRoomDetail(room: Room) {
    setActiveRoomId(room.id);
    setRoomModalMode('overview');
    setConfirmDeleteRoom(false);
    setConfirmQuickCancel(false);
    setConfirmEarlyCheckIn(false);
    setModalError(null);
    setGuestName('');
    setGuestPhone('');
    setGuestIdNumber('');
    setGuestsCount(1);
    setCheckInDate(today);
    setCheckOutDate(addDaysISO(today, 1));
    setNightlyRateInput(room.nightlyRate);
    setDiscountInput(0);
    setPaidAmountInput(room.nightlyRate);
    setPaidManuallyEdited(false);
    setImmediateCheckIn(true);
    setRecordAsCheckedOut(false);
    setCoDiningClosedId(null);
    setIncludeBreakfast(false);
    setFreeBreakfast(false);
    setHotelDining(false);
    setIncludeLunch(false);
    setFreeLunch(false);
    setIncludeDinner(false);
    setFreeDinner(false);
    setBookingNotes('');

    setEditRoomNum(room.roomNumber);
    setEditRoomType(room.roomType);
    setEditRoomRate(room.nightlyRate);
    setEditRoomCap(room.capacity);
    setEditRoomStatus(room.status);
    setEditRoomNotes(room.notes);

    const pendingOb = pendingOnlineByRoomId.get(room.id);
    if (pendingOb) {
      setOnlineReplyText(
        `ຢືນຢັນການຈອງສຳເລັດ: ຫ້ອງ ${room.roomNumber} (ຊັ້ນ ${room.floorNumber}) ຂອງທ່ານ ${pendingOb.guestName} (${pendingOb.checkInDate} → ${pendingOb.checkOutDate}) ຖືກຈອງໄດ້ແລ້ວ! ລະຫັດ: ${pendingOb.requestCode}`
      );
    } else {
      setOnlineReplyText('');
    }
  }

  function openEditGuestMode(booking: Booking) {
    setModalError(null);
    setEdGuestName(booking.guestName);
    setEdGuestPhone(booking.guestPhone);
    setEdGuestIdNumber(booking.guestIdNumber);
    setEdGuestsCount(booking.guestsCount);
    setEdCheckInDate(booking.checkInDate);
    setEdCheckOutDate(booking.checkOutDate);
    setEdNightlyRate(booking.nightlyRate);
    setEdExtraCharges(booking.extraCharges);
    setEdDiscountAmount(booking.discountAmount ?? 0);
    setEdPaidAmount(booking.paidAmount);
    setEdIncludeBreakfast(Boolean(booking.includeBreakfast));
    setEdFreeBreakfast(Boolean(booking.freeBreakfast));
    setEdIncludeLunch(Boolean(booking.includeLunch || booking.hotelDining));
    setEdFreeLunch(Boolean(booking.freeLunch));
    setEdIncludeDinner(Boolean(booking.includeDinner));
    setEdFreeDinner(Boolean(booking.freeDinner));
    setEdNotes(booking.notes);
    setRoomModalMode('edit_guest');
  }

  function applyPenaltyForBooking(penaltyAmt: number, paidAmt: number) {
    const cleanPen = Math.max(0, Math.round(penaltyAmt));
    setPenaltyAmountInput(cleanPen);
    setRefundAmountInput(Math.max(0, paidAmt - cleanPen));
    setExtraPenaltyCollectInput(Math.max(0, cleanPen - paidAmt));
  }

  function openCancelPenaltyMode(booking: Booking) {
    setModalError(null);
    setPenaltyMode('amount');
    setPenaltyPercentInput(0);
    setPenaltyItems([]);
    setNewPenaltyLabel('');
    setNewPenaltyAmount(0);
    setShowConfirmPenaltyPopup(false);
    applyPenaltyForBooking(0, booking.paidAmount);
    setCancelPayMethod('cash');
    setCancelReasonInput('ແຂກຂໍຍ້າຍບ່ອນພັກ / ຍົກເລີກກ່ອນເຂົ້າພັກ');
    setCancelMarkCleaning(false);
    setRoomModalMode('cancel_penalty');
  }

  function buildPenaltyBillSnapshot(booking: Booking, confirmed: boolean): CustomerDisplayPenaltyBill {
    const origPaid = booking.paidAmount;
    const netRetained = Math.max(0, origPaid - refundAmountInput + extraPenaltyCollectInput);
    const bookingMealLogs = mealLogs.filter((m) => m.bookingId === booking.id);
    const mealTotalFromLogs = bookingMealLogs.reduce((s, m) => s + (m.totalCharge ?? 0), 0);
    const resolvedMealCharges = Math.max(booking.mealCharges ?? 0, mealTotalFromLogs);
    const mealParts: string[] = [];
    const bfCount = bookingMealLogs.filter((m) => m.mealType === 'breakfast').length;
    const lnCount = bookingMealLogs.filter((m) => m.mealType === 'lunch').length;
    const dnCount = bookingMealLogs.filter((m) => m.mealType === 'dinner').length;
    if (bfCount > 0) mealParts.push(`ເຊົ້າ ${bfCount} ຄັ້ງ`);
    if (lnCount > 0) mealParts.push(`ທ່ຽງ ${lnCount} ຄັ້ງ`);
    if (dnCount > 0) mealParts.push(`ແລງ ${dnCount} ຄັ້ງ`);
    return {
      bookingId: booking.id,
      bookingCode: booking.bookingCode,
      roomNumber: booking.roomNumber,
      floorNumber: booking.floorNumber,
      guestName: booking.guestName,
      guestPhone: booking.guestPhone,
      checkInDate: booking.checkInDate,
      checkOutDate: booking.checkOutDate,
      nights: booking.nights,
      originalTotal: booking.totalAmount,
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

  function addPenaltyDetailItem(labelOverride?: string, amountOverride?: number) {
    if (!activeBooking) return;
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
    applyPenaltyForBooking(totalFromItems, activeBooking.paidAmount);
    setNewPenaltyLabel('');
    setNewPenaltyAmount(0);
  }

  function removePenaltyDetailItem(id: string) {
    if (!activeBooking) return;
    const nextItems = penaltyItems.filter((item) => item.id !== id);
    setPenaltyItems(nextItems);
    const totalFromItems = nextItems.reduce((s, item) => s + item.amount, 0);
    applyPenaltyForBooking(totalFromItems, activeBooking.paidAmount);
  }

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

  async function handleRoomCheckIn(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    setBusy(true);
    setModalError(null);
    try {
      await createBookingWithSync({
        room: activeRoom,
        guestName,
        guestPhone,
        guestIdNumber,
        guestsCount,
        checkInDate,
        checkOutDate,
        nightlyRate: nightlyRateInput,
        discountAmount: discountInput,
        paidAmount: paidAmountInput,
        paymentMethod: paymentMethodInput,
        immediateCheckIn,
        recordAsCheckedOut,
        includeBreakfast,
        freeBreakfast,
        hotelDining,
        includeLunch,
        freeLunch,
        includeDinner,
        freeDinner,
        notes: bookingNotes,
        uid,
        userName,
        staffUids,
      });
      setActiveRoomId(null);
    } catch (err) {
      setModalError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveRoomEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom) return;
    setBusy(true);
    setModalError(null);
    try {
      await updateRoomDetails(activeRoom.id, {
        roomNumber: editRoomNum,
        roomType: editRoomType,
        nightlyRate: editRoomRate,
        capacity: editRoomCap,
        status: editRoomStatus,
        notes: editRoomNotes,
      });
      setActiveRoomId(null);
    } catch (err) {
      setModalError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddCharge(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setBusy(true);
    setModalError(null);
    try {
      await addExtraChargeToBooking({
        booking: activeBooking,
        chargeAmount: extraAmount,
        description: extraDesc,
        category: extraCat,
        payNow: extraPayNow,
        paymentMethod: extraPayMethod,
        uid,
        userName,
        staffUids,
      });
      setActiveRoomId(null);
    } catch (err) {
      setModalError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function initCheckoutModal(booking: Booking) {
    setModalError(null);
    setShowConfirmCheckoutPopup(false);
    setSettleAmount(Math.max(0, booking.totalAmount - booking.paidAmount));
    setCoIncludeBreakfast(Boolean(booking.includeBreakfast));
    setCoFreeBreakfast(Boolean(booking.freeBreakfast));
    setCoIncludeLunch(Boolean(booking.includeLunch || booking.hotelDining));
    setCoFreeLunch(Boolean(booking.freeLunch));
    setCoIncludeDinner(Boolean(booking.includeDinner));
    setCoFreeDinner(Boolean(booking.freeDinner));
    setCoDiningClosedId(booking.diningChecklistClosed ? booking.id : null);
    void publishCustomerDisplayBill({
      booking,
      mealLogs,
      currency,
      hotelSettings,
      pendingSettleAmount: 0,
      isConfirmed: false,
    });
    setRoomModalMode('checkout');
  }

  useEffect(() => {
    if (roomModalMode === 'checkout' && activeBooking) {
      void publishCustomerDisplayBill({
        booking: activeBooking,
        mealLogs,
        currency,
        hotelSettings,
        pendingSettleAmount: 0,
        isConfirmed: false,
      });
    }
  }, [roomModalMode, activeBooking, mealLogs, currency, hotelSettings]);

  useEffect(() => {
    if (roomModalMode === 'cancel_penalty' && activeBooking) {
      void publishCustomerDisplayPenaltyBill({
        penaltyBill: buildPenaltyBillSnapshot(activeBooking, false),
        currency,
        hotelSettings,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    roomModalMode,
    activeBooking,
    penaltyAmountInput,
    refundAmountInput,
    extraPenaltyCollectInput,
    cancelPayMethod,
    cancelReasonInput,
    penaltyItems,
    currency,
    hotelSettings,
  ]);

  async function handleConfirmCloseDiningAtCheckout(booking: Booking) {
    setCoDiningBusy(true);
    setModalError(null);
    try {
      await updateBookingMeals(booking.id, {
        includeBreakfast: coIncludeBreakfast,
        freeBreakfast: coIncludeBreakfast ? coFreeBreakfast : false,
        hotelDining: coIncludeLunch,
        includeLunch: coIncludeLunch,
        freeLunch: coIncludeLunch ? coFreeLunch : false,
        includeDinner: coIncludeDinner,
        freeDinner: coIncludeDinner ? coFreeDinner : false,
      });
      await setBookingDiningChecklistClosed(booking.id, true);
      setCoDiningClosedId(booking.id);
    } catch (err) {
      setModalError(formatActionError(err));
    } finally {
      setCoDiningBusy(false);
    }
  }

  function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    if (
      needsDiningCardClosureBeforeCheckout(activeBooking) &&
      coDiningClosedId !== activeBooking.id
    ) {
      setModalError('ຫ້ອງນີ້ມີບັດອາຫານ — ກະລຸນາຢືນຢັນ ຟຣີ ຫຼື ຈ່າຍ ແລະ ກົດປິດບັດອາຫານກ່ອນ Check-Out');
      return;
    }
    setModalError(null);
    setShowConfirmCheckoutPopup(true);
  }

  async function executeConfirmedCheckout() {
    if (!activeBooking) return;
    const settledSnapshot: Booking = {
      ...activeBooking,
      status: 'checked_out',
      paidAmount: activeBooking.paidAmount + Math.max(0, settleAmount),
    };
    setBusy(true);
    setModalError(null);
    try {
      await checkOutBookingAndSettle({
        booking: activeBooking,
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
      setActiveRoomId(null);
      setFinalBillState({ booking: settledSnapshot, isConfirmed: true });
    } catch (err) {
      setModalError(formatActionError(err));
      setShowConfirmCheckoutPopup(false);
    } finally {
      setBusy(false);
    }
  }

  function handleCancelWithPenalty(e: React.FormEvent) {
    e.preventDefault();
    if (!activeBooking) return;
    setModalError(null);
    setShowConfirmPenaltyPopup(true);
  }

  async function executeConfirmedCancelWithPenalty() {
    if (!activeBooking) return;
    const itemsSummary =
      penaltyItems.length > 0
        ? penaltyItems.map((it) => `${it.label} ${formatMoney(it.amount, currency)}`).join(', ')
        : '';
    const fullReason = itemsSummary
      ? `${cancelReasonInput.trim() || 'ປັບໃໝຍົກເລີກ'} [${itemsSummary}]`
      : cancelReasonInput.trim();
    const confirmedBill = buildPenaltyBillSnapshot(activeBooking, true);
    setBusy(true);
    setModalError(null);
    try {
      await cancelBookingWithPenaltyAndRefund({
        booking: activeBooking,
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
      setActiveRoomId(null);
      setPenaltyBillState(confirmedBill);
    } catch (err) {
      setModalError(formatActionError(err));
      setShowConfirmPenaltyPopup(false);
    } finally {
      setBusy(false);
    }
  }

  const bookingNights = calcNights(checkInDate, checkOutDate);
  const bookingTotal = Math.max(0, bookingNights * nightlyRateInput - discountInput);

  useEffect(() => {
    if (activeRoom && !paidManuallyEdited) {
      setPaidAmountInput(bookingTotal);
    }
  }, [activeRoom, bookingTotal, paidManuallyEdited]);

  useEffect(() => {
    if (initialFloorId) {
      setSelectedFloorId(initialFloorId);
    }
  }, [initialFloorId]);

  useEffect(() => {
    if (!roomJumpTarget || rooms.length === 0) return;
    const target = rooms.find(
      (r) =>
        (roomJumpTarget.roomId && r.id === roomJumpTarget.roomId) ||
        (roomJumpTarget.roomNumber && r.roomNumber === roomJumpTarget.roomNumber)
    );
    if (target) {
      setSelectedFloorId(target.floorId || roomJumpTarget.floorId || 'all');
      openRoomDetail(target);
      onConsumeRoomJumpTarget?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomJumpTarget?.nonce, rooms]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            ຈັດການຊັ້ນ ແລະ ຫ້ອງພັກ ({floors.length} ຊັ້ນ · {rooms.length} ຫ້ອງ)
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ຄລິກທີ່ຫ້ອງເພື່ອ Check-In, ຈອງຫ້ອງ, ເພີ່ມຄ່າບໍລິການ ຫຼື Check-Out · ສາມາດເພີ່ມຊັ້ນໃໝ່ໄດ້ຕະຫຼອດເວລາ
          </p>
        </div>

        <button
          type="button"
          onClick={openAddFloorModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>ເພີ່ມຊັ້ນໃໝ່</span>
        </button>
      </div>

      {pageError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span className="break-words">{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError(null)}
            className="text-rose-700 hover:text-rose-950 font-semibold cursor-pointer shrink-0"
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

      {/* Floor Overview Blocks (Soft Pastel Gradients) */}
      <div className="grid grid-cols-3 xl:grid-cols-6 gap-2.5 sm:gap-3">
        <button
          type="button"
          onClick={() => setSelectedFloorId('all')}
          className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer ${
            selectedFloorId === 'all'
              ? 'bg-gradient-to-br from-teal-100/90 via-emerald-50 to-sky-100 border-teal-500 ring-1 ring-teal-400/50 text-slate-950 shadow-xs'
              : 'bg-gradient-to-br from-teal-50/75 via-emerald-50/45 to-sky-50/65 border-teal-200/80 hover:border-teal-400 text-slate-900'
          }`}
        >
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <span className="text-sm font-semibold">ທຸກຊັ້ນ ({floors.length})</span>
            <span
              className={`text-xs font-mono tabular-nums ${
                selectedFloorId === 'all' ? 'text-teal-900 font-semibold' : 'text-teal-800'
              }`}
            >
              {rooms.length} ຫ້ອງ
            </span>
          </div>
          <div
            className={`text-[11px] leading-relaxed tabular-nums ${
              selectedFloorId === 'all' ? 'text-slate-800' : 'text-slate-600'
            }`}
          >
            <span className="text-emerald-800 font-medium">ວ່າງ ({statusCounts.available})</span>
            {' · '}
            <span className="text-sky-800 font-medium">ມີແຂກ ({statusCounts.occupied})</span>
            {' · '}
            <span className="text-amber-800 font-medium">ຈອງ ({statusCounts.reserved})</span>
            {' · '}
            <span>ອະນາໄມ ({statusCounts.cleaning})</span>
            {' · '}
            <span>ປັບປຸງ ({statusCounts.maintenance})</span>
            {onlineRoomCount > 0 && (
              <>
                {' · '}
                <span className="text-fuchsia-800 font-semibold">ອອນລາຍ ({onlineRoomCount})</span>
              </>
            )}
          </div>
        </button>

        {floorSummaries.map(({ floor, total, counts, onlineCount }, idx) => {
          const isSelected = selectedFloorId === floor.id;
          const floorPastels = [
            {
              idle: 'bg-gradient-to-br from-sky-50/85 via-cyan-50/50 to-teal-50/70 border-sky-200/80 hover:border-sky-400',
              active: 'bg-gradient-to-br from-sky-100/90 via-cyan-50 to-teal-100 border-sky-500 ring-1 ring-sky-400/50 shadow-xs',
              countText: 'text-sky-800',
            },
            {
              idle: 'bg-gradient-to-br from-indigo-50/85 via-violet-50/50 to-sky-50/70 border-indigo-200/80 hover:border-indigo-400',
              active: 'bg-gradient-to-br from-indigo-100/90 via-violet-50 to-sky-100 border-indigo-500 ring-1 ring-indigo-400/50 shadow-xs',
              countText: 'text-indigo-800',
            },
            {
              idle: 'bg-gradient-to-br from-amber-50/85 via-orange-50/45 to-yellow-50/70 border-amber-200/80 hover:border-amber-400',
              active: 'bg-gradient-to-br from-amber-100/90 via-orange-50 to-yellow-100 border-amber-500 ring-1 ring-amber-400/50 shadow-xs',
              countText: 'text-amber-800',
            },
            {
              idle: 'bg-gradient-to-br from-emerald-50/85 via-teal-50/45 to-lime-50/70 border-emerald-200/80 hover:border-emerald-400',
              active: 'bg-gradient-to-br from-emerald-100/90 via-teal-50 to-lime-100 border-emerald-500 ring-1 ring-emerald-400/50 shadow-xs',
              countText: 'text-emerald-800',
            },
            {
              idle: 'bg-gradient-to-br from-rose-50/85 via-pink-50/45 to-amber-50/70 border-rose-200/80 hover:border-rose-400',
              active: 'bg-gradient-to-br from-rose-100/90 via-pink-50 to-amber-100 border-rose-500 ring-1 ring-rose-400/50 shadow-xs',
              countText: 'text-rose-800',
            },
          ];
          const palette = floorPastels[idx % floorPastels.length];
          const floorBuildingName = getBuildingName(floor.buildingId);
          return (
            <button
              key={floor.id}
              type="button"
              onClick={() => setSelectedFloorId(floor.id)}
              className={`text-left rounded-xl border p-3.5 transition-all cursor-pointer text-slate-900 ${
                isSelected ? palette.active : palette.idle
              }`}
            >
              <div className="flex items-center justify-between gap-1.5 mb-1.5">
                <div className="min-w-0 flex flex-wrap items-center gap-1.5">
                  <span className="text-sm font-semibold whitespace-nowrap">ຊັ້ນ {floor.floorNumber}</span>
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-white/85 border border-slate-200/90 text-[10px] font-semibold text-teal-900 max-w-[140px]">
                    <Building2 className="w-2.5 h-2.5 text-teal-700 shrink-0" />
                    <span className="truncate">{floorBuildingName}</span>
                  </span>
                </div>
                <span
                  className={`text-xs font-mono tabular-nums font-semibold shrink-0 ${palette.countText}`}
                >
                  {total} ຫ້ອງ
                </span>
              </div>
              <div
                className={`text-[11px] leading-relaxed tabular-nums ${
                  isSelected ? 'text-slate-800' : 'text-slate-600'
                }`}
              >
                <span className="text-emerald-800 font-medium">
                  ວ່າງ ({counts.available})
                </span>
                {' · '}
                <span className="text-sky-800 font-medium">
                  ມີແຂກ ({counts.occupied})
                </span>
                {' · '}
                <span className="text-amber-800 font-medium">
                  ຈອງ ({counts.reserved})
                </span>
                {' · '}
                <span>ອະນາໄມ ({counts.cleaning})</span>
                {' · '}
                <span>ປັບປຸງ ({counts.maintenance})</span>
                {onlineCount > 0 && (
                  <>
                    {' · '}
                    <span className="text-fuchsia-800 font-semibold">ອອນລາຍ ({onlineCount})</span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>

      {/* Status Filter Bar */}
      <DragScrollContainer className="bg-white border border-slate-200 rounded-xl p-2.5 flex items-center gap-1.5">
        {(
          [
            { key: 'all', label: `ທັງໝົດ (${rooms.length})` },
            { key: 'available', label: `ວ່າງ (${statusCounts.available})` },
            { key: 'occupied', label: `ມີແຂກພັກ (${statusCounts.occupied})` },
            { key: 'reserved', label: `ຈອງແລ້ວ (${statusCounts.reserved})` },
            { key: 'online', label: `ຈອງອອນລາຍ (${onlineRoomCount})` },
            { key: 'cleaning', label: `ກຳລັງອະນາໄມ (${statusCounts.cleaning})` },
            { key: 'maintenance', label: `ປັບປຸງ (${statusCounts.maintenance})` },
          ] as const
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setStatusFilter(item.key)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all whitespace-nowrap shrink-0 cursor-pointer ${
              statusFilter === item.key
                ? item.key === 'online'
                  ? 'bg-gradient-to-r from-fuchsia-100 via-pink-50 to-purple-100 border-fuchsia-400 text-fuchsia-950 font-semibold'
                  : 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-400 text-teal-950 font-semibold'
                : 'border-transparent text-slate-600 hover:bg-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </DragScrollContainer>

      {/* Floors List */}
      {visibleFloors.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
          <Layers className="w-8 h-8 text-slate-400 mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-800">ຍັງບໍ່ມີຊັ້ນໃນໂຮງແຮມ</p>
          <p className="text-xs text-slate-500 mt-1 mb-4">ກົດປຸ່ມດ້ານລຸ່ມເພື່ອເພີ່ມຊັ້ນທຳອິດ</p>
          <button
            type="button"
            onClick={openAddFloorModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800"
          >
            <Plus className="w-4 h-4" />
            <span>ເພີ່ມຊັ້ນໃໝ່</span>
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {visibleFloors.map((floor) => {
            const allFloorRooms = rooms.filter((r) => r.floorId === floor.id);
            const cleaningRoomsOnFloor = allFloorRooms.filter((r) => r.status === 'cleaning');
            const floorRooms = allFloorRooms
              .filter((r) => {
                if (statusFilter === 'all') return true;
                if (statusFilter === 'online') {
                  const b = r.currentBookingId ? bookingsById.get(r.currentBookingId) : undefined;
                  return pendingOnlineByRoomId.has(r.id) || (b?.source === 'online' && r.status === 'reserved');
                }
                return r.status === statusFilter;
              })
              .sort((a, b) => a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true }));
            const totalInFloor = allFloorRooms.length;
            const floorBuildingName = getBuildingName(floor.buildingId);

            return (
              <section key={floor.id} className="bg-gradient-to-br from-white via-slate-50/40 to-white border border-slate-200 rounded-xl p-5">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-slate-100">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-bold shrink-0">
                        <Building2 className="w-3.5 h-3.5 text-teal-700" />
                        <span>{floorBuildingName}</span>
                      </span>
                      <h3 className="text-base font-semibold text-slate-900">{floor.name}</h3>
                      <span className="text-xs text-slate-500 font-mono tabular-nums">
                        · {totalInFloor} ຫ້ອງ
                      </span>
                    </div>
                    {floor.description && (
                      <p className="text-xs text-slate-500 mt-0.5">{floor.description}</p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {cleaningRoomsOnFloor.length > 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setPageError(null);
                          try {
                            await markFloorCleaningAvailable(cleaningRoomsOnFloor);
                          } catch (err) {
                            setPageError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-violet-300 bg-gradient-to-r from-violet-100 via-purple-50 to-emerald-50 text-violet-950 text-xs font-semibold rounded-lg hover:border-violet-400 whitespace-nowrap cursor-pointer disabled:opacity-50"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-violet-700" />
                        <span>ອະນາໄມແລ້ວທັງຊັ້ນ ({cleaningRoomsOnFloor.length} ຫ້ອງ)</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => openBulkAddModal(floor)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-teal-300 bg-teal-50/70 text-teal-900 text-xs font-semibold rounded-lg hover:bg-teal-100 whitespace-nowrap cursor-pointer"
                    >
                      <Layers className="w-3.5 h-3.5" />
                      <span>ເພີ່ມຫຼາຍຫ້ອງ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openAddRoomModal(floor)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>ເພີ່ມ 1 ຫ້ອງ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFloor(floor);
                        setEditFloorName(floor.name);
                        setEditFloorDesc(floor.description);
                      }}
                      className="p-1.5 border border-slate-200 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-50 cursor-pointer"
                      title="ແກ້ໄຂຊື່ຊັ້ນ"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    {isAdmin && (() => {
                      const hasOccupiedOrReserved = allFloorRooms.some(
                        (r) => r.status === 'occupied' || r.status === 'reserved'
                      );
                      if (hasOccupiedOrReserved) {
                        return (
                          <button
                            type="button"
                            disabled
                            className="p-1.5 border border-slate-200 rounded-lg text-slate-300 cursor-not-allowed"
                            title="ບໍ່ສາມາດລຶບຊັ້ນທີ່ຍັງມີແຂກພັກ ຫຼື ຈອງຢູ່"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        );
                      }
                      return confirmDeleteFloorId === floor.id ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setPageError(null);
                              try {
                                await deleteFloorWithRooms(floor.id, allFloorRooms);
                                setConfirmDeleteFloorId(null);
                                if (selectedFloorId === floor.id) setSelectedFloorId('all');
                              } catch (err) {
                                setPageError(formatActionError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-2.5 py-1 bg-rose-600 text-white text-xs font-medium rounded-lg hover:bg-rose-700 cursor-pointer"
                          >
                            {totalInFloor > 0
                              ? `ຢືນຢັນລຶບຊັ້ນ (+${totalInFloor} ຫ້ອງ)`
                              : 'ຢືນຢັນລຶບຊັ້ນ'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFloorId(null)}
                            className="px-2 py-1 border border-slate-300 bg-white text-slate-700 text-xs rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            ຍົກເລີກ
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteFloorId(floor.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-rose-200 bg-rose-50/70 rounded-lg text-rose-700 text-xs font-medium hover:bg-rose-100 cursor-pointer"
                          title={
                            totalInFloor > 0
                              ? `ລຶບຊັ້ນ ${floor.floorNumber} ແລະ ຫ້ອງວ່າງທັງ ${totalInFloor} ຫ້ອງ (ເໝາະສຳລັບໂຮງແຮມ 3-4 ຊັ້ນ)`
                              : 'ລຶບຊັ້ນນີ້'
                          }
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>ລຶບຊັ້ນ</span>
                        </button>
                      );
                    })()}
                  </div>
                </div>

                {floorRooms.length === 0 ? (
                  <div className="py-8 text-center text-xs text-slate-500">
                    ບໍ່ມີຫ້ອງທີ່ກົງກັບເງື່ອນໄຂໃນຊັ້ນນີ້
                  </div>
                ) : (
                  <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3 gap-y-8 pt-7">
                    {floorRooms.map((room) => {
                      const baseStyle = STATUS_STYLE[room.status];
                      const roomBooking = resolveRoomBooking(room) ?? undefined;
                      const pendingOnline = pendingOnlineByRoomId.get(room.id);
                      const isConfirmedOnline =
                        !pendingOnline && roomBooking?.source === 'online' && room.status === 'reserved';
                      const isDueOrOverdueCheckout =
                        room.status === 'occupied' && Boolean(roomBooking && roomBooking.checkOutDate <= today);
                      const isNewCheckIn =
                        room.status === 'occupied' && isBookingNewCheckInToday(roomBooking, today);
                      const isContinuingStay =
                        room.status === 'occupied' && !isDueOrOverdueCheckout && !isNewCheckIn;
                      const checkInHHMM = roomBooking
                        ? formatTimestampHHMM(roomBooking.checkedInAt ?? roomBooking.createdAt)
                        : '';
                      const bookedHHMM = pendingOnline
                        ? formatTimestampHHMM(pendingOnline.createdAt)
                        : roomBooking
                          ? formatTimestampHHMM(roomBooking.bookedAt ?? roomBooking.createdAt)
                          : '';
                      const onlineBookedHHMM = pendingOnline
                        ? bookedHHMM
                        : roomBooking?.source === 'online'
                          ? bookedHHMM
                          : '';

                      const balance = roomBooking
                        ? Math.max(0, roomBooking.totalAmount - roomBooking.paidAmount)
                        : 0;
                      const isDueUnpaid = Boolean(
                        roomBooking &&
                          roomBooking.status !== 'cancelled' &&
                          roomBooking.checkOutDate <= today &&
                          balance > 0
                      );

                      let headerAlertText: string | null = null;
                      let headerAlertSubTime: string | null = null;
                      let headerAlertTone: 'urgent' | 'checkin' | 'waiting' = 'urgent';

                      if (pendingOnline) {
                        headerAlertText = onlineBookedHHMM
                          ? `ຈອງອອນລາຍ ${onlineBookedHHMM}`
                          : 'ຈອງອອນລາຍ';
                      } else if (room.status === 'reserved' && roomBooking) {
                        const bookedPrefix = bookedHHMM ? `ຈອງ ${bookedHHMM}/` : '';
                        if (isDueUnpaid) {
                          headerAlertText = `${bookedPrefix}ຮອດມື້ຊຳລະ`;
                        } else if (roomBooking.checkInDate < today) {
                          headerAlertText = `${bookedPrefix}ກາຍມື້ເຂົ້າ`;
                        } else if (roomBooking.checkInDate === today) {
                          headerAlertText = `${bookedPrefix}ເຂົ້າມື້ນີ້`;
                        } else {
                          headerAlertText = `${bookedPrefix}ເຂົ້າມື້ຖັດໄປ`;
                          headerAlertTone = 'waiting';
                        }
                      } else if (room.status === 'occupied' && roomBooking) {
                        if (roomBooking.checkOutDate < today && balance > 0) {
                          headerAlertText = 'ກາຍອອກ·ຄ້າງຈ່າຍ';
                        } else if (roomBooking.checkOutDate === today && balance > 0) {
                          headerAlertText = 'ອອກມື້ນີ້·ຄ້າງຈ່າຍ';
                        } else if (roomBooking.checkOutDate < today) {
                          headerAlertText = 'ກາຍມື້ອອກ';
                        } else if (roomBooking.checkOutDate === today) {
                          headerAlertText = 'ອອກມື້ນີ້';
                        } else if (isNewCheckIn) {
                          headerAlertText = checkInHHMM ? `ເຂົ້າຫ້ອງ ${checkInHHMM}` : 'ເຂົ້າຫ້ອງມື້ນີ້';
                          headerAlertTone = 'checkin';
                        }
                        if (isDueOrOverdueCheckout && isNewCheckIn && checkInHHMM) {
                          headerAlertSubTime = `ເຂົ້າ ${checkInHHMM}`;
                        }
                      } else if (isDueUnpaid) {
                        headerAlertText = 'ຮອດມື້ຊຳລະ';
                      }

                      const cardBorder = pendingOnline
                        ? 'bg-gradient-to-br from-fuchsia-100 via-pink-50 to-purple-100 border-fuchsia-600 hover:border-fuchsia-800 ring-1 ring-fuchsia-300'
                        : isDueOrOverdueCheckout || isDueUnpaid
                        ? 'bg-gradient-to-br from-rose-100 via-orange-50 to-amber-100 border-rose-500 hover:border-rose-700 ring-1 ring-rose-300/70'
                        : isNewCheckIn
                        ? 'bg-gradient-to-br from-emerald-50 via-teal-50/90 to-cyan-100/80 border-emerald-500 hover:border-emerald-700 ring-1 ring-emerald-300/70'
                        : isContinuingStay
                        ? 'bg-gradient-to-br from-sky-50 via-indigo-50/40 to-sky-100/80 border-sky-400 hover:border-sky-600'
                        : isConfirmedOnline
                        ? 'bg-gradient-to-br from-purple-100 via-fuchsia-50 to-violet-100 border-purple-500 hover:border-purple-700'
                        : baseStyle.border;
                      const cardDivider = pendingOnline
                        ? 'border-fuchsia-200'
                        : isDueOrOverdueCheckout || isDueUnpaid
                        ? 'border-rose-200'
                        : isNewCheckIn
                        ? 'border-emerald-200'
                        : isConfirmedOnline
                        ? 'border-purple-200'
                        : baseStyle.divider;
                      const badgeColor = pendingOnline
                        ? 'text-fuchsia-950'
                        : isDueOrOverdueCheckout || isDueUnpaid
                        ? 'text-rose-950'
                        : isNewCheckIn
                        ? 'text-emerald-950'
                        : isConfirmedOnline
                        ? 'text-purple-950'
                        : baseStyle.badge;
                      const statusLabel = pendingOnline
                        ? 'ຈອງອອນລາຍ (ລໍຖ້າຢືນຢັນ)'
                        : isDueOrOverdueCheckout
                        ? roomBooking && roomBooking.checkOutDate < today
                          ? 'ກາຍກຳນົດອອກ'
                          : 'ຄົບກຳນົດອອກມື້ນີ້'
                        : isDueUnpaid
                        ? 'ຮອດມື້ຊຳລະ'
                        : isNewCheckIn
                        ? 'ກຳລັງເຂົ້າພັກ'
                        : isContinuingStay
                        ? 'ມີແຂກພັກມາແລ້ວ'
                        : isConfirmedOnline
                        ? 'ຈອງອອນລາຍແລ້ວ'
                        : ROOM_STATUS_LABELS[room.status];

                      return (
                        <button
                          key={room.id}
                          type="button"
                          onClick={() => openRoomDetail(room)}
                          className={`relative text-left border-2 rounded-xl p-4 transition-colors cursor-pointer flex flex-col justify-between min-h-[164px] ${cardBorder}`}
                        >
                          {headerAlertText && (
                            <span
                              className={`pointer-events-none absolute right-1.5 z-10 inline-flex items-start gap-1.5 leading-none font-extrabold whitespace-nowrap floating-bell-label ${
                                headerAlertSubTime ? '-top-8' : '-top-7'
                              } ${
                                headerAlertTone === 'checkin'
                                  ? 'text-emerald-700'
                                  : headerAlertTone === 'waiting'
                                    ? 'text-amber-700'
                                    : 'text-rose-600'
                              }`}
                            >
                              <Bell
                                className={`w-5 h-5 animate-bell-ring shrink-0 mt-0.5 ${
                                  headerAlertTone === 'checkin'
                                    ? 'text-emerald-600 fill-emerald-100'
                                    : headerAlertTone === 'waiting'
                                      ? 'text-amber-600 fill-amber-100'
                                      : 'text-rose-600 fill-rose-100'
                                }`}
                              />
                              <span className="flex flex-col items-end leading-tight">
                                <span className="text-xs sm:text-sm">{headerAlertText}</span>
                                {headerAlertSubTime && (
                                  <span
                                    className={`text-[10px] font-mono font-bold tabular-nums mt-0.5 ${
                                      headerAlertTone === 'checkin'
                                        ? 'text-emerald-800'
                                        : 'text-fuchsia-700'
                                    }`}
                                  >
                                    {headerAlertSubTime}
                                  </span>
                                )}
                              </span>
                            </span>
                          )}

                          <div>

                            {/* Row 1: Room Number | Centered Prominent Status | Capacity */}
                            <div className="flex items-center justify-between gap-2 mb-2">
                              <span className="text-lg font-bold font-mono text-slate-950 tabular-nums shrink-0">
                                {room.roomNumber}
                              </span>

                              <div
                                className={`flex items-center justify-center gap-1 text-xs sm:text-sm font-bold text-center ${badgeColor}`}
                              >
                                {pendingOnline || isConfirmedOnline ? (
                                  <Globe className="w-4 h-4 text-fuchsia-700 shrink-0" />
                                ) : isNewCheckIn ? (
                                  <UserCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                                ) : (
                                  <StatusIcon status={room.status} />
                                )}
                                <span className="whitespace-nowrap">{statusLabel}</span>
                              </div>

                              <span className="text-xs font-medium text-slate-700 whitespace-nowrap shrink-0">
                                {room.capacity} ຄົນ
                              </span>
                            </div>

                            {/* Row 2: Room Type & Nightly Price */}
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="text-slate-700 font-medium truncate">
                                {getRoomTypeLabel(room.roomType, roomTypes)}
                              </span>
                              <span className="font-mono font-semibold text-slate-900 tabular-nums whitespace-nowrap shrink-0">
                                {formatMoney(room.nightlyRate, currency)} / ຄືນ
                              </span>
                            </div>
                          </div>

                          {/* Row 3+: Pending Online Request OR Active Guest Booking */}
                          <div className={`pt-2.5 mt-2.5 border-t ${cardDivider} space-y-1 text-xs`}>
                            {pendingOnline ? (
                              <>
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="font-semibold text-fuchsia-950 truncate">
                                    ແຂກອອນລາຍ: {pendingOnline.guestName}
                                  </span>
                                  {pendingOnline.guestPhone && (
                                    <span className="font-mono text-[11px] text-fuchsia-900 shrink-0 tabular-nums">
                                      {pendingOnline.guestPhone}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] font-mono text-slate-800 tabular-nums">
                                  {pendingOnline.checkInDate} → {pendingOnline.checkOutDate} ({pendingOnline.nights} ຄືນ)
                                </div>
                                {onlineBookedHHMM && (
                                  <div className="text-[10px] font-mono text-fuchsia-900/90 tabular-nums">
                                    ເວລາຈອງ: {formatTimestampShortDateTime(pendingOnline.createdAt)} · ລໍຖ້າອະນຸມັດ
                                  </div>
                                )}
                                <div className="text-[11px] font-mono font-semibold text-fuchsia-950 tabular-nums flex items-center justify-between gap-2 pt-0.5">
                                  <span>ລວມ: {formatMoney(pendingOnline.totalAmount, currency)}</span>
                                  <span className="font-sans text-[11px] underline">ກົດເພື່ອຢືນຢັນ</span>
                                </div>
                              </>
                            ) : roomBooking ? (
                              <>
                                <div className="flex items-baseline justify-between gap-2">
                                  <span className="font-semibold text-slate-950 truncate">
                                    ແຂກ: {roomBooking.guestName}
                                  </span>
                                  {roomBooking.guestPhone && (
                                    <span className="font-mono text-[11px] text-slate-700 shrink-0 tabular-nums">
                                      {roomBooking.guestPhone}
                                    </span>
                                  )}
                                </div>

                                <div className="text-[11px] font-mono text-slate-800 tabular-nums">
                                  {roomBooking.checkInDate} → {roomBooking.checkOutDate} ({roomBooking.nights} ຄືນ)
                                </div>

                                <div className="text-[11px] font-mono tabular-nums flex flex-wrap items-center gap-x-2 gap-y-0.5 pt-0.5">
                                  <span className="font-semibold text-slate-900">
                                    ລວມ: {formatMoney(roomBooking.totalAmount, currency)}
                                  </span>
                                  <span className="text-emerald-800 font-medium">
                                    ຈ່າຍ: {formatMoney(roomBooking.paidAmount, currency)}
                                  </span>
                                  <span
                                    className={
                                      balance > 0 ? 'text-rose-700 font-semibold' : 'text-slate-600'
                                    }
                                  >
                                    ຄ້າງ: {formatMoney(balance, currency)}
                                  </span>
                                </div>

                                {roomBooking.extraCharges > 0 && (
                                  <div className="text-[11px] font-mono font-semibold text-amber-900 tabular-nums pt-0.5">
                                    ບໍລິການເພີ່ມ: +{formatMoney(roomBooking.extraCharges, currency)}
                                  </div>
                                )}

                                {(roomBooking.includeBreakfast ||
                                  roomBooking.includeLunch ||
                                  roomBooking.includeDinner ||
                                  roomBooking.hotelDining) && (
                                  <div className="flex flex-wrap items-center gap-1 pt-1">
                                    {roomBooking.includeBreakfast && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-semibold">
                                        <Coffee className="w-2.5 h-2.5" />
                                        <span>ເຊົ້າ{roomBooking.freeBreakfast ? ' (ຟຣີ)' : ''}</span>
                                      </span>
                                    )}
                                    {(roomBooking.includeLunch || roomBooking.hotelDining) && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-300 text-teal-900 text-[10px] font-semibold">
                                        <UtensilsCrossed className="w-2.5 h-2.5" />
                                        <span>ສວຍ{roomBooking.freeLunch ? ' (ຟຣີ)' : ''}</span>
                                      </span>
                                    )}
                                    {roomBooking.includeDinner && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-300 text-indigo-900 text-[10px] font-semibold">
                                        <UtensilsCrossed className="w-2.5 h-2.5" />
                                        <span>ແລງ{roomBooking.freeDinner ? ' (ຟຣີ)' : ''}</span>
                                      </span>
                                    )}
                                  </div>
                                )}

                                <BookingTimelineBadges booking={roomBooking} variant="compact" />
                              </>
                            ) : room.currentGuestName ? (
                              <div className="font-medium text-slate-900 truncate">
                                ແຂກ: {room.currentGuestName}
                              </div>
                            ) : (
                              <div className="text-[11px] text-slate-500">
                                {room.status === 'available'
                                  ? 'ພ້ອມຮັບແຂກເຂົ້າພັກ'
                                  : room.status === 'cleaning'
                                  ? 'ລໍຖ້າຢືນຢັນອະນາໄມແລ້ວ'
                                  : room.notes || 'ຢູ່ລະຫວ່າງການປັບປຸງ'}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Modal: Add Floor (+ Optional Auto Rooms) */}
      <DraggableModal
        open={showAddFloor}
        onClose={() => setShowAddFloor(false)}
        title="ເພີ່ມຊັ້ນໃໝ່ໃນໂຮງແຮມ"
        icon={<Layers className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-lg"
      >
        <div className="p-6">
            <form onSubmit={(e) => void handleCreateFloor(e)} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກຊັ້ນ</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    required
                    value={floorNumberInput}
                    onChange={(e) => setFloorNumberInput(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ຊັ້ນ</label>
                  <input
                    type="text"
                    required
                    maxLength={100}
                    value={floorNameInput}
                    onChange={(e) => setFloorNameInput(e.target.value)}
                    placeholder="ເຊັ່ນ: ຊັ້ນ 6 — Sky Lounge & Suites"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ລາຍລະອຽດຊັ້ນ</label>
                <input
                  type="text"
                  maxLength={300}
                  value={floorDescInput}
                  onChange={(e) => setFloorDescInput(e.target.value)}
                  placeholder="ຂໍ້ມູນເພີ່ມເຕີມຂອງຊັ້ນ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="pt-3 border-t border-slate-200">
                <h4 className="text-xs font-semibold text-slate-800 mb-3">
                  ສ້າງຫ້ອງອັດຕະໂນມັດພ້ອມຊັ້ນ (ທາງເລືອກ)
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຫ້ອງ (0–30)</label>
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={autoRoomsCount}
                      onChange={(e) => setAutoRoomsCount(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ປະເພດຫ້ອງເລີ່ມຕົ້ນ</label>
                    <select
                      value={autoRoomType}
                      onChange={(e) => {
                        const t = e.target.value as RoomType;
                        setAutoRoomType(t);
                        const defs = getRoomTypeDefaults(t, roomTypes);
                        setAutoRoomRate(defs.rate);
                        setAutoRoomCap(defs.cap);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {roomTypeOptions.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ລາຄາຕໍ່ຄືນ</label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={autoRoomRate}
                      onChange={setAutoRoomRate}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຜູ້ເຂົ້າພັກ</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={autoRoomCap}
                      onChange={(e) => setAutoRoomCap(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddFloor(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຊັ້ນໃໝ່'}
                </button>
              </div>
            </form>
        </div>
      </DraggableModal>

      {/* Modal: Edit Floor */}
      <DraggableModal
        open={Boolean(editingFloor)}
        onClose={() => setEditingFloor(null)}
        title={editingFloor ? `ແກ້ໄຂຂໍ້ມູນຊັ້ນ ${editingFloor.floorNumber}` : ''}
        icon={<Edit3 className="w-4 h-4 text-teal-700" />}
        maxWidthClass="max-w-md"
      >
        {editingFloor && (
          <div className="p-6">
            {modalError && (
              <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {modalError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setModalError(null);
                try {
                  await updateFloor(editingFloor.id, {
                    name: editFloorName,
                    description: editFloorDesc,
                  });
                  setEditingFloor(null);
                } catch (err) {
                  setModalError(formatActionError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ຊັ້ນ</label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={editFloorName}
                  onChange={(e) => setEditFloorName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ລາຍລະອຽດ</label>
                <input
                  type="text"
                  maxLength={300}
                  value={editFloorDesc}
                  onChange={(e) => setEditFloorDesc(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingFloor(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                >
                  ບັນທຶກ
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Add Room */}
      <DraggableModal
        open={Boolean(addRoomFloor)}
        onClose={() => setAddRoomFloor(null)}
        title={addRoomFloor ? `ເພີ່ມຫ້ອງໃໝ່ໃນ ${addRoomFloor.name}` : ''}
        icon={<BedDouble className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
      >
        {addRoomFloor && (
          <div className="p-6">
            <form onSubmit={(e) => void handleCreateRoom(e)} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກຫ້ອງ</label>
                  <input
                    type="text"
                    required
                    maxLength={20}
                    value={newRoomNum}
                    onChange={(e) => setNewRoomNum(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ປະເພດຫ້ອງ</label>
                  <select
                    value={newRoomType}
                    onChange={(e) => {
                      const t = e.target.value as RoomType;
                      setNewRoomType(t);
                      const defs = getRoomTypeDefaults(t, roomTypes);
                      setNewRoomRate(defs.rate);
                      setNewRoomCap(defs.cap);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {roomTypeOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ລາຄາຕໍ່ຄືນ</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    allowDecimal={currency === 'USD'}
                    value={newRoomRate}
                    onChange={setNewRoomRate}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຮອງຮັບ (ຄົນ)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={newRoomCap}
                    onChange={(e) => setNewRoomCap(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດ</label>
                <input
                  type="text"
                  maxLength={500}
                  value={newRoomNotes}
                  onChange={(e) => setNewRoomNotes(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddRoomFloor(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800"
                >
                  {busy ? 'ກຳລັງສ້າງ...' : 'ບັນທຶກຫ້ອງ'}
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Bulk Add Rooms on Floor */}
      <DraggableModal
        open={Boolean(bulkFloor)}
        onClose={() => setBulkFloor(null)}
        title={bulkFloor ? `ເພີ່ມຫຼາຍຫ້ອງພ້ອມກັນ — ${bulkFloor.name}` : ''}
        subtitle="ເຊັ່ນ: ເພີ່ມຫ້ອງຕຽງດຽວ 8 ຫ້ອງ, ສອງຕຽງ 5 ຫ້ອງ ຫຼື VIP 3 ຫ້ອງ (ເລກຫ້ອງຕໍ່ເນື່ອງອັດຕະໂນມັດ)"
        icon={<Layers className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-lg"
      >
        {bulkFloor && (
          <div className="p-6">
            <form onSubmit={(e) => void handleCreateBulkRooms(e)} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ປະເພດຫ້ອງ / ຕຽງ *</label>
                  <select
                    value={bulkRoomType}
                    onChange={(e) => {
                      const t = e.target.value as RoomType;
                      setBulkRoomType(t);
                      const defs = getRoomTypeDefaults(t, roomTypes);
                      setBulkRate(defs.rate);
                      setBulkCap(defs.cap);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {roomTypeOptions.map((opt) => (
                      <option key={opt.code} value={opt.code}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຫ້ອງທີ່ຕ້ອງການເພີ່ມ (1–30)</label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    required
                    value={bulkCount}
                    onChange={(e) => setBulkCount(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ເລກຫ້ອງເລີ່ມຕົ້ນ</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={bulkStartNum}
                    onChange={(e) => setBulkStartNum(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ລາຄາຕໍ່ຄືນ</label>
                  <FormattedNumberInput
                    min={0}
                    required
                    allowDecimal={currency === 'USD'}
                    value={bulkRate}
                    onChange={setBulkRate}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ຮອງຮັບ (ຄົນ/ຫ້ອງ)</label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    required
                    value={bulkCap}
                    onChange={(e) => setBulkCap(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດ (ທາງເລືອກ)</label>
                <input
                  type="text"
                  maxLength={500}
                  value={bulkNotes}
                  onChange={(e) => setBulkNotes(e.target.value)}
                  placeholder="ເຊັ່ນ: ຫ້ອງເພີ່ມໃໝ່ຮອງຮັບກຸ່ມທົວ..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div className="rounded-lg bg-teal-50/70 border border-teal-200 p-3 text-xs text-teal-950">
                ລະບົບຈະສ້າງຫ້ອງໃໝ່ <strong>{Math.max(1, Math.min(30, bulkCount || 1))} ຫ້ອງ</strong> ({getRoomTypeLabel(bulkRoomType, roomTypes)}) ແບບບໍ່ຊ້ຳເລກຫ້ອງເດີມ ແລະ ເປີດໃຫ້ຈອງທັງໜ້າພະນັກງານ ແລະ ໜ້າອອນລາຍທັນທີ.
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setBulkFloor(null)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60"
                >
                  {busy ? 'ກຳລັງສ້າງ...' : `ສ້າງ ${Math.max(1, Math.min(30, bulkCount || 1))} ຫ້ອງທັນທີ`}
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Room Operations & Details */}
      <DraggableModal
        open={Boolean(activeRoom)}
        onClose={() => setActiveRoomId(null)}
        title={
          activeRoom ? (
            <span className="font-mono">
              ຫ້ອງ {activeRoom.roomNumber}{' '}
              <span className="font-sans text-xs font-normal text-slate-500">
                · ຊັ້ນ {activeRoom.floorNumber} · {getBuildingName(activeRoom.buildingId ?? floorByIdMap.get(activeRoom.floorId)?.buildingId)} · {getRoomTypeLabel(activeRoom.roomType, roomTypes)}
              </span>
            </span>
          ) : (
            ''
          )
        }
        subtitle={
          activeRoom
            ? `ສະຖານະ: ${ROOM_STATUS_LABELS[activeRoom.status]} · ${formatMoney(activeRoom.nightlyRate, currency)} / ຄືນ`
            : undefined
        }
        icon={<BedDouble className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-xl"
      >
        {activeRoom && (
          <div className="p-6">

            {modalError && (
              <div className="mb-4 rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 break-words">
                {modalError}
              </div>
            )}

            {roomModalMode === 'overview' && (
              <div className="space-y-4">
                {activePendingOnline && (
                  <div className="rounded-xl border-2 border-fuchsia-400 bg-gradient-to-br from-fuchsia-50 via-pink-50 to-purple-50 p-4 space-y-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-semibold text-fuchsia-950">
                        <Globe className="w-4 h-4 text-fuchsia-700" />
                        <span>ຄຳຂໍຈອງຫ້ອງອອນລາຍລໍຖ້າຢືນຢັນ</span>
                      </div>
                      <span className="font-mono text-fuchsia-800">[{activePendingOnline.requestCode}]</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-slate-800">
                      <div>
                        <span className="text-slate-500">ຊື່ແຂກ: </span>
                        <span className="font-semibold">{activePendingOnline.guestName}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">ເບີໂທ: </span>
                        <span className="font-mono">{activePendingOnline.guestPhone || '-'}</span>
                      </div>
                      <div>
                        <span className="text-slate-500">ໄລຍະພັກ: </span>
                        <span className="font-mono tabular-nums">
                          {activePendingOnline.checkInDate} → {activePendingOnline.checkOutDate} ({activePendingOnline.nights} ຄືນ)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">ລວມ: </span>
                        <span className="font-mono font-bold text-slate-950">
                          {formatMoney(activePendingOnline.totalAmount, currency)}
                        </span>
                      </div>
                      {activePendingOnline.createdAt && (
                        <div className="col-span-2">
                          <span className="text-slate-500">ເວລາສົ່ງຄຳຂໍຈອງ: </span>
                          <span className="font-mono font-semibold text-fuchsia-900 tabular-nums">
                            {formatTimestampShortDateTime(activePendingOnline.createdAt)}
                          </span>
                        </div>
                      )}
                    </div>
                    {activePendingOnline.notes && (
                      <div className="text-slate-700 bg-white/80 rounded-lg px-3 py-2 border border-fuchsia-200">
                        ໝາຍເຫດ: {activePendingOnline.notes}
                      </div>
                    )}
                    <div>
                      <label className="block text-xs font-medium text-fuchsia-950 mb-1">
                        ຂໍ້ຄວາມຕອບກັບແຂກເມື່ອກົດຢືນຢັນ:
                      </label>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={onlineReplyText}
                        onChange={(e) => setOnlineReplyText(e.target.value)}
                        className="w-full px-3 py-2 text-xs border border-fuchsia-300 rounded-lg bg-white"
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setModalError(null);
                          try {
                            await confirmOnlineBooking({
                              onlineBooking: activePendingOnline,
                              room: activeRoom,
                              replyMessage: onlineReplyText,
                              uid,
                              staffUids,
                            });
                            setLastConfirmedWa({
                              guestName: activePendingOnline.guestName,
                              guestPhone: activePendingOnline.guestPhone,
                              roomNumber: activeRoom.roomNumber,
                              message: onlineReplyText,
                            });
                            setActiveRoomId(null);
                          } catch (err) {
                            setModalError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white text-xs font-semibold rounded-lg hover:from-fuchsia-800 hover:to-purple-800 cursor-pointer"
                      >
                        <Send className="w-4 h-4" />
                        <span>{busy ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນການຈອງ & ສົ່ງຂໍ້ຄວາມຕອບກັບ'}</span>
                      </button>
                      {(() => {
                        const waHref = buildWhatsAppUrl(activePendingOnline.guestPhone, onlineReplyText);
                        return waHref ? (
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-lg hover:bg-emerald-700"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>ສົ່ງ WhatsApp ຫາແຂກ</span>
                          </a>
                        ) : null;
                      })()}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setModalError(null);
                          try {
                            await rejectOnlineBooking({
                              onlineBooking: activePendingOnline,
                              replyMessage: `ຂໍອະໄພ: ຫ້ອງ ${activeRoom.roomNumber} ບໍ່ວ່າງໃນຊ່ວງເວລາດັ່ງກ່າວ.`,
                              staffUids,
                            });
                            setActiveRoomId(null);
                          } catch (err) {
                            setModalError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-2 border border-rose-300 bg-white text-rose-700 text-xs font-medium rounded-lg hover:bg-rose-50 cursor-pointer"
                      >
                        ປະຕິເສດຄຳຂໍ
                      </button>
                    </div>
                  </div>
                )}

                {activeBooking ? (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">ລະຫັດການຈອງ:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {activeBooking.bookingCode}
                        {activeBooking.groupCode ? ` · ທົວ ${activeBooking.groupCode}` : ''}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">ຊື່ແຂກ:</span>
                      <span className="font-medium text-slate-900">{activeBooking.guestName}</span>
                    </div>
                    {activeBooking.guestPhone && (() => {
                      const waHref = buildWhatsAppUrl(
                        activeBooking.guestPhone,
                        `ສະບາຍດີທ່ານ ${activeBooking.guestName}, ຂໍ້ມູນການຈອງຫ້ອງ ${activeBooking.roomNumber} (${activeBooking.checkInDate} → ${activeBooking.checkOutDate}) ລະຫັດ ${activeBooking.bookingCode} ທີ່ໂຮງແຮມ ຖາວອນ ແກລນ`
                      );
                      return (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-slate-500">ເບີໂທ:</span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-slate-800">{activeBooking.guestPhone}</span>
                            {waHref && (
                              <a
                                href={waHref}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-600 text-white rounded text-[11px] font-semibold hover:bg-emerald-700"
                              >
                                <MessageCircle className="w-3 h-3" />
                                <span>ສົ່ງ WhatsApp</span>
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                    <div className="flex justify-between">
                      <span className="text-slate-500">ໄລຍະພັກ:</span>
                      <span className="font-mono tabular-nums text-slate-800">
                        {activeBooking.checkInDate} → {activeBooking.checkOutDate} ({activeBooking.nights} ຄືນ)
                      </span>
                    </div>
                    <BookingTimelineBadges booking={activeBooking} variant="detail" />
                    <div className="flex justify-between pt-2 border-t border-slate-200">
                      <span className="text-slate-600">ຄ່າຫ້ອງ ({activeBooking.nights} ຄືນ):</span>
                      <span className="font-mono text-slate-800 tabular-nums">
                        {formatMoney(activeBooking.nights * activeBooking.nightlyRate, currency)}
                      </span>
                    </div>
                    {(activeBooking.discountAmount ?? 0) > 0 && (
                      <div className="flex justify-between">
                        <span className="text-teal-800 font-medium">ສ່ວນຫຼຸດ:</span>
                        <span className="font-mono font-semibold text-teal-800 tabular-nums">
                          -{formatMoney(activeBooking.discountAmount ?? 0, currency)}
                        </span>
                      </div>
                    )}
                    {activeBooking.extraCharges > 0 && (
                      <div className="flex justify-between">
                        <span className="text-amber-800 font-medium">ຄ່າບໍລິການເພີ່ມ:</span>
                        <span className="font-mono font-semibold text-amber-800 tabular-nums">
                          +{formatMoney(activeBooking.extraCharges, currency)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between pt-1 border-t border-slate-200">
                      <span className="text-slate-700 font-semibold">ຍອດລວມທັງໝົດ:</span>
                      <span className="font-mono font-semibold text-slate-900 tabular-nums">
                        {formatMoney(activeBooking.totalAmount, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ຊຳລະແລ້ວ:</span>
                      <span className="font-mono font-medium text-emerald-700 tabular-nums">
                        {formatMoney(activeBooking.paidAmount, currency)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600 font-medium">ຍອດຄ້າງຊຳລະ:</span>
                      <span className="font-mono font-semibold text-rose-700 tabular-nums">
                        {formatMoney(
                          Math.max(0, activeBooking.totalAmount - activeBooking.paidAmount),
                          currency
                        )}
                      </span>
                    </div>
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1">
                        <div className="text-[11px] font-semibold text-slate-700">
                          ບໍລິການອາຫານຂອງຫ້ອງນີ້ (ສາມາດຕິກ &quot;ຟຣີ&quot; ໃນກໍລະນີພິເສດ):
                        </div>
                        <span className="text-[10px] text-amber-800">
                          ສວຍ/ແລງ ເສີບໄດ້ຕັ້ງແຕ່ມື້ເຂົ້າ · ເຊົ້າເສີບມື້ຖັດໄປຈົນຮອດມື້ອອກ
                        </span>
                      </div>
                      {activeBookingMealCounts.total > 0 && (
                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/80 px-2.5 py-1.5 text-[11px] text-emerald-900">
                          <span className="font-semibold">ກິນແລ້ວ:</span>
                          <span>ເຂົ້າເຊົ້າ {activeBookingMealCounts.breakfast} ຄັ້ງ</span>
                          <span>·</span>
                          <span>ເຂົ້າທ່ຽງ {activeBookingMealCounts.lunch} ຄັ້ງ</span>
                          <span>·</span>
                          <span>ເຂົ້າແລງ {activeBookingMealCounts.dinner} ຄັ້ງ</span>
                        </div>
                      )}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-2 space-y-1">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={Boolean(activeBooking.includeBreakfast)}
                              onChange={(e) => {
                                setModalError(null);
                                void updateBookingMeals(activeBooking.id, {
                                  includeBreakfast: e.target.checked,
                                  freeBreakfast: e.target.checked ? Boolean(activeBooking.freeBreakfast) : false,
                                }).catch((err) => setModalError(formatActionError(err)));
                              }}
                            />
                            <Coffee className="w-3.5 h-3.5 text-amber-700" />
                            <span>ອາຫານເຊົ້າ</span>
                          </label>
                          {activeBooking.includeBreakfast && (
                            <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={Boolean(activeBooking.freeBreakfast)}
                                onChange={(e) => {
                                  setModalError(null);
                                  void updateBookingMeals(activeBooking.id, {
                                    includeBreakfast: true,
                                    freeBreakfast: e.target.checked,
                                  }).catch((err) => setModalError(formatActionError(err)));
                                }}
                              />
                              <span>ຟຣີອາຫານເຊົ້າ</span>
                            </label>
                          )}
                        </div>

                        <div className="rounded-lg border border-teal-200 bg-teal-50/70 px-2.5 py-2 space-y-1">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-950 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={Boolean(activeBooking.includeLunch || activeBooking.hotelDining)}
                              onChange={(e) => {
                                setModalError(null);
                                void updateBookingMeals(activeBooking.id, {
                                  includeLunch: e.target.checked,
                                  hotelDining: e.target.checked,
                                  freeLunch: e.target.checked ? Boolean(activeBooking.freeLunch) : false,
                                }).catch((err) => setModalError(formatActionError(err)));
                              }}
                            />
                            <UtensilsCrossed className="w-3.5 h-3.5 text-teal-700" />
                            <span>ອາຫານທ່ຽງ (ສວຍ)</span>
                          </label>
                          {(activeBooking.includeLunch || activeBooking.hotelDining) && (
                            <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={Boolean(activeBooking.freeLunch)}
                                onChange={(e) => {
                                  setModalError(null);
                                  void updateBookingMeals(activeBooking.id, {
                                    includeLunch: true,
                                    hotelDining: true,
                                    freeLunch: e.target.checked,
                                  }).catch((err) => setModalError(formatActionError(err)));
                                }}
                              />
                              <span>ຟຣີອາຫານທ່ຽງ</span>
                            </label>
                          )}
                        </div>

                        <div className="rounded-lg border border-indigo-200 bg-indigo-50/70 px-2.5 py-2 space-y-1">
                          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-950 cursor-pointer">
                            <input
                              type="checkbox"
                              disabled={busy}
                              checked={Boolean(activeBooking.includeDinner)}
                              onChange={(e) => {
                                setModalError(null);
                                void updateBookingMeals(activeBooking.id, {
                                  includeDinner: e.target.checked,
                                  freeDinner: e.target.checked ? Boolean(activeBooking.freeDinner) : false,
                                }).catch((err) => setModalError(formatActionError(err)));
                              }}
                            />
                            <UtensilsCrossed className="w-3.5 h-3.5 text-indigo-700" />
                            <span>ອາຫານແລງ</span>
                          </label>
                          {activeBooking.includeDinner && (
                            <label className="flex items-center gap-1.5 pl-5 text-[11px] font-medium text-emerald-800 cursor-pointer">
                              <input
                                type="checkbox"
                                disabled={busy}
                                checked={Boolean(activeBooking.freeDinner)}
                                onChange={(e) => {
                                  setModalError(null);
                                  void updateBookingMeals(activeBooking.id, {
                                    includeDinner: true,
                                    freeDinner: e.target.checked,
                                  }).catch((err) => setModalError(formatActionError(err)));
                                }}
                              />
                              <span>ຟຣີອາຫານແລງ</span>
                            </label>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  !activePendingOnline && (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs text-slate-600">
                      {activeRoom.notes || 'ຫ້ອງນີ້ບໍ່ມີຂໍ້ມູນແຂກພັກໃນຂະນະນີ້.'}
                    </div>
                  )
                )}

                {confirmEarlyCheckIn && activeBooking && (
                  <div className="rounded-xl border-2 border-amber-400 bg-gradient-to-br from-amber-50 via-orange-50 to-yellow-50 p-4 space-y-3 text-xs">
                    <div className="flex items-start gap-2 font-semibold text-amber-950">
                      <Bell className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <div>ວັນທີເຂົ້າພັກບໍ່ກົງກັບວັນທີຈອງ!</div>
                        <div className="font-normal text-amber-900 mt-1">
                          ລາຍການນີ້ຈອງໄວ້ວັນທີ <span className="font-mono font-semibold">{activeBooking.checkInDate}</span> →{' '}
                          <span className="font-mono font-semibold">{activeBooking.checkOutDate}</span> ແຕ່ມື້ນີ້ແມ່ນ{' '}
                          <span className="font-mono font-semibold">{today}</span>. ທ່ານສາມາດເລືອກ Check-In ນຳຫຼັງຕາມວັນທີເດີມ (ກໍລະນີລືມກົດໃນມື້ເຂົ້າພັກ) ຫຼື ປັບວັນທີເປັນມື້ນີ້ໄດ້:
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setModalError(null);
                          try {
                            await checkInBooking(activeBooking);
                            setActiveRoomId(null);
                          } catch (err) {
                            setModalError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 bg-sky-700 text-white font-semibold rounded-lg hover:bg-sky-800 cursor-pointer"
                      >
                        Check-In ນຳຫຼັງ / ເຂົ້າພັກຕາມວັນຈອງເດີມ ({activeBooking.checkInDate})
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setModalError(null);
                          try {
                            await checkInBooking(activeBooking, { adjustCheckInToToday: true });
                            setActiveRoomId(null);
                          } catch (err) {
                            setModalError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3.5 py-2 bg-teal-700 text-white font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
                      >
                        ປັບວັນທີ Check-In ເປັນ {today} &amp; ຄິດໄລ່ຄືນໃໝ່
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEarlyCheckIn(false)}
                        className="px-3 py-2 border border-slate-300 bg-white text-slate-700 rounded-lg cursor-pointer"
                      >
                        ຍົກເລີກ
                      </button>
                    </div>
                  </div>
                )}

                {(() => {
                  const hasLiveBooking = Boolean(
                    activeBooking &&
                      activeBooking.status !== 'checked_out' &&
                      activeBooking.status !== 'cancelled'
                  );
                  const canCheckIn =
                    Boolean(activeBooking && activeBooking.status !== 'checked_in') &&
                    !confirmEarlyCheckIn;
                  const canCheckOut = Boolean(
                    activeBooking &&
                      (activeBooking.status === 'checked_in' ||
                        activeBooking.status === 'confirmed' ||
                        activeBooking.status === 'cancelled' ||
                        (activeBooking.status === 'checked_out' &&
                          activeBooking.totalAmount > activeBooking.paidAmount))
                  );
                  const canManageCharge = Boolean(
                    activeBooking &&
                      (activeBooking.status === 'checked_in' || activeBooking.status === 'confirmed')
                  );
                  const canShowBill = Boolean(
                    activeBooking &&
                      (activeBooking.status === 'checked_in' ||
                        activeBooking.status === 'confirmed' ||
                        activeBooking.status === 'checked_out')
                  );
                  const canCancelBooking = Boolean(
                    activeBooking &&
                      (activeBooking.status !== 'cancelled' || activeBooking.paidAmount > 0)
                  );
                  const isStuckRoomState =
                    (activeRoom.status === 'occupied' || activeRoom.status === 'reserved') &&
                    !hasLiveBooking &&
                    !activePendingOnline;

                  return (
                    <>
                      {isStuckRoomState && (
                        <div className="rounded-xl border-2 border-amber-400 bg-amber-50/90 p-3.5 text-xs space-y-2.5">
                          <div className="font-semibold text-amber-950">
                            {activeBooking?.status === 'checked_out'
                              ? `ຫ້ອງ ${activeRoom.roomNumber} ມີບິນ ${activeBooking.bookingCode} ທີ່ Check-Out ແລ້ວ ແຕ່ສະຖານະຫ້ອງຍັງຄ້າງຢູ່ "${ROOM_STATUS_LABELS[activeRoom.status]}"`
                              : activeBooking?.status === 'cancelled'
                                ? `ຫ້ອງ ${activeRoom.roomNumber} ມີລາຍການທີ່ຍົກເລີກແລ້ວ ແຕ່ສະຖານະຫ້ອງຍັງຄ້າງຢູ່ "${ROOM_STATUS_LABELS[activeRoom.status]}"`
                                : `ຫ້ອງ ${activeRoom.roomNumber} ສະຖານະຄ້າງຢູ່ "${ROOM_STATUS_LABELS[activeRoom.status]}" ໂດຍບໍ່ມີການຈອງທີ່ກຳລັງພັກ`}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                setModalError(null);
                                try {
                                  await updateRoomStatus(activeRoom.id, 'cleaning');
                                  setActiveRoomId(null);
                                } catch (err) {
                                  setModalError(formatActionError(err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3.5 py-2 bg-violet-700 text-white text-xs font-semibold rounded-lg hover:bg-violet-800 cursor-pointer disabled:opacity-50"
                            >
                              ປິດສະຖານະຄ້າງ → ກຳລັງອະນາໄມ
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={async () => {
                                setBusy(true);
                                setModalError(null);
                                try {
                                  await updateRoomStatus(activeRoom.id, 'available');
                                  setActiveRoomId(null);
                                } catch (err) {
                                  setModalError(formatActionError(err));
                                } finally {
                                  setBusy(false);
                                }
                              }}
                              className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                            >
                              ປິດສະຖານະຄ້າງ → ຫ້ອງວ່າງ
                            </button>
                          </div>
                        </div>
                      )}

                      {hasLiveBooking && activeBooking && activeBooking.checkOutDate < today && (
                        <div className="rounded-xl border-2 border-amber-400 bg-amber-50/90 p-3.5 text-xs space-y-2.5">
                          <div className="font-semibold text-amber-950">
                            ແຈ້ງເຕືອນ: ລາຍການ {activeBooking.bookingCode} ({activeBooking.guestName}) ກາຍມື້ Check-Out ({activeBooking.checkOutDate}) ແລ້ວ
                            {activeBooking.status === 'confirmed'
                              ? ' ແລະ ຍັງບໍ່ທັນກົດ Check-In — ກົດຍົກເລີກເພື່ອປົດລ໋ອກຫ້ອງໄດ້ທັນທີ'
                              : ' — ກົດ Check-Out ເພື່ອປິດຍອດ ແລະ ເປີດຫ້ອງວ່າງ (ຫຼື ກົດຍົກເລີກຖ້າແຂກບໍ່ໄດ້ພັກ)'}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {activeBooking.status === 'checked_in' && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => initCheckoutModal(activeBooking)}
                                className="px-3.5 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer disabled:opacity-50"
                              >
                                Check-Out &amp; ປິດຫ້ອງວ່າງ
                              </button>
                            )}
                            {activeBooking.status === 'confirmed' && activeBooking.paidAmount === 0 && (
                              confirmQuickCancel ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setModalError(null);
                                    try {
                                      await cancelBooking(activeBooking);
                                      setConfirmQuickCancel(false);
                                      setActiveRoomId(null);
                                    } catch (err) {
                                      setModalError(formatActionError(err));
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  className="px-3.5 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                >
                                  {busy ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ & ເປີດຫ້ອງວ່າງ'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmQuickCancel(true)}
                                  className="px-3.5 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                >
                                  ຍົກເລີກດ່ວນ &amp; ເປີດຫ້ອງວ່າງ
                                </button>
                              )
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => openCancelPenaltyMode(activeBooking)}
                              className="px-3.5 py-2 bg-white border border-rose-300 text-rose-800 text-xs font-semibold rounded-lg hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                            >
                              ຍົກເລີກ (ປັບໃໝ / ສົ່ງເງິນຄືນ)
                            </button>
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {(activeRoom.status === 'available' || activeRoom.status === 'cleaning') && (
                          <button
                            type="button"
                            onClick={() => setRoomModalMode('checkin')}
                            className="px-4 py-2.5 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
                          >
                            Check-In / ຈອງຫ້ອງນີ້
                          </button>
                        )}

                        {canCheckIn && activeBooking && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              if (activeBooking.checkInDate !== today) {
                                setConfirmEarlyCheckIn(true);
                                return;
                              }
                              setBusy(true);
                              setModalError(null);
                              try {
                                await checkInBooking(activeBooking);
                                setActiveRoomId(null);
                              } catch (err) {
                                setModalError(formatActionError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-4 py-2.5 bg-sky-700 text-white text-xs font-medium rounded-lg hover:bg-sky-800 cursor-pointer"
                          >
                            {activeBooking.status === 'confirmed'
                              ? 'ຢືນຢັນແຂກ Check-In'
                              : 'Check-In ຄືນ'}
                          </button>
                        )}

                        {canCheckOut && activeBooking && (
                          <button
                            type="button"
                            onClick={() => initCheckoutModal(activeBooking)}
                            className="px-4 py-2.5 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
                          >
                            Check-Out &amp; ຊຳລະເງິນ
                          </button>
                        )}

                        {canManageCharge && activeBooking && (
                          <button
                            type="button"
                            onClick={() => setRoomModalMode('charge')}
                            className="px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            ເພີ່ມຄ່າບໍລິການ / ອາຫານ
                          </button>
                        )}

                        {canShowBill && activeBooking && (
                          <button
                            type="button"
                            onClick={() => setFinalBillState({ booking: activeBooking })}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-sky-50 border border-sky-300 text-sky-900 text-xs font-semibold rounded-lg hover:bg-sky-100 cursor-pointer"
                          >
                            <Receipt className="w-3.5 h-3.5" />
                            <span>ເບິ່ງ / ພິມໃບບິນສຸດທ້າຍ</span>
                          </button>
                        )}

                        {activeBooking && (
                          <button
                            type="button"
                            onClick={() => openEditGuestMode(activeBooking)}
                            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 bg-white border border-slate-300 text-slate-800 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-teal-700" />
                            <span>ແກ້ໄຂຂໍ້ມູນແຂກ / ວັນເຂົ້າ-ອອກ</span>
                          </button>
                        )}

                        {canCancelBooking && activeBooking && (
                          <div className="sm:col-span-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => openCancelPenaltyMode(activeBooking)}
                              className="flex-1 inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-rose-50 border border-rose-300 text-rose-800 text-xs font-semibold rounded-lg hover:bg-rose-100 cursor-pointer"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                              <span>ຍົກເລີກການຈອງ (ປັບໃໝ / ສົ່ງເງິນຄືນ)</span>
                            </button>
                            {activeBooking.status === 'confirmed' && activeBooking.paidAmount === 0 && (
                              confirmQuickCancel ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={async () => {
                                    setBusy(true);
                                    setModalError(null);
                                    try {
                                      await cancelBooking(activeBooking);
                                      setConfirmQuickCancel(false);
                                      setActiveRoomId(null);
                                    } catch (err) {
                                      setModalError(formatActionError(err));
                                    } finally {
                                      setBusy(false);
                                    }
                                  }}
                                  className="px-3.5 py-2 bg-rose-600 text-white text-xs font-semibold rounded-lg hover:bg-rose-700 cursor-pointer disabled:opacity-50"
                                >
                                  {busy ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => setConfirmQuickCancel(true)}
                                  className="px-3.5 py-2 bg-white border border-rose-200 text-rose-700 text-xs font-medium rounded-lg hover:bg-rose-50 cursor-pointer"
                                >
                                  ຍົກເລີກດ່ວນ
                                </button>
                              )
                            )}
                          </div>
                        )}

                        {activeRoom.status === 'cleaning' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setModalError(null);
                              try {
                                await updateRoomStatus(activeRoom.id, 'available');
                                setActiveRoomId(null);
                              } catch (err) {
                                setModalError(formatActionError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-4 py-2.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                          >
                            ອະນາໄມແລ້ວ — ເປີດຫ້ອງວ່າງ
                          </button>
                        )}

                        {activeRoom.status === 'maintenance' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setModalError(null);
                              try {
                                await updateRoomStatus(activeRoom.id, 'available');
                                setActiveRoomId(null);
                              } catch (err) {
                                setModalError(formatActionError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="px-4 py-2.5 bg-emerald-700 text-white text-xs font-medium rounded-lg hover:bg-emerald-800 cursor-pointer"
                          >
                            ສ້ອມແປງສຳເລັດ — ເປີດຫ້ອງວ່າງ
                          </button>
                        )}

                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => setRoomModalMode('edit')}
                            className="px-4 py-2.5 bg-white border border-slate-300 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            ແກ້ໄຂຂໍ້ມູນ / ລາຄາຫ້ອງ
                          </button>
                        )}
                      </div>
                    </>
                  );
                })()}

                <div className="flex justify-end pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setActiveRoomId(null)}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    ປິດໜ້າຕ່າງ
                  </button>
                </div>
              </div>
            )}

            {roomModalMode === 'checkin' && (
              <form onSubmit={(e) => void handleRoomCheckIn(e)} className="space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ແຂກ *</label>
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={guestName}
                      onChange={(e) => setGuestName(e.target.value)}
                      placeholder="ຊື່ ແລະ ນາມສະກຸນແຂກ"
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
                      placeholder="020 xxxx xxxx"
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
                      value={nightlyRateInput}
                      onChange={setNightlyRateInput}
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
                      ຮັບເງິນ ({formatMoney(bookingTotal, currency)})
                    </label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={paidAmountInput}
                      onChange={(v) => {
                        setPaidManuallyEdited(true);
                        setPaidAmountInput(v);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຊຳລະ</label>
                    <select
                      value={paymentMethodInput}
                      onChange={(e) => setPaymentMethodInput(e.target.value as PaymentMethod)}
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
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] text-emerald-800 font-medium cursor-pointer">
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
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] text-emerald-800 font-medium cursor-pointer">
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
                        <label className="flex items-center gap-1.5 pl-5 text-[11px] text-emerald-800 font-medium cursor-pointer">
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
                      <span>ຈອງລ່ວງໜ້າ (Reserved)</span>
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
                    onClick={() => setActiveRoomId(null)}
                    className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    ປິດໜ້າຕ່າງ
                  </button>
                  <button
                    type="button"
                    onClick={() => setRoomModalMode('overview')}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    ຍົກເລີກ / ກັບຄືນ
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                  >
                    {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນ'}
                  </button>
                </div>
              </form>
            )}

            {roomModalMode === 'edit_guest' && activeBooking && (() => {
              const edNights = calcNights(edCheckInDate, edCheckOutDate);
              const edGross = edNights * edNightlyRate + edExtraCharges;
              const edTotal = Math.max(0, edGross - edDiscountAmount);
              return (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setBusy(true);
                    setModalError(null);
                    try {
                      await updateBookingDetails(activeBooking, {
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
                      setRoomModalMode('overview');
                    } catch (err) {
                      setModalError(formatActionError(err));
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="space-y-3.5 text-xs"
                >
                  <h4 className="text-sm font-semibold text-slate-900">
                    ແກ້ໄຂຂໍ້ມູນຜູ້ເຊົ່າ — ລະຫັດ {activeBooking.bookingCode}
                  </h4>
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
                  {modalError && (
                    <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 break-words">
                      {modalError}
                    </div>
                  )}
                  <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(null)}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      ປິດໜ້າຕ່າງ
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoomModalMode('overview')}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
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

            {roomModalMode === 'charge' && activeBooking && (
              <form onSubmit={(e) => void handleAddCharge(e)} className="space-y-3.5">
                <h4 className="text-sm font-semibold text-slate-900">
                  ເພີ່ມຄ່າບໍລິການເສີມ — {activeBooking.guestName}
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ໝວດໝູ່</label>
                    <select
                      value={extraCat}
                      onChange={(e) => setExtraCat(e.target.value as TransactionCategory)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {INCOME_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນເງິນ</label>
                    <FormattedNumberInput
                      min={1}
                      required
                      allowDecimal={currency === 'USD'}
                      value={extraAmount}
                      onChange={setExtraAmount}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ລາຍລະອຽດ</label>
                  <input
                    type="text"
                    required
                    maxLength={200}
                    value={extraDesc}
                    onChange={(e) => setExtraDesc(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-between gap-3">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={extraPayNow}
                      onChange={(e) => setExtraPayNow(e.target.checked)}
                    />
                    <span>ຊຳລະທັນທີ (ບັນທຶກເຂົ້າລາຍຮັບ)</span>
                  </label>
                  {extraPayNow && (
                    <select
                      value={extraPayMethod}
                      onChange={(e) => setExtraPayMethod(e.target.value as PaymentMethod)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setRoomModalMode('overview')}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    ຍົກເລີກ / ກັບຄືນ
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                  >
                    ບັນທຶກຄ່າບໍລິການ
                  </button>
                </div>
              </form>
            )}

            {roomModalMode === 'checkout' && activeBooking && (() => {
              const roomRentOnly = activeBooking.nights * activeBooking.nightlyRate;
              const mealAmt = activeBooking.mealCharges ?? 0;
              const otherExtra = Math.max(0, (activeBooking.extraCharges ?? 0) - mealAmt);
              const discountAmt = activeBooking.discountAmount ?? 0;
              const remainingDue = Math.max(0, activeBooking.totalAmount - activeBooking.paidAmount);
              const isSameDayCheckIn = activeBooking.checkInDate >= today;
              const isEarlyCheckout = today < activeBooking.checkOutDate;
              const hasMealsSelected = hasBookingMealsMarked(activeBooking);
              const mealCardGuardBlocked =
                needsDiningCardClosureBeforeCheckout(activeBooking) &&
                coDiningClosedId !== activeBooking.id;
              return (
              <form onSubmit={(e) => void handleCheckout(e)} className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-slate-900">
                    ຢືນຢັນການ Check-Out — ຫ້ອງ {activeRoom.roomNumber}
                  </h4>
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

                {isSameDayCheckIn && (
                  <div className="rounded-xl border-2 border-amber-400 bg-gradient-to-r from-amber-50 via-rose-50/70 to-orange-50 p-3 text-xs space-y-2">
                    <div className="flex items-start gap-2 text-amber-950 font-semibold">
                      <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                      <span>
                        ແຈ້ງເຕືອນ: ແຂກ Check-In ວັນທີ {activeBooking.checkInDate} (ມື້ນີ້) — ຖ້າແຂກຂໍຍ້າຍບ່ອນພັກ ຫຼື ຍົກເລີກກ່ອນເຂົ້າພັກ ບໍ່ຄວນກົດ Check-Out!
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => openCancelPenaltyMode(activeBooking)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 text-white font-semibold rounded-lg hover:bg-rose-700 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>ປ່ຽນໄປ ຍົກເລີກ (ປັບໃໝ / ສົ່ງເງິນຄືນ) ແທນ</span>
                    </button>
                  </div>
                )}

                {isEarlyCheckout && (
                  <div className="rounded-xl border border-sky-300 bg-sky-50/90 p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sky-950 font-medium">
                      ແຂກອອກກ່ອນກຳນົດ? (ກຳນົດອອກ {activeBooking.checkOutDate}) ສາມາດປັບວັນ Check-Out ແລະ ຄິດໄລ່ຍອດໃໝ່ໄດ້ທັນທີ.
                    </span>
                    <button
                      type="button"
                      onClick={() => openEditGuestMode(activeBooking)}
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
                        onClick={() => void handleConfirmCloseDiningAtCheckout(activeBooking)}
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

                <BookingTimelineBadges booking={activeBooking} variant="detail" />
                <div className="bg-gradient-to-br from-slate-50 via-white to-teal-50/40 border border-slate-200 rounded-xl p-3.5 text-xs space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">ຄ່າຫ້ອງພັກ ({activeBooking.nights} ຄືນ):</span>
                    <span className="font-mono text-slate-800">{formatMoney(roomRentOnly, currency)}</span>
                  </div>
                  {otherExtra > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-600">ຄ່າບໍລິການອື່ນໆ:</span>
                      <span className="font-mono text-slate-800">{formatMoney(otherExtra, currency)}</span>
                    </div>
                  )}
                  {(mealAmt > 0 || hasMealsSelected || activeBookingMealCounts.total > 0) && (() => {
                    const coSummary = summarizeBookingMeals(activeBooking, mealLogs);
                    const personRows =
                      activeBooking.guestsCount > 1
                        ? coSummary.perPerson.filter((p) => p.total > 0 || p.isExempt)
                        : [];
                    return (
                    <div className="space-y-1.5 pt-1 border-t border-slate-200/70">
                      <div className="flex justify-between items-center text-amber-900 font-medium">
                        <span>ຄ່າອາຫານ (ບັນທຶກແຍກໝວດອາຫານ):</span>
                        <span className="font-mono">{formatMoney(mealAmt, currency)}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        <div className="px-2 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-950 text-[11px] font-semibold text-center">
                          ເຂົ້າເຊົ້າ {activeBookingMealCounts.breakfast} ຄັ້ງ
                          {activeBooking.freeBreakfast ? ' (ຟຣີ)' : ''}
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-teal-50 border border-teal-300 text-teal-950 text-[11px] font-semibold text-center">
                          ເຂົ້າທ່ຽງ {activeBookingMealCounts.lunch} ຄັ້ງ
                          {activeBooking.freeLunch ? ' (ຟຣີ)' : ''}
                        </div>
                        <div className="px-2 py-1 rounded-lg bg-indigo-50 border border-indigo-300 text-indigo-950 text-[11px] font-semibold text-center">
                          ເຂົ້າແລງ {activeBookingMealCounts.dinner} ຄັ້ງ
                          {activeBooking.freeDinner ? ' (ຟຣີ)' : ''}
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
                    <span className="font-mono font-bold text-slate-950">{formatMoney(activeBooking.totalAmount, currency)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">ຊຳລະແລ້ວກ່ອນໜ້າ:</span>
                    <span className="font-mono text-emerald-700">{formatMoney(activeBooking.paidAmount, currency)}</span>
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
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຮັບເງິນຄ້າງຊຳລະຕອນ Check-Out
                    </label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={settleAmount}
                      onChange={setSettleAmount}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ອງທາງຮັບເງິນ</label>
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
                  <span>ປ່ຽນສະຖານະຫ້ອງເປັນ &quot;ກຳລັງອະນາໄມ&quot; ຫຼັງ Check-Out</span>
                </label>
                {modalError && (
                  <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 break-words">
                    {modalError}
                  </div>
                )}
                <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() =>
                      setFinalBillState({
                        booking: activeBooking,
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
                    onClick={() => setRoomModalMode('overview')}
                    className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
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
              );
            })()}

            {roomModalMode === 'cancel_penalty' && activeBooking && (() => {
              const origPaid = activeBooking.paidAmount;
              const baseRate = activeBooking.totalAmount || activeBooking.nightlyRate;
              return (
                <form onSubmit={(e) => void handleCancelWithPenalty(e)} className="space-y-4">
                  <div className="flex items-center gap-2 text-rose-800">
                    <RotateCcw className="w-4 h-4 shrink-0" />
                    <h4 className="text-sm font-bold">
                      ຍົກເລີກຫ້ອງ {activeRoom.roomNumber} (ປັບໃໝ / ສົ່ງເງິນຄືນ)
                    </h4>
                  </div>

                  <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-amber-50/60 p-3.5 text-xs space-y-1.5">
                    <div className="flex justify-between">
                      <span className="text-slate-600">ແຂກ / ຜູ້ຈອງ:</span>
                      <span className="font-semibold text-slate-900">{activeBooking.guestName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">ຍອດຈອງລວມ:</span>
                      <span className="font-mono text-slate-800">{formatMoney(activeBooking.totalAmount, currency)}</span>
                    </div>
                    <div className="flex justify-between font-bold text-emerald-800">
                      <span>ຊຳລະມາແລ້ວທັງໝົດ:</span>
                      <span className="font-mono">{formatMoney(origPaid, currency)}</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-slate-700">
                        ຄ່າປັບໃໝຍົກເລີກ:
                      </label>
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
                        { label: 'ປັບ 1 ຄືນ', amt: activeBooking.nightlyRate, pct: 0 },
                      ].map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setPenaltyPercentInput(preset.pct);
                            applyPenaltyForBooking(preset.amt, origPaid);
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
                        onChange={(val) => applyPenaltyForBooking(val, origPaid)}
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
                            applyPenaltyForBooking(Math.round((refAmt * pct) / 100), origPaid);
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
                        ເກັບຄ່າປັບໃໝເພີ່ມ (ຖ້າຍັງບໍ່ໄດ້ຈ່າຍ)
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

                  {modalError && (
                    <div className="rounded-lg border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 break-words">
                      {modalError}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() =>
                        setPenaltyBillState(buildPenaltyBillSnapshot(activeBooking, false))
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-sky-300 bg-sky-50 text-sky-900 rounded-lg hover:bg-sky-100 cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      <span>ເບິ່ງບິນປັບໃໝ (ກ່ອນຢືນຢັນ)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoomModalMode('overview')}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      ກັບຄືນ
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

            {roomModalMode === 'edit' && isAdmin && (
              <form onSubmit={(e) => void handleSaveRoomEdit(e)} className="space-y-3.5">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ເລກຫ້ອງ</label>
                    <input
                      type="text"
                      required
                      maxLength={20}
                      value={editRoomNum}
                      onChange={(e) => setEditRoomNum(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ປະເພດຫ້ອງ</label>
                    <select
                      value={editRoomType}
                      onChange={(e) => setEditRoomType(e.target.value as RoomType)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {roomTypeOptions.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ລາຄາ/ຄືນ</label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={editRoomRate}
                      onChange={setEditRoomRate}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຮອງຮັບ (ຄົນ)</label>
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={editRoomCap}
                      onChange={(e) => setEditRoomCap(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ສະຖານະ</label>
                    <select
                      value={editRoomStatus}
                      onChange={(e) => setEditRoomStatus(e.target.value as RoomStatus)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      {Object.entries(ROOM_STATUS_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດ</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={editRoomNotes}
                    onChange={(e) => setEditRoomNotes(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-between pt-3 border-t border-slate-100">
                  {isAdmin && activeRoom.status === 'available' ? (
                    confirmDeleteRoom ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={async () => {
                          setBusy(true);
                          setModalError(null);
                          try {
                            await deleteRoom(activeRoom.id);
                            setActiveRoomId(null);
                          } catch (err) {
                            setModalError(formatActionError(err));
                          } finally {
                            setBusy(false);
                          }
                        }}
                        className="px-3 py-2 text-xs font-medium bg-rose-600 text-white rounded-lg hover:bg-rose-700"
                      >
                        ຢືນຢັນລຶບຫ້ອງນີ້
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoom(true)}
                        className="px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-lg"
                      >
                        ລຶບຫ້ອງ
                      </button>
                    )
                  ) : (
                    <span />
                  )}
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveRoomId(null)}
                      className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      ປິດໜ້າຕ່າງ
                    </button>
                    <button
                      type="button"
                      onClick={() => setRoomModalMode('overview')}
                      className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      ຍົກເລີກ
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="px-4 py-2 text-xs font-medium bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                    >
                      ບັນທຶກ
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        )}
      </DraggableModal>

      {/* Confirmation Popup: Check-Out & Payment Settlement */}
      <DraggableModal
        open={showConfirmCheckoutPopup && Boolean(activeBooking)}
        onClose={() => !busy && setShowConfirmCheckoutPopup(false)}
        title={
          activeBooking ? `ຢືນຢັນການ Check-Out & ຊຳລະເງິນ — ຫ້ອງ ${activeBooking.roomNumber}` : ''
        }
        icon={<CheckCircle2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
        zIndexClass="z-[70]"
      >
        {activeBooking && (() => {
          const finalPaid = activeBooking.paidAmount + Math.max(0, settleAmount);
          const finalRemaining = Math.max(0, activeBooking.totalAmount - finalPaid);
          return (
            <div className="p-5 space-y-4 text-xs">
              <div className="rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-slate-600">ແຂກ / ຫ້ອງ:</span>
                  <span className="font-bold text-slate-900">
                    {activeBooking.guestName} · ຫ້ອງ {activeBooking.roomNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ຍອດລວມທັງໝົດ:</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatMoney(activeBooking.totalAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-600">ຊຳລະແລ້ວກ່ອນໜ້າ:</span>
                  <span className="font-mono text-emerald-700">
                    {formatMoney(activeBooking.paidAmount, currency)}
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
        open={showConfirmPenaltyPopup && Boolean(activeBooking)}
        onClose={() => !busy && setShowConfirmPenaltyPopup(false)}
        title={
          activeBooking
            ? `ຢືນຢັນການຍົກເລີກ & ບັນທຶກບັນຊີ — ຫ້ອງ ${activeBooking.roomNumber}`
            : ''
        }
        icon={<AlertTriangle className="w-5 h-5 text-rose-600" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-rose-50 via-white to-amber-50"
        zIndexClass="z-[70]"
      >
        {activeBooking && (
          <div className="p-5 space-y-4 text-xs">
            <div className="rounded-xl border-2 border-rose-200 bg-rose-50/60 p-3.5 space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600">ແຂກ / ຫ້ອງ:</span>
                <span className="font-bold text-slate-900">
                  {activeBooking.guestName} · ຫ້ອງ {activeBooking.roomNumber}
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
                onClick={() => void executeConfirmedCancelWithPenalty()}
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
