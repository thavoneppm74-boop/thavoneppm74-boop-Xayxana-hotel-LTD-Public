import { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Bell,
  Building2,
  CalendarDays,
  Check,
  CheckCircle2,
  Coffee,
  Copy,
  Edit3,
  Globe,
  History,
  Languages,
  MessageCircle,
  Music,
  PartyPopper,
  Plus,
  RotateCcw,
  Search,
  Send,
  Sparkles,
  Trash2,
  Users,
  UtensilsCrossed,
  Wallet,
  Wine,
  Wrench,
} from 'lucide-react';
import {
  addDaysISO,
  buildWhatsAppUrl,
  formatMoney,
  formatTimestampHHMM,
  getDefaultDiningGuestNames,
  getMealLogPaidCount,
  getMealLogPortionCount,
  getMeetingHallOptions,
  getTodayISO,
  MEAL_TYPE_LABELS,
  OPERATION_KIND_LABELS,
  OPERATION_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  summarizeBookingMeals,
  type BandProvider,
  type BanquetPricingMode,
  type Booking,
  type CurrencyCode,
  type DrinksProvider,
  type HotelOperation,
  type HotelSettings,
  type MealLog,
  type MealType,
  type MeetingEventType,
  type MeetingHallConfig,
  type OnlineMeetingRequest,
  type OperationKind,
  type OperationStatus,
  type PaymentMethod,
  type Room,
} from '../types/hotel';
import {
  confirmOnlineMeetingRequest,
  createHotelOperationWithSync,
  deleteHotelOperation,
  recordRoomMealServed,
  rejectOnlineMeetingRequest,
  saveRoomMealPortions,
  setBookingDiningChecklistClosed,
  unserveRoomMeal,
  updateBookingDiningGuests,
  updateBookingMeals,
  updateHotelOperationWithSync,
  updateHotelSettings,
} from '../lib/hotelService';
import { FormattedNumberInput } from './FormattedNumberInput';
import { DraggableModal } from './DraggableModal';
import { DragScrollContainer } from './DragScrollContainer';

const TRANSLATION_LANGUAGE_PRESETS = [
  'ລາວ ↔ ອັງກິດ',
  'ລາວ ↔ ຈີນ',
  'ລາວ ↔ ໄທ',
  'ລາວ ↔ ຫວຽດນາມ',
];

const MEETING_EXTRA_SERVICE_PRESETS = [
  'ງານລ້ຽງ',
  'ລະບົບສຽງ & ໄມໂຄຣໂຟນ',
  'ໂປຣເຈັກເຕີ / ຈໍ LED',
  'ອາຫານທ່ຽງ / ບຸບເຟ່',
  'ຕົກແຕ່ງດອກໄມ້ / ເວທີ',
];

function isBreakfastEligibleOnDate(bk: Booking, dateStr: string): boolean {
  if (bk.checkInDate === bk.checkOutDate) return dateStr === bk.checkInDate;
  return dateStr > bk.checkInDate && dateStr <= bk.checkOutDate;
}

function isLunchEligibleOnDate(bk: Booking, dateStr: string): boolean {
  return dateStr >= bk.checkInDate && dateStr <= bk.checkOutDate;
}

function isDinnerEligibleOnDate(bk: Booking, dateStr: string): boolean {
  if (bk.checkInDate === bk.checkOutDate) return dateStr === bk.checkInDate;
  return dateStr >= bk.checkInDate && dateStr < bk.checkOutDate;
}

function getStayDatesRange(checkInDate: string, checkOutDate: string): string[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkInDate) || !/^\d{4}-\d{2}-\d{2}$/.test(checkOutDate)) {
    return [];
  }
  if (checkOutDate <= checkInDate) return [checkInDate];
  const out: string[] = [];
  let cursor = checkInDate;
  for (let i = 0; i < 60; i++) {
    out.push(cursor);
    if (cursor >= checkOutDate) break;
    cursor = addDaysISO(cursor, 1);
  }
  return out;
}

function formatShortDM(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
}

interface OperationsViewProps {
  operations: HotelOperation[];
  bookings: Booking[];
  rooms: Room[];
  meetingHalls?: MeetingHallConfig[];
  mealLogs?: MealLog[];
  onlineMeetingRequests?: OnlineMeetingRequest[];
  settings?: HotelSettings | null;
  currency: CurrencyCode;
  isAdmin: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
  lockedKind?: OperationKind;
  jumpTarget?: { kind: OperationKind; operationId?: string; nonce: number };
  onConsumeJumpTarget?: () => void;
}

export function OperationsView({
  operations,
  bookings,
  rooms,
  meetingHalls = [],
  mealLogs = [],
  onlineMeetingRequests = [],
  settings = null,
  currency,
  isAdmin,
  uid,
  userName,
  staffUids,
  lockedKind,
  jumpTarget,
  onConsumeJumpTarget,
}: OperationsViewProps) {
  const today = getTodayISO();
  const [activeKind, setActiveKind] = useState<OperationKind>(lockedKind ?? 'meeting_rental');
  const [statusFilter, setStatusFilter] = useState<'all' | OperationStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showOpsHistory, setShowOpsHistory] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (lockedKind) {
      setActiveKind(lockedKind);
    }
  }, [lockedKind]);

  // Centralized Meal Prices Bar (saved in hotelSettings/main)
  const [breakfastPriceInput, setBreakfastPriceInput] = useState<number>(
    settings?.breakfastPrice ?? 50000
  );
  const [lunchPriceInput, setLunchPriceInput] = useState<number>(settings?.lunchPrice ?? 80000);
  const [dinnerPriceInput, setDinnerPriceInput] = useState<number>(settings?.dinnerPrice ?? 100000);
  const [priceSavedNotice, setPriceSavedNotice] = useState(false);

  useEffect(() => {
    if (settings) {
      setBreakfastPriceInput(settings.breakfastPrice ?? 50000);
      setLunchPriceInput(settings.lunchPrice ?? 80000);
      setDinnerPriceInput(settings.dinnerPrice ?? 100000);
    }
  }, [settings]);

  // Create / Edit Operation Modal
  const [showModal, setShowModal] = useState(false);
  const [editingOp, setEditingOp] = useState<HotelOperation | null>(null);
  const [formKind, setFormKind] = useState<OperationKind>('meeting_rental');
  const [title, setTitle] = useState('');
  const [locationOrRoom, setLocationOrRoom] = useState('');
  const [locationPreset, setLocationPreset] = useState<string>('ຫ້ອງປະຊຸມຊັ້ນ 2');
  const [date, setDate] = useState(today);
  const [days, setDays] = useState(1);
  const [timeSlot, setTimeSlot] = useState('08:30 - 16:30');
  const [customerOrAssignee, setCustomerOrAssignee] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [guestsCount, setGuestsCount] = useState(20);
  const [eventType, setEventType] = useState<MeetingEventType>('meeting');
  const [pricingMode, setPricingMode] = useState<'room_only' | 'package_per_person'>('room_only');
  const [banquetPricingMode, setBanquetPricingMode] = useState<BanquetPricingMode>('venue_only');
  const [roomRatePerDay, setRoomRatePerDay] = useState(1500000);
  const [packageRatePerPerson, setPackageRatePerPerson] = useState(150000);
  const [tablesCount, setTablesCount] = useState(10);
  const [ratePerTable, setRatePerTable] = useState(800000);
  const [drinksProvider, setDrinksProvider] = useState<DrinksProvider>('self');
  const [drinksFee, setDrinksFee] = useState(0);
  const [bandProvider, setBandProvider] = useState<BandProvider>('none');
  const [bandFee, setBandFee] = useState(0);
  const [amount, setAmount] = useState(0);
  const [paidAmount, setPaidAmount] = useState(0);
  const [paidManuallyEdited, setPaidManuallyEdited] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [status, setStatus] = useState<OperationStatus>('pending');
  const [recordToLedger, setRecordToLedger] = useState(true);
  const [notes, setNotes] = useState('');

  // Meeting Room Services & Translation + Discount
  const [includeSnacks, setIncludeSnacks] = useState(false);
  const [includeTranslation, setIncludeTranslation] = useState(false);
  const [translationProvider, setTranslationProvider] = useState<'self' | 'hotel'>('self');
  const [translationLanguage, setTranslationLanguage] = useState(TRANSLATION_LANGUAGE_PRESETS[0]);
  const [customTranslationLang, setCustomTranslationLang] = useState('');
  const [translationRatePerDay, setTranslationRatePerDay] = useState(0);
  const [discountMode, setDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [discountValue, setDiscountValue] = useState(0);
  const [extraServices, setExtraServices] = useState<string[]>([]);
  const [newExtraServiceInput, setNewExtraServiceInput] = useState('');

  // Online Meeting Request Confirmation Modal
  const [confirmMeetingTarget, setConfirmMeetingTarget] = useState<OnlineMeetingRequest | null>(
    null
  );
  const [cmDays, setCmDays] = useState(1);
  const [cmGuests, setCmGuests] = useState(20);
  const [cmEventType, setCmEventType] = useState<MeetingEventType>('meeting');
  const [cmPricingMode, setCmPricingMode] = useState<'room_only' | 'package_per_person'>(
    'room_only'
  );
  const [cmBanquetMode, setCmBanquetMode] = useState<BanquetPricingMode>('venue_only');
  const [cmTablesCount, setCmTablesCount] = useState(10);
  const [cmRatePerTable, setCmRatePerTable] = useState(800000);
  const [cmDrinksProvider, setCmDrinksProvider] = useState<DrinksProvider>('self');
  const [cmDrinksFee, setCmDrinksFee] = useState(0);
  const [cmBandProvider, setCmBandProvider] = useState<BandProvider>('none');
  const [cmBandFee, setCmBandFee] = useState(0);
  const [cmRoomRate, setCmRoomRate] = useState(1500000);
  const [cmPkgRate, setCmPkgRate] = useState(150000);
  const [cmTransProvider, setCmTransProvider] = useState<'self' | 'hotel'>('self');
  const [cmTransRate, setCmTransRate] = useState(0);
  const [cmDiscountMode, setCmDiscountMode] = useState<'amount' | 'percent'>('amount');
  const [cmDiscountVal, setCmDiscountVal] = useState(0);
  const [cmPaidAmount, setCmPaidAmount] = useState(0);
  const [cmPaidManuallyEdited, setCmPaidManuallyEdited] = useState(false);
  const [cmPayMethod, setCmPayMethod] = useState<PaymentMethod>('cash');
  const [cmReplyText, setCmReplyText] = useState('');
  const [lastConfirmedMeetingWa, setLastConfirmedMeetingWa] = useState<{
    name: string;
    phone: string;
    title: string;
    message: string;
  } | null>(null);
  const [copiedWaNotice, setCopiedWaNotice] = useState(false);

  // Dining Checklist State
  const [selectedDiningDate, setSelectedDiningDate] = useState(today);
  const [mealTypeFilter, setMealTypeFilter] = useState<'all' | MealType>('all');
  const [showAllCheckedInRooms, setShowAllCheckedInRooms] = useState(false);
  const [showClosedDiningCards, setShowClosedDiningCards] = useState(false);
  const [showAllHistoryDates, setShowAllHistoryDates] = useState(false);
  const [mealPickerTarget, setMealPickerTarget] = useState<{
    booking: Booking;
    date: string;
    mealType: MealType;
  } | null>(null);
  const [mpGuestNames, setMpGuestNames] = useState<string[]>([]);
  const [mpExemptIndices, setMpExemptIndices] = useState<number[]>([]);
  const [mpSelectedIndices, setMpSelectedIndices] = useState<number[]>([]);
  const [guestSetupBooking, setGuestSetupBooking] = useState<Booking | null>(null);
  const [gsGuestNames, setGsGuestNames] = useState<string[]>([]);
  const [gsExemptIndices, setGsExemptIndices] = useState<number[]>([]);
  const [diningError, setDiningError] = useState<string | null>(null);
  const [opsError, setOpsError] = useState<string | null>(null);

  function formatActionError(err: unknown): string {
    const raw = err instanceof Error ? err.message : String(err);
    try {
      const parsed = JSON.parse(raw) as { error?: string; path?: string };
      if (parsed.error) {
        const permHint = parsed.error.includes('Missing or insufficient permissions')
          ? ' — ກະລຸນາກົດ Deploy firestore.rules ອັດຕະໂນມັດໃນແຖບ ຕັ້ງຄ່າ'
          : '';
        return `ບໍ່ສາມາດບັນທຶກຂໍ້ມູນໄດ້: ${parsed.error}${parsed.path ? ` (${parsed.path})` : ''}${permHint}`;
      }
    } catch {
      // plain string
    }
    return `ບໍ່ສາມາດບັນທຶກຂໍ້ມູນໄດ້: ${raw}`;
  }

  // Quick add payment modal
  const [payTarget, setPayTarget] = useState<HotelOperation | null>(null);
  const [payDelta, setPayDelta] = useState(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const resolvedMeetingHalls = useMemo(
    () => getMeetingHallOptions(meetingHalls),
    [meetingHalls]
  );

  const meetingLocationOptions = useMemo(
    () => resolvedMeetingHalls.map((h) => h.name),
    [resolvedMeetingHalls]
  );

  const maintenanceLocationOptions = useMemo(() => {
    const roomNames = rooms.map((r) => `ຫ້ອງ ${r.roomNumber}`);
    const extraAreas = ['ບໍລິເວນທົ່ວໄປ / ໂຮງແຮມ'];
    return Array.from(new Set([...roomNames, ...meetingLocationOptions, ...extraAreas]));
  }, [rooms, meetingLocationOptions]);

  const activeLocationOptions =
    formKind === 'maintenance' ? maintenanceLocationOptions : meetingLocationOptions;

  const isEventOrMeetingForm =
    formKind === 'meeting_rental' || formKind === 'dining_breakfast';

  // Auto-calculate Meeting / Banquet Rental Amount in Create/Edit Modal
  const meetingGrossAmount = useMemo(() => {
    if (!isEventOrMeetingForm) return amount;
    const d = Math.max(1, days || 1);
    let base = 0;
    if (eventType === 'banquet') {
      if (banquetPricingMode === 'per_table') {
        base = Math.max(0, tablesCount || 0) * Math.max(0, ratePerTable || 0);
      } else if (banquetPricingMode === 'package_per_person') {
        base = Math.max(0, guestsCount || 0) * Math.max(0, packageRatePerPerson || 0) * d;
      } else {
        base = Math.max(0, roomRatePerDay || 0) * d;
      }
    } else {
      base =
        pricingMode === 'package_per_person'
          ? Math.max(0, guestsCount || 0) * Math.max(0, packageRatePerPerson || 0) * d
          : Math.max(0, roomRatePerDay || 0) * d;
    }

    const isBanquetPackage =
      eventType === 'banquet' && banquetPricingMode === 'package_per_person';
    const drinksCost =
      eventType === 'banquet' && !isBanquetPackage && drinksProvider === 'hotel'
        ? Math.max(0, drinksFee || 0)
        : 0;
    const bandCost =
      eventType === 'banquet' && !isBanquetPackage && bandProvider === 'hotel'
        ? Math.max(0, bandFee || 0)
        : 0;
    const transFee =
      includeTranslation && translationProvider === 'hotel'
        ? Math.max(0, translationRatePerDay || 0) * d
        : 0;
    return base + drinksCost + bandCost + transFee;
  }, [
    isEventOrMeetingForm,
    amount,
    days,
    eventType,
    pricingMode,
    banquetPricingMode,
    tablesCount,
    ratePerTable,
    guestsCount,
    packageRatePerPerson,
    roomRatePerDay,
    drinksProvider,
    drinksFee,
    bandProvider,
    bandFee,
    includeTranslation,
    translationProvider,
    translationRatePerDay,
  ]);

  const meetingDiscountAmount = useMemo(() => {
    if (!isEventOrMeetingForm || meetingGrossAmount <= 0 || discountValue <= 0) return 0;
    if (discountMode === 'percent') {
      return Math.round((meetingGrossAmount * Math.min(100, Math.max(0, discountValue))) / 100);
    }
    return Math.min(meetingGrossAmount, Math.max(0, discountValue));
  }, [isEventOrMeetingForm, meetingGrossAmount, discountMode, discountValue]);

  const meetingNetAmount = useMemo(() => {
    if (!isEventOrMeetingForm) return amount;
    return Math.max(0, meetingGrossAmount - meetingDiscountAmount);
  }, [isEventOrMeetingForm, amount, meetingGrossAmount, meetingDiscountAmount]);

  useEffect(() => {
    if (showModal && isEventOrMeetingForm) {
      setAmount(meetingNetAmount);
    }
  }, [showModal, isEventOrMeetingForm, meetingNetAmount]);

  useEffect(() => {
    if (showModal && !paidManuallyEdited) {
      if (formKind === 'maintenance') {
        setPaidAmount(0);
      } else {
        setPaidAmount(isEventOrMeetingForm ? meetingNetAmount : amount);
      }
    }
  }, [showModal, formKind, isEventOrMeetingForm, meetingNetAmount, amount, paidManuallyEdited]);

  // Confirm Online Meeting Total Calc & Prefill
  const cmGross = useMemo(() => {
    if (!confirmMeetingTarget) return 0;
    const d = Math.max(1, cmDays || 1);
    let base = 0;
    if (cmEventType === 'banquet') {
      if (cmBanquetMode === 'per_table') {
        base = Math.max(0, cmTablesCount || 0) * Math.max(0, cmRatePerTable || 0);
      } else if (cmBanquetMode === 'package_per_person') {
        base = Math.max(0, cmGuests || 0) * Math.max(0, cmPkgRate || 0) * d;
      } else {
        base = Math.max(0, cmRoomRate || 0) * d;
      }
    } else {
      base =
        cmPricingMode === 'package_per_person'
          ? Math.max(0, cmGuests || 0) * Math.max(0, cmPkgRate || 0) * d
          : Math.max(0, cmRoomRate || 0) * d;
    }
    const isCmBanquetPackage =
      cmEventType === 'banquet' && cmBanquetMode === 'package_per_person';
    const drinksCost =
      cmEventType === 'banquet' && !isCmBanquetPackage && cmDrinksProvider === 'hotel'
        ? Math.max(0, cmDrinksFee || 0)
        : 0;
    const bandCost =
      cmEventType === 'banquet' && !isCmBanquetPackage && cmBandProvider === 'hotel'
        ? Math.max(0, cmBandFee || 0)
        : 0;
    const trans =
      confirmMeetingTarget.includeTranslation && cmTransProvider === 'hotel'
        ? Math.max(0, cmTransRate || 0) * d
        : 0;
    return base + drinksCost + bandCost + trans;
  }, [
    confirmMeetingTarget,
    cmDays,
    cmGuests,
    cmEventType,
    cmPricingMode,
    cmBanquetMode,
    cmTablesCount,
    cmRatePerTable,
    cmDrinksProvider,
    cmDrinksFee,
    cmBandProvider,
    cmBandFee,
    cmPkgRate,
    cmRoomRate,
    cmTransProvider,
    cmTransRate,
  ]);

  const cmDiscountAmount = useMemo(() => {
    if (cmGross <= 0 || cmDiscountVal <= 0) return 0;
    if (cmDiscountMode === 'percent') {
      return Math.round((cmGross * Math.min(100, Math.max(0, cmDiscountVal))) / 100);
    }
    return Math.min(cmGross, Math.max(0, cmDiscountVal));
  }, [cmGross, cmDiscountMode, cmDiscountVal]);

  const cmNetTotal = Math.max(0, cmGross - cmDiscountAmount);

  useEffect(() => {
    if (confirmMeetingTarget && !cmPaidManuallyEdited) {
      setCmPaidAmount(cmNetTotal);
    }
  }, [confirmMeetingTarget, cmNetTotal, cmPaidManuallyEdited]);

  const pendingOnlineMeetings = useMemo(
    () =>
      onlineMeetingRequests
        .filter((r) => r.status === 'pending')
        .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)),
    [onlineMeetingRequests]
  );

  // Meal cards only issue AFTER check-in (checked_in) to prevent wasted cards on cancelled reservations
  const activeDiningBookings = useMemo(
    () =>
      bookings
        .filter((b) => b.status === 'checked_in')
        .sort((a, b) =>
          a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
        ),
    [bookings]
  );

  // Stay-day rule:
  // - Breakfast: morning after check-in through check-out day (26->28 => 27, 28)
  // - Lunch: all stay days including check-in day and check-out day (26->28 => 26, 27, 28)
  // - Dinner: stay nights excluding check-out day (26->28 => 26, 27)
  const eligibleDiningBookings = useMemo(() => {
    return activeDiningBookings.filter(
      (bk) => selectedDiningDate >= bk.checkInDate && selectedDiningDate <= bk.checkOutDate
    );
  }, [activeDiningBookings, selectedDiningDate]);

  // Lookup served meals on selectedDiningDate: `${bookingId}_${mealType}` -> MealLog
  const servedMealMap = useMemo(() => {
    const map = new Map<string, MealLog>();
    for (const log of mealLogs) {
      if (log.date === selectedDiningDate) {
        map.set(`${log.bookingId}_${log.mealType}`, log);
      }
    }
    return map;
  }, [mealLogs, selectedDiningDate]);

  // Full lookup across ALL stay dates: `${bookingId}_${date}_${mealType}` -> MealLog
  const allMealLogsMap = useMemo(() => {
    const map = new Map<string, MealLog>();
    for (const log of mealLogs) {
      map.set(`${log.bookingId}_${log.date}_${log.mealType}`, log);
    }
    return map;
  }, [mealLogs]);

  // Total meal counts (portions/servings) per bookingId across entire stay
  const mealCountsByBooking = useMemo(() => {
    const map = new Map<
      string,
      { breakfast: number; lunch: number; dinner: number; totalCharge: number }
    >();
    for (const log of mealLogs) {
      const cur = map.get(log.bookingId) ?? {
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        totalCharge: 0,
      };
      const portions = getMealLogPortionCount(log);
      if (log.mealType === 'breakfast') cur.breakfast += portions;
      else if (log.mealType === 'lunch') cur.lunch += portions;
      else if (log.mealType === 'dinner') cur.dinner += portions;
      cur.totalCharge += log.totalCharge ?? 0;
      map.set(log.bookingId, cur);
    }
    return map;
  }, [mealLogs]);

  // Active room dining cards: every checked-in or confirmed booking that marked meals (or all when toggled)
  const checklistRooms = useMemo(() => {
    return activeDiningBookings
      .map((bk) => {
        const stayDates = getStayDatesRange(bk.checkInDate, bk.checkOutDate);
        const eligibleBreakfast = isBreakfastEligibleOnDate(bk, selectedDiningDate);
        const eligibleLunch = isLunchEligibleOnDate(bk, selectedDiningDate);
        const eligibleDinner = isDinnerEligibleOnDate(bk, selectedDiningDate);

        const wantsBreakfast = Boolean(bk.includeBreakfast);
        const wantsLunch = Boolean(bk.includeLunch || bk.hotelDining);
        const wantsDinner = Boolean(bk.includeDinner);

        const servedBreakfast = servedMealMap.has(`${bk.id}_breakfast`);
        const servedLunch = servedMealMap.has(`${bk.id}_lunch`);
        const servedDinner = servedMealMap.has(`${bk.id}_dinner`);

        const pendingBreakfast = wantsBreakfast && !servedBreakfast && eligibleBreakfast;
        const pendingLunch = wantsLunch && !servedLunch && eligibleLunch;
        const pendingDinner = wantsDinner && !servedDinner && eligibleDinner;

        const counts = mealCountsByBooking.get(bk.id) ?? {
          breakfast: 0,
          lunch: 0,
          dinner: 0,
          totalCharge: 0,
        };
        const hasAnyOrderedOrEaten =
          wantsBreakfast ||
          wantsLunch ||
          wantsDinner ||
          counts.breakfast + counts.lunch + counts.dinner > 0;

        const matchesFilter =
          mealTypeFilter === 'breakfast'
            ? wantsBreakfast || counts.breakfast > 0
            : mealTypeFilter === 'lunch'
            ? wantsLunch || counts.lunch > 0
            : mealTypeFilter === 'dinner'
            ? wantsDinner || counts.dinner > 0
            : hasAnyOrderedOrEaten;

        return {
          bk,
          stayDates,
          eligibleBreakfast,
          eligibleLunch,
          eligibleDinner,
          wantsBreakfast,
          wantsLunch,
          wantsDinner,
          servedBreakfast,
          servedLunch,
          servedDinner,
          pendingBreakfast,
          pendingLunch,
          pendingDinner,
          counts,
          matchesFilter,
        };
      })
      .filter((item) => (showAllCheckedInRooms ? true : item.matchesFilter));
  }, [
    activeDiningBookings,
    selectedDiningDate,
    servedMealMap,
    mealCountsByBooking,
    mealTypeFilter,
    showAllCheckedInRooms,
  ]);

  const activeChecklistRooms = useMemo(() => {
    return checklistRooms
      .filter((item) => !item.bk.diningChecklistClosed)
      .sort((a, b) => {
        const aDue = a.bk.checkOutDate <= today ? 0 : 1;
        const bDue = b.bk.checkOutDate <= today ? 0 : 1;
        if (aDue !== bDue) return aDue - bDue;
        if (aDue === 0) {
          const aOver = a.bk.checkOutDate < today ? 0 : 1;
          const bOver = b.bk.checkOutDate < today ? 0 : 1;
          if (aOver !== bOver) return aOver - bOver;
        }
        return a.bk.roomNumber.localeCompare(b.bk.roomNumber, undefined, { numeric: true });
      });
  }, [checklistRooms, today]);

  const closedChecklistRooms = useMemo(
    () => checklistRooms.filter((item) => Boolean(item.bk.diningChecklistClosed)),
    [checklistRooms]
  );

  // Headcounts for Kitchen Planning on selectedDiningDate
  const kitchenHeadcounts = useMemo(() => {
    let bRooms = 0;
    let bGuests = 0;
    let lRooms = 0;
    let lGuests = 0;
    let dRooms = 0;
    let dGuests = 0;

    for (const bk of eligibleDiningBookings) {
      if (bk.diningChecklistClosed) continue;
      const guestNames = getDefaultDiningGuestNames(bk.guestsCount, bk.diningGuestNames);
      const exemptSet = new Set((bk.diningExemptGuests ?? []).map((n) => n.trim()).filter(Boolean));
      const nonExemptCount = guestNames.filter((n) => !exemptSet.has(n)).length;
      const g = exemptSet.size > 0 ? nonExemptCount : Math.max(1, bk.guestsCount || 1);
      if (g <= 0) continue;
      if (
        bk.includeBreakfast &&
        isBreakfastEligibleOnDate(bk, selectedDiningDate) &&
        !servedMealMap.has(`${bk.id}_breakfast`)
      ) {
        bRooms++;
        bGuests += g;
      }
      if (
        (bk.includeLunch || bk.hotelDining) &&
        isLunchEligibleOnDate(bk, selectedDiningDate) &&
        !servedMealMap.has(`${bk.id}_lunch`)
      ) {
        lRooms++;
        lGuests += g;
      }
      if (
        bk.includeDinner &&
        isDinnerEligibleOnDate(bk, selectedDiningDate) &&
        !servedMealMap.has(`${bk.id}_dinner`)
      ) {
        dRooms++;
        dGuests += g;
      }
    }
    return { bRooms, bGuests, lRooms, lGuests, dRooms, dGuests };
  }, [eligibleDiningBookings, selectedDiningDate, servedMealMap]);

  const visibleMealHistory = useMemo(() => {
    const list = showAllHistoryDates
      ? mealLogs
      : mealLogs.filter((l) => l.date === selectedDiningDate);
    return [...list].sort(
      (a, b) =>
        b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)
    );
  }, [mealLogs, selectedDiningDate, showAllHistoryDates]);

  const historyMealSummary = useMemo(() => {
    let breakfastCount = 0;
    let lunchCount = 0;
    let dinnerCount = 0;
    let totalAmount = 0;
    const byBooking = new Map<
      string,
      {
        bookingId: string;
        roomNumber: string;
        guestName: string;
        breakfastCount: number;
        lunchCount: number;
        dinnerCount: number;
        totalCharge: number;
      }
    >();

    for (const log of visibleMealHistory) {
      const portions = getMealLogPortionCount(log);
      if (log.mealType === 'breakfast') breakfastCount += portions;
      else if (log.mealType === 'lunch') lunchCount += portions;
      else if (log.mealType === 'dinner') dinnerCount += portions;
      totalAmount += log.totalCharge ?? 0;

      const cur = byBooking.get(log.bookingId) ?? {
        bookingId: log.bookingId,
        roomNumber: log.roomNumber,
        guestName: log.guestName,
        breakfastCount: 0,
        lunchCount: 0,
        dinnerCount: 0,
        totalCharge: 0,
      };
      if (log.mealType === 'breakfast') cur.breakfastCount += portions;
      else if (log.mealType === 'lunch') cur.lunchCount += portions;
      else if (log.mealType === 'dinner') cur.dinnerCount += portions;
      cur.totalCharge += log.totalCharge ?? 0;
      byBooking.set(log.bookingId, cur);
    }

    const perRoomRows = Array.from(byBooking.values()).sort((a, b) =>
      a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
    );

    return {
      breakfastCount,
      lunchCount,
      dinnerCount,
      totalAmount,
      perRoomRows,
    };
  }, [visibleMealHistory]);

  const summary = useMemo(() => {
    let meetingActive = 0;
    let meetingIncome = 0;
    let meetingUnpaidDue = 0;
    let diningActive = 0;
    let diningIncomeToday = 0;
    let diningTotalIncome = 0;
    let diningUnpaidDue = 0;
    let openMaint = 0;
    let maintDueToday = 0;
    let maintCost = 0;

    for (const op of operations) {
      const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
      const bal = Math.max(0, op.amount - op.paidAmount);
      if (op.kind === 'meeting_rental') {
        if (op.status === 'pending' || op.status === 'in_progress') meetingActive++;
        if (op.status !== 'cancelled') {
          meetingIncome += op.paidAmount;
          if (endDate <= today && bal > 0) meetingUnpaidDue++;
        }
      } else if (op.kind === 'dining_breakfast') {
        if (op.status === 'pending' || op.status === 'in_progress') diningActive++;
        if (op.status !== 'cancelled') {
          diningTotalIncome += op.paidAmount;
          if (op.date === today) diningIncomeToday += op.paidAmount;
          if (endDate <= today && bal > 0) {
            meetingUnpaidDue++;
            diningUnpaidDue++;
          }
        }
      } else if (op.kind === 'maintenance') {
        if (op.status === 'pending' || op.status === 'in_progress') {
          openMaint++;
          if (op.date <= today) maintDueToday++;
        }
        if (op.status !== 'cancelled') maintCost += op.amount;
      }
    }

    const servedTodayLogs = mealLogs.filter((l) => l.date === today).length;

    return {
      meetingActive,
      meetingIncome,
      meetingUnpaidDue,
      diningActive,
      diningIncomeToday,
      diningTotalIncome,
      diningUnpaidDue,
      servedTodayLogs,
      openMaint,
      maintDueToday,
      maintCost,
    };
  }, [operations, mealLogs, today]);

  const filteredOps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return [...operations]
      .filter((op) => op.kind === activeKind)
      .filter((op) => statusFilter === 'all' || op.status === statusFilter)
      .filter((op) => {
        if (!q) return true;
        return (
          op.title.toLowerCase().includes(q) ||
          op.locationOrRoom.toLowerCase().includes(q) ||
          op.customerOrAssignee.toLowerCase().includes(q) ||
          op.notes.toLowerCase().includes(q)
        );
      })
      .sort(
        (a, b) => b.date.localeCompare(a.date) || (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0)
      );
  }, [operations, activeKind, statusFilter, searchQuery]);

  const activeOps = useMemo(() => {
    const getPriority = (op: HotelOperation) => {
      const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
      const bal = Math.max(0, op.amount - op.paidAmount);
      const isUnpaidDue = op.kind !== 'maintenance' && bal > 0 && endDate <= today;
      if (isUnpaidDue) return 0;
      if (endDate < today) return 1;
      if (endDate === today) return 2;
      if (op.date === today && op.status === 'pending') return 3;
      if (op.onlineMeetingRequestId && op.status === 'pending') return 4;
      if (op.status === 'in_progress') return 5;
      return 6;
    };
    return filteredOps
      .filter((op) => op.status === 'pending' || op.status === 'in_progress')
      .sort((a, b) => {
        const pa = getPriority(a);
        const pb = getPriority(b);
        if (pa !== pb) return pa - pb;
        return a.date.localeCompare(b.date);
      });
  }, [filteredOps, today]);

  const historyOps = useMemo(
    () => filteredOps.filter((op) => op.status === 'completed' || op.status === 'cancelled'),
    [filteredOps]
  );

  async function handleSaveCentralMealPrices(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdmin || !settings) return;
    setBusy(true);
    setDiningError(null);
    try {
      await updateHotelSettings(
        {
          hotelName: settings.hotelName,
          address: settings.address,
          phone: settings.phone,
          currency: settings.currency,
          checkInTime: settings.checkInTime,
          checkOutTime: settings.checkOutTime,
          breakfastPrice: breakfastPriceInput,
          lunchPrice: lunchPriceInput,
          dinnerPrice: dinnerPriceInput,
          positionSalaries: settings.positionSalaries,
        },
        uid,
        staffUids
      );
      setPriceSavedNotice(true);
      setTimeout(() => setPriceSavedNotice(false), 2500);
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function openGuestSetup(bk: Booking) {
    const names = getDefaultDiningGuestNames(bk.guestsCount, bk.diningGuestNames);
    const exemptSet = new Set(bk.diningExemptGuests ?? []);
    const exemptIndices = names
      .map((n, idx) => (exemptSet.has(n) ? idx : -1))
      .filter((idx) => idx >= 0);
    setGsGuestNames(names);
    setGsExemptIndices(exemptIndices);
    setDiningError(null);
    setGuestSetupBooking(bk);
  }

  async function handleSaveGuestSetup(e: React.FormEvent) {
    e.preventDefault();
    if (!guestSetupBooking) return;
    const cleanedNames = getDefaultDiningGuestNames(guestSetupBooking.guestsCount, gsGuestNames);
    const exemptIdxSet = new Set(gsExemptIndices);
    const cleanedExempt = cleanedNames.filter((_, idx) => exemptIdxSet.has(idx));
    setBusy(true);
    setDiningError(null);
    try {
      await updateBookingDiningGuests(guestSetupBooking.id, cleanedNames, cleanedExempt);
      setGuestSetupBooking(null);
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function openMealPicker(bk: Booking, dateStr: string, mealType: MealType) {
    const names = getDefaultDiningGuestNames(bk.guestsCount, bk.diningGuestNames);
    const exemptSet = new Set(bk.diningExemptGuests ?? []);
    const exemptIndices = names
      .map((n, idx) => (exemptSet.has(n) ? idx : -1))
      .filter((idx) => idx >= 0);
    const existingLog = allMealLogsMap.get(`${bk.id}_${dateStr}_${mealType}`);

    let selectedIndices: number[] = [];
    if (existingLog) {
      if (existingLog.dinerNames && existingLog.dinerNames.length > 0) {
        const dinerSet = new Set(existingLog.dinerNames);
        selectedIndices = names
          .map((n, idx) => (dinerSet.has(n) ? idx : -1))
          .filter((idx) => idx >= 0);
      }
      if (selectedIndices.length === 0) {
        const count = Math.min(names.length, getMealLogPortionCount(existingLog));
        selectedIndices = Array.from({ length: count }, (_, idx) => idx);
      }
    } else {
      const nonExemptIndices = names
        .map((n, idx) => (!exemptSet.has(n) ? idx : -1))
        .filter((idx) => idx >= 0);
      selectedIndices =
        nonExemptIndices.length > 0
          ? nonExemptIndices
          : names.map((_, idx) => idx);
    }

    setMpGuestNames(names);
    setMpExemptIndices(exemptIndices);
    setMpSelectedIndices(selectedIndices);
    setDiningError(null);
    setMealPickerTarget({ booking: bk, date: dateStr, mealType });
  }

  async function handleSaveMealPicker(e: React.FormEvent) {
    e.preventDefault();
    if (!mealPickerTarget) return;
    const { booking: bk, date: dateStr, mealType } = mealPickerTarget;
    const existingLog = allMealLogsMap.get(`${bk.id}_${dateStr}_${mealType}`);
    const cleanedNames = getDefaultDiningGuestNames(bk.guestsCount, mpGuestNames);

    const exemptIdxSet = new Set(mpExemptIndices);
    const selectedIdxSet = new Set(mpSelectedIndices);
    const finalDiners = cleanedNames.filter((_, idx) => selectedIdxSet.has(idx));
    const finalExempt = cleanedNames.filter((_, idx) => exemptIdxSet.has(idx));

    const isMealFree =
      mealType === 'breakfast'
        ? Boolean(bk.freeBreakfast)
        : mealType === 'lunch'
        ? Boolean(bk.freeLunch)
        : Boolean(bk.freeDinner);
    const unitPrice =
      mealType === 'breakfast'
        ? breakfastPriceInput
        : mealType === 'lunch'
        ? lunchPriceInput
        : dinnerPriceInput;

    const paidCount = isMealFree
      ? 0
      : cleanedNames.filter((_, idx) => selectedIdxSet.has(idx) && !exemptIdxSet.has(idx)).length;

    setBusy(true);
    setDiningError(null);
    try {
      await saveRoomMealPortions({
        booking: bk,
        existingLog,
        mealType,
        date: dateStr,
        guestsCount: finalDiners.length,
        paidGuestsCount: paidCount,
        dinerNames: finalDiners,
        unitPrice,
        isFree: isMealFree,
        uid,
        userName,
        staffUids,
        diningGuestNames: cleanedNames,
        diningExemptGuests: finalExempt,
      });
      setMealPickerTarget(null);
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleClearMealFromPicker() {
    if (!mealPickerTarget) return;
    const { booking: bk, date: dateStr, mealType } = mealPickerTarget;
    const existingLog = allMealLogsMap.get(`${bk.id}_${dateStr}_${mealType}`);
    setBusy(true);
    setDiningError(null);
    try {
      if (existingLog) {
        await unserveRoomMeal({ booking: bk, mealLog: existingLog });
      }
      setMealPickerTarget(null);
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleMealCheck(bk: Booking, dateStr: string, mealType: MealType) {
    if (bk.status === 'checked_out' || bk.status === 'cancelled') return;
    if ((bk.guestsCount || 1) > 1) {
      openMealPicker(bk, dateStr, mealType);
      return;
    }
    const existingLog = allMealLogsMap.get(`${bk.id}_${dateStr}_${mealType}`);
    setBusy(true);
    setDiningError(null);
    try {
      if (existingLog) {
        await unserveRoomMeal({ booking: bk, mealLog: existingLog });
      } else {
        const guestNames = getDefaultDiningGuestNames(1, bk.diningGuestNames);
        const singleName = guestNames[0];
        const isGuestExempt = (bk.diningExemptGuests ?? []).includes(singleName);
        const isFree =
          isGuestExempt ||
          (mealType === 'breakfast'
            ? Boolean(bk.freeBreakfast)
            : mealType === 'lunch'
            ? Boolean(bk.freeLunch)
            : Boolean(bk.freeDinner));
        const unitPrice =
          mealType === 'breakfast'
            ? breakfastPriceInput
            : mealType === 'lunch'
            ? lunchPriceInput
            : dinnerPriceInput;

        await recordRoomMealServed({
          booking: bk,
          mealType,
          unitPrice,
          isFree,
          guestsCount: 1,
          paidGuestsCount: isFree ? 0 : 1,
          dinerNames: [singleName],
          date: dateStr,
          uid,
          userName,
          staffUids,
        });
      }
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleUndoMealLog(log: MealLog) {
    const linkedBooking = bookings.find((b) => b.id === log.bookingId);
    if (!linkedBooking) return;
    if (!isAdmin && (linkedBooking.status === 'checked_out' || linkedBooking.status === 'cancelled')) {
      return;
    }
    setBusy(true);
    setDiningError(null);
    try {
      await unserveRoomMeal({ booking: linkedBooking, mealLog: log });
    } catch (err) {
      setDiningError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  function resolveLocationState(rawLoc: string, kind: OperationKind) {
    const clean = rawLoc.trim();
    const opts = kind === 'maintenance' ? maintenanceLocationOptions : meetingLocationOptions;
    if (!clean) {
      return { preset: opts[0] || '__custom__', loc: opts[0] || '' };
    }
    if (opts.includes(clean)) {
      return { preset: clean, loc: clean };
    }
    const asRoomLabel = `ຫ້ອງ ${clean}`;
    if (opts.includes(asRoomLabel)) {
      return { preset: asRoomLabel, loc: asRoomLabel };
    }
    return { preset: '__custom__', loc: clean };
  }

  function openCreateModal(kind: OperationKind) {
    setEditingOp(null);
    setFormKind(kind);
    setTitle(
      kind === 'meeting_rental'
        ? 'ຈອງຫ້ອງປະຊຸມໃຫຍ່'
        : kind === 'dining_breakfast'
        ? 'ຈອງງານລ້ຽງ / ຈັດງານສະເພາະ'
        : 'ສ້ອມແປງ / ບູລະນະອຸປະກອນ'
    );
    const defaultDiningHall =
      resolvedMeetingHalls.find((h) => h.name.includes('ອາຫານ'))?.name ||
      meetingLocationOptions[0] ||
      '';
    const defaultLoc =
      kind === 'meeting_rental'
        ? meetingLocationOptions[0] || 'ຫ້ອງປະຊຸມຊັ້ນ 2'
        : kind === 'dining_breakfast'
        ? defaultDiningHall
        : maintenanceLocationOptions[0] || '';
    const resolved = resolveLocationState(defaultLoc, kind);
    const matchedHall = resolvedMeetingHalls.find((h) => h.name === resolved.loc);
    setLocationPreset(resolved.preset);
    setLocationOrRoom(resolved.loc);
    setDate(today);
    setDays(1);
    setTimeSlot(kind === 'dining_breakfast' ? '17:00 - 22:00' : '08:30 - 16:30');
    setCustomerOrAssignee('');
    setCustomerPhone('');
    setGuestsCount(kind === 'meeting_rental' ? 20 : kind === 'dining_breakfast' ? 50 : 2);
    setEventType(kind === 'dining_breakfast' ? 'banquet' : 'meeting');
    setPricingMode('room_only');
    setBanquetPricingMode(kind === 'dining_breakfast' ? 'per_table' : 'venue_only');
    const hallRate = matchedHall?.baseRatePerDay ?? 1500000;
    setRoomRatePerDay(hallRate);
    setPackageRatePerPerson(150000);
    setTablesCount(10);
    setRatePerTable(800000);
    setDrinksProvider('self');
    setDrinksFee(0);
    setBandProvider('none');
    setBandFee(0);
    const defaultAmt =
      kind === 'meeting_rental' ? hallRate : kind === 'dining_breakfast' ? 8000000 : 0;
    setAmount(defaultAmt);
    setPaidAmount(kind === 'maintenance' ? 0 : defaultAmt);
    setPaidManuallyEdited(false);
    setPaymentMethod('cash');
    setStatus(kind === 'maintenance' ? 'pending' : 'pending');
    setRecordToLedger(true);
    setNotes('');
    setIncludeSnacks(false);
    setIncludeTranslation(false);
    setTranslationProvider('self');
    setTranslationLanguage(TRANSLATION_LANGUAGE_PRESETS[0]);
    setCustomTranslationLang('');
    setTranslationRatePerDay(0);
    setDiscountMode('amount');
    setDiscountValue(0);
    setExtraServices(kind === 'dining_breakfast' ? ['ງານລ້ຽງ'] : []);
    setNewExtraServiceInput('');
    setOpsError(null);
    setShowModal(true);
  }

  function openEditModal(op: HotelOperation) {
    setOpsError(null);
    setEditingOp(op);
    setFormKind(op.kind);
    setTitle(op.title);
    const resolved = resolveLocationState(op.locationOrRoom || '', op.kind);
    setLocationPreset(op.locationOrRoom ? resolved.preset : '__custom__');
    setLocationOrRoom(op.locationOrRoom || '');
    setDate(op.date);
    setDays(op.days || 1);
    setTimeSlot(op.timeSlot);
    setCustomerOrAssignee(op.customerOrAssignee);
    setCustomerPhone(op.customerPhone);
    setGuestsCount(op.guestsCount);
    const isBanquet =
      op.kind === 'dining_breakfast' ||
      op.eventType === 'banquet' ||
      Boolean(op.extraServices?.some((s) => s.includes('ງານລ້ຽງ')));
    setEventType(isBanquet ? 'banquet' : 'meeting');
    setPricingMode(op.pricingMode || 'room_only');
    setBanquetPricingMode(op.banquetPricingMode || 'venue_only');
    setRoomRatePerDay(op.roomRatePerDay ?? op.amount);
    setPackageRatePerPerson(op.packageRatePerPerson ?? 150000);
    setTablesCount(op.tablesCount ?? 10);
    setRatePerTable(op.ratePerTable ?? 800000);
    setDrinksProvider(op.drinksProvider || 'self');
    setDrinksFee(op.drinksFee ?? 0);
    setBandProvider(op.bandProvider || 'none');
    setBandFee(op.bandFee ?? 0);
    setAmount(op.amount);
    setPaidAmount(op.paidAmount);
    setPaidManuallyEdited(true);
    setPaymentMethod(op.paymentMethod);
    setStatus(op.status);
    setRecordToLedger(false);
    setNotes(op.notes);
    setIncludeSnacks(Boolean(op.includeSnacks));
    setIncludeTranslation(Boolean(op.includeTranslation));
    setTranslationProvider(op.translationProvider || 'self');
    setTranslationRatePerDay(op.translationRatePerDay ?? 0);
    setDiscountMode(op.discountMode || 'amount');
    setDiscountValue(op.discountValue ?? op.discountAmount ?? 0);

    const savedLang = (op.translationLanguage || '').trim();
    if (!savedLang) {
      setTranslationLanguage(TRANSLATION_LANGUAGE_PRESETS[0]);
      setCustomTranslationLang('');
    } else if (TRANSLATION_LANGUAGE_PRESETS.includes(savedLang)) {
      setTranslationLanguage(savedLang);
      setCustomTranslationLang('');
    } else {
      setTranslationLanguage('__custom__');
      setCustomTranslationLang(savedLang);
    }
    setExtraServices(Array.isArray(op.extraServices) ? op.extraServices : []);
    setNewExtraServiceInput('');
    setShowModal(true);
  }

  // Handle Notification Jump (e.g. from Bell alert -> open Operations tab & edit banquet form)
  useEffect(() => {
    if (!jumpTarget) return;
    if (jumpTarget.operationId) {
      const targetOp = operations.find((o) => o.id === jumpTarget.operationId);
      if (targetOp) {
        if (!lockedKind) setActiveKind(targetOp.kind);
        openEditModal(targetOp);
      } else if (!lockedKind) {
        setActiveKind(jumpTarget.kind);
      }
    } else if (!lockedKind) {
      setActiveKind(jumpTarget.kind);
    }
    onConsumeJumpTarget?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jumpTarget?.nonce]);

  function openConfirmMeetingModal(req: OnlineMeetingRequest) {
    setConfirmMeetingTarget(req);
    setCmDays(req.days || 1);
    setCmGuests(req.guestsCount || 20);
    const isBanquet =
      req.eventType === 'banquet' || Boolean(req.extraServices?.some((s) => s.includes('ງານລ້ຽງ')));
    setCmEventType(isBanquet ? 'banquet' : 'meeting');
    setCmPricingMode(req.pricingMode || 'room_only');
    setCmBanquetMode(req.pricingMode === 'package_per_person' ? 'package_per_person' : 'venue_only');
    setCmTablesCount(Math.max(1, Math.ceil((req.guestsCount || 20) / 8)));
    setCmRatePerTable(800000);
    setCmDrinksProvider('self');
    setCmDrinksFee(0);
    setCmBandProvider('none');
    setCmBandFee(0);
    setCmRoomRate(req.roomRatePerDay || 1500000);
    setCmPkgRate(req.packageRatePerPerson || 150000);
    setCmTransProvider(req.translationProvider || 'self');
    setCmTransRate(req.translationRatePerDay || 0);
    setCmDiscountMode('amount');
    setCmDiscountVal(0);
    setCmPaidManuallyEdited(false);
    setCmPaidAmount(req.estimatedTotal || 0);
    setCmPayMethod('cash');
    setCmReplyText(
      `ຢືນຢັນການຈອງ${isBanquet ? 'ງານລ້ຽງ / ຫ້ອງຈັດງານ' : 'ຫ້ອງປະຊຸມ'}: "${req.title}" ວັນທີ ${req.date} (${req.days} ມື້, ${req.guestsCount} ຄົນ) ຂອງທ່ານ ${req.organizerName} ສຳເລັດແລ້ວ! ລະຫັດ: ${req.requestCode}`
    );
  }

  function toggleExtraService(svc: string) {
    setExtraServices((prev) => {
      const exists = prev.includes(svc);
      const next = exists ? prev.filter((item) => item !== svc) : [...prev, svc];
      if (svc === 'ງານລ້ຽງ' && !exists) {
        setEventType('banquet');
      }
      return next;
    });
  }

  function addCustomExtraService() {
    const clean = newExtraServiceInput.trim();
    if (!clean) return;
    setExtraServices((prev) => (prev.includes(clean) ? prev : [...prev, clean]));
    if (clean.includes('ງານລ້ຽງ')) {
      setEventType('banquet');
    }
    setNewExtraServiceInput('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setBusy(true);
    setOpsError(null);
    try {
      const resolvedLang = includeTranslation
        ? (translationLanguage === '__custom__'
            ? customTranslationLang.trim()
            : translationLanguage) || TRANSLATION_LANGUAGE_PRESETS[0]
        : '';

      const finalAmount = isEventOrMeetingForm ? meetingNetAmount : amount;
      const resolvedEventType: MeetingEventType =
        isEventOrMeetingForm &&
        (eventType === 'banquet' ||
          formKind === 'dining_breakfast' ||
          extraServices.some((s) => s.includes('ງານລ້ຽງ')))
          ? 'banquet'
          : 'meeting';
      const isBanquetPkg =
        resolvedEventType === 'banquet' && banquetPricingMode === 'package_per_person';

      if (editingOp) {
        await updateHotelOperationWithSync(
          editingOp,
          {
            title,
            locationOrRoom,
            date,
            days: isEventOrMeetingForm ? days : 1,
            timeSlot,
            customerOrAssignee,
            customerPhone,
            guestsCount,
            eventType: resolvedEventType,
            pricingMode: isEventOrMeetingForm ? pricingMode : 'room_only',
            banquetPricingMode:
              isEventOrMeetingForm && resolvedEventType === 'banquet'
                ? banquetPricingMode
                : 'venue_only',
            roomRatePerDay: isEventOrMeetingForm ? roomRatePerDay : 0,
            packageRatePerPerson: isEventOrMeetingForm ? packageRatePerPerson : 0,
            tablesCount:
              isEventOrMeetingForm &&
              resolvedEventType === 'banquet' &&
              banquetPricingMode === 'per_table'
                ? tablesCount
                : 0,
            ratePerTable:
              isEventOrMeetingForm &&
              resolvedEventType === 'banquet' &&
              banquetPricingMode === 'per_table'
                ? ratePerTable
                : 0,
            drinksProvider:
              isEventOrMeetingForm && resolvedEventType === 'banquet' && !isBanquetPkg
                ? drinksProvider
                : 'self',
            drinksFee:
              isEventOrMeetingForm &&
              resolvedEventType === 'banquet' &&
              !isBanquetPkg &&
              drinksProvider === 'hotel'
                ? drinksFee
                : 0,
            bandProvider:
              isEventOrMeetingForm && resolvedEventType === 'banquet' && !isBanquetPkg
                ? bandProvider
                : 'none',
            bandFee:
              isEventOrMeetingForm &&
              resolvedEventType === 'banquet' &&
              !isBanquetPkg &&
              bandProvider === 'hotel'
                ? bandFee
                : 0,
            amount: finalAmount,
            paidAmount,
            paymentMethod,
            status,
            notes,
            includeSnacks: isEventOrMeetingForm ? includeSnacks : false,
            includeTranslation: isEventOrMeetingForm ? includeTranslation : false,
            translationProvider: isEventOrMeetingForm ? translationProvider : 'self',
            translationLanguage: isEventOrMeetingForm ? resolvedLang : '',
            translationRatePerDay:
              isEventOrMeetingForm && includeTranslation && translationProvider === 'hotel'
                ? translationRatePerDay
                : 0,
            discountMode: isEventOrMeetingForm ? discountMode : 'amount',
            discountValue: isEventOrMeetingForm ? discountValue : 0,
            discountAmount: isEventOrMeetingForm ? meetingDiscountAmount : 0,
            extraServices: isEventOrMeetingForm ? extraServices : [],
          },
          { uid, userName, staffUids }
        );
      } else {
        await createHotelOperationWithSync({
          kind: formKind,
          title,
          locationOrRoom,
          date,
          days: isEventOrMeetingForm ? days : 1,
          timeSlot,
          customerOrAssignee,
          customerPhone,
          guestsCount,
          eventType: resolvedEventType,
          pricingMode: isEventOrMeetingForm ? pricingMode : 'room_only',
          banquetPricingMode:
            isEventOrMeetingForm && resolvedEventType === 'banquet'
              ? banquetPricingMode
              : 'venue_only',
          roomRatePerDay: isEventOrMeetingForm ? roomRatePerDay : 0,
          packageRatePerPerson: isEventOrMeetingForm ? packageRatePerPerson : 0,
          tablesCount:
            isEventOrMeetingForm &&
            resolvedEventType === 'banquet' &&
            banquetPricingMode === 'per_table'
              ? tablesCount
              : 0,
          ratePerTable:
            isEventOrMeetingForm &&
            resolvedEventType === 'banquet' &&
            banquetPricingMode === 'per_table'
              ? ratePerTable
              : 0,
          drinksProvider:
            isEventOrMeetingForm && resolvedEventType === 'banquet' && !isBanquetPkg
              ? drinksProvider
              : 'self',
          drinksFee:
            isEventOrMeetingForm &&
            resolvedEventType === 'banquet' &&
            !isBanquetPkg &&
            drinksProvider === 'hotel'
              ? drinksFee
              : 0,
          bandProvider:
            isEventOrMeetingForm && resolvedEventType === 'banquet' && !isBanquetPkg
              ? bandProvider
              : 'none',
          bandFee:
            isEventOrMeetingForm &&
            resolvedEventType === 'banquet' &&
            !isBanquetPkg &&
            bandProvider === 'hotel'
              ? bandFee
              : 0,
          amount: finalAmount,
          paidAmount,
          paymentMethod,
          status,
          recordToLedger,
          notes,
          includeSnacks: isEventOrMeetingForm ? includeSnacks : false,
          includeTranslation: isEventOrMeetingForm ? includeTranslation : false,
          translationProvider: isEventOrMeetingForm ? translationProvider : 'self',
          translationLanguage: isEventOrMeetingForm ? resolvedLang : '',
          translationRatePerDay:
            isEventOrMeetingForm && includeTranslation && translationProvider === 'hotel'
              ? translationRatePerDay
              : 0,
          discountMode: isEventOrMeetingForm ? discountMode : 'amount',
          discountValue: isEventOrMeetingForm ? discountValue : 0,
          discountAmount: isEventOrMeetingForm ? meetingDiscountAmount : 0,
          extraServices: isEventOrMeetingForm ? extraServices : [],
          uid,
          userName,
          staffUids,
        });
      }
      setShowModal(false);
    } catch (err) {
      setOpsError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleQuickStatus(op: HotelOperation, nextStatus: OperationStatus) {
    setBusy(true);
    setOpsError(null);
    try {
      await updateHotelOperationWithSync(op, { status: nextStatus }, { uid, userName, staffUids });
    } catch (err) {
      setOpsError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleAddPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget || payDelta <= 0) return;
    setBusy(true);
    setOpsError(null);
    try {
      await updateHotelOperationWithSync(
        payTarget,
        {
          addPaymentDelta: payDelta,
          paymentMethod: payMethod,
        },
        { uid, userName, staffUids }
      );
      setPayTarget(null);
      setPayDelta(0);
    } catch (err) {
      setOpsError(formatActionError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">
            {lockedKind === 'dining_breakfast'
              ? 'ອາຫານ & ງານລ້ຽງ'
              : lockedKind === 'meeting_rental'
              ? 'ຫ້ອງປະຊຸມ & ການເຊົ່າ'
              : lockedKind === 'maintenance'
              ? 'ບູລະນະ & ສ້ອມແປງ'
              : 'ຈັດການຫ້ອງປະຊຸມ · ຫ້ອງອາຫານ & ອາຫານປະຈຳວັນ · ສ້ອມແປງ'}
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            {lockedKind === 'dining_breakfast'
              ? 'ກຳນົດລາຄາອາຫານ, ເຊັກຫ້ອງອາຫານປະຈຳວັນ (ເຊົ້າ/ສວຍ/ແລງ · ລວມບິນ Check-Out) ແລະ ຈັດການງານລ້ຽງ'
              : lockedKind === 'meeting_rental'
              ? 'ບໍລິຫານການຈອງຫ້ອງປະຊຸມ, ການເຊົ່າສະຖານທີ່, ຄຳຂໍຈອງອອນລາຍ ແລະ ຕິດຕາມການຊຳລະ'
              : lockedKind === 'maintenance'
              ? 'ຕິດຕາມລາຍການແຈ້ງບູລະນະ, ການສ້ອມແປງຫ້ອງພັກ/ອຸປະກອນ ແລະ ຄ່າໃຊ້ຈ່າຍ'
              : 'ບໍລິຫານງານຫ້ອງປະຊຸມ, ຈັດການອາຫານເຊົ້າ-ສວຍ-ແລງ (ລວມບິນ Check-Out) ແລະ ງານບູລະນະສ້ອມແປງ'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => openCreateModal(activeKind)}
          className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-teal-700 text-white text-xs font-semibold rounded-xl hover:bg-teal-800 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>
            {activeKind === 'meeting_rental'
              ? 'ເພີ່ມການຈອງຫ້ອງປະຊຸມ / ການເຊົ່າ'
              : activeKind === 'dining_breakfast'
              ? 'ບັນທຶກງານລ້ຽງ / ຈອງງານສະເພາະ'
              : 'ແຈ້ງບູລະນະ / ສ້ອມແປງໃໝ່'}
          </span>
        </button>
      </div>

      {opsError && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-2">
          <span>{opsError}</span>
          <button
            type="button"
            onClick={() => setOpsError(null)}
            className="text-[11px] font-semibold underline cursor-pointer shrink-0"
          >
            ປິດ
          </button>
        </div>
      )}

      {/* Focused Soft-Gradient KPI Summary Cards */}
      {lockedKind === 'dining_breakfast' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-amber-900/80 mb-1.5">
              <span>ກິນອາຫານແລ້ວມື້ນີ້</span>
              <Coffee className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.servedTodayLogs} ຄັ້ງ ({activeDiningBookings.length} ຫ້ອງພັກ)
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ລໍຖ້າເສີບ: ເຊົ້າ {kitchenHeadcounts.bGuests} · ສວຍ {kitchenHeadcounts.lGuests} · ແລງ{' '}
              {kitchenHeadcounts.dGuests} ຄົນ
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-emerald-900/80 mb-1.5">
              <span>ລາຍຮັບຫ້ອງອາຫານ &amp; ງານລ້ຽງມື້ນີ້</span>
              <UtensilsCrossed className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg font-bold font-mono text-emerald-800 tabular-nums">
              {formatMoney(summary.diningIncomeToday, currency)}
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ຄ່າອາຫານຫ້ອງພັກຈະຄິດໄລ່ລວມຕອນ Check-Out
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/80 via-white to-amber-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-rose-900/80 mb-1.5">
              <span>ງານລ້ຽງ &amp; ຈັດງານສະເພາະ</span>
              <PartyPopper className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.diningActive} ລາຍການກຳລັງດຳເນີນ
            </div>
            <div className="text-[11px] text-emerald-800 font-mono mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
              <span>ລາຍຮັບລວມ {formatMoney(summary.diningTotalIncome, currency)}</span>
              {summary.diningUnpaidDue > 0 && (
                <span className="text-rose-700 font-sans font-bold">
                  · {summary.diningUnpaidDue} ຮອດມື້ຊຳລະ
                </span>
              )}
            </div>
          </div>
        </div>
      ) : lockedKind === 'meeting_rental' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/90 via-white to-emerald-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-teal-900/80 mb-1.5">
              <span>ຫ້ອງປະຊຸມ &amp; ການເຊົ່າ</span>
              <Building2 className="w-4 h-4 text-teal-700" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.meetingActive} ລາຍການກຳລັງດຳເນີນ
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ລາຍການຈອງ ແລະ ກຳລັງດຳເນີນງານ
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-emerald-900/80 mb-1.5">
              <span>ລາຍຮັບຫ້ອງປະຊຸມລວມ</span>
              <Wallet className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg font-bold font-mono text-emerald-800 tabular-nums">
              {formatMoney(summary.meetingIncome, currency)}
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              {summary.meetingUnpaidDue > 0 ? (
                <span className="text-rose-700 font-semibold">
                  {summary.meetingUnpaidDue} ລາຍການຮອດມື້ຊຳລະ / ຄ້າງຈ່າຍ
                </span>
              ) : (
                'ຍອດຮັບເຂົ້າບັນຊີແລ້ວ'
              )}
            </div>
          </div>

          <div className="rounded-xl border border-fuchsia-200 bg-gradient-to-br from-fuchsia-50/90 via-white to-purple-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-fuchsia-900/80 mb-1.5">
              <span>ຄຳຂໍຈອງອອນລາຍ</span>
              <Globe className="w-4 h-4 text-fuchsia-600" />
            </div>
            <div className="text-lg font-bold font-mono text-fuchsia-950 tabular-nums">
              {pendingOnlineMeetings.length} ຄຳຂໍລໍຖ້າຢືນຢັນ
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ກວດສອບ ແລະ ກົດຢືນຢັນເພື່ອອອກບິນຈອງ
            </div>
          </div>
        </div>
      ) : lockedKind === 'maintenance' ? (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-orange-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-amber-900/80 mb-1.5">
              <span>ງານບູລະນະ &amp; ສ້ອມແປງຄ້າງ</span>
              <Wrench className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.openMaint} ງານຄ້າງ
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ລໍຖ້າສ້ອມແປງ ຫຼື ກຳລັງດຳເນີນການ
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/90 via-white to-red-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-rose-900/80 mb-1.5">
              <span>ຮອດກຳນົດມື້ສຳເລັດ</span>
              <Bell className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-bold font-mono text-rose-800 tabular-nums">
              {summary.maintDueToday} ງານ
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ກົດ &quot;ສຳເລັດ&quot; ເມື່ອສ້ອມແປງແລ້ວ
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 via-white to-rose-50/50 p-4">
            <div className="flex items-center justify-between text-xs text-slate-700 mb-1.5">
              <span>ຄ່າໃຊ້ຈ່າຍບູລະນະລວມ</span>
              <Wallet className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-bold font-mono text-rose-700 tabular-nums">
              {formatMoney(summary.maintCost, currency)}
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ລວມຄ່າອຸປະກອນ ແລະ ຄ່າຊ່າງທັງໝົດ
            </div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
          <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/90 via-white to-emerald-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-teal-900/80 mb-1.5">
              <span>ຫ້ອງປະຊຸມ &amp; ການເຊົ່າ</span>
              <Building2 className="w-4 h-4 text-teal-700" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.meetingActive} ລາຍການກຳລັງດຳເນີນ
            </div>
            <div className="text-[11px] text-emerald-800 font-mono mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
              <span>ລາຍຮັບລວມ {formatMoney(summary.meetingIncome, currency)}</span>
              {pendingOnlineMeetings.length > 0 && (
                <span className="text-fuchsia-700 font-sans font-semibold">
                  · {pendingOnlineMeetings.length} ຄຳຂໍອອນລາຍ
                </span>
              )}
              {summary.meetingUnpaidDue > 0 && (
                <span className="text-rose-700 font-sans font-bold">
                  · {summary.meetingUnpaidDue} ຮອດມື້ຊຳລະ
                </span>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/90 via-white to-yellow-50/80 p-4">
            <div className="flex items-center justify-between text-xs text-amber-900/80 mb-1.5">
              <span>ກິນອາຫານແລ້ວມື້ນີ້</span>
              <Coffee className="w-4 h-4 text-amber-600" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.servedTodayLogs} ຄັ້ງ ({activeDiningBookings.length} ຫ້ອງພັກ)
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ລໍຖ້າເສີບ: ເຊົ້າ {kitchenHeadcounts.bGuests} · ສວຍ {kitchenHeadcounts.lGuests} · ແລງ{' '}
              {kitchenHeadcounts.dGuests} ຄົນ
            </div>
          </div>

          <div className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/90 via-white to-sky-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-emerald-900/80 mb-1.5">
              <span>ລາຍຮັບຫ້ອງອາຫານມື້ນີ້</span>
              <UtensilsCrossed className="w-4 h-4 text-emerald-600" />
            </div>
            <div className="text-lg font-bold font-mono text-emerald-800 tabular-nums">
              {formatMoney(summary.diningIncomeToday, currency)}
            </div>
            <div className="text-[11px] text-slate-600 mt-1">
              ຄ່າອາຫານຫ້ອງພັກຈະຄິດໄລ່ລວມຕອນ Check-Out
            </div>
          </div>

          <div className="rounded-xl border border-rose-200 bg-gradient-to-br from-rose-50/90 via-white to-orange-50/70 p-4">
            <div className="flex items-center justify-between text-xs text-rose-900/80 mb-1.5">
              <span>ງານບູລະນະ &amp; ສ້ອມແປງ</span>
              <Wrench className="w-4 h-4 text-rose-600" />
            </div>
            <div className="text-lg font-bold font-mono text-slate-900 tabular-nums">
              {summary.openMaint} ງານຄ້າງ
            </div>
            <div className="text-[11px] text-rose-800 font-mono mt-1 tabular-nums flex flex-wrap items-center gap-x-2">
              <span>ຄ່າໃຊ້ຈ່າຍລວມ {formatMoney(summary.maintCost, currency)}</span>
              {summary.maintDueToday > 0 && (
                <span className="text-rose-700 font-sans font-bold">
                  · {summary.maintDueToday} ຮອດມື້ສຳເລັດ
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tabs (shown only when unlocked) + Search & Status Filter */}
      <div className="bg-white border border-slate-200 rounded-xl p-2.5 flex flex-wrap items-center justify-between gap-3">
        {lockedKind ? (
          <div className="flex items-center gap-2 px-1.5 text-xs font-semibold text-teal-950">
            {lockedKind === 'dining_breakfast' ? (
              <>
                <UtensilsCrossed className="w-4 h-4 text-amber-600" />
                <span>ຫ້ອງອາຫານ &amp; ອາຫານປະຈຳວັນ (ເຊົ້າ/ສວຍ/ແລງ) + ງານລ້ຽງ</span>
              </>
            ) : lockedKind === 'meeting_rental' ? (
              <>
                <Building2 className="w-4 h-4 text-teal-700" />
                <span>
                  {pendingOnlineMeetings.length > 0
                    ? `ຫ້ອງປະຊຸມ & ການເຊົ່າ (${pendingOnlineMeetings.length} ຄຳຂໍໃໝ່)`
                    : 'ຫ້ອງປະຊຸມ & ການເຊົ່າຕ່າງໆ'}
                </span>
              </>
            ) : (
              <>
                <Wrench className="w-4 h-4 text-rose-600" />
                <span>ບູລະນະ &amp; ສ້ອມແປງ</span>
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                {
                  key: 'meeting_rental',
                  label:
                    pendingOnlineMeetings.length > 0
                      ? `ຫ້ອງປະຊຸມ & ການເຊົ່າ (${pendingOnlineMeetings.length} ໃໝ່)`
                      : 'ຫ້ອງປະຊຸມ & ການເຊົ່າຕ່າງໆ',
                  icon: Building2,
                },
                {
                  key: 'dining_breakfast',
                  label: 'ຫ້ອງອາຫານ & ອາຫານປະຈຳວັນ (ເຊົ້າ/ສວຍ/ແລງ)',
                  icon: UtensilsCrossed,
                },
                {
                  key: 'maintenance',
                  label: 'ບູລະນະ & ສ້ອມແປງ',
                  icon: Wrench,
                },
              ] as { key: OperationKind; label: string; icon: typeof Building2 }[]
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeKind === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveKind(tab.key)}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-all cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-400 text-teal-950'
                      : 'border-transparent text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ຄົ້ນຫາຊື່, ຫ້ອງ, ລາຍການ..."
              className="pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-teal-600"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | OperationStatus)}
            className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white text-slate-700"
          >
            <option value="all">ທຸກສະຖານະ</option>
            {Object.entries(OPERATION_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Pending Online Meeting Requests (when on meeting_rental tab) */}
      {activeKind === 'meeting_rental' && lastConfirmedMeetingWa && (() => {
        const waHref = buildWhatsAppUrl(
          lastConfirmedMeetingWa.phone,
          lastConfirmedMeetingWa.message
        );
        return (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-emerald-950">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                <span>
                  ຢືນຢັນການຈອງ <strong>{lastConfirmedMeetingWa.title}</strong> ສຳລັບທ່ານ{' '}
                  <strong>{lastConfirmedMeetingWa.name}</strong> ສຳເລັດແລ້ວ!
                </span>
              </div>
              <div className="text-[11px] text-emerald-800 pl-6">
                ກົດປຸ່ມ WhatsApp ເພື່ອເປີດຫ້ອງສົນທະນາໄປຫາເບີລູກຄ້າໂດຍກົງ (ພ້ອມຂໍ້ຄວາມພິມໄວ້ແລ້ວ) ຫຼື ກົດຄັດລອກຂໍ້ຄວາມ
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(lastConfirmedMeetingWa.message);
                  setCopiedWaNotice(true);
                  setTimeout(() => setCopiedWaNotice(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-900 font-semibold rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedWaNotice ? 'ຄັດລອກແລ້ວ ✓' : 'ຄັດລອກຂໍ້ຄວາມ'}</span>
              </button>
              {waHref && (
                <a
                  href={waHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 text-white font-semibold rounded-lg hover:bg-emerald-700"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>ສົ່ງ WhatsApp ຫາລູກຄ້າ</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setLastConfirmedMeetingWa(null)}
                className="text-emerald-800 hover:text-emerald-950 font-semibold px-2 py-1 cursor-pointer"
              >
                ປິດ
              </button>
            </div>
          </div>
        );
      })()}

      {activeKind === 'meeting_rental' && pendingOnlineMeetings.length > 0 && (
        <section className="rounded-2xl border-2 border-fuchsia-300 bg-gradient-to-br from-fuchsia-50 via-pink-50/60 to-purple-50 p-4 sm:p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-fuchsia-950 font-semibold text-sm">
              <Globe className="w-4 h-4 text-fuchsia-700" />
              <span>ຄຳຂໍຈອງຫ້ອງປະຊຸມອອນລາຍລໍຖ້າຢືນຢັນ ({pendingOnlineMeetings.length})</span>
            </div>
            <span className="text-xs text-fuchsia-800">
              ກວດສອບລາຍລະອຽດ, ປັບລາຄາ/ສ່ວນຫຼຸດ ແລ້ວກົດຢືນຢັນເພື່ອສ້າງລາຍການຈອງ
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-3.5 gap-y-9 pt-7">
            {pendingOnlineMeetings.map((req) => {
              const reqHHMM = formatTimestampHHMM(req.createdAt);
              return (
              <div
                key={req.id}
                className="relative bg-white border-2 border-fuchsia-400 rounded-xl p-4 flex flex-col justify-between gap-3 text-xs"
              >
                <span className="pointer-events-none absolute -top-7 right-1.5 z-10 inline-flex items-center gap-1.5 text-xs sm:text-sm leading-none font-extrabold text-rose-600 whitespace-nowrap floating-bell-label">
                  <Bell className="w-5 h-5 text-rose-600 fill-rose-100 animate-bell-ring shrink-0" />
                  <span>{reqHHMM ? `ຈອງອອນລາຍ ${reqHHMM}` : 'ຈອງອອນລາຍ'}</span>
                </span>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-fuchsia-950">{req.title}</span>
                    <span className="font-mono text-[11px] text-fuchsia-700">[{req.requestCode}]</span>
                  </div>
                  <div className="text-slate-700">
                    ຜູ້ຈອງ: <strong>{req.organizerName}</strong>
                    {req.organizerPhone && (
                      <span className="font-mono text-slate-500 ml-2">{req.organizerPhone}</span>
                    )}
                  </div>
                  <div className="font-mono text-slate-700 tabular-nums">
                    {req.date} · {req.days} ມື້ · {req.timeSlot} · {req.guestsCount} ຄົນ ·{' '}
                    {req.locationOrRoom}
                  </div>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {(req.eventType === 'banquet' ||
                      req.extraServices?.some((s) => s.includes('ງານລ້ຽງ'))) && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-900 text-[11px] font-bold">
                        <PartyPopper className="w-3 h-3" />
                        <span>ງານລ້ຽງ (Banquet)</span>
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded bg-teal-50 border border-teal-200 text-teal-900 text-[11px] font-medium">
                      {req.pricingMode === 'package_per_person'
                        ? 'ເພັກເກັດ/ຄົນ/ມື້ (ມີອາຫານວ່າງ)'
                        : 'ເໝົາຫ້ອງຕໍ່ມື້'}
                    </span>
                    {req.includeTranslation && (
                      <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-900 text-[11px] font-medium">
                        ແປພາສາ ({req.translationLanguage}) ·{' '}
                        {req.translationProvider === 'hotel' ? 'ໂຮງແຮມຊອກໃຫ້' : 'ຊອກເອງ'}
                      </span>
                    )}
                  </div>
                  {req.notes && (
                    <div className="text-[11px] text-slate-600 bg-slate-50 px-2.5 py-1.5 rounded-md">
                      ໝາຍເຫດ: {req.notes}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-fuchsia-100">
                  <div className="font-mono font-bold text-slate-900 tabular-nums">
                    ຄາດຄະເນ: {formatMoney(req.estimatedTotal, currency)}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true);
                        setOpsError(null);
                        try {
                          await rejectOnlineMeetingRequest({
                            request: req,
                            replyMessage: `ຂໍອະໄພ: ຫ້ອງປະຊຸມບໍ່ວ່າງໃນວັນທີ ${req.date}.`,
                            staffUids,
                          });
                        } catch (err) {
                          setOpsError(formatActionError(err));
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="px-3 py-1.5 border border-rose-200 text-rose-700 font-medium rounded-lg hover:bg-rose-50 cursor-pointer"
                    >
                      ປະຕິເສດ
                    </button>
                    <button
                      type="button"
                      onClick={() => openConfirmMeetingModal(req)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white font-semibold rounded-lg hover:from-fuchsia-800 hover:to-purple-800 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ກວດສອບ &amp; ຢືນຢັນ</span>
                    </button>
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Dining & Daily Meals Tab */}
      {activeKind === 'dining_breakfast' && (
        <div className="space-y-5">
          {diningError && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 flex items-center justify-between gap-2">
              <span>{diningError}</span>
              <button
                type="button"
                onClick={() => setDiningError(null)}
                className="text-rose-700 hover:text-rose-950 font-semibold cursor-pointer shrink-0"
              >
                ປິດ
              </button>
            </div>
          )}
          {/* 1. Centralized Meal Price Settings (Single point of truth) */}
          <form
            onSubmit={(e) => void handleSaveCentralMealPrices(e)}
            className="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-50/70 via-white to-amber-50/50 p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  ກຳນົດລາຄາອາຫານມາດຕະຖານ (ຈຸດດຽວທົ່ວໂຮງແຮມ · ຕໍ່ຄົນ/ຄາບ)
                </h3>
                <p className="text-[11px] text-slate-600">
                  ລາຄາອາຫານເຫຼົ່ານີ້ຈະສະແດງໃນບຼັອກຫ້ອງອາຫານດ້ານລຸ່ມ ແລະ ໄປສະສົມເຂົ້າບິນຫ້ອງພັກກ່ອນ Check-Out (ຍົກເວັ້ນຫ້ອງທີ່ຕິກ &quot;ຟຣີ&quot;)
                </p>
              </div>
              {priceSavedNotice && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>ບັນທຶກລາຄາແລ້ວ</span>
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                  ລາຄາອາຫານເຊົ້າ (ຕໍ່ຄົນ)
                </label>
                <FormattedNumberInput
                  min={0}
                  disabled={!isAdmin}
                  allowDecimal={currency === 'USD'}
                  value={breakfastPriceInput}
                  onChange={setBreakfastPriceInput}
                  className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white font-mono tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-teal-900 mb-1">
                  ລາຄາອາຫານທ່ຽງ / ສວຍ (ຕໍ່ຄົນ)
                </label>
                <FormattedNumberInput
                  min={0}
                  disabled={!isAdmin}
                  allowDecimal={currency === 'USD'}
                  value={lunchPriceInput}
                  onChange={setLunchPriceInput}
                  className="w-full px-3 py-2 text-sm border border-teal-300 rounded-lg bg-white font-mono tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-indigo-900 mb-1">
                  ລາຄາອາຫານແລງ (ຕໍ່ຄົນ)
                </label>
                <FormattedNumberInput
                  min={0}
                  disabled={!isAdmin}
                  allowDecimal={currency === 'USD'}
                  value={dinnerPriceInput}
                  onChange={setDinnerPriceInput}
                  className="w-full px-3 py-2 text-sm border border-indigo-300 rounded-lg bg-white font-mono tabular-nums disabled:bg-slate-100"
                />
              </div>
              <div>
                {isAdmin ? (
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full px-4 py-2 bg-teal-700 text-white text-xs font-semibold rounded-lg hover:bg-teal-800 cursor-pointer disabled:opacity-50"
                  >
                    {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຄາອາຫານ'}
                  </button>
                ) : (
                  <div className="text-[11px] text-slate-500 py-2">
                    ລາຄາມາດຕະຖານ (Admin ເປັນຜູ້ກຳນົດ)
                  </div>
                )}
              </div>
            </div>
          </form>

          {/* 2. Daily Meal Checklist (Morning-after rule + Clear Meal Prices & Check-Out Total) */}
          <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50/75 via-white to-teal-50/50 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <UtensilsCrossed className="w-5 h-5 text-amber-700" />
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    ບັດອາຫານ &amp; ລາຍຊື່ຫ້ອງທີ່ກິນອາຫານປະຈຳວັນ (ເຊົ້າ / ສວຍ / ແລງ) — ສະເພາະຫ້ອງທີ່ Check-In ແລ້ວ
                  </h3>
                  <p className="text-[11px] text-slate-600">
                    ບັດອາຫານຈະອອກໃຫ້ຫຼັງຈາກຫ້ອງ <strong>Check-In ເຂົ້າພັກແລ້ວ</strong> ເທົ່ານັ້ນ (ມື້ເຂົ້າເສີບ ສວຍ &amp; ແລງ · ມື້ອອກເສີບ ເຊົ້າ &amp; ສວຍ) · ກົດ &quot;ກິນແລ້ວ&quot; ເພື່ອບັນທຶກລົງບິນ
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1 text-xs">
                  <CalendarDays className="w-3.5 h-3.5 text-slate-500" />
                  <input
                    type="date"
                    value={selectedDiningDate}
                    onChange={(e) => setSelectedDiningDate(e.target.value)}
                    className="font-mono text-xs text-slate-800 focus:outline-none"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showAllCheckedInRooms}
                    onChange={(e) => setShowAllCheckedInRooms(e.target.checked)}
                  />
                  <span>ສະແດງທຸກຫ້ອງທີ່ Check-In ແລ້ວ ({activeDiningBookings.length})</span>
                </label>
                <button
                  type="button"
                  onClick={() => setShowClosedDiningCards((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium border cursor-pointer ${
                    showClosedDiningCards
                      ? 'bg-slate-800 text-white border-slate-800'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>ປະຫວັດຫ້ອງທີ່ປິດ ({closedChecklistRooms.length})</span>
                </button>
              </div>
            </div>

            {/* Kitchen Headcount Summary */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <button
                type="button"
                onClick={() => setMealTypeFilter('all')}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  mealTypeFilter === 'all'
                    ? 'bg-gradient-to-br from-slate-100 to-teal-50 border-teal-500'
                    : 'bg-white border-slate-200 hover:border-teal-300'
                }`}
              >
                <div className="text-[11px] text-slate-600">ຫ້ອງພັກທີ່ກຳລັງໃຊ້ບໍລິການ</div>
                <div className="text-sm font-bold font-mono text-slate-900 mt-0.5 tabular-nums">
                  {activeChecklistRooms.length} ຫ້ອງ
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMealTypeFilter('breakfast')}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  mealTypeFilter === 'breakfast'
                    ? 'bg-gradient-to-br from-amber-100 to-yellow-50 border-amber-500'
                    : 'bg-gradient-to-br from-amber-50/60 to-white border-amber-200 hover:border-amber-400'
                }`}
              >
                <div className="text-[11px] text-amber-900 font-medium">
                  ອາຫານເຊົ້າ ({formatMoney(breakfastPriceInput, currency)}/ຄົນ)
                </div>
                <div className="text-sm font-bold font-mono text-amber-950 mt-0.5 tabular-nums">
                  {kitchenHeadcounts.bRooms} ຫ້ອງ · {kitchenHeadcounts.bGuests} ຄົນ
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMealTypeFilter('lunch')}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  mealTypeFilter === 'lunch'
                    ? 'bg-gradient-to-br from-teal-100 to-emerald-50 border-teal-500'
                    : 'bg-gradient-to-br from-teal-50/60 to-white border-teal-200 hover:border-teal-400'
                }`}
              >
                <div className="text-[11px] text-teal-900 font-medium">
                  ອາຫານທ່ຽງ ({formatMoney(lunchPriceInput, currency)}/ຄົນ)
                </div>
                <div className="text-sm font-bold font-mono text-teal-950 mt-0.5 tabular-nums">
                  {kitchenHeadcounts.lRooms} ຫ້ອງ · {kitchenHeadcounts.lGuests} ຄົນ
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMealTypeFilter('dinner')}
                className={`text-left rounded-xl border p-3 transition-all cursor-pointer ${
                  mealTypeFilter === 'dinner'
                    ? 'bg-gradient-to-br from-indigo-100 to-sky-50 border-indigo-500'
                    : 'bg-gradient-to-br from-indigo-50/60 to-white border-indigo-200 hover:border-indigo-400'
                }`}
              >
                <div className="text-[11px] text-indigo-900 font-medium">
                  ອາຫານແລງ ({formatMoney(dinnerPriceInput, currency)}/ຄົນ)
                </div>
                <div className="text-sm font-bold font-mono text-indigo-950 mt-0.5 tabular-nums">
                  {kitchenHeadcounts.dRooms} ຫ້ອງ · {kitchenHeadcounts.dGuests} ຄົນ
                </div>
              </button>
            </div>

            {activeChecklistRooms.length === 0 ? (
              <div className="bg-white border border-amber-100 rounded-xl p-6 text-center text-xs text-slate-500">
                {closedChecklistRooms.length > 0
                  ? `ຫ້ອງອາຫານທັງໝົດ (${closedChecklistRooms.length} ຫ້ອງ) ຖືກປິດໄປໄວ້ໃນປະຫວັດແລ້ວ — ກົດປຸ່ມ "ປະຫວັດຫ້ອງທີ່ປິດ" ເພື່ອເບິ່ງ ຫຼື ເປີດຄືນ`
                  : 'ຍັງບໍ່ມີຫ້ອງທີ່ Check-In ແລ້ວໝາຍການກິນອາຫານໃນຂະນະນີ້ (ໝາຍເຫດ: ບັດອາຫານຈະສະແດງອັດຕະໂນມັດຫຼັງຈາກຫ້ອງ Check-In ເຂົ້າພັກແລ້ວ · ຫຼື ຕິກ "ສະແດງທຸກຫ້ອງທີ່ Check-In ແລ້ວ")'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                {activeChecklistRooms.map(
                  ({
                    bk,
                    stayDates,
                    wantsBreakfast,
                    wantsLunch,
                    wantsDinner,
                    counts,
                  }) => {
                    const gCount = Math.max(1, bk.guestsCount || 1);
                    const guestNames = getDefaultDiningGuestNames(gCount, bk.diningGuestNames);
                    const exemptSet = new Set(
                      (bk.diningExemptGuests ?? []).map((n) => n.trim()).filter(Boolean)
                    );
                    const payingGuestCount = Math.max(
                      0,
                      guestNames.filter((n) => !exemptSet.has(n)).length
                    );
                    const effectiveEstimateGuests =
                      exemptSet.size > 0 ? payingGuestCount : gCount;
                    const bkMealSummary =
                      gCount > 1 ? summarizeBookingMeals(bk, mealLogs) : null;
                    const bTotal = bk.freeBreakfast
                      ? 0
                      : breakfastPriceInput * effectiveEstimateGuests;
                    const lTotal = bk.freeLunch ? 0 : lunchPriceInput * effectiveEstimateGuests;
                    const dTotal = bk.freeDinner ? 0 : dinnerPriceInput * effectiveEstimateGuests;
                    const mealChargesAcc = bk.mealCharges ?? 0;

                    const logTodayB = allMealLogsMap.get(`${bk.id}_${selectedDiningDate}_breakfast`);
                    const logTodayL = allMealLogsMap.get(`${bk.id}_${selectedDiningDate}_lunch`);
                    const logTodayD = allMealLogsMap.get(`${bk.id}_${selectedDiningDate}_dinner`);

                    const todayBValue = logTodayB
                      ? logTodayB.totalCharge
                      : wantsBreakfast && isBreakfastEligibleOnDate(bk, selectedDiningDate)
                      ? bTotal
                      : 0;
                    const todayLValue = logTodayL
                      ? logTodayL.totalCharge
                      : wantsLunch && isLunchEligibleOnDate(bk, selectedDiningDate)
                      ? lTotal
                      : 0;
                    const todayDValue = logTodayD
                      ? logTodayD.totalCharge
                      : wantsDinner && isDinnerEligibleOnDate(bk, selectedDiningDate)
                      ? dTotal
                      : 0;
                    const todayMealTotal = todayBValue + todayLValue + todayDValue;
                    const isCheckoutOverdue = bk.checkOutDate < today;
                    const isCheckoutToday = bk.checkOutDate === today;
                    const isCheckoutDue = isCheckoutOverdue || isCheckoutToday;

                    return (
                      <div
                        key={bk.id}
                        className={`min-w-0 rounded-xl p-2.5 flex flex-col justify-between gap-1.5 ${
                          isCheckoutOverdue
                            ? 'border-2 border-rose-700 bg-gradient-to-br from-rose-200 via-orange-100 to-amber-100 ring-1 ring-rose-400 shadow-sm'
                            : isCheckoutToday
                            ? 'border-2 border-amber-700 bg-gradient-to-br from-amber-200/90 via-orange-100/90 to-amber-100 ring-1 ring-amber-400 shadow-sm'
                            : 'border border-amber-300 bg-gradient-to-br from-white via-amber-50/35 to-teal-50/35 shadow-2xs'
                        }`}
                      >
                        {/* Compact Room Card Header */}
                        <div className="space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <div className="flex items-center gap-1 min-w-0">
                              <span className="font-mono font-bold text-xs text-slate-950 shrink-0">
                                ຫ້ອງ {bk.roomNumber}
                              </span>
                              <span
                                className={`px-1 py-0.5 rounded text-[9px] font-semibold shrink-0 ${
                                  bk.status === 'checked_in'
                                    ? 'bg-sky-100 text-sky-900'
                                    : 'bg-amber-100 text-amber-900'
                                }`}
                              >
                                {bk.status === 'checked_in' ? 'ພັກຢູ່' : 'ຈອງ'}
                              </span>
                              {isCheckoutDue && (
                                <span
                                  className={`px-1 py-0.5 rounded text-[9px] font-bold text-white shrink-0 ${
                                    isCheckoutOverdue ? 'bg-rose-700' : 'bg-amber-700'
                                  }`}
                                >
                                  {isCheckoutOverdue ? 'ກາຍມື້ອອກ' : 'ຮອດມື້ອອກ'}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openGuestSetup(bk)}
                                title="ຕັ້ງຄ່າຊື່ຜູ້ພັກ & ໝາຍລູກນ້ອຍ/ຜູ້ທີ່ບໍ່ຄິດເງິນອາຫານ"
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-amber-100 text-slate-800 border border-slate-200 hover:border-amber-300 font-mono text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Users className="w-2.5 h-2.5 text-slate-600" />
                                <span>
                                  {exemptSet.size > 0
                                    ? `${payingGuestCount}/${gCount} ຄົນ`
                                    : `${gCount} ຄົນ`}
                                </span>
                              </button>
                              <button
                                type="button"
                                disabled={busy}
                                title="ປິດຫ້ອງນີ້ອອກຈາກໜ້າປັດຈຸບັນ (ຍັງເກັບປະຫວັດ ແລະ ຍອດບິນໄວ້)"
                                onClick={async () => {
                                  setBusy(true);
                                  setDiningError(null);
                                  try {
                                    await setBookingDiningChecklistClosed(bk.id, true);
                                  } catch (err) {
                                    setDiningError(formatActionError(err));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                                className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-100 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                              >
                                <Archive className="w-2.5 h-2.5" />
                                <span>ປິດອອກ</span>
                              </button>
                            </div>
                          </div>

                          <div className="flex items-center justify-between gap-1.5 text-[11px]">
                            <span className="font-medium text-slate-800 truncate">
                              {bk.guestName}
                            </span>
                            <span className="text-[10px] font-mono text-slate-500 shrink-0 tabular-nums">
                              {formatShortDM(bk.checkInDate)}→{formatShortDM(bk.checkOutDate)}
                            </span>
                          </div>
                        </div>

                        {/* Compact Multi-Day Per-Meal Check-off Matrix (toggles integrated into header) */}
                        <div className="rounded-lg border border-stone-200 bg-white overflow-hidden">
                          <div className="grid grid-cols-[36px_repeat(3,minmax(0,1fr))] items-center gap-0.5 bg-slate-50 border-b border-stone-200 text-[10px] font-bold px-1 py-1">
                            <span className="text-slate-600">ວັນທີ</span>
                            <label
                              className="inline-flex items-center justify-center gap-0.5 text-amber-900 cursor-pointer select-none min-w-0"
                              title="ເປີດ/ປິດ ບັດອາຫານເຊົ້າ"
                            >
                              <input
                                type="checkbox"
                                className="w-2.5 h-2.5 accent-amber-600 cursor-pointer shrink-0"
                                disabled={busy}
                                checked={wantsBreakfast}
                                onChange={async (e) => {
                                  const checked = e.target.checked;
                                  setDiningError(null);
                                  setBusy(true);
                                  try {
                                    await updateBookingMeals(bk.id, {
                                      includeBreakfast: checked,
                                      freeBreakfast: checked ? Boolean(bk.freeBreakfast) : false,
                                    });
                                  } catch (err) {
                                    setDiningError(formatActionError(err));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              />
                              <span>ເຊົ້າ</span>
                              {bk.freeBreakfast && (
                                <span className="text-[8px] text-emerald-700 font-semibold">ຟຣີ</span>
                              )}
                            </label>
                            <label
                              className="inline-flex items-center justify-center gap-0.5 text-teal-900 cursor-pointer select-none min-w-0"
                              title="ເປີດ/ປິດ ບັດອາຫານສວຍ"
                            >
                              <input
                                type="checkbox"
                                className="w-2.5 h-2.5 accent-teal-700 cursor-pointer shrink-0"
                                disabled={busy}
                                checked={wantsLunch}
                                onChange={async (e) => {
                                  const checked = e.target.checked;
                                  setDiningError(null);
                                  setBusy(true);
                                  try {
                                    await updateBookingMeals(bk.id, {
                                      includeLunch: checked,
                                      hotelDining: checked,
                                      freeLunch: checked ? Boolean(bk.freeLunch) : false,
                                    });
                                  } catch (err) {
                                    setDiningError(formatActionError(err));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              />
                              <span>ສວຍ</span>
                              {bk.freeLunch && (
                                <span className="text-[8px] text-emerald-700 font-semibold">ຟຣີ</span>
                              )}
                            </label>
                            <label
                              className="inline-flex items-center justify-center gap-0.5 text-indigo-900 cursor-pointer select-none min-w-0"
                              title="ເປີດ/ປິດ ບັດອາຫານແລງ"
                            >
                              <input
                                type="checkbox"
                                className="w-2.5 h-2.5 accent-indigo-700 cursor-pointer shrink-0"
                                disabled={busy}
                                checked={wantsDinner}
                                onChange={async (e) => {
                                  const checked = e.target.checked;
                                  setDiningError(null);
                                  setBusy(true);
                                  try {
                                    await updateBookingMeals(bk.id, {
                                      includeDinner: checked,
                                      freeDinner: checked ? Boolean(bk.freeDinner) : false,
                                    });
                                  } catch (err) {
                                    setDiningError(formatActionError(err));
                                  } finally {
                                    setBusy(false);
                                  }
                                }}
                              />
                              <span>ແລງ</span>
                              {bk.freeDinner && (
                                <span className="text-[8px] text-emerald-700 font-semibold">ຟຣີ</span>
                              )}
                            </label>
                          </div>
                          <div className="divide-y divide-stone-100 max-h-48 overflow-y-auto">
                            {stayDates.map((d) => {
                              const eligB = isBreakfastEligibleOnDate(bk, d);
                              const eligL = isLunchEligibleOnDate(bk, d);
                              const eligD = isDinnerEligibleOnDate(bk, d);

                              const logB = allMealLogsMap.get(`${bk.id}_${d}_breakfast`);
                              const logL = allMealLogsMap.get(`${bk.id}_${d}_lunch`);
                              const logD = allMealLogsMap.get(`${bk.id}_${d}_dinner`);

                              const showB = eligB && (wantsBreakfast || Boolean(logB));
                              const showL = eligL && (wantsLunch || Boolean(logL));
                              const showD = eligD && (wantsDinner || Boolean(logD));

                              const isSelectedRow = d === selectedDiningDate;

                              return (
                                <div
                                  key={d}
                                  className={`grid grid-cols-[36px_repeat(3,minmax(0,1fr))] items-center gap-0.5 px-1 py-0.5 text-[10px] ${
                                    isSelectedRow ? 'bg-amber-50/50' : ''
                                  }`}
                                >
                                  <span
                                    className={`font-mono text-[10px] tabular-nums ${
                                      isSelectedRow
                                        ? 'font-bold text-slate-950'
                                        : 'font-medium text-slate-700'
                                    }`}
                                  >
                                    {formatShortDM(d)}
                                  </span>

                                  {/* Breakfast Cell */}
                                  <div className="flex justify-center">
                                    {!eligB ? (
                                      <span />
                                    ) : showB ? (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleToggleMealCheck(bk, d, 'breakfast')}
                                        title={
                                          logB
                                            ? `ກິນເຊົ້າ ${getMealLogPortionCount(logB)} ຄົນ${logB.dinerNames?.length ? ` (${logB.dinerNames.join(', ')})` : ''} · ກົດເພື່ອແກ້ໄຂ/ຍົກເລີກ`
                                            : gCount > 1
                                            ? 'ກົດເພື່ອເລືອກຜູ້ກິນອາຫານເຊົ້າ'
                                            : 'ກົດຕິກເມື່ອແຂກມາກິນອາຫານເຊົ້າ'
                                        }
                                        className={`inline-flex items-center justify-center gap-0.5 w-full py-0.5 px-1 rounded border text-[10px] font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                                          logB
                                            ? 'bg-amber-500 border-amber-600 text-slate-950'
                                            : 'bg-amber-50/70 border-amber-300 text-amber-900 hover:bg-amber-100'
                                        }`}
                                      >
                                        <span
                                          className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                            logB
                                              ? 'bg-white border-amber-800 text-amber-700'
                                              : 'bg-white border-amber-400'
                                          }`}
                                        >
                                          {logB && <Check className="w-2 h-2 stroke-[3]" />}
                                        </span>
                                        <span className="truncate">
                                          ເຊົ້າ
                                          {logB && gCount > 1
                                            ? `(${getMealLogPortionCount(logB)})`
                                            : ''}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="text-[10px] text-slate-300">—</span>
                                    )}
                                  </div>

                                  {/* Lunch Cell */}
                                  <div className="flex justify-center">
                                    {!eligL ? (
                                      <span />
                                    ) : showL ? (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleToggleMealCheck(bk, d, 'lunch')}
                                        title={
                                          logL
                                            ? `ກິນສວຍ ${getMealLogPortionCount(logL)} ຄົນ${logL.dinerNames?.length ? ` (${logL.dinerNames.join(', ')})` : ''} · ກົດເພື່ອແກ້ໄຂ/ຍົກເລີກ`
                                            : gCount > 1
                                            ? 'ກົດເພື່ອເລືອກຜູ້ກິນອາຫານສວຍ'
                                            : 'ກົດຕິກເມື່ອແຂກມາກິນອາຫານສວຍ'
                                        }
                                        className={`inline-flex items-center justify-center gap-0.5 w-full py-0.5 px-1 rounded border text-[10px] font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                                          logL
                                            ? 'bg-teal-700 border-teal-800 text-white'
                                            : 'bg-teal-50/70 border-teal-300 text-teal-900 hover:bg-teal-100'
                                        }`}
                                      >
                                        <span
                                          className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                            logL
                                              ? 'bg-white border-teal-900 text-teal-700'
                                              : 'bg-white border-teal-400'
                                          }`}
                                        >
                                          {logL && <Check className="w-2 h-2 stroke-[3]" />}
                                        </span>
                                        <span className="truncate">
                                          ສວຍ
                                          {logL && gCount > 1
                                            ? `(${getMealLogPortionCount(logL)})`
                                            : ''}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="text-[10px] text-slate-300">—</span>
                                    )}
                                  </div>

                                  {/* Dinner Cell */}
                                  <div className="flex justify-center">
                                    {!eligD ? (
                                      <span />
                                    ) : showD ? (
                                      <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void handleToggleMealCheck(bk, d, 'dinner')}
                                        title={
                                          logD
                                            ? `ກິນແລງ ${getMealLogPortionCount(logD)} ຄົນ${logD.dinerNames?.length ? ` (${logD.dinerNames.join(', ')})` : ''} · ກົດເພື່ອແກ້ໄຂ/ຍົກເລີກ`
                                            : gCount > 1
                                            ? 'ກົດເພື່ອເລືອກຜູ້ກິນອາຫານແລງ'
                                            : 'ກົດຕິກເມື່ອແຂກມາກິນອາຫານແລງ'
                                        }
                                        className={`inline-flex items-center justify-center gap-0.5 w-full py-0.5 px-1 rounded border text-[10px] font-semibold transition-all cursor-pointer disabled:opacity-50 ${
                                          logD
                                            ? 'bg-indigo-700 border-indigo-800 text-white'
                                            : 'bg-indigo-50/70 border-indigo-300 text-indigo-900 hover:bg-indigo-100'
                                        }`}
                                      >
                                        <span
                                          className={`w-2.5 h-2.5 rounded-xs border flex items-center justify-center shrink-0 ${
                                            logD
                                              ? 'bg-white border-indigo-900 text-indigo-700'
                                              : 'bg-white border-indigo-400'
                                          }`}
                                        >
                                          {logD && <Check className="w-2 h-2 stroke-[3]" />}
                                        </span>
                                        <span className="truncate">
                                          ແລງ
                                          {logD && gCount > 1
                                            ? `(${getMealLogPortionCount(logD)})`
                                            : ''}
                                        </span>
                                      </button>
                                    ) : (
                                      <span className="text-[10px] text-slate-300">—</span>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {/* Compact Room Card Totals & Eaten Counts */}
                        <div className="space-y-1 text-[10px]">
                          <div className="flex items-center justify-between gap-1 text-slate-600">
                            <span>ກິນແລ້ວ:</span>
                            <span className="font-mono font-semibold text-slate-800 tabular-nums">
                              ເຊົ້າ {counts.breakfast} · ສວຍ {counts.lunch} · ແລງ {counts.dinner}
                            </span>
                          </div>
                          {bkMealSummary &&
                            bkMealSummary.perPerson.some((p) => p.total > 0 || p.isExempt) && (
                              <div className="rounded-lg bg-white/80 border border-amber-200/80 px-1.5 py-1 space-y-0.5 text-[9px]">
                                {bkMealSummary.perPerson
                                  .filter((p) => p.total > 0 || p.isExempt)
                                  .map((p) => (
                                    <div
                                      key={p.name}
                                      className="flex items-center justify-between gap-1 text-slate-700"
                                    >
                                      <span className="truncate font-medium">
                                        {p.name}
                                        {p.isExempt ? ' (ຟຣີ)' : ''}
                                      </span>
                                      <span className="font-mono shrink-0 tabular-nums text-slate-800">
                                        ຊ:{p.breakfast} · ສ:{p.lunch} · ລ:{p.dinner}
                                      </span>
                                    </div>
                                  ))}
                              </div>
                            )}
                          <div className="pt-1 border-t border-amber-200/70 font-mono tabular-nums space-y-0.5">
                            <div className="flex items-center justify-between text-slate-700">
                              <span className="font-sans">ມື້ນີ້:</span>
                              <span className="font-semibold text-slate-900">
                                {formatMoney(todayMealTotal, currency)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-amber-950">
                              <span className="font-sans font-semibold">ບິນ Check-Out:</span>
                              <span className="font-bold">{formatMoney(mealChargesAcc, currency)}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  }
                )}
              </div>
            )}

            {showClosedDiningCards && (
              <div className="pt-3 border-t border-amber-200/80 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                    <Archive className="w-4 h-4 text-slate-600" />
                    <span>ປະຫວັດຫ້ອງອາຫານທີ່ປິດແລ້ວ ({closedChecklistRooms.length})</span>
                  </div>
                  <span className="text-[11px] text-slate-500">
                    ຍອດອາຫານທັງໝົດຍັງຖືກເກັບໄວ້ໃນປະຫວັດ ແລະ ບິນ Check-Out ຄົບຖ້ວນ
                  </span>
                </div>

                {closedChecklistRooms.length === 0 ? (
                  <div className="bg-white/80 border border-slate-200 rounded-xl p-4 text-center text-xs text-slate-500">
                    ຍັງບໍ່ມີຫ້ອງທີ່ປິດອອກໃນປະຫວັດ
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                    {closedChecklistRooms.map(({ bk, counts }) => {
                      const mealChargesAcc = bk.mealCharges ?? 0;
                      return (
                        <div
                          key={bk.id}
                          className="min-w-0 rounded-xl border border-slate-300 bg-slate-50/90 p-2.5 flex flex-col justify-between gap-2"
                        >
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-bold text-xs text-slate-900">
                                ຫ້ອງ {bk.roomNumber}
                              </span>
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 text-[9px] font-semibold">
                                ປິດແລ້ວ · ປະຫວັດ
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1 text-[11px] text-slate-700">
                              <span className="truncate font-medium">{bk.guestName}</span>
                              <span className="font-mono text-[10px] text-slate-500 shrink-0 tabular-nums">
                                {formatShortDM(bk.checkInDate)}→{formatShortDM(bk.checkOutDate)}
                              </span>
                            </div>
                            <div className="text-[10px] text-slate-600 font-mono tabular-nums">
                              ກິນແລ້ວ: ເຊົ້າ {counts.breakfast} · ສວຍ {counts.lunch} · ແລງ{' '}
                              {counts.dinner}
                            </div>
                            <div className="flex items-center justify-between text-[10px] pt-1 border-t border-slate-200 font-mono">
                              <span className="font-sans text-slate-600">ບິນ Check-Out:</span>
                              <span className="font-bold text-slate-900">
                                {formatMoney(mealChargesAcc, currency)}
                              </span>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              setDiningError(null);
                              try {
                                await setBookingDiningChecklistClosed(bk.id, false);
                              } catch (err) {
                                setDiningError(formatActionError(err));
                              } finally {
                                setBusy(false);
                              }
                            }}
                            className="inline-flex items-center justify-center gap-1 w-full py-1 px-2 rounded-lg border border-teal-300 bg-white text-teal-800 hover:bg-teal-50 text-[10px] font-semibold cursor-pointer disabled:opacity-50"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>ເປີດຄືນມາສະແດງ</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* 3. Meal History Log + Per-Meal & Per-Room Counts */}
          <section className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <History className="w-4 h-4 text-teal-700" />
                <span>
                  ປະຫວັດການກິນອາຫານ ({showAllHistoryDates ? 'ທຸກວັນ' : selectedDiningDate}) —{' '}
                  {visibleMealHistory.length} ລາຍການ
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showAllHistoryDates}
                  onChange={(e) => setShowAllHistoryDates(e.target.checked)}
                />
                <span>ເບິ່ງປະຫວັດທຸກມື້</span>
              </label>
            </div>

            {/* Meal Type Count Summary Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2">
                <div className="text-[11px] text-amber-900">ອາຫານເຊົ້າ</div>
                <div className="text-sm font-bold font-mono text-amber-950 mt-0.5 tabular-nums">
                  {historyMealSummary.breakfastCount} ຄັ້ງ
                </div>
              </div>
              <div className="rounded-xl border border-teal-200 bg-teal-50/70 px-3 py-2">
                <div className="text-[11px] text-teal-900">ອາຫານທ່ຽງ (ສວຍ)</div>
                <div className="text-sm font-bold font-mono text-teal-950 mt-0.5 tabular-nums">
                  {historyMealSummary.lunchCount} ຄັ້ງ
                </div>
              </div>
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 px-3 py-2">
                <div className="text-[11px] text-indigo-900">ອາຫານແລງ</div>
                <div className="text-sm font-bold font-mono text-indigo-950 mt-0.5 tabular-nums">
                  {historyMealSummary.dinnerCount} ຄັ້ງ
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
                <div className="text-[11px] text-slate-600">ລວມຄ່າອາຫານ</div>
                <div className="text-sm font-bold font-mono text-slate-950 mt-0.5 tabular-nums">
                  {formatMoney(historyMealSummary.totalAmount, currency)}
                </div>
              </div>
            </div>

            {historyMealSummary.perRoomRows.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-slate-700">
                  ສະຫຼຸບຈຳນວນຄັ້ງຕາມຫ້ອງ (ເຊົ້າ / ທ່ຽງ / ແລງ):
                </div>
                <DragScrollContainer>
                  <table className="w-full text-xs border border-slate-200 rounded-xl overflow-hidden">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left px-3 py-2 font-medium">ຫ້ອງ / ຊື່ແຂກ</th>
                        <th className="text-center px-3 py-2 font-medium text-amber-900">ເຊົ້າ (ຄັ້ງ)</th>
                        <th className="text-center px-3 py-2 font-medium text-teal-900">ທ່ຽງ / ສວຍ (ຄັ້ງ)</th>
                        <th className="text-center px-3 py-2 font-medium text-indigo-900">ແລງ (ຄັ້ງ)</th>
                        <th className="text-right px-3 py-2 font-medium">ລວມຄ່າອາຫານ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyMealSummary.perRoomRows.map((row) => (
                        <tr key={row.bookingId} className="hover:bg-slate-50/60">
                          <td className="px-3 py-2">
                            <span className="font-mono font-bold text-slate-900">
                              ຫ້ອງ {row.roomNumber}
                            </span>
                            <span className="text-slate-600 ml-2">{row.guestName}</span>
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-semibold text-amber-900">
                            {row.breakfastCount} ຄັ້ງ
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-semibold text-teal-900">
                            {row.lunchCount} ຄັ້ງ
                          </td>
                          <td className="px-3 py-2 text-center font-mono font-semibold text-indigo-900">
                            {row.dinnerCount} ຄັ້ງ
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-slate-900 tabular-nums">
                            {formatMoney(row.totalCharge, currency)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </DragScrollContainer>
              </div>
            )}

            {visibleMealHistory.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-500">
                ຍັງບໍ່ມີປະຫວັດການກົດເຊັກກິນອາຫານໃນວັນທີເລືອກ
              </div>
            ) : (
              <DragScrollContainer>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <th className="text-left px-3 py-2 font-medium">ວັນທີ</th>
                      <th className="text-left px-3 py-2 font-medium">ຫ້ອງ / ຊື່ແຂກ</th>
                      <th className="text-left px-3 py-2 font-medium">ຄາບອາຫານ</th>
                      <th className="text-center px-3 py-2 font-medium">ຈຳນວນຄົນ</th>
                      <th className="text-left px-3 py-2 font-medium">ສະຖານະບິນ</th>
                      <th className="text-left px-3 py-2 font-medium">ຜູ້ບັນທຶກ</th>
                      <th className="text-right px-3 py-2 font-medium">ຈັດການ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleMealHistory.map((log) => {
                      const linkedBk = bookings.find((b) => b.id === log.bookingId);
                      const canUndo =
                        Boolean(linkedBk) &&
                        (isAdmin ||
                          (linkedBk?.status !== 'checked_out' && linkedBk?.status !== 'cancelled'));
                      return (
                        <tr key={log.id} className="hover:bg-slate-50/70">
                          <td className="px-3 py-2 font-mono text-slate-700 whitespace-nowrap">
                            {log.date}
                          </td>
                          <td className="px-3 py-2">
                            <span className="font-mono font-bold text-slate-900">
                              ຫ້ອງ {log.roomNumber}
                            </span>
                            <span className="text-slate-600 ml-2">{log.guestName}</span>
                          </td>
                          <td className="px-3 py-2 font-medium text-slate-800">
                            {MEAL_TYPE_LABELS[log.mealType]}
                          </td>
                          <td className="px-3 py-2 text-center font-mono">
                            <div>{log.guestsCount} ຄົນ</div>
                            {log.dinerNames && log.dinerNames.length > 0 && (
                              <div className="text-[10px] text-slate-500 font-sans">
                                {log.dinerNames.join(', ')}
                              </div>
                            )}
                            {!log.isFree &&
                              getMealLogPaidCount(log) < getMealLogPortionCount(log) && (
                                <div className="text-[10px] text-emerald-700 font-sans">
                                  ຄິດເງິນ {getMealLogPaidCount(log)} ຄົນ
                                </div>
                              )}
                          </td>
                          <td className="px-3 py-2">
                            {log.isFree ? (
                              <span className="px-2 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                                ຟຣີ
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-medium">
                                ລວມເຂົ້າບິນ Check-Out ({formatMoney(log.totalCharge, currency)})
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2 text-slate-600">{log.servedByName}</td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              {linkedBk &&
                                (linkedBk.guestsCount || 1) > 1 &&
                                linkedBk.status !== 'checked_out' &&
                                linkedBk.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => openMealPicker(linkedBk, log.date, log.mealType)}
                                    className="px-2 py-0.5 text-[11px] font-medium border border-amber-300 text-amber-900 bg-amber-50 rounded hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                                  >
                                    ແກ້ໄຂຄົນກິນ
                                  </button>
                                )}
                              {canUndo && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleUndoMealLog(log)}
                                  className="px-2 py-0.5 text-[11px] font-medium border border-rose-200 text-rose-700 rounded hover:bg-rose-50 cursor-pointer disabled:opacity-50"
                                >
                                  ຍົກເລີກຕິກ
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </DragScrollContainer>
            )}
          </section>
        </div>
      )}

      {/* Active Operations Blocks (FloorsRooms-style visual cards with Ringing Bell Alerts) */}
      <div className="space-y-5">
        {statusFilter !== 'completed' && statusFilter !== 'cancelled' && (
          <section className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  {activeKind === 'meeting_rental'
                    ? 'ຫ້ອງປະຊຸມ & ການເຊົ່າ (ລາຍການຈອງ ແລະ ກຳລັງດຳເນີນ)'
                    : activeKind === 'dining_breakfast'
                    ? 'ງານລ້ຽງ & ຈັດງານສະເພາະ (ລາຍການຈອງ ແລະ ກຳລັງດຳເນີນ)'
                    : 'ງານບູລະນະ & ສ້ອມແປງ (ກຳລັງດຳເນີນ / ລໍຖ້າສ້ອມ)'}
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-teal-50 border border-teal-200 text-teal-900 font-mono text-xs font-bold">
                  {activeOps.length}
                </span>
              </div>
              <span className="text-[11px] text-slate-500">
                ກົດ &quot;ສຳເລັດ&quot; ເພື່ອຍ້າຍລາຍການໄປໄວ້ໃນຕາຕະລາງປະຫວັດດ້ານລຸ່ມ
              </span>
            </div>

            {activeOps.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 border border-dashed border-slate-200 rounded-xl">
                ບໍ່ມີລາຍການທີ່ກຳລັງຈອງ ຫຼື ກຳລັງດຳເນີນໃນໝວດ {OPERATION_KIND_LABELS[activeKind]}
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-x-3 gap-y-8 pt-7">
                {activeOps.map((op) => {
                  const balance = Math.max(0, op.amount - op.paidAmount);
                  const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
                  const isUnpaidDue =
                    op.kind !== 'maintenance' && balance > 0 && endDate <= today;
                  const isOverdue = endDate < today;
                  const isDueToday = endDate === today;
                  const isStartToday = op.date === today && op.status === 'pending';
                  const isOnlineOrigin = Boolean(op.onlineMeetingRequestId);
                  const isBanquet =
                    op.kind === 'dining_breakfast' ||
                    op.eventType === 'banquet' ||
                    Boolean(op.extraServices?.some((s) => s.includes('ງານລ້ຽງ')));

                  let headerAlertText: string | null = null;
                  const opOnlineHHMM = formatTimestampHHMM(op.createdAt);
                  if (isUnpaidDue && isOverdue) {
                    headerAlertText = 'ກາຍມື້·ຄ້າງຊຳລະ';
                  } else if (isUnpaidDue) {
                    headerAlertText = 'ຮອດມື້ຊຳລະ';
                  } else if (isOverdue) {
                    headerAlertText = 'ກາຍມື້ສຳເລັດ';
                  } else if (isDueToday) {
                    headerAlertText = 'ມື້ສຳເລັດ';
                  } else if (isStartToday) {
                    headerAlertText = 'ເລີ່ມມື້ນີ້';
                  } else if (isOnlineOrigin && op.status === 'pending') {
                    headerAlertText = opOnlineHHMM ? `ຈອງອອນລາຍ ${opOnlineHHMM}` : 'ຈອງອອນລາຍ';
                  } else if (op.status === 'in_progress') {
                    headerAlertText =
                      op.kind === 'maintenance' ? 'ກຳລັງສ້ອມແປງ' : 'ກຳລັງດຳເນີນ';
                  } else if (op.kind === 'maintenance' && op.status === 'pending') {
                    headerAlertText = 'ແຈ້ງສ້ອມໃໝ່';
                  }

                  const cardTheme =
                    isUnpaidDue || isOverdue
                      ? 'bg-gradient-to-br from-rose-100 via-orange-50 to-amber-100 border-rose-500 ring-1 ring-rose-300/70'
                      : isOnlineOrigin && op.status === 'pending'
                      ? 'bg-gradient-to-br from-fuchsia-100 via-pink-50 to-purple-100 border-fuchsia-500'
                      : op.status === 'in_progress'
                      ? 'bg-gradient-to-br from-sky-50 via-white to-cyan-100/70 border-sky-400'
                      : op.kind === 'maintenance'
                      ? 'bg-gradient-to-br from-orange-50/90 via-white to-amber-50/70 border-amber-300'
                      : 'bg-gradient-to-br from-amber-50/80 via-white to-yellow-50/60 border-amber-300';

                  return (
                    <div
                      key={op.id}
                      className={`relative border-2 rounded-xl p-4 flex flex-col justify-between gap-2.5 text-xs ${cardTheme}`}
                    >
                      {headerAlertText && (
                        <span className="pointer-events-none absolute -top-7 right-1.5 z-10 inline-flex items-center gap-1.5 text-xs sm:text-sm leading-none font-extrabold text-rose-600 whitespace-nowrap floating-bell-label">
                          <Bell className="w-5 h-5 text-rose-600 fill-rose-100 animate-bell-ring shrink-0" />
                          <span>{headerAlertText}</span>
                        </span>
                      )}

                      <div className="space-y-1.5">
                        {/* Top row: Location + Status */}
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900 truncate">
                            {op.locationOrRoom || 'ທົ່ວໄປ'}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              op.status === 'in_progress'
                                ? 'bg-sky-100 text-sky-900'
                                : 'bg-amber-100 text-amber-900'
                            }`}
                          >
                            {OPERATION_STATUS_LABELS[op.status]}
                          </span>
                        </div>

                        {/* Title + Badges */}
                        <div className="font-bold text-sm text-slate-950 leading-snug">
                          {op.title}
                        </div>

                        <div className="flex flex-wrap items-center gap-1">
                          {isBanquet && op.kind !== 'maintenance' && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-900 text-[10px] font-bold">
                              <PartyPopper className="w-2.5 h-2.5" />
                              <span>ງານລ້ຽງ</span>
                            </span>
                          )}
                          {isOnlineOrigin && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-fuchsia-50 border border-fuchsia-300 text-fuchsia-900 text-[10px] font-bold">
                              <Globe className="w-2.5 h-2.5" />
                              <span>ອອນລາຍ</span>
                            </span>
                          )}
                          {op.includeSnacks && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-semibold">
                              <Coffee className="w-2.5 h-2.5" />
                              <span>ວ່າງ</span>
                            </span>
                          )}
                          {op.includeTranslation && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-sky-900 text-[10px] font-semibold">
                              <Languages className="w-2.5 h-2.5" />
                              <span>ແປພາສາ</span>
                            </span>
                          )}
                        </div>

                        {/* Dates & Customer/Technician */}
                        <div className="pt-1.5 border-t border-slate-200/70 space-y-1">
                          <div className="font-mono text-[11px] font-semibold text-slate-800 tabular-nums">
                            {op.date}
                            {(op.days ?? 1) > 1 ? ` → ${endDate} (${op.days} ມື້)` : ''}
                            {op.timeSlot ? ` · ${op.timeSlot}` : ''}
                          </div>
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-700">
                            <span className="truncate font-medium">
                              {op.kind === 'maintenance' ? 'ຊ່າງ: ' : 'ລູກຄ້າ: '}
                              {op.customerOrAssignee || '-'}
                            </span>
                            {op.customerPhone && (
                              <span className="font-mono text-slate-500 shrink-0">
                                {op.customerPhone}
                              </span>
                            )}
                          </div>
                          {op.kind !== 'maintenance' && op.guestsCount > 0 && (
                            <div className="text-[11px] text-slate-600">
                              ຈຳນວນ: {op.guestsCount} ທ່ານ
                              {op.eventType === 'banquet' && op.banquetPricingMode === 'per_table'
                                ? ` · ${op.tablesCount ?? 0} ໂຕະ`
                                : ''}
                            </div>
                          )}
                        </div>

                        {/* Financial Box */}
                        <div className="rounded-lg bg-white/80 border border-slate-200/80 px-2.5 py-1.5 font-mono text-[11px] tabular-nums">
                          {op.kind === 'maintenance' ? (
                            <div className="flex items-center justify-between">
                              <span className="text-slate-600 font-sans">ຄ່າສ້ອມແປງ:</span>
                              <span className="font-bold text-rose-700">
                                {formatMoney(op.amount, currency)}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                              <span className="font-bold text-slate-900">
                                ລວມ: {formatMoney(op.amount, currency)}
                              </span>
                              <span className="text-emerald-700 font-semibold">
                                ຈ່າຍ: {formatMoney(op.paidAmount, currency)}
                              </span>
                              {balance > 0 && (
                                <span className="text-rose-600 font-bold">
                                  ຄ້າງ: {formatMoney(balance, currency)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Quick Action Buttons */}
                      <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-1.5">
                        <select
                          value={op.status}
                          disabled={busy}
                          onChange={(e) =>
                            void handleQuickStatus(op, e.target.value as OperationStatus)
                          }
                          className="px-2 py-1 rounded-md border border-slate-300 bg-white text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          {Object.entries(OPERATION_STATUS_LABELS).map(([k, v]) => (
                            <option key={k} value={k}>
                              {v}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-1">
                          {op.kind !== 'maintenance' && balance > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayTarget(op);
                                setPayDelta(balance);
                                setPayMethod('cash');
                              }}
                              className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-md text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer"
                              title="ຮັບເງິນເພີ່ມ"
                            >
                              <Wallet className="w-3 h-3" />
                              <span>ຮັບເງິນ</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleQuickStatus(op, 'completed')}
                            className="inline-flex items-center gap-1 px-2 py-1 bg-emerald-600 text-white rounded-md text-[11px] font-semibold hover:bg-emerald-700 cursor-pointer"
                            title="ໝາຍວ່າສຳເລັດແລ້ວ ແລະ ຍ້າຍເຂົ້າປະຫວັດ"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            <span>ສຳເລັດ</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(op)}
                            className="p-1.5 border border-slate-200 bg-white rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
                            title="ແກ້ໄຂ"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* History Table Section (Completed & Cancelled Operations) */}
        <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-800">
              <History className="w-4 h-4 text-slate-600" />
              <span>
                ປະຫວັດລາຍການ (ສຳເລັດແລ້ວ / ຍົກເລີກ) — {historyOps.length} ລາຍການ
              </span>
            </div>
            {statusFilter !== 'completed' && statusFilter !== 'cancelled' && (
              <button
                type="button"
                onClick={() => setShowOpsHistory((v) => !v)}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                {showOpsHistory ? 'ເຊື່ອງປະຫວັດ' : `ສະແດງປະຫວັດ (${historyOps.length})`}
              </button>
            )}
          </div>

          {(showOpsHistory || statusFilter === 'completed' || statusFilter === 'cancelled') && (
            <>
              {historyOps.length === 0 ? (
                <div className="p-10 text-center space-y-1.5">
                  <p className="text-sm font-semibold text-slate-800">
                    ຍັງບໍ່ມີປະຫວັດທີ່ສຳເລັດແລ້ວ ຫຼື ຍົກເລີກ
                  </p>
                  <p className="text-xs text-slate-500">
                    ເມື່ອກົດ &quot;ສຳເລັດ&quot; ໃນບຼັອກດ້ານເທິງ ລາຍການຈະຖືກຍ້າຍມາເກັບໄວ້ທີ່ນີ້
                  </p>
                </div>
              ) : (
                <DragScrollContainer>
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                        <th className="text-left px-4 py-3 font-medium">ວັນທີ / ເວລາ</th>
                        <th className="text-left px-4 py-3 font-medium">ລາຍການ &amp; ສະຖານທີ່</th>
                        <th className="text-left px-4 py-3 font-medium">
                          {activeKind === 'maintenance' ? 'ຊ່າງ / ຜູ້ຮັບຜິດຊອບ' : 'ລູກຄ້າ / ຜູ້ຕິດຕໍ່'}
                        </th>
                        <th className="text-right px-4 py-3 font-medium">
                          {activeKind === 'maintenance' ? 'ຄ່າໃຊ້ຈ່າຍ' : 'ລວມ / ຊຳລະແລ້ວ'}
                        </th>
                        <th className="text-left px-4 py-3 font-medium">ສະຖານະ</th>
                        <th className="text-right px-4 py-3 font-medium">ຈັດການ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyOps.map((op) => {
                        const balance = Math.max(0, op.amount - op.paidAmount);
                        return (
                          <tr key={op.id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-3 font-mono text-slate-700 whitespace-nowrap tabular-nums">
                              <div className="font-semibold">
                                {op.date}
                                {(op.days ?? 1) > 1 ? ` (${op.days} ມື້)` : ''}
                              </div>
                              {op.timeSlot && (
                                <div className="text-[11px] text-slate-500">{op.timeSlot}</div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-semibold text-slate-900">{op.title}</span>
                                {(op.kind === 'meeting_rental' || op.kind === 'dining_breakfast') &&
                                  (op.eventType === 'banquet' ||
                                    op.kind === 'dining_breakfast' ||
                                    op.extraServices?.some((s) => s.includes('ງານລ້ຽງ'))) && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-300 text-rose-900 text-[10px] font-bold">
                                      <PartyPopper className="w-2.5 h-2.5" />
                                      <span>ງານລ້ຽງ / ງານສະເພາະ</span>
                                    </span>
                                  )}
                              </div>
                              <div className="text-[11px] text-slate-500 mt-0.5">
                                {op.locationOrRoom || 'ທົ່ວໄປ'}
                                {op.guestsCount > 0 && op.kind !== 'maintenance'
                                  ? ` · ${op.guestsCount} ທ່ານ`
                                  : ''}
                                {(op.kind === 'meeting_rental' || op.kind === 'dining_breakfast') &&
                                op.eventType === 'banquet'
                                  ? op.banquetPricingMode === 'per_table'
                                    ? ` · ໂຕະອາຫານ (${op.tablesCount ?? 0} ໂຕະ)`
                                    : op.banquetPricingMode === 'package_per_person'
                                    ? ' · ແພັກເກັດ/ຄົນ'
                                    : ' · ຈອງສະຖານທີ່'
                                  : op.kind === 'meeting_rental' && op.pricingMode === 'package_per_person'
                                  ? ' · ເພັກເກັດ/ຄົນ/ມື້'
                                  : ''}
                              </div>
                              {(op.kind === 'meeting_rental' || op.kind === 'dining_breakfast') &&
                                (op.includeSnacks ||
                                  op.includeTranslation ||
                                  op.eventType === 'banquet' ||
                                  (op.extraServices && op.extraServices.length > 0)) && (
                                  <div className="flex flex-wrap items-center gap-1 mt-1">
                                    {op.eventType === 'banquet' &&
                                      (op.banquetPricingMode === 'package_per_person' ? (
                                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-900 text-[10px] font-medium">
                                          <Sparkles className="w-2.5 h-2.5" />
                                          <span>ລວມເຄື່ອງດື່ມ &amp; ນັກເສບ/ເຄື່ອງສຽງໃນແພັກເກັດ</span>
                                        </span>
                                      ) : (
                                        <>
                                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50 border border-purple-200 text-purple-900 text-[10px] font-medium">
                                            <Wine className="w-2.5 h-2.5" />
                                            <span>
                                              ເຄື່ອງດື່ມ:{' '}
                                              {op.drinksProvider === 'hotel' ? 'ໂຮງແຮມຈັດໃຫ້' : 'ເອົາມາເອງ'}
                                            </span>
                                          </span>
                                          {op.bandProvider && op.bandProvider !== 'none' && (
                                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-900 text-[10px] font-medium">
                                              <Music className="w-2.5 h-2.5" />
                                              <span>
                                                ນັກເສບ/ສຽງ:{' '}
                                                {op.bandProvider === 'hotel' ? 'ໂຮງແຮມຈັດໃຫ້' : 'ເອົາມາເອງ'}
                                              </span>
                                            </span>
                                          )}
                                        </>
                                      ))}
                                    {op.includeSnacks && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] font-semibold">
                                        <Coffee className="w-2.5 h-2.5" />
                                        <span>ອາຫານວ່າງ</span>
                                      </span>
                                    )}
                                    {op.includeTranslation && (
                                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-50 border border-sky-300 text-sky-900 text-[10px] font-semibold">
                                        <Languages className="w-2.5 h-2.5" />
                                        <span>
                                          ແປພາສາ
                                          {op.translationLanguage ? `: ${op.translationLanguage}` : ''}
                                          {op.translationProvider === 'hotel' ? ' (ໂຮງແຮມຊອກໃຫ້)' : ''}
                                        </span>
                                      </span>
                                    )}
                                    {op.extraServices
                                      ?.filter((svc) => svc !== 'ງານລ້ຽງ')
                                      .map((svc) => (
                                        <span
                                          key={svc}
                                          className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-teal-50 border border-teal-300 text-teal-900 text-[10px] font-semibold"
                                        >
                                          <Sparkles className="w-2.5 h-2.5" />
                                          <span>{svc}</span>
                                        </span>
                                      ))}
                                  </div>
                                )}
                              {op.notes && (
                                <div className="text-[11px] text-slate-500 mt-0.5 truncate max-w-xs">
                                  {op.notes}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="font-medium text-slate-800">
                                {op.customerOrAssignee || '-'}
                              </div>
                              {op.customerPhone && (
                                <div className="text-[11px] font-mono text-slate-500">
                                  {op.customerPhone}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right font-mono tabular-nums whitespace-nowrap">
                              {op.kind === 'maintenance' ? (
                                <span className="font-semibold text-rose-700">
                                  {formatMoney(op.amount, currency)}
                                </span>
                              ) : (
                                <div>
                                  <div className="font-semibold text-slate-900">
                                    {formatMoney(op.amount, currency)}
                                  </div>
                                  {(op.discountAmount ?? 0) > 0 && (
                                    <div className="text-[10px] text-teal-700">
                                      ຫຼຸດ -{formatMoney(op.discountAmount ?? 0, currency)}
                                    </div>
                                  )}
                                  <div className="text-[11px] text-emerald-700">
                                    ຈ່າຍແລ້ວ: {formatMoney(op.paidAmount, currency)}
                                  </div>
                                  {balance > 0 && (
                                    <div className="text-[11px] text-rose-600">
                                      ຄ້າງ: {formatMoney(balance, currency)}
                                    </div>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3 whitespace-nowrap">
                              <select
                                value={op.status}
                                disabled={busy}
                                onChange={(e) =>
                                  void handleQuickStatus(op, e.target.value as OperationStatus)
                                }
                                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                                  op.status === 'completed'
                                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                                    : op.status === 'in_progress'
                                    ? 'bg-sky-50 border-sky-300 text-sky-900'
                                    : op.status === 'cancelled'
                                    ? 'bg-slate-100 border-slate-300 text-slate-600'
                                    : 'bg-amber-50 border-amber-300 text-amber-900'
                                }`}
                              >
                                {Object.entries(OPERATION_STATUS_LABELS).map(([k, v]) => (
                                  <option key={k} value={k}>
                                    {v}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="px-4 py-3 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {op.kind !== 'maintenance' && balance > 0 && op.status !== 'cancelled' && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setPayTarget(op);
                                      setPayDelta(balance);
                                      setPayMethod('cash');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 border border-emerald-300 text-emerald-800 rounded-md font-semibold hover:bg-emerald-100 cursor-pointer"
                                    title="ຮັບເງິນເພີ່ມ"
                                  >
                                    <Wallet className="w-3 h-3" />
                                    <span>ຮັບເງິນ</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => openEditModal(op)}
                                  className="p-1.5 border border-slate-200 rounded-md text-slate-600 hover:bg-slate-50 cursor-pointer"
                                  title="ແກ້ໄຂ"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                                {isAdmin &&
                                  (confirmDeleteId === op.id ? (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={async () => {
                                        setBusy(true);
                                        setOpsError(null);
                                        try {
                                          await deleteHotelOperation(op.id);
                                          setConfirmDeleteId(null);
                                        } catch (err) {
                                          setOpsError(formatActionError(err));
                                        } finally {
                                          setBusy(false);
                                        }
                                      }}
                                      className="px-2 py-1 bg-rose-600 text-white rounded-md hover:bg-rose-700 cursor-pointer"
                                    >
                                      ຢືນຢັນລຶບ
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(op.id)}
                                      className="p-1.5 border border-slate-200 rounded-md text-rose-600 hover:bg-rose-50 cursor-pointer"
                                      title="ລຶບ"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  ))}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </DragScrollContainer>
              )}
            </>
          )}
        </section>
      </div>

      {/* Modal: Create / Edit Operation (Draggable) */}
      <DraggableModal
        open={showModal}
        onClose={() => setShowModal(false)}
        title={
          editingOp
            ? formKind === 'dining_breakfast'
              ? 'ແກ້ໄຂ: ງານລ້ຽງ / ຈອງງານສະເພາະ'
              : `ແກ້ໄຂ: ${OPERATION_KIND_LABELS[formKind]}`
            : formKind === 'dining_breakfast'
            ? 'ບັນທຶກງານລ້ຽງ / ຈອງງານສະເພາະ'
            : `ເພີ່ມໃໝ່: ${OPERATION_KIND_LABELS[formKind]}`
        }
        icon={<Building2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-2xl"
      >
        <div className="p-6">
          {opsError && (
            <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
              {opsError}
            </div>
          )}
          <form onSubmit={(e) => void handleSave(e)} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຫົວຂໍ້ / ລາຍການ *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={
                  formKind === 'meeting_rental'
                    ? 'ເຊັ່ນ: ກອງປະຊຸມສະຫຼຸບປະຈຳປີ, ຝຶກອົບຮົມພະນັກງານ...'
                    : formKind === 'dining_breakfast'
                    ? 'ເຊັ່ນ: ງານລ້ຽງປີໃໝ່, ງານແຕ່ງດອງ, ເຊົ່າສະຖານທີ່ຈັດງານ...'
                    : 'ເຊັ່ນ: ຊ່າງແປງແອຫ້ອງ 302, ທາສີໃໝ່ຊັ້ນ 1...'
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {formKind === 'maintenance' ? 'ຫ້ອງ / ບໍລິເວນທີ່ສ້ອມ' : 'ຫ້ອງປະຊຸມ / ສະຖານທີ່ຈັດງານ'}
                </label>
                <select
                  value={locationPreset}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLocationPreset(val);
                    if (val === '__custom__') {
                      setLocationOrRoom('');
                    } else {
                      setLocationOrRoom(val);
                      if (isEventOrMeetingForm && !editingOp) {
                        const matchedHall = resolvedMeetingHalls.find((h) => h.name === val);
                        if (matchedHall) {
                          setRoomRatePerDay(matchedHall.baseRatePerDay);
                        }
                      }
                    }
                  }}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {activeLocationOptions.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                  <option value="__custom__">ລະບຸສະຖານທີ່ອື່ນໆເອງ...</option>
                </select>
                {locationPreset === '__custom__' && (
                  <input
                    type="text"
                    maxLength={100}
                    value={locationOrRoom}
                    onChange={(e) => setLocationOrRoom(e.target.value)}
                    placeholder="ພິມຊື່ຫ້ອງ ຫຼື ບໍລິເວນ..."
                    className="w-full mt-2 px-3 py-2 text-sm border border-teal-400 rounded-lg bg-white"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ສະຖານະ</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as OperationStatus)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(OPERATION_STATUS_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີເລີ່ມ *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              {isEventOrMeetingForm && (
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    ຈຳນວນມື້ໃຊ້ສະຖານທີ່ *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    required
                    value={days}
                    onChange={(e) => setDays(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              )}
              <div className={isEventOrMeetingForm ? '' : 'col-span-1'}>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ຊ່ວງເວລາ
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  placeholder="08:30 - 16:30"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {formKind === 'maintenance' ? 'ຊື່ຊ່າງ / ຜູ້ຮັບຜິດຊອບ' : 'ຊື່ລູກຄ້າ / ອົງກອນ'}
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={customerOrAssignee}
                  onChange={(e) => setCustomerOrAssignee(e.target.value)}
                  placeholder="ຊື່ ແລະ ນາມສະກຸນ"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {formKind === 'maintenance' ? 'ເບີໂທຊ່າງ' : 'ເບີໂທ'}
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            {/* Meeting Room vs Banquet / Special Event Mode & Pricing */}
            {isEventOrMeetingForm && (
              <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/70 via-white to-emerald-50/50 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-teal-950">ປະເພດງານ:</span>
                  <div className="inline-flex rounded-lg border border-slate-300 bg-white p-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setEventType('meeting');
                        setPaidManuallyEdited(false);
                      }}
                      className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        eventType === 'meeting'
                          ? 'bg-teal-700 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      ກອງປະຊຸມ / ສຳມະນາ
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEventType('banquet');
                        setExtraServices((prev) =>
                          prev.includes('ງານລ້ຽງ') ? prev : [...prev, 'ງານລ້ຽງ']
                        );
                        setPaidManuallyEdited(false);
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                        eventType === 'banquet'
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <PartyPopper className="w-3.5 h-3.5" />
                      <span>ງານລ້ຽງ / ງານສະເພາະ</span>
                    </button>
                  </div>
                </div>

                {eventType === 'banquet' ? (
                  <div className="space-y-3 rounded-lg border border-rose-200 bg-gradient-to-br from-rose-50/70 via-white to-amber-50/50 p-3">
                    <div className="text-xs font-semibold text-rose-950">
                      ຮູບແບບຄິດໄລ່ລາຄາງານລ້ຽງ / ຈອງງານສະເພາະ:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {(
                        [
                          {
                            key: 'venue_only',
                            title: '1. ຈອງສະຖານທີ່ລ້າ',
                            sub: 'ເໝົາຫ້ອງ × ຈຳນວນມື້',
                          },
                          {
                            key: 'per_table',
                            title: '2. ຄິດເປັນໂຕະອາຫານ',
                            sub: 'ຈຳນວນໂຕະ × ລາຄາ/ໂຕະ',
                          },
                          {
                            key: 'package_per_person',
                            title: '3. ແພັກເກັດຫົວຄົນ',
                            sub: 'ລວມເຄື່ອງດື່ມ & ນັກເສບ',
                          },
                        ] as { key: BanquetPricingMode; title: string; sub: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setBanquetPricingMode(opt.key);
                            if (opt.key === 'package_per_person') {
                              setDrinksProvider('self');
                              setDrinksFee(0);
                              setBandProvider('none');
                              setBandFee(0);
                            }
                            setPaidManuallyEdited(false);
                          }}
                          className={`px-2.5 py-2 text-xs font-semibold rounded-lg border text-left cursor-pointer ${
                            banquetPricingMode === opt.key
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-700 border-slate-300'
                          }`}
                        >
                          <div>{opt.title}</div>
                          <div className="text-[10px] opacity-80 font-normal">{opt.sub}</div>
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          ຈຳນວນແຂກຮ່ວມງານ (ຄົນ) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          value={guestsCount}
                          onChange={(e) => setGuestsCount(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
                        />
                      </div>

                      {banquetPricingMode === 'per_table' && (
                        <>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              ຈຳນວນໂຕະອາຫານ *
                            </label>
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={tablesCount}
                              onChange={(e) => setTablesCount(Math.max(1, Number(e.target.value)))}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-slate-700 mb-1">
                              ລາຄາຕໍ່ໂຕະ *
                            </label>
                            <FormattedNumberInput
                              min={0}
                              allowDecimal={currency === 'USD'}
                              value={ratePerTable}
                              onChange={setRatePerTable}
                              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                            />
                          </div>
                        </>
                      )}

                      {banquetPricingMode === 'package_per_person' && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            ລາຄາແພັກເກັດ / ຄົນ / ມື້ *
                          </label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={packageRatePerPerson}
                            onChange={setPackageRatePerPerson}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                          />
                        </div>
                      )}

                      {banquetPricingMode === 'venue_only' && (
                        <div className="sm:col-span-2">
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            ຄ່າເຊົ່າສະຖານທີ່ / ມື້ *
                          </label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={roomRatePerDay}
                            onChange={setRoomRatePerDay}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                          />
                        </div>
                      )}
                    </div>

                    {/* Drinks & Band / Sound: hidden when package_per_person (already included) */}
                    {banquetPricingMode === 'package_per_person' ? (
                      <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-900 flex items-center gap-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        <span>ລວມເຄື່ອງດື່ມ ແລະ ນັກເສບ/ເຄື່ອງສຽງໃນແພັກເກັດແລ້ວ</span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-rose-200/70">
                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <Wine className="w-3.5 h-3.5 text-purple-700" />
                            <span>ເຄື່ອງດື່ມ</span>
                          </label>
                          <select
                            value={drinksProvider}
                            onChange={(e) => setDrinksProvider(e.target.value as DrinksProvider)}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="self">ລູກຄ້າເອົາມາເອງ (ບໍ່ຄິດໄລ່)</option>
                            <option value="hotel">ໂຮງແຮມຈັດໃຫ້ (ຄິດເງິນເພີ່ມ)</option>
                          </select>
                          {drinksProvider === 'hotel' && (
                            <FormattedNumberInput
                              min={0}
                              allowDecimal={currency === 'USD'}
                              value={drinksFee}
                              onChange={setDrinksFee}
                              placeholder="ຄ່າເຄື່ອງດື່ມລວມ"
                              className="w-full px-2.5 py-1.5 text-xs border border-purple-300 rounded-lg font-mono bg-white tabular-nums"
                            />
                          )}
                        </div>

                        <div className="space-y-1.5">
                          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                            <Music className="w-3.5 h-3.5 text-indigo-700" />
                            <span>ນັກເສບ / ນັກຮ້ອງ / ເຄື່ອງສຽງ</span>
                          </label>
                          <select
                            value={bandProvider}
                            onChange={(e) => setBandProvider(e.target.value as BandProvider)}
                            className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="none">ບໍ່ມີ</option>
                            <option value="self">ລູກຄ້າເອົາມາເອງ</option>
                            <option value="hotel">ແພັກເກັດພ້ອມນັກເສບ &amp; ນັກຮ້ອງໂຮງແຮມ</option>
                          </select>
                          {bandProvider === 'hotel' && (
                            <FormattedNumberInput
                              min={0}
                              allowDecimal={currency === 'USD'}
                              value={bandFee}
                              onChange={setBandFee}
                              placeholder="ຄ່ານັກເສບ & ເຄື່ອງສຽງ"
                              className="w-full px-2.5 py-1.5 text-xs border border-indigo-300 rounded-lg font-mono bg-white tabular-nums"
                            />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="text-xs font-semibold text-teal-950">
                      ຮູບແບບການຄິດໄລ່ລາຄາຫ້ອງປະຊຸມ:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPricingMode('room_only');
                          setPaidManuallyEdited(false);
                        }}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left cursor-pointer ${
                          pricingMode === 'room_only'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <div>1. ເໝົາຫ້ອງປະຊຸມຕໍ່ມື້</div>
                        <div className="text-[10px] opacity-80 font-normal">
                          ຄິດໄລ່ຕາມຄ່າເຊົ່າຫ້ອງ × ຈຳນວນມື້
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPricingMode('package_per_person');
                          setIncludeSnacks(true);
                          setPaidManuallyEdited(false);
                        }}
                        className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left cursor-pointer ${
                          pricingMode === 'package_per_person'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        <div>2. ເພັກເກັດຕໍ່ຫົວຄົນຕໍ່ມື້ (ລວມອາຫານວ່າງ)</div>
                        <div className="text-[10px] opacity-80 font-normal">
                          ຄິດໄລ່ຕາມຈຳນວນຄົນ × ລາຄາ/ຄົນ × ມື້
                        </div>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">
                          ຈຳນວນຜູ້ເຂົ້າຮ່ວມ (ຄົນ) *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={5000}
                          value={guestsCount}
                          onChange={(e) => setGuestsCount(Math.max(1, Number(e.target.value)))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white"
                        />
                      </div>
                      {pricingMode === 'package_per_person' ? (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            ລາຄາເພັກເກັດ / ຄົນ / ມື້ *
                          </label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={packageRatePerPerson}
                            onChange={setPackageRatePerPerson}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block text-xs font-medium text-slate-700 mb-1">
                            ຄ່າເຊົ່າຫ້ອງ / ມື້ *
                          </label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={roomRatePerDay}
                            onChange={setRoomRatePerDay}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Meeting Room Extra Services & Translation */}
            {isEventOrMeetingForm && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
                <div className="flex flex-wrap items-center gap-5">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeSnacks}
                      onChange={(e) => setIncludeSnacks(e.target.checked)}
                    />
                    <Coffee className="w-3.5 h-3.5 text-amber-700" />
                    <span>ລວມອາຫານວ່າງ</span>
                  </label>

                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeTranslation}
                      onChange={(e) => setIncludeTranslation(e.target.checked)}
                    />
                    <Languages className="w-3.5 h-3.5 text-sky-700" />
                    <span>ມີບໍລິການແປພາສາ</span>
                  </label>
                </div>

                {includeTranslation && (
                  <div className="rounded-lg border border-sky-200 bg-white p-3 space-y-2.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                        <input
                          type="radio"
                          checked={translationProvider === 'self'}
                          onChange={() => setTranslationProvider('self')}
                        />
                        <span>ລູກຄ້າຈັດຫານັກແປເອງ</span>
                      </label>
                      <label className="flex items-center gap-2 text-xs font-medium text-sky-900 cursor-pointer">
                        <input
                          type="radio"
                          checked={translationProvider === 'hotel'}
                          onChange={() => setTranslationProvider('hotel')}
                        />
                        <span>ໃຫ້ທາງໂຮງແຮມຊອກໃຫ້ (ຄິດໄລ່ເພີ່ມ)</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-700 mb-1">
                          ຄູ່ພາສາແປ:
                        </label>
                        <select
                          value={translationLanguage}
                          onChange={(e) => setTranslationLanguage(e.target.value)}
                          className="w-full px-2.5 py-1.5 text-xs border border-sky-300 rounded-lg bg-white text-slate-800"
                        >
                          {TRANSLATION_LANGUAGE_PRESETS.map((lang) => (
                            <option key={lang} value={lang}>
                              {lang}
                            </option>
                          ))}
                          <option value="__custom__">ພາສາອື່ນໆ (ລະບຸເອງ)...</option>
                        </select>
                      </div>
                      {translationLanguage === '__custom__' && (
                        <div>
                          <label className="block text-[11px] font-medium text-slate-700 mb-1">
                            ລະບຸພາສາແປ:
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={customTranslationLang}
                            onChange={(e) => setCustomTranslationLang(e.target.value)}
                            placeholder="ເຊັ່ນ: ລາວ ↔ ຍີ່ປຸ່ນ"
                            className="w-full px-2.5 py-1.5 text-xs border border-sky-300 rounded-lg bg-white"
                          />
                        </div>
                      )}
                      {translationProvider === 'hotel' && (
                        <div>
                          <label className="block text-[11px] font-medium text-sky-900 mb-1">
                            ລາຄາຄ່າແປພາສາ / ມື້:
                          </label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={translationRatePerDay}
                            onChange={setTranslationRatePerDay}
                            className="w-full px-2.5 py-1.5 text-xs border border-sky-300 rounded-lg font-mono bg-white tabular-nums"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                <div className="space-y-2 pt-1 border-t border-slate-200">
                  <div className="text-[11px] font-semibold text-slate-800">
                    ບໍລິການອື່ນໆ (ເລືອກໄດ້ຫຼາຍລາຍການ):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {MEETING_EXTRA_SERVICE_PRESETS.map((svc) => {
                      const active = extraServices.includes(svc);
                      return (
                        <button
                          key={svc}
                          type="button"
                          onClick={() => toggleExtraService(svc)}
                          className={`px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                          }`}
                        >
                          {active ? '✓ ' : '+ '}
                          {svc}
                        </button>
                      );
                    })}
                    {extraServices
                      .filter((s) => !MEETING_EXTRA_SERVICE_PRESETS.includes(s))
                      .map((svc) => (
                        <button
                          key={svc}
                          type="button"
                          onClick={() => toggleExtraService(svc)}
                          className="px-2.5 py-1 text-[11px] font-medium rounded-lg border bg-teal-700 text-white border-teal-700 cursor-pointer"
                        >
                          ✓ {svc} ×
                        </button>
                      ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      maxLength={60}
                      value={newExtraServiceInput}
                      onChange={(e) => setNewExtraServiceInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addCustomExtraService();
                        }
                      }}
                      placeholder="ເພີ່ມບໍລິການອື່ນໆເອງ..."
                      className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                    />
                    <button
                      type="button"
                      onClick={addCustomExtraService}
                      className="px-3 py-1.5 text-xs font-semibold bg-white border border-teal-400 text-teal-900 rounded-lg hover:bg-teal-100 cursor-pointer"
                    >
                      + ເພີ່ມ
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Discount + Totals + Prefilled Paid Amount */}
            {isEventOrMeetingForm ? (
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຮູບແບບສ່ວນຫຼຸດ
                    </label>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => setDiscountMode('amount')}
                        className={`flex-1 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                          discountMode === 'amount'
                            ? 'bg-teal-700 text-white border-teal-700'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        ຈຳນວນ
                      </button>
                      <button
                        type="button"
                        onClick={() => setDiscountMode('percent')}
                        className={`flex-1 py-2 text-xs font-medium rounded-lg border cursor-pointer ${
                          discountMode === 'percent'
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
                      {discountMode === 'percent' ? 'ສ່ວນຫຼຸດ (%)' : 'ຈຳນວນສ່ວນຫຼຸດ'}
                    </label>
                    {discountMode === 'percent' ? (
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={discountValue}
                        onChange={(e) => setDiscountValue(Math.max(0, Number(e.target.value)))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                      />
                    ) : (
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={discountValue}
                        onChange={(v) => setDiscountValue(Math.max(0, v))}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                      />
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຮັບເງິນ ({formatMoney(meetingNetAmount, currency)})
                    </label>
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={paidAmount}
                      onChange={(v) => {
                        setPaidManuallyEdited(true);
                        setPaidAmount(v);
                      }}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono bg-white tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono pt-2 border-t border-slate-200 tabular-nums">
                  <span className="text-slate-600">
                    ລາຄາກ່ອນຫຼຸດ: {formatMoney(meetingGrossAmount, currency)}
                  </span>
                  {meetingDiscountAmount > 0 && (
                    <span className="text-teal-800">
                      ສ່ວນຫຼຸດ: -{formatMoney(meetingDiscountAmount, currency)}
                    </span>
                  )}
                  <span className="font-bold text-slate-950">
                    ຍອດສຸດທິ: {formatMoney(meetingNetAmount, currency)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {formKind !== 'maintenance' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຄົນ</label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={guestsCount}
                      onChange={(e) => setGuestsCount(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {formKind === 'maintenance' ? 'ຄ່າສ້ອມແປງລວມ' : 'ຍອດຄ່າບໍລິການລວມ'}
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={amount}
                    onChange={setAmount}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
                {formKind !== 'maintenance' && (
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      ຈຳນວນທີ່ຊຳລະແລ້ວ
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
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ຊ່ອງທາງຊຳລະເງິນ
                </label>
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
              {!editingOp && (
                <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer pt-4">
                  <input
                    type="checkbox"
                    checked={recordToLedger}
                    onChange={(e) => setRecordToLedger(e.target.checked)}
                  />
                  <span>
                    {formKind === 'maintenance'
                      ? 'ບັນທຶກຄ່າໃຊ້ຈ່າຍເຂົ້າບັນຊີອັດຕະໂນມັດ'
                      : 'ບັນທຶກຍອດທີ່ຊຳລະເຂົ້າລາຍຮັບອັດຕະໂນມັດ'}
                  </span>
                </label>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດ</label>
              <input
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ລາຍລະອຽດເພີ່ມເຕີມ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
              >
                ຍົກເລີກ
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
              >
                {busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຂໍ້ມູນ'}
              </button>
            </div>
          </form>
        </div>
      </DraggableModal>

      {/* Modal: Quick Add Payment (Draggable) */}
      <DraggableModal
        open={Boolean(payTarget)}
        onClose={() => setPayTarget(null)}
        title="ຮັບຊຳລະເງິນເພີ່ມ"
        icon={<Wallet className="w-4 h-4 text-emerald-700" />}
        maxWidthClass="max-w-sm"
      >
        {payTarget && (
          <div className="p-5">
            {opsError && (
              <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {opsError}
              </div>
            )}
            <form onSubmit={(e) => void handleAddPayment(e)} className="space-y-3">
              <div className="text-xs text-slate-600">
                ລາຍການ: <span className="font-semibold text-slate-900">{payTarget.title}</span>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ຈຳນວນເງິນທີ່ຮັບເພີ່ມ *
                </label>
                <FormattedNumberInput
                  min={1}
                  required
                  allowDecimal={currency === 'USD'}
                  value={payDelta}
                  onChange={setPayDelta}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ຊ່ອງທາງຮັບເງິນ
                </label>
                <select
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as PaymentMethod)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPayTarget(null)}
                  className="px-3.5 py-2 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  {busy ? 'ກຳລັງບັນທຶກ...' : 'ຢືນຢັນຮັບເງິນ'}
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Modal: Confirm Online Meeting Request (Draggable) */}
      <DraggableModal
        open={Boolean(confirmMeetingTarget)}
        onClose={() => setConfirmMeetingTarget(null)}
        title={
          confirmMeetingTarget
            ? `ຢືນຢັນການຈອງຫ້ອງປະຊຸມ — ${confirmMeetingTarget.requestCode}`
            : ''
        }
        icon={<Globe className="w-5 h-5 text-fuchsia-700" />}
        maxWidthClass="max-w-xl"
      >
        {confirmMeetingTarget && (
          <div className="p-6">
            {opsError && (
              <div className="mb-3 rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800 break-words">
                {opsError}
              </div>
            )}
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setBusy(true);
                setOpsError(null);
                try {
                  await confirmOnlineMeetingRequest({
                    request: confirmMeetingTarget,
                    days: cmDays,
                    guestsCount: cmGuests,
                    eventType: cmEventType,
                    pricingMode: cmPricingMode,
                    banquetPricingMode: cmEventType === 'banquet' ? cmBanquetMode : 'venue_only',
                    tablesCount:
                      cmEventType === 'banquet' && cmBanquetMode === 'per_table' ? cmTablesCount : 0,
                    ratePerTable:
                      cmEventType === 'banquet' && cmBanquetMode === 'per_table' ? cmRatePerTable : 0,
                    drinksProvider:
                      cmEventType === 'banquet' && cmBanquetMode !== 'package_per_person'
                        ? cmDrinksProvider
                        : 'self',
                    drinksFee:
                      cmEventType === 'banquet' &&
                      cmBanquetMode !== 'package_per_person' &&
                      cmDrinksProvider === 'hotel'
                        ? cmDrinksFee
                        : 0,
                    bandProvider:
                      cmEventType === 'banquet' && cmBanquetMode !== 'package_per_person'
                        ? cmBandProvider
                        : 'none',
                    bandFee:
                      cmEventType === 'banquet' &&
                      cmBanquetMode !== 'package_per_person' &&
                      cmBandProvider === 'hotel'
                        ? cmBandFee
                        : 0,
                    roomRatePerDay: cmRoomRate,
                    packageRatePerPerson: cmPkgRate,
                    translationProvider: cmTransProvider,
                    translationRatePerDay: cmTransProvider === 'hotel' ? cmTransRate : 0,
                    discountMode: cmDiscountMode,
                    discountValue: cmDiscountVal,
                    discountAmount: cmDiscountAmount,
                    finalAmount: cmNetTotal,
                    paidAmount: cmPaidAmount,
                    paymentMethod: cmPayMethod,
                    replyMessage: cmReplyText,
                    uid,
                    userName,
                    staffUids,
                  });
                  setLastConfirmedMeetingWa({
                    name: confirmMeetingTarget.organizerName,
                    phone: confirmMeetingTarget.organizerPhone,
                    title: confirmMeetingTarget.title,
                    message: cmReplyText,
                  });
                  setConfirmMeetingTarget(null);
                } catch (err) {
                  setOpsError(formatActionError(err));
                } finally {
                  setBusy(false);
                }
              }}
              className="space-y-4 text-xs"
            >
              <div className="rounded-xl border border-fuchsia-200 bg-fuchsia-50/70 p-3.5 space-y-1">
                <div className="font-bold text-sm text-fuchsia-950">{confirmMeetingTarget.title}</div>
                <div className="text-slate-700">
                  ຜູ້ຈອງ: <strong>{confirmMeetingTarget.organizerName}</strong> ·{' '}
                  <span className="font-mono">{confirmMeetingTarget.organizerPhone || '-'}</span>
                </div>
                <div className="font-mono text-slate-700">
                  {confirmMeetingTarget.date} · {confirmMeetingTarget.timeSlot} ·{' '}
                  {confirmMeetingTarget.locationOrRoom}
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ປະເພດງານ</label>
                  <select
                    value={cmEventType}
                    onChange={(e) => setCmEventType(e.target.value as MeetingEventType)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="meeting">ກອງປະຊຸມ</option>
                    <option value="banquet">ງານລ້ຽງ (ແຈ້ງຄົວ)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຈຳນວນມື້</label>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    value={cmDays}
                    onChange={(e) => setCmDays(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຈຳນວນຄົນ</label>
                  <input
                    type="number"
                    min={1}
                    max={5000}
                    value={cmGuests}
                    onChange={(e) => setCmGuests(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              {cmEventType === 'banquet' ? (
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        ຮູບແບບຄິດໄລ່ງານລ້ຽງ
                      </label>
                      <select
                        value={cmBanquetMode}
                        onChange={(e) => {
                          const next = e.target.value as BanquetPricingMode;
                          setCmBanquetMode(next);
                          if (next === 'package_per_person') {
                            setCmDrinksProvider('self');
                            setCmDrinksFee(0);
                            setCmBandProvider('none');
                            setCmBandFee(0);
                          }
                        }}
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="venue_only">ຈອງສະຖານທີ່ລ້າ</option>
                        <option value="per_table">ຄິດໄລ່ເປັນໂຕະອາຫານ</option>
                        <option value="package_per_person">ແພັກເກັດຕໍ່ຫົວຄົນ (ລວມເຄື່ອງດື່ມ & ນັກເສບ)</option>
                      </select>
                    </div>
                    {cmBanquetMode === 'per_table' ? (
                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">ຈຳນວນໂຕະ</label>
                          <input
                            type="number"
                            min={1}
                            max={500}
                            value={cmTablesCount}
                            onChange={(e) => setCmTablesCount(Math.max(1, Number(e.target.value)))}
                            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                          />
                        </div>
                        <div>
                          <label className="block font-medium text-slate-700 mb-1">ລາຄາ/ໂຕະ</label>
                          <FormattedNumberInput
                            min={0}
                            allowDecimal={currency === 'USD'}
                            value={cmRatePerTable}
                            onChange={setCmRatePerTable}
                            className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                          />
                        </div>
                      </div>
                    ) : cmBanquetMode === 'package_per_person' ? (
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ລາຄາແພັກເກັດ / ຄົນ / ມື້
                        </label>
                        <FormattedNumberInput
                          min={0}
                          allowDecimal={currency === 'USD'}
                          value={cmPkgRate}
                          onChange={setCmPkgRate}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                        />
                      </div>
                    ) : (
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ຄ່າສະຖານທີ່ / ມື້
                        </label>
                        <FormattedNumberInput
                          min={0}
                          allowDecimal={currency === 'USD'}
                          value={cmRoomRate}
                          onChange={setCmRoomRate}
                          className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                        />
                      </div>
                    )}
                  </div>
                  {cmBanquetMode === 'package_per_person' ? (
                    <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 px-3 py-2 text-[11px] font-medium text-emerald-900 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                      <span>ລວມເຄື່ອງດື່ມ ແລະ ນັກເສບ/ເຄື່ອງສຽງໃນແພັກເກັດແລ້ວ</span>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">ເຄື່ອງດື່ມ</label>
                        <div className="flex gap-2">
                          <select
                            value={cmDrinksProvider}
                            onChange={(e) => setCmDrinksProvider(e.target.value as DrinksProvider)}
                            className="flex-1 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="self">ເອົາມາເອງ</option>
                            <option value="hotel">ໂຮງແຮມຈັດໃຫ້</option>
                          </select>
                          {cmDrinksProvider === 'hotel' && (
                            <FormattedNumberInput
                              min={0}
                              allowDecimal={currency === 'USD'}
                              value={cmDrinksFee}
                              onChange={setCmDrinksFee}
                              placeholder="ຄ່າເຄື່ອງດື່ມ"
                              className="w-28 px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                            />
                          )}
                        </div>
                      </div>
                      <div>
                        <label className="block font-medium text-slate-700 mb-1">
                          ນັກເສບ / ເຄື່ອງສຽງ
                        </label>
                        <div className="flex gap-2">
                          <select
                            value={cmBandProvider}
                            onChange={(e) => setCmBandProvider(e.target.value as BandProvider)}
                            className="flex-1 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                          >
                            <option value="none">ບໍ່ມີ</option>
                            <option value="self">ເອົາມາເອງ</option>
                            <option value="hotel">ໂຮງແຮມຈັດໃຫ້</option>
                          </select>
                          {cmBandProvider === 'hotel' && (
                            <FormattedNumberInput
                              min={0}
                              allowDecimal={currency === 'USD'}
                              value={cmBandFee}
                              onChange={setCmBandFee}
                              placeholder="ຄ່ານັກເສບ"
                              className="w-28 px-2 py-1.5 text-xs border border-slate-300 rounded-lg font-mono bg-white"
                            />
                          )}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-medium text-slate-700 mb-1">ຮູບແບບລາຄາ</label>
                    <select
                      value={cmPricingMode}
                      onChange={(e) =>
                        setCmPricingMode(e.target.value as 'room_only' | 'package_per_person')
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="room_only">ເໝົາຫ້ອງຕໍ່ມື້</option>
                      <option value="package_per_person">ເພັກເກັດ/ຄົນ/ມື້</option>
                    </select>
                  </div>
                  {cmPricingMode === 'package_per_person' ? (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">
                        ລາຄາເພັກເກັດ / ຄົນ / ມື້
                      </label>
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={cmPkgRate}
                        onChange={setCmPkgRate}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  ) : (
                    <div>
                      <label className="block font-medium text-slate-700 mb-1">ຄ່າເຊົ່າຫ້ອງ / ມື້</label>
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={cmRoomRate}
                        onChange={setCmRoomRate}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  )}
                </div>
              )}

              {confirmMeetingTarget.includeTranslation && (
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ຄ່າແປພາສາ/ມື້ ({cmTransProvider === 'hotel' ? 'ໂຮງແຮມຊອກໃຫ້' : 'ຊອກເອງ'})
                  </label>
                  <div className="flex gap-2">
                    <select
                      value={cmTransProvider}
                      onChange={(e) => setCmTransProvider(e.target.value as 'self' | 'hotel')}
                      className="px-2 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="self">ຊອກເອງ</option>
                      <option value="hotel">ໂຮງແຮມຊອກໃຫ້</option>
                    </select>
                    {cmTransProvider === 'hotel' && (
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={cmTransRate}
                        onChange={setCmTransRate}
                        className="flex-1 px-2.5 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                      />
                    )}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-3 gap-3 items-end">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ສ່ວນຫຼຸດ</label>
                  <select
                    value={cmDiscountMode}
                    onChange={(e) => setCmDiscountMode(e.target.value as 'amount' | 'percent')}
                    className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="amount">ຈຳນວນເງິນ</option>
                    <option value="percent">ເປີເຊັນ (%)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    {cmDiscountMode === 'percent' ? '(%)' : 'ມູນຄ່າຫຼຸດ'}
                  </label>
                  {cmDiscountMode === 'percent' ? (
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={cmDiscountVal}
                      onChange={(e) => setCmDiscountVal(Math.max(0, Number(e.target.value)))}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                    />
                  ) : (
                    <FormattedNumberInput
                      min={0}
                      allowDecimal={currency === 'USD'}
                      value={cmDiscountVal}
                      onChange={setCmDiscountVal}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                    />
                  )}
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">
                    ຮັບເງິນ ({formatMoney(cmNetTotal, currency)})
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={cmPaidAmount}
                    onChange={(v) => {
                      setCmPaidManuallyEdited(true);
                      setCmPaidAmount(v);
                    }}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">ຊ່ອງທາງຮັບເງິນ</label>
                  <select
                    value={cmPayMethod}
                    onChange={(e) => setCmPayMethod(e.target.value as PaymentMethod)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {Object.entries(PAYMENT_METHOD_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between font-mono">
                  <span className="text-slate-600">ຍອດລວມສຸດທິ:</span>
                  <span className="font-bold text-sm text-slate-950">
                    {formatMoney(cmNetTotal, currency)}
                  </span>
                </div>
              </div>

              <div>
                <label className="block font-medium text-slate-700 mb-1">ຂໍ້ຄວາມຕອບກັບລູກຄ້າ:</label>
                <textarea
                  rows={2}
                  required
                  maxLength={500}
                  value={cmReplyText}
                  onChange={(e) => setCmReplyText(e.target.value)}
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmMeetingTarget(null)}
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
                  <span>{busy ? 'ກຳລັງຢືນຢັນ...' : 'ຢືນຢັນການຈອງ & ຕອບກັບ'}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </DraggableModal>

      {/* Meal Diner Picker Modal (Multi-Guest Partial & Per-Person Check-Off) */}
      <DraggableModal
        open={Boolean(mealPickerTarget)}
        onClose={() => setMealPickerTarget(null)}
        title={
          mealPickerTarget
            ? `ເລືອກຜູ້ກິນອາຫານ — ຫ້ອງ ${mealPickerTarget.booking.roomNumber}`
            : ''
        }
        subtitle={
          mealPickerTarget
            ? `${MEAL_TYPE_LABELS[mealPickerTarget.mealType]} · ວັນທີ ${mealPickerTarget.date} · ພັກ ${mealPickerTarget.booking.guestsCount} ຄົນ`
            : ''
        }
        icon={<UtensilsCrossed className="w-5 h-5 text-amber-700" />}
        maxWidthClass="max-w-lg"
        headerClassName="bg-gradient-to-r from-amber-50 via-white to-teal-50"
      >
        {mealPickerTarget && (() => {
          const bk = mealPickerTarget.booking;
          const mt = mealPickerTarget.mealType;
          const existingLog = allMealLogsMap.get(`${bk.id}_${mealPickerTarget.date}_${mt}`);
          const isMealFree =
            mt === 'breakfast'
              ? Boolean(bk.freeBreakfast)
              : mt === 'lunch'
              ? Boolean(bk.freeLunch)
              : Boolean(bk.freeDinner);
          const unitPrice =
            mt === 'breakfast'
              ? breakfastPriceInput
              : mt === 'lunch'
              ? lunchPriceInput
              : dinnerPriceInput;

          const exemptIdxSet = new Set(mpExemptIndices);
          const selectedIdxSet = new Set(mpSelectedIndices);
          const eatenCount = mpGuestNames.filter((_, idx) => selectedIdxSet.has(idx)).length;
          const payingCount = isMealFree
            ? 0
            : mpGuestNames.filter((_, idx) => selectedIdxSet.has(idx) && !exemptIdxSet.has(idx))
                .length;
          const estCharge = payingCount * unitPrice;

          return (
            <form onSubmit={(e) => void handleSaveMealPicker(e)} className="p-5 space-y-4 text-xs">
              {diningError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {diningError}
                </div>
              )}
              <div className="rounded-xl bg-amber-50/80 border border-amber-200 p-3 text-[11px] text-amber-950">
                ໝາຍຕິກສະເພາະຜູ້ທີ່ກິນອາຫານຄາບນີ້ (ສາມາດແກ້ຊື່ ເຊັ່ນ ຜູ້ A, B, C ຫຼື ຕິກ &quot;ເດັກນ້ອຍ/ຟຣີ&quot; ເພື່ອບໍ່ຄິດເງິນໄດ້).
              </div>

              {/* Quick Headcount Buttons */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold text-slate-600 mr-1">ເລືອກໄວ:</span>
                {Array.from({ length: mpGuestNames.length }, (_, idx) => idx + 1).map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      const allIndices = mpGuestNames.map((_, idx) => idx);
                      const nonExempt = allIndices.filter((idx) => !exemptIdxSet.has(idx));
                      const pool =
                        nonExempt.length >= n
                          ? nonExempt
                          : [...nonExempt, ...allIndices.filter((idx) => exemptIdxSet.has(idx))];
                      setMpSelectedIndices(pool.slice(0, n));
                    }}
                    className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                      eatenCount === n
                        ? 'bg-amber-600 text-white border-amber-700'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-amber-50'
                    }`}
                  >
                    {n} ຄົນ
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setMpSelectedIndices([])}
                  className="px-2 py-1 rounded-lg border border-rose-200 text-rose-700 bg-rose-50/60 hover:bg-rose-100 text-[11px] font-semibold cursor-pointer"
                >
                  ບໍ່ໄດ້ກິນ (0)
                </button>
              </div>

              {/* Per-Person List */}
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {mpGuestNames.map((name, idx) => {
                  const isSelected = selectedIdxSet.has(idx);
                  const isExempt = exemptIdxSet.has(idx);
                  return (
                    <div
                      key={idx}
                      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 transition-colors ${
                        isSelected
                          ? 'border-amber-400 bg-amber-50/60'
                          : 'border-slate-200 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setMpSelectedIndices((prev) =>
                                prev.includes(idx) ? prev : [...prev, idx]
                              );
                            } else {
                              setMpSelectedIndices((prev) => prev.filter((x) => x !== idx));
                            }
                          }}
                          className="w-4 h-4 accent-amber-600 cursor-pointer shrink-0"
                        />
                        <input
                          type="text"
                          maxLength={60}
                          value={name}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setMpGuestNames((prev) =>
                              prev.map((item, i) => (i === idx ? nextVal : item))
                            );
                          }}
                          className="w-full max-w-[170px] px-2 py-1 text-xs font-semibold border border-slate-200 rounded-md bg-white text-slate-900"
                        />
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <label className="inline-flex items-center gap-1 text-[11px] text-emerald-800 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isExempt}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setMpExemptIndices((prev) =>
                                  prev.includes(idx) ? prev : [...prev, idx]
                                );
                              } else {
                                setMpExemptIndices((prev) => prev.filter((x) => x !== idx));
                              }
                            }}
                            className="w-3.5 h-3.5 accent-emerald-600 cursor-pointer"
                          />
                          <span>ລູກນ້ອຍ/ຟຣີ</span>
                        </label>
                        <span
                          className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded ${
                            !isSelected
                              ? 'bg-slate-100 text-slate-400'
                              : isMealFree || isExempt
                              ? 'bg-emerald-100 text-emerald-800'
                              : 'bg-amber-100 text-amber-950'
                          }`}
                        >
                          {!isSelected
                            ? 'ບໍ່ກິນ'
                            : isMealFree || isExempt
                            ? 'ຟຣີ 0'
                            : formatMoney(unitPrice, currency)}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Total Summary */}
              <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 flex items-center justify-between">
                <div className="text-slate-700">
                  <div>
                    ກິນຄາບນີ້: <strong className="font-mono">{eatenCount}</strong> ຄົນ (ຄິດເງິນ{' '}
                    <strong className="font-mono text-amber-900">{payingCount}</strong> ຄົນ)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    ລາຄາຕໍ່ຄົນ: {isMealFree ? 'ຟຣີ' : formatMoney(unitPrice, currency)}
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-500">ຍອດເພີ່ມເຂົ້າບິນ:</div>
                  <div className="text-sm font-bold font-mono text-amber-950">
                    {formatMoney(estCharge, currency)}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div>
                  {existingLog && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleClearMealFromPicker()}
                      className="px-3 py-1.5 text-xs font-semibold border border-rose-300 text-rose-700 bg-rose-50 rounded-lg hover:bg-rose-100 cursor-pointer disabled:opacity-50"
                    >
                      ລຶບຄາບນີ້ອອກ
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMealPickerTarget(null)}
                    className="px-3.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    ຍົກເລີກ
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-amber-600 text-white rounded-lg hover:bg-amber-700 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກຄາບນີ້'}</span>
                  </button>
                </div>
              </div>
            </form>
          );
        })()}
      </DraggableModal>

      {/* Guest Names & Child/Exempt Setup Modal */}
      <DraggableModal
        open={Boolean(guestSetupBooking)}
        onClose={() => setGuestSetupBooking(null)}
        title={
          guestSetupBooking
            ? `ຕັ້ງຄ່າຜູ້ກິນອາຫານ — ຫ້ອງ ${guestSetupBooking.roomNumber}`
            : ''
        }
        subtitle={
          guestSetupBooking
            ? `${guestSetupBooking.guestName} · ພັກ ${guestSetupBooking.guestsCount} ຄົນ`
            : ''
        }
        icon={<Users className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-amber-50"
      >
        {guestSetupBooking && (() => {
          const summary = summarizeBookingMeals(guestSetupBooking, mealLogs);
          const personStats = new Map(summary.perPerson.map((p) => [p.name, p]));
          const exemptIdxSet = new Set(gsExemptIndices);
          return (
            <form onSubmit={(e) => void handleSaveGuestSetup(e)} className="p-5 space-y-4 text-xs">
              {diningError && (
                <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                  {diningError}
                </div>
              )}
              <div className="rounded-xl bg-teal-50/70 border border-teal-200 p-3 text-[11px] text-teal-950">
                ກຳນົດຊື່ແຂກໃນຫ້ອງ (ເຊັ່ນ ຜູ້ A, ຜູ້ B, ຜູ້ C, ລູກນ້ອຍ) ແລະ ຕິກ &quot;ບໍ່ຄິດເງິນ&quot; ສຳລັບເດັກນ້ອຍທີ່ບໍ່ໄລ່ຄ່າອາຫານ.
              </div>

              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {gsGuestNames.map((name, idx) => {
                  const isExempt = exemptIdxSet.has(idx);
                  const stats = personStats.get(name);
                  return (
                    <div
                      key={idx}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2"
                    >
                      <div className="flex-1 min-w-0 space-y-1">
                        <input
                          type="text"
                          maxLength={60}
                          required
                          value={name}
                          onChange={(e) => {
                            const nextVal = e.target.value;
                            setGsGuestNames((prev) =>
                              prev.map((item, i) => (i === idx ? nextVal : item))
                            );
                          }}
                          className="w-full px-2.5 py-1 text-xs font-semibold border border-slate-300 rounded-md bg-white text-slate-900"
                        />
                        {stats && stats.total > 0 && (
                          <div className="text-[10px] font-mono text-slate-500">
                            ກິນແລ້ວ: ເຊົ້າ {stats.breakfast} · ສວຍ {stats.lunch} · ແລງ {stats.dinner}
                          </div>
                        )}
                      </div>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-800 cursor-pointer shrink-0 select-none">
                        <input
                          type="checkbox"
                          checked={isExempt}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setGsExemptIndices((prev) =>
                                prev.includes(idx) ? prev : [...prev, idx]
                              );
                            } else {
                              setGsExemptIndices((prev) => prev.filter((x) => x !== idx));
                            }
                          }}
                          className="w-4 h-4 accent-emerald-600 cursor-pointer"
                        />
                        <span>ລູກນ້ອຍ/ບໍ່ຄິດເງິນ</span>
                      </label>
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setGuestSetupBooking(null)}
                  className="px-3.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  ຍົກເລີກ
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-teal-700 text-white rounded-lg hover:bg-teal-800 cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{busy ? 'ກຳລັງບັນທຶກ...' : 'ບັນທຶກລາຍຊື່'}</span>
                </button>
              </div>
            </form>
          );
        })()}
      </DraggableModal>
    </div>
  );
}
