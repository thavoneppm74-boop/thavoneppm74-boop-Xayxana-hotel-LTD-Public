import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Coffee,
  Languages,
  MessageSquareText,
  Moon,
  Plus,
  QrCode,
  Send,
  Sparkles,
  UtensilsCrossed,
  XCircle,
} from 'lucide-react';
import {
  addDaysISO,
  calcNights,
  formatMoney,
  getRoomTypeLabel,
  getTodayISO,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  ROOM_STATUS_LABELS,
  type CurrencyCode,
  type Floor,
  type HotelBuilding,
  type HotelSettings,
  type MeetingPricingMode,
  type OnlineBooking,
  type OnlineMeetingRequest,
  type PublicHotelInfo,
  type PublicRoom,
  type RoomStatus,
  type RoomTypeConfig,
  type TranslationProvider,
} from '../types/hotel';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  cancelOnlineBookingRequest,
  cancelOnlineMeetingRequest,
  submitMultipleOnlineBookings,
  submitOnlineBooking,
  submitOnlineMeetingRequest,
} from '../lib/hotelService';
import { DraggableModal } from './DraggableModal';
import { DragScrollContainer } from './DragScrollContainer';
import { FormattedNumberInput } from './FormattedNumberInput';
import { HotelQrModal } from './HotelQrModal';

interface OnlineBookingViewProps {
  user: User;
  hotelName?: string;
  currency?: CurrencyCode;
  isStaffMode?: boolean;
  roomTypes?: RoomTypeConfig[];
  buildings?: HotelBuilding[];
  floors?: Floor[];
}

const MEETING_HALL_OPTIONS = [
  'Grand Ballroom (ຊັ້ນ 1 · ຮອງຮັບ 150 ທ່ານ)',
  'VIP Meeting Room A (ຮອງຮັບ 40 ທ່ານ)',
  'Meeting Room B (ຮອງຮັບ 25 ທ່ານ)',
  'ບໍລິເວນຈັດງານ & ສວນໂຮງແຮມ',
];

const MEETING_EXTRA_SERVICES = [
  'ໂປຣເຈັກເຕີ & ຈໍ LED',
  'ລະບົບສຽງ & ໄມໂຄຣໂຟນ',
  'ຊາ-ກາເຟ & ອາຫານຫວ່າງ',
  'ອາຫານທ່ຽງຄະນະປະຊຸມ',
  'ປ້າຍຕ້ອນຮັບ & ດອກໄມ້',
];

function getOnlineRoomStyle(status: RoomStatus, hasPending: boolean, isSelected: boolean): {
  card: string;
  badge: string;
  label: string;
  divider: string;
} {
  if (isSelected) {
    return {
      card: 'bg-gradient-to-br from-fuchsia-100 via-pink-50 to-purple-100 border-fuchsia-600 ring-2 ring-fuchsia-300 text-slate-950 shadow-sm cursor-pointer',
      badge: 'text-fuchsia-950 bg-fuchsia-200/80 px-2 py-0.5 rounded-md',
      label: 'ກຳລັງເລືອກຈອງອອນລາຍ',
      divider: 'border-fuchsia-200',
    };
  }
  if (hasPending) {
    return {
      card: 'bg-gradient-to-br from-fuchsia-200/85 via-pink-100 to-purple-200/85 border-fuchsia-700 text-fuchsia-950 cursor-default',
      badge: 'text-white bg-fuchsia-700 px-2 py-0.5 rounded-md',
      label: 'ຈອງອອນລາຍ (ລໍຖ້າຢືນຢັນ)',
      divider: 'border-fuchsia-300',
    };
  }
  switch (status) {
    case 'available':
      return {
        card: 'bg-gradient-to-br from-white via-emerald-50/35 to-teal-50/40 border-emerald-400 hover:border-fuchsia-600 hover:from-white hover:to-fuchsia-50/40 text-slate-900 cursor-pointer shadow-xs',
        badge: 'text-emerald-900 bg-emerald-100 px-1.5 py-0.5 rounded-md',
        label: 'ວ່າງ',
        divider: 'border-emerald-100',
      };
    case 'occupied':
      return {
        card: 'bg-gradient-to-br from-sky-100 via-sky-50 to-cyan-100 border-sky-500 text-sky-950 cursor-not-allowed',
        badge: 'text-white bg-sky-700 px-1.5 py-0.5 rounded-md',
        label: ROOM_STATUS_LABELS.occupied,
        divider: 'border-sky-200',
      };
    case 'reserved':
      return {
        card: 'bg-gradient-to-br from-amber-100 via-amber-50 to-yellow-100 border-amber-500 text-amber-950 cursor-not-allowed',
        badge: 'text-white bg-amber-700 px-1.5 py-0.5 rounded-md',
        label: ROOM_STATUS_LABELS.reserved,
        divider: 'border-amber-200',
      };
    case 'cleaning':
      return {
        card: 'bg-gradient-to-br from-violet-100 via-purple-50 to-fuchsia-50 border-violet-400 text-violet-950 cursor-not-allowed',
        badge: 'text-violet-900 bg-violet-200 px-1.5 py-0.5 rounded-md',
        label: ROOM_STATUS_LABELS.cleaning,
        divider: 'border-violet-200',
      };
    case 'maintenance':
      return {
        card: 'bg-gradient-to-br from-rose-100 via-red-50 to-orange-50 border-rose-500 text-rose-950 cursor-not-allowed',
        badge: 'text-white bg-rose-700 px-1.5 py-0.5 rounded-md',
        label: ROOM_STATUS_LABELS.maintenance,
        divider: 'border-rose-200',
      };
  }
}

export function OnlineBookingView({
  user,
  hotelName = 'Xayxana Hotel LTD',
  currency = 'LAK',
  isStaffMode = false,
  roomTypes = [],
  buildings,
  floors = [],
}: OnlineBookingViewProps) {
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [publicBuildings, setPublicBuildings] = useState<HotelBuilding[] | undefined>(undefined);
  const [myRequests, setMyRequests] = useState<OnlineBooking[]>([]);
  const [myMeetingRequests, setMyMeetingRequests] = useState<OnlineMeetingRequest[]>([]);
  const [loading, setLoading] = useState(true);

  const [selectedFloorKey, setSelectedFloorKey] = useState<string>('all');
  const [selectedRoom, setSelectedRoom] = useState<PublicRoom | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [multiRoomMode, setMultiRoomMode] = useState(false);
  const [extraRoomIds, setExtraRoomIds] = useState<string[]>([]);
  const [gridMultiSelectMode, setGridMultiSelectMode] = useState(false);
  const [gridSelectedRoomIds, setGridSelectedRoomIds] = useState<string[]>([]);
  const [confirmCancelReqId, setConfirmCancelReqId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);

  // Room booking form state
  const today = getTodayISO();
  const [guestName, setGuestName] = useState(user.displayName || '');
  const [guestPhone, setGuestPhone] = useState('');
  const [guestsCount, setGuestsCount] = useState(2);
  const [checkInDate, setCheckInDate] = useState(today);
  const [checkOutDate, setCheckOutDate] = useState(addDaysISO(today, 1));
  const [includeBreakfast, setIncludeBreakfast] = useState(false);
  const [includeLunch, setIncludeLunch] = useState(false);
  const [includeDinner, setIncludeDinner] = useState(false);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitSuccessCode, setSubmitSuccessCode] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Meeting room online booking modal state
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [mtgTitle, setMtgTitle] = useState('');
  const [mtgRoom, setMtgRoom] = useState(MEETING_HALL_OPTIONS[0]);
  const [mtgOrganizer, setMtgOrganizer] = useState(user.displayName || '');
  const [mtgPhone, setMtgPhone] = useState('');
  const [mtgDate, setMtgDate] = useState(today);
  const [mtgDays, setMtgDays] = useState(1);
  const [mtgTimeSlot, setMtgTimeSlot] = useState('08:00 - 17:00');
  const [mtgGuests, setMtgGuests] = useState(30);
  const [mtgPricingMode, setMtgPricingMode] = useState<MeetingPricingMode>('room_only');
  const [mtgRoomRatePerDay, setMtgRoomRatePerDay] = useState(2500000);
  const [mtgPackageRatePerPerson, setMtgPackageRatePerPerson] = useState(150000);
  const [mtgIncludeSnacks, setMtgIncludeSnacks] = useState(false);
  const [mtgIncludeTranslation, setMtgIncludeTranslation] = useState(false);
  const [mtgTranslationProvider, setMtgTranslationProvider] = useState<TranslationProvider>('self');
  const [mtgTranslationLanguage, setMtgTranslationLanguage] = useState('ລາວ - ອັງກິດ');
  const [mtgTranslationRatePerDay, setMtgTranslationRatePerDay] = useState(0);
  const [mtgServices, setMtgServices] = useState<string[]>([]);
  const [mtgNotes, setMtgNotes] = useState('');
  const [mtgSubmitting, setMtgSubmitting] = useState(false);
  const [mtgSuccessCode, setMtgSuccessCode] = useState<string | null>(null);
  const [mtgError, setMtgError] = useState<string | null>(null);
  const [confirmCancelMtgId, setConfirmCancelMtgId] = useState<string | null>(null);
  const [cancellingMtgId, setCancellingMtgId] = useState<string | null>(null);
  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('thavone_dismissed_online_ids');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  function dismissResolvedItem(id: string) {
    setDismissedIds((prev) => {
      const next = Array.from(new Set([...prev, id]));
      try {
        localStorage.setItem('thavone_dismissed_online_ids', JSON.stringify(next.slice(-100)));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  }

  useEffect(() => {
    const unsubRooms = onSnapshot(
      query(collection(db, 'publicRooms'), where('isPublic', '==', true)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<PublicRoom, 'id'>),
        }));
        setPublicRooms(list);
        setLoading(false);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'publicRooms')
    );

    const unsubMine = onSnapshot(
      query(collection(db, 'onlineBookings'), where('requesterUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OnlineBooking, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setMyRequests(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'onlineBookings')
    );

    const unsubMeetings = onSnapshot(
      query(collection(db, 'onlineMeetingRequests'), where('requesterUid', '==', user.uid)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<OnlineMeetingRequest, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
        setMyMeetingRequests(list);
      },
      (error) => handleFirestoreError(error, OperationType.LIST, 'onlineMeetingRequests')
    );

    const unsubInfo = onSnapshot(
      doc(db, 'publicHotelInfo', 'main'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<PublicHotelInfo>;
          if (Array.isArray(data.buildings) && data.buildings.length > 0) {
            setPublicBuildings(data.buildings);
          }
        }
      },
      () => {
        // non-fatal fallback to default buildings
      }
    );

    return () => {
      unsubRooms();
      unsubMine();
      unsubMeetings();
      unsubInfo();
    };
  }, [user.uid]);

  const derivedStaffUids = useMemo(
    () => Array.from(new Set(publicRooms.flatMap((r) => r.staffUids || []))),
    [publicRooms]
  );

  const resolvedBuildings = useMemo(
    () =>
      buildings && buildings.length > 0
        ? buildings
        : resolveHotelBuildings({ buildings: publicBuildings } as HotelSettings),
    [buildings, publicBuildings]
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

  const floorBuildingFallbackMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const fl of floors) {
      if (fl.buildingId) m.set(fl.id, resolveRecordBuildingId(fl.buildingId));
    }
    return m;
  }, [floors]);

  const getRoomBuildingId = (room: PublicRoom): string =>
    resolveRecordBuildingId(room.buildingId ?? floorBuildingFallbackMap.get(room.floorId));

  const getBuildingLabel = (buildingId: string): string =>
    buildingMap.get(buildingId)?.name || 'ຫຼັງທີ 1 (ຕຶກຫຼັກ)';

  const floorGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        buildingId: string;
        buildingName: string;
        buildingCode: string;
        floorNumber: number;
        floorName: string;
        rooms: PublicRoom[];
      }
    >();

    for (const room of publicRooms) {
      const bldgId = resolveRecordBuildingId(
        room.buildingId ?? floorBuildingFallbackMap.get(room.floorId)
      );
      const bldg = buildingMap.get(bldgId);
      const key = `${bldgId}::${room.floorNumber}`;
      const existing = map.get(key);
      if (existing) {
        existing.rooms.push(room);
      } else {
        map.set(key, {
          key,
          buildingId: bldgId,
          buildingName: bldg?.name || 'ຫຼັງທີ 1 (ຕຶກຫຼັກ)',
          buildingCode: bldg?.code || 'B1',
          floorNumber: room.floorNumber,
          floorName: room.floorName || `ຊັ້ນ ${room.floorNumber}`,
          rooms: [room],
        });
      }
    }

    const groups = Array.from(map.values());
    groups.forEach((g) => {
      g.rooms.sort((a, b) =>
        a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
      );
    });
    groups.sort(
      (a, b) =>
        (buildingOrderMap.get(a.buildingId) ?? 999) -
          (buildingOrderMap.get(b.buildingId) ?? 999) ||
        a.floorNumber - b.floorNumber
    );
    return groups;
  }, [publicRooms, floorBuildingFallbackMap, buildingMap, buildingOrderMap]);

  const visibleMyRequests = useMemo(
    () =>
      myRequests.filter((req) =>
        isStaffMode
          ? req.status === 'pending'
          : req.status === 'pending' || (req.status === 'rejected' && !dismissedIds.includes(req.id))
      ),
    [myRequests, isStaffMode, dismissedIds]
  );

  const visibleMyMeetingRequests = useMemo(
    () =>
      myMeetingRequests.filter((req) =>
        isStaffMode
          ? req.status === 'pending'
          : req.status === 'pending' || (req.status === 'rejected' && !dismissedIds.includes(req.id))
      ),
    [myMeetingRequests, isStaffMode, dismissedIds]
  );

  const myPendingByRoomId = useMemo(() => {
    const map = new Map<string, OnlineBooking>();
    for (const req of myRequests) {
      if (req.status === 'pending' && !map.has(req.roomId)) {
        map.set(req.roomId, req);
      }
    }
    return map;
  }, [myRequests]);

  const visibleFloorGroups = useMemo(() => {
    if (selectedFloorKey === 'all') return floorGroups;
    return floorGroups.filter((g) => g.key === selectedFloorKey);
  }, [floorGroups, selectedFloorKey]);

  const availablePublicRooms = useMemo(
    () =>
      publicRooms
        .filter((r) => r.status === 'available')
        .sort((a, b) => {
          const bA =
            buildingOrderMap.get(
              resolveRecordBuildingId(a.buildingId ?? floorBuildingFallbackMap.get(a.floorId))
            ) ?? 999;
          const bB =
            buildingOrderMap.get(
              resolveRecordBuildingId(b.buildingId ?? floorBuildingFallbackMap.get(b.floorId))
            ) ?? 999;
          return (
            bA - bB ||
            a.floorNumber - b.floorNumber ||
            a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
          );
        }),
    [publicRooms, buildingOrderMap, floorBuildingFallbackMap]
  );

  const selectedBookingRooms = useMemo(() => {
    if (!selectedRoom) return [];
    const extras = multiRoomMode
      ? availablePublicRooms.filter((r) => r.id !== selectedRoom.id && extraRoomIds.includes(r.id))
      : [];
    return [selectedRoom, ...extras];
  }, [selectedRoom, multiRoomMode, availablePublicRooms, extraRoomIds]);

  const gridSelectedRooms = useMemo(
    () => availablePublicRooms.filter((r) => gridSelectedRoomIds.includes(r.id)),
    [availablePublicRooms, gridSelectedRoomIds]
  );

  const nights = calcNights(checkInDate, checkOutDate);
  const totalEstimated = selectedBookingRooms.reduce(
    (sum, r) => sum + nights * r.nightlyRate,
    0
  );

  function openBookingModalForRooms(roomsList: PublicRoom[]) {
    if (roomsList.length === 0) return;
    const first = roomsList[0];
    setSelectedRoom(first);
    const restIds = roomsList.slice(1).map((r) => r.id);
    setMultiRoomMode(restIds.length > 0);
    setExtraRoomIds(restIds);
    setGuestsCount(Math.min(first.capacity, Math.max(1, guestsCount)));
    setSubmitSuccessCode(null);
    setSubmitError(null);
    setShowBookingModal(true);
  }

  function toggleGridRoomSelection(room: PublicRoom) {
    setGridSelectedRoomIds((prev) =>
      prev.includes(room.id) ? prev.filter((id) => id !== room.id) : [...prev, room.id]
    );
  }

  const mtgEstimatedTotal = useMemo(() => {
    const safeDays = Math.max(1, mtgDays || 1);
    const safeGuests = Math.max(1, mtgGuests || 1);
    const base =
      mtgPricingMode === 'package_per_person'
        ? safeGuests * safeDays * Math.max(0, mtgPackageRatePerPerson)
        : safeDays * Math.max(0, mtgRoomRatePerDay);
    const trans =
      mtgIncludeTranslation && mtgTranslationProvider === 'hotel'
        ? safeDays * Math.max(0, mtgTranslationRatePerDay)
        : 0;
    return base + trans;
  }, [
    mtgDays,
    mtgGuests,
    mtgPricingMode,
    mtgPackageRatePerPerson,
    mtgRoomRatePerDay,
    mtgIncludeTranslation,
    mtgTranslationProvider,
    mtgTranslationRatePerDay,
  ]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBookingRooms.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccessCode(null);
    try {
      if (selectedBookingRooms.length === 1) {
        const { requestCode } = await submitOnlineBooking({
          publicRoom: selectedBookingRooms[0],
          guestName: guestName || user.displayName || 'Online Guest',
          guestPhone,
          guestsCount,
          checkInDate,
          checkOutDate,
          includeBreakfast,
          hotelDining: includeLunch,
          includeLunch,
          includeDinner,
          notes,
          requesterUid: user.uid,
          requesterEmail: user.email || '',
        });
        setSubmitSuccessCode(requestCode);
      } else {
        const created = await submitMultipleOnlineBookings({
          publicRooms: selectedBookingRooms,
          guestName: guestName || user.displayName || 'Online Guest',
          guestPhone,
          guestsPerRoom: guestsCount,
          checkInDate,
          checkOutDate,
          includeBreakfast,
          hotelDining: includeLunch,
          includeLunch,
          includeDinner,
          notes,
          requesterUid: user.uid,
          requesterEmail: user.email || '',
        });
        setSubmitSuccessCode(`${created.length} ຫ້ອງ (${created[0]?.requestCode}...)`);
      }
      setShowBookingModal(false);
      setSelectedRoom(null);
      setExtraRoomIds([]);
      setMultiRoomMode(false);
      setGridSelectedRoomIds([]);
      setGridMultiSelectMode(false);
      setIncludeBreakfast(false);
      setIncludeLunch(false);
      setIncludeDinner(false);
      setNotes('');
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'ບໍ່ສາມາດສົ່ງຄຳຂໍຈອງໄດ້ ກະລຸນາລອງໃໝ່'
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelRequest(req: OnlineBooking) {
    setCancellingId(req.id);
    try {
      await cancelOnlineBookingRequest({
        requestId: req.id,
        requestCode: req.requestCode,
        roomId: req.roomId,
        roomNumber: req.roomNumber,
        floorNumber: req.floorNumber,
        requesterUid: req.requesterUid,
        staffUids: req.staffUids,
        isOperator: isStaffMode,
      });
      setConfirmCancelReqId(null);
    } finally {
      setCancellingId(null);
    }
  }

  async function handleSubmitMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!mtgTitle.trim() || !mtgOrganizer.trim()) return;
    setMtgSubmitting(true);
    setMtgError(null);
    setMtgSuccessCode(null);
    try {
      const { requestCode } = await submitOnlineMeetingRequest({
        title: mtgTitle,
        locationOrRoom: mtgRoom,
        organizerName: mtgOrganizer,
        organizerPhone: mtgPhone,
        date: mtgDate,
        days: mtgDays,
        timeSlot: mtgTimeSlot,
        guestsCount: mtgGuests,
        pricingMode: mtgPricingMode,
        roomRatePerDay: mtgPricingMode === 'room_only' ? mtgRoomRatePerDay : 0,
        packageRatePerPerson: mtgPricingMode === 'package_per_person' ? mtgPackageRatePerPerson : 0,
        includeSnacks: mtgPricingMode === 'package_per_person' ? true : mtgIncludeSnacks,
        includeTranslation: mtgIncludeTranslation,
        translationProvider: mtgTranslationProvider,
        translationLanguage: mtgTranslationLanguage,
        translationRatePerDay:
          mtgIncludeTranslation && mtgTranslationProvider === 'hotel'
            ? mtgTranslationRatePerDay
            : 0,
        extraServices: mtgServices,
        estimatedTotal: mtgEstimatedTotal,
        notes: mtgNotes,
        requesterUid: user.uid,
        requesterEmail: user.email || '',
        staffUids: derivedStaffUids,
      });
      setMtgSuccessCode(requestCode);
      setShowMeetingModal(false);
      setMtgTitle('');
      setMtgNotes('');
      setMtgServices([]);
    } catch (err) {
      setMtgError(err instanceof Error ? err.message : 'ບໍ່ສາມາດສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມໄດ້');
    } finally {
      setMtgSubmitting(false);
    }
  }

  async function handleCancelMeeting(req: OnlineMeetingRequest) {
    setCancellingMtgId(req.id);
    try {
      await cancelOnlineMeetingRequest({
        requestId: req.id,
        requesterUid: req.requesterUid,
        isOperator: isStaffMode,
      });
      setConfirmCancelMtgId(null);
    } finally {
      setCancellingMtgId(null);
    }
  }

  return (
    <div className="space-y-6">
      {/* Banner Header */}
      <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 via-emerald-50/70 to-sky-50 p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800 mb-1.5">
              <Sparkles className="w-4 h-4 text-fuchsia-600" />
              <span>ລະບົບຈອງຫ້ອງພັກ &amp; ຫ້ອງປະຊຸມອອນລາຍ · {hotelName}</span>
            </div>
            <h2 className="text-xl font-semibold text-slate-900">
              {isStaffMode
                ? 'ໜ້າຈອງຫ້ອງ & ຫ້ອງປະຊຸມອອນລາຍ (ມຸມມອງແຂກ / ທົດສອບ)'
                : 'ເລືອກຊັ້ນ ແລະ ຫ້ອງພັກ ຫຼື ຈອງຫ້ອງປະຊຸມອອນລາຍ'}
            </h2>
            <p className="text-xs text-slate-600 mt-1">
              ຄລິກເລືອກຫ້ອງທີ່ວ່າງ ຫຼື ກົດປຸ່ມຈອງຫ້ອງປະຊຸມອອນລາຍ · ເມື່ອພະນັກງານຢືນຢັນແລ້ວ ຈະມີຂໍ້ຄວາມຕອບກັບທັນທີ
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <button
              type="button"
              onClick={() => {
                setMtgError(null);
                setMtgSuccessCode(null);
                setShowMeetingModal(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-teal-700 text-white text-xs font-semibold rounded-xl hover:from-indigo-700 hover:to-teal-800 shadow-xs cursor-pointer"
            >
              <Building2 className="w-4 h-4" />
              <span>ຈອງຫ້ອງປະຊຸມອອນລາຍ</span>
            </button>
            <div className="text-right text-xs text-slate-600">
              <div>ຫ້ອງວ່າງພ້ອມຈອງ</div>
              <div className="text-xl font-bold font-mono text-teal-800 tabular-nums">
                {publicRooms.filter((r) => r.status === 'available').length} / {publicRooms.length} ຫ້ອງ
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Banners */}
      {submitSuccessCode && (
        <div className="rounded-xl border border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-pink-50 to-purple-50 p-4 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-fuchsia-700 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-800 space-y-1">
            <div className="font-semibold text-fuchsia-950">
              ສົ່ງຄຳຂໍຈອງຫ້ອງອອນລາຍສຳເລັດແລ້ວ! ລະຫັດ: <span className="font-mono">{submitSuccessCode}</span>
            </div>
            <p>
              ລະບົບໄດ້ແຈ້ງເຕືອນໄປຫາພະນັກງານໂຮງແຮມແລ້ວ. ເມື່ອພະນັກງານກົດຢືນຢັນ ທ່ານຈະເຫັນຂໍ້ຄວາມຕອບກັບຢູ່ດ້ານລຸ່ມທັນທີ.
            </p>
          </div>
        </div>
      )}

      {mtgSuccessCode && (
        <div className="rounded-xl border border-indigo-300 bg-gradient-to-r from-indigo-50 via-sky-50 to-teal-50 p-4 flex items-start gap-3">
          <CheckCircle2 className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
          <div className="text-xs text-slate-800 space-y-1">
            <div className="font-semibold text-indigo-950">
              ສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມອອນລາຍສຳເລັດແລ້ວ! ລະຫັດ: <span className="font-mono">{mtgSuccessCode}</span>
            </div>
            <p>
              ທີມງານໂຮງແຮມໄດ້ຮັບຂໍ້ມູນແລ້ວ ແລະ ຈະກວດສອບລາຄາ/ສ່ວນຫຼຸດແລ້ວຕອບກັບທ່ານຢູ່ດ້ານລຸ່ມ.
            </p>
          </div>
        </div>
      )}

      {/* My Online Room Requests & Staff Replies */}
      {visibleMyRequests.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MessageSquareText className="w-4 h-4 text-fuchsia-700" />
            <h3 className="text-sm font-semibold text-slate-900">
              ລາຍການຈອງຫ້ອງພັກອອນລາຍຂອງທ່ານ &amp; ຂໍ້ຄວາມຕອບກັບ ({visibleMyRequests.length})
            </h3>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleMyRequests.map((req) => (
              <div
                key={req.id}
                className={`rounded-xl border p-4 space-y-2.5 ${
                  req.status === 'confirmed'
                    ? 'bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/60 border-emerald-400'
                    : req.status === 'rejected'
                    ? 'bg-rose-50/60 border-rose-300'
                    : req.status === 'cancelled'
                    ? 'bg-slate-100 border-slate-300'
                    : 'bg-gradient-to-br from-fuchsia-50 via-pink-50/70 to-purple-50 border-fuchsia-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-bold text-sm text-slate-900">
                      ຫ້ອງ {req.roomNumber}
                    </span>
                    <span className="text-xs text-slate-500">· ຊັ້ນ {req.floorNumber}</span>
                    <span className="text-[11px] font-mono text-slate-500">[{req.requestCode}]</span>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-xs font-semibold ${
                      req.status === 'confirmed'
                        ? 'text-emerald-800'
                        : req.status === 'rejected'
                        ? 'text-rose-700'
                        : req.status === 'cancelled'
                        ? 'text-slate-600'
                        : 'text-fuchsia-800'
                    }`}
                  >
                    {req.status === 'confirmed' ? (
                      <>
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>ຢືນຢັນຈອງແລ້ວ</span>
                      </>
                    ) : req.status === 'rejected' ? (
                      <>
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ບໍ່ສາມາດຢືນຢັນ</span>
                      </>
                    ) : req.status === 'cancelled' ? (
                      <>
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ຍົກເລີກການຈອງແລ້ວ</span>
                      </>
                    ) : (
                      <>
                        <Clock className="w-3.5 h-3.5" />
                        <span>ລໍຖ້າພະນັກງານຢືນຢັນ</span>
                      </>
                    )}
                  </span>
                </div>

                <div className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                  <span>
                    {req.checkInDate} → {req.checkOutDate} ({req.nights} ຄືນ)
                  </span>
                  <span className="font-semibold text-slate-900">
                    {formatMoney(req.totalAmount, currency)}
                  </span>
                </div>

                {req.replyMessage ? (
                  <div
                    className={`rounded-lg p-3 text-xs leading-relaxed border ${
                      req.status === 'confirmed'
                        ? 'bg-white border-emerald-300 text-emerald-950'
                        : req.status === 'cancelled'
                        ? 'bg-white border-slate-200 text-slate-700'
                        : 'bg-white border-rose-200 text-rose-900'
                    }`}
                  >
                    <div className="font-semibold mb-0.5">ຂໍ້ຄວາມຕອບກັບຈາກພະນັກງານໂຮງແຮມ:</div>
                    <div>{req.replyMessage}</div>
                  </div>
                ) : (
                  <div className="text-[11px] text-fuchsia-900 bg-white/70 border border-fuchsia-200 rounded-lg px-3 py-2">
                    ກຳລັງລໍຖ້າພະນັກງານກວດສອບ ແລະ ສົ່ງຂໍ້ຄວາມຢືນຢັນຫ້ອງພັກໃຫ້ທ່ານ...
                  </div>
                )}

                {req.status === 'pending' && (
                  <div className="flex justify-end pt-1">
                    {confirmCancelReqId === req.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelReqId(null)}
                          className="px-2.5 py-1 text-xs font-medium border border-slate-300 bg-white text-slate-700 rounded-lg cursor-pointer"
                        >
                          ບໍ່ຍົກເລີກ
                        </button>
                        <button
                          type="button"
                          disabled={cancellingId === req.id}
                          onClick={() => void handleCancelRequest(req)}
                          className="px-3 py-1 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                        >
                          {cancellingId === req.id ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelReqId(req.id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-rose-300 bg-white text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ຍົກເລີກການຈອງ</span>
                      </button>
                    )}
                  </div>
                )}
                {req.status !== 'pending' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => dismissResolvedItem(req.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <span>ຮັບຊາບ &amp; ປິດອອກ</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* My Online Meeting Room Requests */}
      {visibleMyMeetingRequests.length > 0 && (
        <section className="bg-white border border-indigo-200 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-indigo-700" />
              <h3 className="text-sm font-semibold text-slate-900">
                ຄຳຂໍຈອງຫ້ອງປະຊຸມອອນລາຍຂອງທ່ານ ({visibleMyMeetingRequests.length})
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setShowMeetingModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold bg-indigo-50 text-indigo-800 border border-indigo-200 rounded-lg hover:bg-indigo-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>ຈອງເພີ່ມ</span>
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {visibleMyMeetingRequests.map((req) => (
              <div
                key={req.id}
                className={`rounded-xl border p-4 space-y-2 ${
                  req.status === 'confirmed'
                    ? 'bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/70 border-emerald-400'
                    : req.status === 'rejected'
                    ? 'bg-rose-50/60 border-rose-300'
                    : req.status === 'cancelled'
                    ? 'bg-slate-100 border-slate-300'
                    : 'bg-gradient-to-br from-indigo-50/85 via-sky-50/60 to-white border-indigo-300'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-sm text-slate-900">{req.title}</div>
                    <div className="text-[11px] text-slate-600">
                      {req.locationOrRoom} · <span className="font-mono">[{req.requestCode}]</span>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 ${
                      req.status === 'confirmed'
                        ? 'text-emerald-800'
                        : req.status === 'rejected'
                        ? 'text-rose-700'
                        : req.status === 'cancelled'
                        ? 'text-slate-600'
                        : 'text-indigo-800'
                    }`}
                  >
                    {req.status === 'confirmed'
                      ? 'ຢືນຢັນແລ້ວ'
                      : req.status === 'rejected'
                      ? 'ປະຕິເສດ'
                      : req.status === 'cancelled'
                      ? 'ຍົກເລີກແລ້ວ'
                      : 'ລໍຖ້າຢືນຢັນ'}
                  </span>
                </div>

                <div className="text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2 font-mono tabular-nums">
                  <span>
                    {req.date} · {req.days} ມື້ · {req.guestsCount} ທ່ານ
                  </span>
                  <span className="font-semibold text-slate-950">
                    {req.estimatedTotal > 0
                      ? formatMoney(req.estimatedTotal, currency)
                      : 'ລໍຖ້າໂຮງແຮມແຈ້ງລາຄາ'}
                  </span>
                </div>

                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                    {req.pricingMode === 'package_per_person'
                      ? 'ເພັກເກັດຕໍ່ຄົນ/ມື້ (ລວມອາຫານຫວ່າງ)'
                      : 'ເຊົ່າຫ້ອງປະຊຸມ'}
                  </span>
                  {req.includeTranslation && (
                    <span className="px-2 py-0.5 rounded bg-white border border-indigo-200 text-indigo-800">
                      ແປພາສາ: {req.translationProvider === 'hotel' ? 'ໂຮງແຮມຈັດຫາ' : 'ນຳມາເອງ'}
                    </span>
                  )}
                </div>

                {req.replyMessage && (
                  <div className="rounded-lg p-2.5 text-xs bg-white border border-slate-200 text-slate-800">
                    <span className="font-semibold">ຕອບກັບ: </span>
                    {req.replyMessage}
                  </div>
                )}

                {req.status === 'pending' && (
                  <div className="flex justify-end pt-1">
                    {confirmCancelMtgId === req.id ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmCancelMtgId(null)}
                          className="px-2.5 py-1 text-xs border border-slate-300 bg-white text-slate-700 rounded-lg cursor-pointer"
                        >
                          ບໍ່ຍົກເລີກ
                        </button>
                        <button
                          type="button"
                          disabled={cancellingMtgId === req.id}
                          onClick={() => void handleCancelMeeting(req)}
                          className="px-3 py-1 text-xs font-semibold bg-rose-600 text-white rounded-lg cursor-pointer"
                        >
                          {cancellingMtgId === req.id ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmCancelMtgId(req.id)}
                        className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold border border-rose-300 bg-white text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>ຍົກເລີກຄຳຂໍ</span>
                      </button>
                    )}
                  </div>
                )}
                {req.status !== 'pending' && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => dismissResolvedItem(req.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium border border-slate-300 bg-white text-slate-600 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <span>ຮັບຊາບ &amp; ປິດອອກ</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Color Legend Bar & Multi-Room Toggle */}
      <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs font-semibold text-slate-700">
            ສະແດງສະເພາະຫ້ອງທີ່ວ່າງພ້ອມຈອງ ({gridMultiSelectMode ? 'ກົດຕິກເລືອກຫຼາຍຫ້ອງແລ້ວກົດຢືນຢັນ' : 'ກົດໃສ່ຫ້ອງທີ່ວ່າງເພື່ອເປີດຟອມຈອງ'}):
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-emerald-900">
              <span className="w-3.5 h-3.5 rounded bg-white border-2 border-emerald-500 inline-block" />
              ວ່າງ (ຈອງໄດ້)
            </span>
            <span className="inline-flex items-center gap-1.5 text-fuchsia-900">
              <span className="w-3.5 h-3.5 rounded bg-fuchsia-600 inline-block" />
              ຈອງອອນລາຍລໍຖ້າຢືນຢັນ
            </span>
            {availablePublicRooms.length > 1 && (
              <button
                type="button"
                onClick={() => {
                  setGridMultiSelectMode((v) => !v);
                  if (gridMultiSelectMode) setGridSelectedRoomIds([]);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                  gridMultiSelectMode
                    ? 'bg-fuchsia-700 border-fuchsia-800 text-white shadow-xs'
                    : 'bg-fuchsia-50 border-fuchsia-300 text-fuchsia-900 hover:bg-fuchsia-100'
                }`}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{gridMultiSelectMode ? 'ປິດໂໝດເລືອກຫຼາຍຫ້ອງ' : 'ເລືອກຈອງຫຼາຍຫ້ອງພ້ອມກັນ'}</span>
              </button>
            )}
          </div>
        </div>

        {gridMultiSelectMode && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-fuchsia-300 bg-fuchsia-50/80 px-3.5 py-2.5 text-xs">
            <div className="font-semibold text-fuchsia-950">
              {gridSelectedRooms.length > 0 ? (
                <>
                  ເລືອກແລ້ວ <span className="font-mono font-bold">{gridSelectedRooms.length}</span> ຫ້ອງ:{' '}
                  <span className="font-mono text-fuchsia-800">
                    {gridSelectedRooms.map((r) => r.roomNumber).join(', ')}
                  </span>
                </>
              ) : (
                'ກົດເລືອກຫ້ອງທີ່ວ່າງດ້ານລຸ່ມໄດ້ຫຼາຍຫ້ອງພ້ອມກັນ...'
              )}
            </div>
            <div className="flex items-center gap-2">
              {gridSelectedRooms.length > 0 && (
                <button
                  type="button"
                  onClick={() => setGridSelectedRoomIds([])}
                  className="px-2.5 py-1.5 rounded-lg border border-fuchsia-300 bg-white text-fuchsia-800 font-medium hover:bg-fuchsia-50 cursor-pointer"
                >
                  ລ້າງທີ່ເລືອກ
                </button>
              )}
              <button
                type="button"
                disabled={gridSelectedRooms.length === 0}
                onClick={() => openBookingModalForRooms(gridSelectedRooms)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white font-semibold hover:from-fuchsia-800 hover:to-purple-800 disabled:opacity-50 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>ສືບຕໍ່ຈອງ ({gridSelectedRooms.length} ຫ້ອງ)</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Full-Width Room Selection Grid */}
      <div className="space-y-4">
        <div className="space-y-1.5">
          <div className="text-[11px] font-medium text-slate-500">
            ສະຫຼຸບແຕ່ລະຊັ້ນ &amp; ອາຄານ: <span className="font-mono font-semibold text-slate-700">ຊັ້ນ · ອາຄານ (ຫ້ອງທັງໝົດ / ເຕັມແລ້ວ)</span>
          </div>
          <DragScrollContainer className="flex items-center gap-2 pb-1">
            <button
              type="button"
              onClick={() => setSelectedFloorKey('all')}
              className={`px-3.5 py-2 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap font-mono tabular-nums cursor-pointer ${
                selectedFloorKey === 'all'
                  ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-500 text-teal-950 shadow-xs'
                  : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              ທັງໝົດ ({publicRooms.length})
            </button>
            {floorGroups.map((group) => {
              const filled = group.rooms.filter((r) => r.status !== 'available').length;
              const isFull = group.rooms.length > 0 && filled === group.rooms.length;
              return (
                <button
                  key={group.key}
                  type="button"
                  onClick={() => setSelectedFloorKey(group.key)}
                  className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-all whitespace-nowrap font-mono tabular-nums cursor-pointer ${
                    selectedFloorKey === group.key
                      ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-500 text-teal-950 shadow-xs'
                      : isFull
                      ? 'bg-amber-50/70 border-amber-300 text-amber-950 hover:bg-amber-100/70'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  ຊັ້ນ {group.floorNumber} · {group.buildingName} ({group.rooms.length}/{filled})
                </button>
              );
            })}
          </DragScrollContainer>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            ກຳລັງໂຫຼດລາຍການຫ້ອງພັກ...
          </div>
        ) : publicRooms.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-xs text-slate-500">
            ຍັງບໍ່ມີຂໍ້ມູນຫ້ອງພັກເປີດໃຫ້ຈອງອອນລາຍໃນຂະນະນີ້
          </div>
        ) : (
          <div className="space-y-4">
            {visibleFloorGroups.map((group) => {
              const availableFloorRooms = group.rooms.filter((r) => r.status === 'available');
              const avail = availableFloorRooms.length;
              const filled = group.rooms.length - avail;
              return (
                <section key={group.key} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
                    <div className="flex flex-wrap items-center gap-2 min-w-0">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-bold shrink-0">
                        <Building2 className="w-3.5 h-3.5 text-teal-700" />
                        <span>{group.buildingName}</span>
                      </span>
                      <h3 className="text-sm font-semibold text-slate-900">
                        {group.floorName}
                      </h3>
                    </div>
                    <span className="text-xs text-slate-600 font-mono tabular-nums">
                      ທັງໝົດ {group.rooms.length} ຫ້ອງ · ເຕັມ {filled} · ວ່າງ {avail}
                    </span>
                  </div>

                  {availableFloorRooms.length === 0 ? (
                    <div className="py-5 text-center text-xs text-slate-500 bg-slate-50/70 rounded-xl border border-dashed border-slate-200">
                      ຊັ້ນນີ້ເຕັມແລ້ວ (ບໍ່ມີຫ້ອງວ່າງໃນຂະນະນີ້)
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5">
                      {availableFloorRooms.map((room) => {
                        const isGridChecked =
                          gridMultiSelectMode && gridSelectedRoomIds.includes(room.id);
                        const isSelected =
                          isGridChecked ||
                          (showBookingModal && selectedBookingRooms.some((r) => r.id === room.id));
                        const pendingReq = myPendingByRoomId.get(room.roomId);
                        const style = getOnlineRoomStyle(room.status, Boolean(pendingReq), isSelected);
                        const badgeText = isGridChecked
                          ? 'ເລືອກ ✓'
                          : gridMultiSelectMode && room.status === 'available' && !pendingReq
                            ? 'ເລືອກ'
                            : style.label;

                        return (
                          <button
                            key={room.id}
                            type="button"
                            onClick={() => {
                              if (gridMultiSelectMode) {
                                toggleGridRoomSelection(room);
                              } else {
                                openBookingModalForRooms([room]);
                              }
                            }}
                            className={`text-left border-2 rounded-xl px-2.5 py-2 transition-all flex flex-col justify-between gap-1.5 ${style.card}`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-950 leading-none">
                                {room.roomNumber}
                              </span>
                              <span className={`text-[10px] font-bold leading-none shrink-0 ${style.badge}`}>
                                {badgeText}
                              </span>
                            </div>

                            <div className="flex items-baseline justify-center gap-1 py-1 whitespace-nowrap overflow-hidden">
                              <span className="text-[15px] sm:text-base xl:text-[17px] font-extrabold font-mono text-teal-900 tabular-nums leading-none tracking-tight">
                                {formatMoney(room.nightlyRate, currency)}
                              </span>
                              <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500 leading-none">
                                / ຄືນ
                              </span>
                            </div>

                            <div className={`flex items-center justify-between gap-1 text-[11px] pt-1.5 border-t ${style.divider}`}>
                              <span className="text-slate-700 font-medium truncate">
                                {getRoomTypeLabel(room.roomType, roomTypes)}
                              </span>
                              <span className="text-[10px] font-medium text-slate-600 shrink-0">
                                {room.capacity} ຄົນ
                              </span>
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
      </div>

      {/* Bottom QR Code & Shareable Link Card */}
      <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50/90 via-white to-emerald-50/80 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
            <QrCode className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold text-slate-900">
              QR Code &amp; ລິ້ງໜ້າເວັບຈອງອອນລາຍ — {hotelName}
            </div>
            <div className="text-xs text-slate-600">
              ກົດເພື່ອເບິ່ງ QR Code ສຳລັບສະແກນຈອງ ແລະ ຄັດລອກລິ້ງໄປເປີດຢູ່ໃສກໍໄດ້
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setShowQrModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-700 to-emerald-700 text-white text-xs font-semibold hover:from-teal-800 hover:to-emerald-800 shadow-xs cursor-pointer shrink-0"
        >
          <QrCode className="w-4 h-4" />
          <span>ເປີດ QR Code &amp; ລິ້ງຈອງ</span>
        </button>
      </div>

      {/* Draggable Popup Modal: Online Room Reservation Form */}
      <DraggableModal
        open={Boolean(showBookingModal && selectedRoom)}
        onClose={() => setShowBookingModal(false)}
        title="ແບບຟອມຈອງຫ້ອງອອນລາຍ"
        subtitle={
          selectedRoom
            ? `ຫ້ອງ ${selectedRoom.roomNumber} · ຊັ້ນ ${selectedRoom.floorNumber} · ${getBuildingLabel(getRoomBuildingId(selectedRoom))}`
            : ''
        }
        icon={<CalendarCheck2 className="w-5 h-5 text-fuchsia-700" />}
        headerClassName="bg-gradient-to-r from-fuchsia-50 via-pink-50/70 to-purple-50"
      >
        {selectedRoom && (
          <form onSubmit={(e) => void handleSubmit(e)} className="p-6 space-y-3.5">
            <div className="rounded-xl border-2 border-fuchsia-400 bg-gradient-to-br from-fuchsia-50 via-pink-50 to-purple-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-fuchsia-800">
                    ຫ້ອງທີ່ທ່ານເລືອກ ({selectedBookingRooms.length} ຫ້ອງ)
                  </div>
                  <div className="text-lg font-bold font-mono text-slate-950">
                    ຫ້ອງ {selectedBookingRooms.map((r) => r.roomNumber).join(', ')}
                  </div>
                  <div className="text-xs text-slate-600">{getRoomTypeLabel(selectedRoom.roomType, roomTypes)}</div>
                </div>
                <div className="text-right font-mono shrink-0">
                  <div className="text-xs text-slate-500">ລາຄາ/ຄືນ</div>
                  <div className="text-sm font-bold text-fuchsia-900 tabular-nums">
                    {formatMoney(selectedRoom.nightlyRate, currency)}
                  </div>
                </div>
              </div>
            </div>

            {availablePublicRooms.length > 1 && (
              <div className="border border-slate-200 rounded-xl p-3 bg-slate-50/70 space-y-2">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={multiRoomMode}
                    onChange={(e) => {
                      setMultiRoomMode(e.target.checked);
                      if (!e.target.checked) setExtraRoomIds([]);
                    }}
                  />
                  <span>ຈອງຫຼາຍຫ້ອງພ້ອມກັນ (ສຳລັບກຸ່ມທົວ / ຄອບຄົວ)</span>
                </label>
                {multiRoomMode && (
                  <div className="max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1">
                    {availablePublicRooms
                      .filter((r) => r.id !== selectedRoom.id)
                      .map((rm) => {
                        const checked = extraRoomIds.includes(rm.id);
                        return (
                          <label
                            key={rm.id}
                            className={`flex items-center gap-1.5 px-2 py-1.5 rounded-lg border text-[11px] cursor-pointer ${
                              checked
                                ? 'bg-fuchsia-100 border-fuchsia-500 text-fuchsia-950 font-semibold'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={(e) => {
                                setExtraRoomIds((prev) =>
                                  e.target.checked
                                    ? [...prev, rm.id]
                                    : prev.filter((id) => id !== rm.id)
                                );
                              }}
                            />
                            <span className="font-mono">{rm.roomNumber}</span>
                            <span className="truncate text-[10px] text-slate-500">
                              ({getRoomTypeLabel(rm.roomType, roomTypes).split(' ')[0]})
                            </span>
                          </label>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {submitError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {submitError}
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ຜູ້ຈອງ / ຫົວໜ້າທົວ *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="ຊື່ ແລະ ນາມສະກຸນ"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທ / WhatsApp *</label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຜູ້ພັກ (ຕໍ່ຫ້ອງ)</label>
                <input
                  type="number"
                  min={1}
                  max={selectedRoom.capacity}
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີເຂົ້າພັກ</label>
                <input
                  type="date"
                  required
                  value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີອອກ</label>
                <input
                  type="date"
                  required
                  value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50/70 to-orange-50/40 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <div className="text-xs font-semibold text-amber-950">ບໍລິການອາຫານ (ເລືອກຕາມຄວາມຕ້ອງການ):</div>
                <span className="text-[10px] text-amber-800">
                  ສວຍ/ແລງ ເສີບໄດ້ຕັ້ງແຕ່ມື້ເຂົ້າ · ເຊົ້າເສີບມື້ຖັດໄປຈົນຮອດມື້ອອກ
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBreakfast}
                    onChange={(e) => setIncludeBreakfast(e.target.checked)}
                  />
                  <Coffee className="w-3.5 h-3.5 text-amber-700" />
                  <span>ອາຫານເຊົ້າ</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLunch}
                    onChange={(e) => setIncludeLunch(e.target.checked)}
                  />
                  <UtensilsCrossed className="w-3.5 h-3.5 text-teal-700" />
                  <span>ອາຫານທ່ຽງ (ສວາຍ)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeDinner}
                    onChange={(e) => setIncludeDinner(e.target.checked)}
                  />
                  <Moon className="w-3.5 h-3.5 text-indigo-700" />
                  <span>ອາຫານແລງ</span>
                </label>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຄວາມຕ້ອງການເພີ່ມເຕີມ</label>
              <input
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ເຊັ່ນ: ຂໍຫ້ອງງຽບ, ຮັບສະໜາມບິນ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex items-center justify-between font-mono tabular-nums">
              <span className="text-slate-600">ລວມ {selectedBookingRooms.length} ຫ້ອງ × {nights} ຄືນ (ຄ່າຫ້ອງ):</span>
              <span className="text-base font-bold text-slate-950">
                {formatMoney(totalEstimated, currency)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBookingModal(false)}
                className="px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-xl hover:bg-slate-50 cursor-pointer"
              >
                ປິດໜ້າຕ່າງ
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white text-xs font-semibold rounded-xl hover:from-fuchsia-800 hover:to-purple-800 disabled:opacity-60 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'ກຳລັງສົ່ງຄຳຂໍ...' : 'ສົ່ງຄຳຂໍຈອງຫ້ອງອອນລາຍ'}</span>
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Draggable Modal: Online Meeting Room Booking */}
      <DraggableModal
        open={showMeetingModal}
        onClose={() => setShowMeetingModal(false)}
        title="ຈອງຫ້ອງປະຊຸມ / ຈັດງານອອນລາຍ"
        subtitle="ລະບຸຈຳນວນມື້, ຮູບແບບເພັກເກັດຕໍ່ຄົນ ແລະ ອຸປະກອນແປພາສາ"
        icon={<Building2 className="w-5 h-5 text-indigo-700" />}
        maxWidthClass="max-w-2xl"
        headerClassName="bg-gradient-to-r from-indigo-50 via-sky-50/70 to-teal-50/60"
      >
        <form onSubmit={(e) => void handleSubmitMeeting(e)} className="p-6 space-y-4">
          {mtgError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {mtgError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຫົວຂໍ້ກອງປະຊຸມ / ງານ *</label>
              <input
                type="text"
                required
                maxLength={200}
                value={mtgTitle}
                onChange={(e) => setMtgTitle(e.target.value)}
                placeholder="ເຊັ່ນ: ກອງປະຊຸມປະຈຳປີ ບໍລິສັດ..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ເລືອກຫ້ອງປະຊຸມ *</label>
              <select
                value={mtgRoom}
                onChange={(e) => setMtgRoom(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                {MEETING_HALL_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຊື່ຜູ້ຈອງ / ອົງກອນ *</label>
              <input
                type="text"
                required
                maxLength={120}
                value={mtgOrganizer}
                onChange={(e) => setMtgOrganizer(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ເບີໂທ / WhatsApp *</label>
              <input
                type="text"
                required
                maxLength={40}
                value={mtgPhone}
                onChange={(e) => setMtgPhone(e.target.value)}
                placeholder="020 xxxx xxxx"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີເລີ່ມ *</label>
              <input
                type="date"
                required
                value={mtgDate}
                onChange={(e) => setMtgDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນມື້ *</label>
              <input
                type="number"
                min={1}
                max={365}
                required
                value={mtgDays}
                onChange={(e) => setMtgDays(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ເວລາ</label>
              <input
                type="text"
                maxLength={80}
                value={mtgTimeSlot}
                onChange={(e) => setMtgTimeSlot(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຜູ້ເຂົ້າຮ່ວມ *</label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={mtgGuests}
                onChange={(e) => setMtgGuests(Math.max(1, Number(e.target.value)))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Pricing Mode */}
          <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-sky-50/50 to-white p-3.5 space-y-3">
            <div className="text-xs font-semibold text-indigo-950">ຮູບແບບການຈອງຫ້ອງປະຊຸມ:</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMtgPricingMode('room_only')}
                className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer transition-all ${
                  mtgPricingMode === 'room_only'
                    ? 'bg-white border-indigo-600 ring-1 ring-indigo-300 font-semibold text-indigo-950'
                    : 'bg-white/70 border-slate-200 text-slate-700'
                }`}
              >
                <div>1. ເຊົ່າສະເພາະຫ້ອງປະຊຸມ (ຕໍ່ມື້)</div>
                <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                  ໄລ່ຄ່າເຊົ່າຫ້ອງ × {mtgDays} ມື້
                </div>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMtgPricingMode('package_per_person');
                  setMtgIncludeSnacks(true);
                }}
                className={`p-2.5 rounded-lg border text-left text-xs cursor-pointer transition-all ${
                  mtgPricingMode === 'package_per_person'
                    ? 'bg-white border-indigo-600 ring-1 ring-indigo-300 font-semibold text-indigo-950'
                    : 'bg-white/70 border-slate-200 text-slate-700'
                }`}
              >
                <div>2. ເພັກເກັດໄລ່ເປັນຫົວຄົນຕໍ່ມື້ (ລວມອາຫານຫວ່າງ)</div>
                <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                  ໄລ່ຕາມຄົນ × {mtgDays} ມື້ (ລວມອາຫານຫວ່າງ)
                </div>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              {mtgPricingMode === 'room_only' ? (
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    ງົບປະມານ / ຄ່າເຊົ່າຫ້ອງຕໍ່ມື້ (ທາງເລືອກ)
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={mtgRoomRatePerDay}
                    onChange={setMtgRoomRatePerDay}
                    className="w-full px-3 py-1.5 text-sm border border-indigo-200 rounded-lg bg-white font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    ລາຄາເພັກເກັດ / ຄົນ / ມື້ (ທາງເລືອກ)
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={mtgPackageRatePerPerson}
                    onChange={setMtgPackageRatePerPerson}
                    className="w-full px-3 py-1.5 text-sm border border-indigo-200 rounded-lg bg-white font-mono"
                  />
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer pt-3">
                <input
                  type="checkbox"
                  checked={mtgPricingMode === 'package_per_person' ? true : mtgIncludeSnacks}
                  disabled={mtgPricingMode === 'package_per_person'}
                  onChange={(e) => setMtgIncludeSnacks(e.target.checked)}
                />
                <span>ລວມອາຫານຫວ່າງ (ຊາ-ກາເຟ-ເຂົ້າໜົມ)</span>
              </label>
            </div>
          </div>

          {/* Translation Options */}
          <div className="rounded-xl border border-teal-200 bg-teal-50/40 p-3.5 space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-teal-950 cursor-pointer">
              <input
                type="checkbox"
                checked={mtgIncludeTranslation}
                onChange={(e) => setMtgIncludeTranslation(e.target.checked)}
              />
              <Languages className="w-4 h-4 text-teal-700" />
              <span>ຕ້ອງການລະບົບແປພາສາ</span>
            </label>

            {mtgIncludeTranslation && (
              <div className="space-y-2.5 pt-1">
                <div className="flex flex-wrap gap-3 text-xs">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="onlineMtgTransProvider"
                      checked={mtgTranslationProvider === 'self'}
                      onChange={() => setMtgTranslationProvider('self')}
                    />
                    <span>ຜູ້ຈອງນຳມາເອງ</span>
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="radio"
                      name="onlineMtgTransProvider"
                      checked={mtgTranslationProvider === 'hotel'}
                      onChange={() => setMtgTranslationProvider('hotel')}
                    />
                    <span>ໃຫ້ທາງໂຮງແຮມຊອກໃຫ້</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ຄູ່ພາສາທີ່ຕ້ອງການ
                    </label>
                    <input
                      type="text"
                      maxLength={60}
                      value={mtgTranslationLanguage}
                      onChange={(e) => setMtgTranslationLanguage(e.target.value)}
                      placeholder="ເຊັ່ນ: ລາວ - ອັງກິດ, ລາວ - ຈີນ"
                      className="w-full px-3 py-1.5 text-xs border border-teal-300 rounded-lg bg-white"
                    />
                  </div>
                  {mtgTranslationProvider === 'hotel' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        ງົບຄ່າແປຕໍ່ມື້ (ຖ້າມີ / ໂຮງແຮມຈະຢືນຢັນຄືນ)
                      </label>
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={mtgTranslationRatePerDay}
                        onChange={setMtgTranslationRatePerDay}
                        className="w-full px-3 py-1.5 text-xs border border-teal-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Extra Services */}
          <div className="space-y-2">
            <div className="text-xs font-medium text-slate-700">ອຸປະກອນ ແລະ ບໍລິການເສີມ:</div>
            <div className="flex flex-wrap gap-2">
              {MEETING_EXTRA_SERVICES.map((svc) => {
                const checked = mtgServices.includes(svc);
                return (
                  <label
                    key={svc}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                      checked
                        ? 'bg-indigo-50 border-indigo-400 text-indigo-950 font-semibold'
                        : 'bg-white border-slate-200 text-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) =>
                        setMtgServices((prev) =>
                          e.target.checked ? [...prev, svc] : prev.filter((s) => s !== svc)
                        )
                      }
                    />
                    <span>{svc}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">ໝາຍເຫດເພີ່ມເຕີມ</label>
            <input
              type="text"
              maxLength={500}
              value={mtgNotes}
              onChange={(e) => setMtgNotes(e.target.value)}
              placeholder="ເຊັ່ນ: ຮູບແບບການຈັດໂຕະ U-Shape, ຕ້ອງການກວດສຽງລ່ວງໜ້າ..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs flex items-center justify-between font-mono tabular-nums">
            <span className="text-slate-600">
              ປະເມີນເບື້ອງຕົ້ນ ({mtgDays} ມື້ · {mtgGuests} ທ່ານ):
            </span>
            <span className="text-base font-bold text-indigo-950">
              {formatMoney(mtgEstimatedTotal, currency)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowMeetingModal(false)}
              className="px-4 py-2.5 text-xs font-semibold border border-slate-300 bg-white text-slate-700 rounded-xl hover:bg-slate-50 cursor-pointer"
            >
              ປິດໜ້າຕ່າງ
            </button>
            <button
              type="submit"
              disabled={mtgSubmitting}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-700 to-teal-700 text-white text-xs font-semibold rounded-xl hover:from-indigo-800 hover:to-teal-800 disabled:opacity-60 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>{mtgSubmitting ? 'ກຳລັງສົ່ງ...' : 'ສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມອອນລາຍ'}</span>
            </button>
          </div>
        </form>
      </DraggableModal>

      <HotelQrModal
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        hotelName={hotelName}
      />
    </div>
  );
}

