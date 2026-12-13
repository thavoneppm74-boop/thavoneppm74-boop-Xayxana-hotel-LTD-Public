import { useEffect, useMemo, useState } from 'react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  AlertTriangle,
  BedDouble,
  Building2,
  CalendarCheck2,
  Car,
  CheckCircle2,
  ChevronRight,
  Clock,
  Coffee,
  LayoutDashboard,
  Languages,
  LogIn,
  LogOut,
  Mail,
  MapPin,
  Maximize2,
  MessageSquareText,
  Moon,
  PartyPopper,
  Phone,
  Plus,
  QrCode,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  UtensilsCrossed,
  Wifi,
  X,
  XCircle,
} from 'lucide-react';
import QRCode from 'qrcode';
import firebaseConfig from '../../firebase-applet-config.json';
import lobbyHeroImg from '../assets/images/hotel_lobby_hero_1795515484333.jpg';
import suitePreviewImg from '../assets/images/hotel_suite_preview_1795515485368.jpg';
import standardRoomImg from '../assets/images/standard_room_lao_1795524751566.jpg';
import deluxeRoomImg from '../assets/images/deluxe_room_lao_1795524752490.jpg';
import familyRoomImg from '../assets/images/family_room_lao_1795524752183.jpg';
import { OfflineIndicator, PWAInstallButton } from './PWAInstallButton';
import {
  addDaysISO,
  calcNights,
  convertGoogleDriveImageUrl,
  DEFAULT_PUBLIC_HOTEL_INFO,
  formatMoney,
  getMeetingHallOptions,
  getRoomTypeLabel,
  getTodayISO,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  ROOM_STATUS_LABELS,
  type HotelBuilding,
  type HotelSettings,
  type MeetingEventType,
  type MeetingHallConfig,
  type MeetingPricingMode,
  type OnlineBookingReply,
  type OnlineMeetingReply,
  type PublicHotelInfo,
  type PublicMeetingSlot,
  type PublicRoom,
  type RoomStatus,
  type RoomType,
  type RoomTypeConfig,
  type TranslationProvider,
  type UserRole,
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

export type PublicSection = 'home' | 'rooms' | 'booking';

interface PublicWebsiteViewProps {
  user: User | null;
  userRole: UserRole;
  isAuthorized: boolean;
  signingIn: boolean;
  authError: string | null;
  onSignIn: () => Promise<boolean>;
  onSignInRedirect?: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onEnterManagement: () => void;
}

interface RoomCategoryShowcase {
  id: string;
  matchTypes: RoomType[];
  title: string;
  priceSample: number;
  capacityLabel: string;
  areaLabel: string;
  description: string;
  image: string;
  fallbackImage: string;
  sortOrder: number;
}

const DEFAULT_IMAGES_BY_TYPE: Record<string, string> = {
  single: standardRoomImg,
  twin: familyRoomImg,
  standard: standardRoomImg,
  deluxe: deluxeRoomImg,
  suite: suitePreviewImg,
  vip: lobbyHeroImg,
};

const ROOM_SHOWCASE_CARDS: RoomCategoryShowcase[] = [
  {
    id: 'single',
    matchTypes: ['single'],
    title: 'ຫ້ອງຕຽງດຽວ (Single Bed)',
    priceSample: 350000,
    capacityLabel: '1 ທ່ານ',
    areaLabel: '20 ຕລມ.',
    description:
      'ຫ້ອງຕຽງດ່ຽວກະທັດຮັດ ງຽບສະຫງົບ ພ້ອມເຄື່ອງປັບອາກາດ, Wi-Fi ຄວາມໄວສູງ ແລະ ຫ້ອງນ້ຳສ່ວນຕົວ.',
    image: standardRoomImg,
    fallbackImage: standardRoomImg,
    sortOrder: 1,
  },
  {
    id: 'twin',
    matchTypes: ['twin'],
    title: 'ຫ້ອງສອງຕຽງ (Twin Beds)',
    priceSample: 480000,
    capacityLabel: '2 ທ່ານ',
    areaLabel: '26 ຕລມ.',
    description:
      'ຫ້ອງ 2 ຕຽງນອນແຍກສ່ວນຕົວ ເໝາະສຳລັບເພື່ອນຮ່ວມເດີນທາງ, ຄະນະທົວ ຫຼື ພະນັກງານບໍລິສັດ.',
    image: familyRoomImg,
    fallbackImage: familyRoomImg,
    sortOrder: 2,
  },
  {
    id: 'standard',
    matchTypes: ['standard'],
    title: 'ຫ້ອງມາດຕະຖານ (Standard)',
    priceSample: 450000,
    capacityLabel: '2 ທ່ານ',
    areaLabel: '24 ຕລມ.',
    description:
      'ຫ້ອງນອນຂະໜາດມາດຕະຖານ ພ້ອມຕຽງຄູ່ ແລະ ຫ້ອງນ້ຳສ່ວນຕົວ ເໝາະສຳລັບນັກທ່ອງທ່ຽວ.',
    image: standardRoomImg,
    fallbackImage: standardRoomImg,
    sortOrder: 3,
  },
  {
    id: 'deluxe',
    matchTypes: ['deluxe'],
    title: 'ຫ້ອງດີລັກ (Deluxe)',
    priceSample: 650000,
    capacityLabel: '2–3 ທ່ານ',
    areaLabel: '32 ຕລມ.',
    description: 'ຫ້ອງກວ້າງ ມີລະບຽງ ແລະ ວິວເມືອງ ພ້ອມສິ່ງອຳນວຍຄວາມສະດວກຄົບຊຸດ.',
    image: deluxeRoomImg,
    fallbackImage: deluxeRoomImg,
    sortOrder: 4,
  },
  {
    id: 'suite',
    matchTypes: ['suite'],
    title: 'ຫ້ອງສູດພິເສດ (Suite)',
    priceSample: 1150000,
    capacityLabel: '4 ທ່ານ',
    areaLabel: '48 ຕລມ.',
    description:
      'ຫ້ອງກວ້າງຂວາງ ແຍກໂຊນຮັບແຂກ ແລະ ຫ້ອງນອນຢ່າງເປັນສັດສ່ວນ ເໝາະສຳລັບຄອບຄົວ.',
    image: suitePreviewImg,
    fallbackImage: suitePreviewImg,
    sortOrder: 5,
  },
  {
    id: 'vip',
    matchTypes: ['vip'],
    title: 'ຫ້ອງ VIP Penthouse',
    priceSample: 2200000,
    capacityLabel: '4–6 ທ່ານ',
    areaLabel: '68 ຕລມ.',
    description:
      'ຫ້ອງລະດັບ VIP ຊັ້ນເທິງສຸດ ວິວພາໂນຣາມາ ພ້ອມຫ້ອງຮັບແຂກສ່ວນຕົວ ແລະ ບໍລິການພິເສດ.',
    image: lobbyHeroImg,
    fallbackImage: lobbyHeroImg,
    sortOrder: 6,
  },
];

const FEATURE_BLOCKS = [
  {
    title: 'Wi-Fi ຟຣີ',
    desc: 'ຄວາມໄວສູງໃນທຸກຫ້ອງ ແລະ ທົ່ວອາຄານ',
    icon: Wifi,
  },
  {
    title: 'ຄວາມປອດໄພ 24 ຊມ',
    desc: 'ມີພະນັກງານ ແລະ ກ້ອງວົງຈອນຕະຫຼອດ',
    icon: ShieldCheck,
  },
  {
    title: 'ຄວາມສະອາດ',
    desc: 'ທຳຄວາມສະອາດທຸກມື້ ຕາມມາດຕະຖານ',
    icon: Sparkles,
  },
  {
    title: 'ບ່ອນຈອດລົດ',
    desc: 'ບ່ອນຈອດລົດຟຣີ ສຳລັບແຂກທີ່ພັກ',
    icon: Car,
  },
];

const ABOUT_HIGHLIGHTS = [
  'ຫ້ອງຫຼາຍປະເພດ',
  'ອາຫານເຊົ້າໃຫ້ເລືອກ',
  'ຮອງຮັບກຸ່ມໃຫຍ່',
  'ໃກ້ຕະຫຼາດ ແລະ ແມ່ນ້ຳຂອງ',
];

const LOCAL_STORAGE_KEY = 'tgh_public_request_ids_v1';
const MEETING_STORAGE_KEY = 'tgh_public_meeting_ids_v1';

const MEETING_EXTRA_SERVICES = [
  'ງານລ້ຽງ',
  'ໂປຣເຈັກເຕີ & ຈໍ LED',
  'ລະບົບສຽງ & ໄມໂຄຣໂຟນ',
  'ຊາ-ກາເຟ & ອາຫານຫວ່າງ',
  'ອາຫານທ່ຽງຄະນະປະຊຸມ',
  'ປ້າຍຕ້ອນຮັບ & ດອກໄມ້',
];

function meetingRangesOverlap(
  dateA: string,
  daysA: number,
  dateB: string,
  daysB: number
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateA) || !/^\d{4}-\d{2}-\d{2}$/.test(dateB)) return false;
  const endA = addDaysISO(dateA, Math.max(1, daysA || 1));
  const endB = addDaysISO(dateB, Math.max(1, daysB || 1));
  return dateA < endB && dateB < endA;
}

interface StoredPublicRequest {
  requestId: string;
  cancelToken: string;
}

function loadStoredFromKey(storageKey: string): StoredPublicRequest[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: StoredPublicRequest[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && /^[a-zA-Z0-9_-]{3,128}$/.test(item)) {
        out.push({ requestId: item, cancelToken: '' });
      } else if (
        item &&
        typeof item === 'object' &&
        typeof item.requestId === 'string' &&
        /^[a-zA-Z0-9_-]{3,128}$/.test(item.requestId)
      ) {
        out.push({
          requestId: item.requestId,
          cancelToken: typeof item.cancelToken === 'string' ? item.cancelToken : '',
        });
      }
      if (out.length >= 20) break;
    }
    return out;
  } catch {
    return [];
  }
}

function saveStoredToKey(storageKey: string, items: StoredPublicRequest[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(items.slice(0, 20)));
  } catch {
    // Ignore storage quota errors
  }
}

function getPublicRoomStyle(status: RoomStatus, isPending: boolean, isSelected: boolean): {
  card: string;
  badge: string;
  label: string;
  divider: string;
} {
  if (isSelected) {
    return {
      card: 'bg-gradient-to-br from-fuchsia-100 via-pink-50 to-purple-100 border-fuchsia-600 ring-2 ring-fuchsia-300 text-slate-950 shadow-sm cursor-pointer',
      badge: 'text-fuchsia-950 bg-fuchsia-200/80 px-1.5 py-0.5 rounded-md',
      label: 'ເລືອກແລ້ວ',
      divider: 'border-fuchsia-200',
    };
  }
  if (isPending) {
    return {
      card: 'bg-gradient-to-br from-fuchsia-200/85 via-pink-100 to-purple-200/85 border-fuchsia-700 text-fuchsia-950 cursor-default',
      badge: 'text-white bg-fuchsia-700 px-1.5 py-0.5 rounded-md',
      label: 'ລໍຖ້າຢືນຢັນ',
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

export function PublicWebsiteView({
  user,
  userRole,
  isAuthorized,
  signingIn,
  authError,
  onSignIn,
  onSignInRedirect,
  onSignOut,
  onEnterManagement,
}: PublicWebsiteViewProps) {
  const [section, setSection] = useState<PublicSection>(() => {
    if (typeof window !== 'undefined') {
      const param = new URLSearchParams(window.location.search).get('section');
      if (param === 'booking' || param === 'rooms') {
        return param;
      }
    }
    return 'home';
  });
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showQrModal, setShowQrModal] = useState(false);
  const [heroQrDataUrl, setHeroQrDataUrl] = useState('');

  useEffect(() => {
    const projectId = (firebaseConfig as { projectId?: string }).projectId || '';
    const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
    const isTempPreview =
      currentOrigin.includes('run.app') || currentOrigin.includes('localhost');
    const baseOrigin =
      isTempPreview && projectId
        ? `https://${projectId}.web.app`
        : currentOrigin || (projectId ? `https://${projectId}.web.app` : '');
    if (!baseOrigin) return;
    void QRCode.toDataURL(`${baseOrigin}/?section=booking`, {
      width: 220,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setHeroQrDataUrl)
      .catch(() => setHeroQrDataUrl(''));
  }, []);

  // Public Firestore State (No login required!)
  const [publicInfo, setPublicInfo] = useState<PublicHotelInfo>({
    id: 'main',
    ...DEFAULT_PUBLIC_HOTEL_INFO,
  });
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [publicRoomTypes, setPublicRoomTypes] = useState<RoomTypeConfig[]>([]);
  const [publicMeetingHalls, setPublicMeetingHalls] = useState<MeetingHallConfig[]>([]);
  const [publicMeetingSlots, setPublicMeetingSlots] = useState<PublicMeetingSlot[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [publicRulesNeeded, setPublicRulesNeeded] = useState(false);
  const [hallSelectWarning, setHallSelectWarning] = useState<string | null>(null);

  // Track submitted online booking confirmation replies + local cancel tokens
  const [trackedItems, setTrackedItems] = useState<StoredPublicRequest[]>(() => loadStoredFromKey(LOCAL_STORAGE_KEY));
  const trackedIds = useMemo(() => trackedItems.map((t) => t.requestId), [trackedItems]);
  const cancelTokenMap = useMemo(
    () => new Map(trackedItems.map((t) => [t.requestId, t.cancelToken])),
    [trackedItems]
  );
  const [trackedReplies, setTrackedReplies] = useState<Record<string, OnlineBookingReply>>({});
  const [confirmCancelReqId, setConfirmCancelReqId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  // Track submitted online meeting requests + replies
  const [trackedMeetingItems, setTrackedMeetingItems] = useState<StoredPublicRequest[]>(() =>
    loadStoredFromKey(MEETING_STORAGE_KEY)
  );
  const trackedMeetingIds = useMemo(
    () => trackedMeetingItems.map((t) => t.requestId),
    [trackedMeetingItems]
  );
  const meetingCancelTokenMap = useMemo(
    () => new Map(trackedMeetingItems.map((t) => [t.requestId, t.cancelToken])),
    [trackedMeetingItems]
  );
  const [trackedMeetingReplies, setTrackedMeetingReplies] = useState<
    Record<string, OnlineMeetingReply>
  >({});
  const [confirmCancelMtgId, setConfirmCancelMtgId] = useState<string | null>(null);
  const [cancellingMtgId, setCancellingMtgId] = useState<string | null>(null);
  const [dismissedReplyIds, setDismissedReplyIds] = useState<string[]>([]);

  // Popup Room Booking Modal State
  const today = getTodayISO();
  const [selectedFloorKey, setSelectedFloorKey] = useState<string>('all');
  const [selectedRoom, setSelectedRoom] = useState<PublicRoom | null>(null);
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [multiRoomMode, setMultiRoomMode] = useState(false);
  const [extraRoomIds, setExtraRoomIds] = useState<string[]>([]);
  const [gridMultiSelectMode, setGridMultiSelectMode] = useState(false);
  const [gridSelectedRoomIds, setGridSelectedRoomIds] = useState<string[]>([]);
  const [guestName, setGuestName] = useState(user?.displayName || '');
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

  // Popup Meeting Room Booking Modal State
  const defaultHallOption = getMeetingHallOptions([])[0];
  const [showMeetingModal, setShowMeetingModal] = useState(false);
  const [mtgTitle, setMtgTitle] = useState('');
  const [mtgRoom, setMtgRoom] = useState(defaultHallOption?.name ?? 'Grand Ballroom (ຊັ້ນ 1)');
  const [mtgOrganizer, setMtgOrganizer] = useState(user?.displayName || '');
  const [mtgPhone, setMtgPhone] = useState('');
  const [mtgDate, setMtgDate] = useState(today);
  const [mtgDays, setMtgDays] = useState(1);
  const [mtgTimeSlot, setMtgTimeSlot] = useState('08:00 - 17:00');
  const [mtgGuests, setMtgGuests] = useState(30);
  const [mtgEventType, setMtgEventType] = useState<MeetingEventType>('meeting');
  const [mtgPricingMode, setMtgPricingMode] = useState<MeetingPricingMode>('room_only');
  const [mtgRoomRatePerDay, setMtgRoomRatePerDay] = useState(
    defaultHallOption?.baseRatePerDay ?? 5000000
  );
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

  useEffect(() => {
    if (user?.displayName && !guestName) {
      setGuestName(user.displayName);
    }
    if (user?.displayName && !mtgOrganizer) {
      setMtgOrganizer(user.displayName);
    }
  }, [user?.displayName, guestName, mtgOrganizer]);

  function handlePublicListenerError(err: unknown, op: OperationType, path: string): void {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';
    const msg = err instanceof Error ? err.message : String(err ?? '');
    if (code === 'permission-denied' || msg.includes('Missing or insufficient permissions')) {
      setPublicRulesNeeded(true);
      setRoomsLoading(false);
      console.warn(`Public Firestore read blocked for ${path} (deploy firestore.rules to enable public catalog).`);
      return;
    }
    handleFirestoreError(err, op, path);
  }

  // Listen to public hotel info, room types, meeting slots & public room catalog without requiring login
  useEffect(() => {
    const unsubInfo = onSnapshot(
      doc(db, 'publicHotelInfo', 'main'),
      (snap) => {
        if (snap.exists()) {
          setPublicInfo({
            id: snap.id,
            ...(snap.data() as Omit<PublicHotelInfo, 'id'>),
          });
        }
      },
      (error) => handlePublicListenerError(error, OperationType.GET, 'publicHotelInfo/main')
    );

    const unsubRooms = onSnapshot(
      query(collection(db, 'publicRooms'), where('isPublic', '==', true)),
      (snap) => {
        setPublicRooms(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicRoom, 'id'>) }))
        );
        setRoomsLoading(false);
      },
      (error) => handlePublicListenerError(error, OperationType.LIST, 'publicRooms')
    );

    const unsubRoomTypes = onSnapshot(
      query(collection(db, 'roomTypes'), where('isPublic', '==', true)),
      (snap) => {
        setPublicRoomTypes(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomTypeConfig, 'id'>) }))
        );
      },
      (error) => handlePublicListenerError(error, OperationType.LIST, 'roomTypes')
    );

    const unsubMeetingSlots = onSnapshot(
      query(collection(db, 'publicMeetingSlots'), where('isPublic', '==', true)),
      (snap) => {
        setPublicMeetingSlots(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicMeetingSlot, 'id'>) }))
        );
      },
      (error) => handlePublicListenerError(error, OperationType.LIST, 'publicMeetingSlots')
    );

    const unsubMeetingHalls = onSnapshot(
      query(collection(db, 'meetingHalls'), where('isPublic', '==', true)),
      (snap) => {
        setPublicMeetingHalls(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MeetingHallConfig, 'id'>) }))
        );
      },
      (error) => handlePublicListenerError(error, OperationType.LIST, 'meetingHalls')
    );

    return () => {
      unsubInfo();
      unsubRooms();
      unsubRoomTypes();
      unsubMeetingSlots();
      unsubMeetingHalls();
    };
  }, []);

  // Attach real-time listeners to each locally tracked onlineBookingReplies/{requestId}
  useEffect(() => {
    if (trackedIds.length === 0) return;
    const unsubs = trackedIds.map((reqId) =>
      onSnapshot(
        doc(db, 'onlineBookingReplies', reqId),
        (snap) => {
          if (snap.exists()) {
            setTrackedReplies((prev) => ({
              ...prev,
              [reqId]: { id: snap.id, ...(snap.data() as Omit<OnlineBookingReply, 'id'>) },
            }));
          }
        },
        (error) => handlePublicListenerError(error, OperationType.GET, `onlineBookingReplies/${reqId}`)
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [trackedIds]);

  // Attach real-time listeners to each locally tracked onlineMeetingReplies/{requestId}
  useEffect(() => {
    if (trackedMeetingIds.length === 0) return;
    const unsubs = trackedMeetingIds.map((reqId) =>
      onSnapshot(
        doc(db, 'onlineMeetingReplies', reqId),
        (snap) => {
          if (snap.exists()) {
            setTrackedMeetingReplies((prev) => ({
              ...prev,
              [reqId]: { id: snap.id, ...(snap.data() as Omit<OnlineMeetingReply, 'id'>) },
            }));
          }
        },
        (error) => handlePublicListenerError(error, OperationType.GET, `onlineMeetingReplies/${reqId}`)
      )
    );
    return () => {
      unsubs.forEach((u) => u());
    };
  }, [trackedMeetingIds]);

  // Automatically prune confirmed or cancelled online room & meeting requests so they disappear immediately once handled
  useEffect(() => {
    const doneIds = Object.values(trackedReplies)
      .filter((r) => r.status === 'confirmed' || r.status === 'cancelled')
      .map((r) => r.id);
    if (doneIds.length === 0) return;
    const doneSet = new Set(doneIds);
    setTrackedItems((prev) => {
      const next = prev.filter((item) => !doneSet.has(item.requestId));
      if (next.length !== prev.length) {
        saveStoredToKey(LOCAL_STORAGE_KEY, next);
        return next;
      }
      return prev;
    });
    setTrackedReplies((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const id of doneIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [trackedReplies]);

  useEffect(() => {
    const doneIds = Object.values(trackedMeetingReplies)
      .filter((r) => r.status === 'confirmed' || r.status === 'cancelled')
      .map((r) => r.id);
    if (doneIds.length === 0) return;
    const doneSet = new Set(doneIds);
    setTrackedMeetingItems((prev) => {
      const next = prev.filter((item) => !doneSet.has(item.requestId));
      if (next.length !== prev.length) {
        saveStoredToKey(MEETING_STORAGE_KEY, next);
        return next;
      }
      return prev;
    });
    setTrackedMeetingReplies((prev) => {
      const next = { ...prev };
      let changed = false;
      for (const id of doneIds) {
        if (id in next) {
          delete next[id];
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [trackedMeetingReplies]);

  const repliesList = useMemo(() => {
    return Object.values(trackedReplies)
      .filter(
        (rep) =>
          rep.status === 'pending' ||
          (!isAuthorized && rep.status === 'rejected' && !dismissedReplyIds.includes(rep.id))
      )
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  }, [trackedReplies, isAuthorized, dismissedReplyIds]);

  const meetingRepliesList = useMemo(() => {
    return Object.values(trackedMeetingReplies)
      .filter(
        (rep) =>
          rep.status === 'pending' ||
          (!isAuthorized && rep.status === 'rejected' && !dismissedReplyIds.includes(rep.id))
      )
      .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));
  }, [trackedMeetingReplies, isAuthorized, dismissedReplyIds]);

  const derivedStaffUids = useMemo(
    () => Array.from(new Set(publicRooms.flatMap((r) => r.staffUids || []))),
    [publicRooms]
  );

  const resolvedBuildings = useMemo(
    () => resolveHotelBuildings({ buildings: publicInfo.buildings } as HotelSettings),
    [publicInfo.buildings]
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

  const getBuildingLabel = (buildingId?: string | null): string => {
    const resolvedId = resolveRecordBuildingId(buildingId);
    return buildingMap.get(resolvedId)?.name || 'ຫຼັງທີ 1 (ຕຶກຫຼັກ)';
  };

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
      const bldgId = resolveRecordBuildingId(room.buildingId);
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
  }, [publicRooms, buildingMap, buildingOrderMap]);

  const visibleFloorGroups = useMemo(() => {
    if (selectedFloorKey === 'all') return floorGroups;
    return floorGroups.filter((g) => g.key === selectedFloorKey);
  }, [floorGroups, selectedFloorKey]);

  const pendingRoomIds = useMemo(() => {
    const s = new Set<string>();
    for (const rep of repliesList) {
      if (rep.status === 'pending') s.add(rep.roomId);
    }
    return s;
  }, [repliesList]);

  const availablePublicRooms = useMemo(
    () =>
      publicRooms
        .filter((r) => r.status === 'available')
        .sort((a, b) => {
          const bA = buildingOrderMap.get(resolveRecordBuildingId(a.buildingId)) ?? 999;
          const bB = buildingOrderMap.get(resolveRecordBuildingId(b.buildingId)) ?? 999;
          return (
            bA - bB ||
            a.floorNumber - b.floorNumber ||
            a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
          );
        }),
    [publicRooms, buildingOrderMap]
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

  const currency = publicInfo.currency || 'LAK';
  const hotelName = publicInfo.hotelName || DEFAULT_PUBLIC_HOTEL_INFO.hotelName;
  const nights = calcNights(checkInDate, checkOutDate);
  const totalEstimated = selectedBookingRooms.reduce(
    (sum, r) => sum + nights * r.nightlyRate,
    0
  );

  const resolvedMeetingHalls = useMemo(
    () => getMeetingHallOptions(publicMeetingHalls),
    [publicMeetingHalls]
  );

  useEffect(() => {
    if (
      resolvedMeetingHalls.length > 0 &&
      !resolvedMeetingHalls.some((h) => h.name === mtgRoom)
    ) {
      setMtgRoom(resolvedMeetingHalls[0].name);
      setMtgRoomRatePerDay(resolvedMeetingHalls[0].baseRatePerDay);
    }
  }, [resolvedMeetingHalls, mtgRoom]);

  const meetingHallAvailability = useMemo(() => {
    return resolvedMeetingHalls.map((hall) => {
      const conflicts = publicMeetingSlots.filter(
        (slot) =>
          slot.locationOrRoom.trim().toLowerCase() === hall.name.trim().toLowerCase() &&
          meetingRangesOverlap(mtgDate, mtgDays, slot.date, slot.days)
      );
      return {
        hall,
        conflicts,
        isAvailable: conflicts.length === 0,
      };
    });
  }, [resolvedMeetingHalls, publicMeetingSlots, mtgDate, mtgDays]);

  const selectedHallConflicts = useMemo(() => {
    return publicMeetingSlots.filter(
      (slot) =>
        slot.locationOrRoom.trim().toLowerCase() === mtgRoom.trim().toLowerCase() &&
        meetingRangesOverlap(mtgDate, mtgDays, slot.date, slot.days)
    );
  }, [publicMeetingSlots, mtgRoom, mtgDate, mtgDays]);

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

  const showcaseCards = useMemo(() => {
    const map = new Map<string, RoomCategoryShowcase>();
    for (const c of ROOM_SHOWCASE_CARDS) {
      map.set(c.id, { ...c });
    }
    for (const rt of publicRoomTypes) {
      const code = rt.code || rt.id;
      if (!code) continue;
      const existing = map.get(code);
      const fallback = DEFAULT_IMAGES_BY_TYPE[code] || deluxeRoomImg;
      const driveUrl = convertGoogleDriveImageUrl(rt.photoUrl);
      map.set(code, {
        id: code,
        matchTypes: [code],
        title: rt.name || existing?.title || code,
        priceSample: rt.defaultRate || existing?.priceSample || 450000,
        capacityLabel: `${rt.capacity || 2} ທ່ານ`,
        areaLabel: rt.areaSqm > 0 ? `${rt.areaSqm} ຕລມ.` : existing?.areaLabel || '24 ຕລມ.',
        description: rt.description || existing?.description || 'ຫ້ອງພັກສະອາດ ສະດວກສະບາຍ.',
        image: driveUrl || existing?.image || fallback,
        fallbackImage: fallback,
        sortOrder: Number.isFinite(rt.sortOrder) ? rt.sortOrder : existing?.sortOrder ?? 99,
      });
    }
    return Array.from(map.values()).sort((a, b) => a.sortOrder - b.sortOrder);
  }, [publicRoomTypes]);

  function openRoomModal(room: PublicRoom) {
    setSelectedRoom(room);
    setMultiRoomMode(false);
    setExtraRoomIds([]);
    setGuestsCount(Math.min(room.capacity, Math.max(1, guestsCount)));
    setSubmitError(null);
    setShowBookingModal(true);
  }

  function openGridSelectedRoomsModal() {
    if (gridSelectedRooms.length === 0) return;
    const first = gridSelectedRooms[0];
    const restIds = gridSelectedRooms.slice(1).map((r) => r.id);
    setSelectedRoom(first);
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

  function goToBookingWithCategory(category: RoomCategoryShowcase) {
    const matchingAvailable = publicRooms.find(
      (r) => r.status === 'available' && category.matchTypes.includes(r.roomType)
    );
    const anyAvailable = publicRooms.find((r) => r.status === 'available');
    const chosen = matchingAvailable || anyAvailable || null;
    if (chosen) {
      setSelectedFloorKey(`${resolveRecordBuildingId(chosen.buildingId)}::${chosen.floorNumber}`);
      openRoomModal(chosen);
    }
    setSubmitSuccessCode(null);
    setSection('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function goToBookingWithRoom(room: PublicRoom) {
    if (room.status !== 'available') return;
    setSelectedFloorKey(`${resolveRecordBuildingId(room.buildingId)}::${room.floorNumber}`);
    openRoomModal(room);
    setSubmitSuccessCode(null);
    setSection('booking');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigateSection(next: PublicSection) {
    setSection(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleSubmitBooking(e: React.FormEvent) {
    e.preventDefault();
    if (selectedBookingRooms.length === 0) return;
    setSubmitting(true);
    setSubmitError(null);
    setSubmitSuccessCode(null);
    try {
      if (selectedBookingRooms.length === 1) {
        const { requestId, requestCode, cancelToken } = await submitOnlineBooking({
          publicRoom: selectedBookingRooms[0],
          guestName: guestName || user?.displayName || 'ແຂກຈອງອອນລາຍ',
          guestPhone,
          guestsCount,
          checkInDate,
          checkOutDate,
          includeBreakfast,
          hotelDining: includeLunch,
          includeLunch,
          includeDinner,
          notes,
          requesterUid: user?.uid || 'guest_public',
          requesterEmail: user?.email || '',
        });
        const updatedItems = [
          { requestId, cancelToken },
          ...trackedItems.filter((t) => t.requestId !== requestId),
        ].slice(0, 20);
        setTrackedItems(updatedItems);
        saveStoredToKey(LOCAL_STORAGE_KEY, updatedItems);
        setSubmitSuccessCode(requestCode);
      } else {
        const created = await submitMultipleOnlineBookings({
          publicRooms: selectedBookingRooms,
          guestName: guestName || user?.displayName || 'ແຂກຈອງອອນລາຍ',
          guestPhone,
          guestsPerRoom: guestsCount,
          checkInDate,
          checkOutDate,
          includeBreakfast,
          hotelDining: includeLunch,
          includeLunch,
          includeDinner,
          notes,
          requesterUid: user?.uid || 'guest_public',
          requesterEmail: user?.email || '',
        });
        const newEntries = created.map((c) => ({
          requestId: c.requestId,
          cancelToken: c.cancelToken,
        }));
        const createdIds = new Set(created.map((c) => c.requestId));
        const updatedItems = [
          ...newEntries,
          ...trackedItems.filter((t) => !createdIds.has(t.requestId)),
        ].slice(0, 20);
        setTrackedItems(updatedItems);
        saveStoredToKey(LOCAL_STORAGE_KEY, updatedItems);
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

  async function handleSubmitMeeting(e: React.FormEvent) {
    e.preventDefault();
    if (!mtgTitle.trim() || !mtgOrganizer.trim()) return;
    if (selectedHallConflicts.length > 0) {
      setMtgError(
        `ຫ້ອງ "${mtgRoom}" ບໍ່ວ່າງໃນຊ່ວງວັນທີ ${mtgDate} (${mtgDays} ມື້) ເນື່ອງຈາກມີການຈອງແລ້ວ. ກະລຸນາເລືອກຫ້ອງອື່ນ ຫຼື ປ່ຽນວັນທີ.`
      );
      return;
    }
    setMtgSubmitting(true);
    setMtgError(null);
    setMtgSuccessCode(null);
    try {
      const resolvedServices =
        mtgEventType === 'banquet' && !mtgServices.includes('ງານລ້ຽງ')
          ? ['ງານລ້ຽງ', ...mtgServices]
          : mtgServices;
      const { requestId, requestCode, cancelToken } = await submitOnlineMeetingRequest({
        title: mtgTitle,
        locationOrRoom: mtgRoom,
        organizerName: mtgOrganizer,
        organizerPhone: mtgPhone,
        date: mtgDate,
        days: mtgDays,
        timeSlot: mtgTimeSlot,
        guestsCount: mtgGuests,
        eventType: mtgEventType,
        pricingMode: mtgPricingMode,
        roomRatePerDay: mtgRoomRatePerDay,
        packageRatePerPerson: mtgPackageRatePerPerson,
        includeSnacks: mtgIncludeSnacks || mtgPricingMode === 'package_per_person',
        includeTranslation: mtgIncludeTranslation,
        translationProvider: mtgTranslationProvider,
        translationLanguage: mtgTranslationLanguage,
        translationRatePerDay: mtgTranslationRatePerDay,
        extraServices: resolvedServices,
        estimatedTotal: mtgEstimatedTotal,
        notes: mtgNotes,
        requesterUid: user?.uid || 'guest_public',
        requesterEmail: user?.email || '',
        staffUids: derivedStaffUids,
      });
      const updated = [
        { requestId, cancelToken },
        ...trackedMeetingItems.filter((t) => t.requestId !== requestId),
      ].slice(0, 20);
      setTrackedMeetingItems(updated);
      saveStoredToKey(MEETING_STORAGE_KEY, updated);
      setMtgSuccessCode(requestCode);
      setShowMeetingModal(false);
      setMtgTitle('');
      setMtgServices([]);
      setMtgNotes('');
    } catch (err) {
      setMtgError(err instanceof Error ? err.message : 'ບໍ່ສາມາດສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມໄດ້');
    } finally {
      setMtgSubmitting(false);
    }
  }

  async function handleCancelPublicRequest(rep: OnlineBookingReply) {
    setCancellingId(rep.id);
    try {
      await cancelOnlineBookingRequest({
        requestId: rep.id,
        requestCode: rep.requestCode,
        roomId: rep.roomId,
        roomNumber: rep.roomNumber,
        floorNumber: rep.floorNumber,
        requesterUid: rep.requesterUid,
        staffUids: rep.staffUids,
        cancelToken: cancelTokenMap.get(rep.id) || '',
        isOperator: isAuthorized,
      });
      setConfirmCancelReqId(null);
    } finally {
      setCancellingId(null);
    }
  }

  async function handleCancelPublicMeeting(rep: OnlineMeetingReply) {
    setCancellingMtgId(rep.id);
    try {
      await cancelOnlineMeetingRequest({
        requestId: rep.id,
        requesterUid: rep.requesterUid,
        cancelToken: meetingCancelTokenMap.get(rep.id) || '',
        isOperator: isAuthorized,
      });
      setConfirmCancelMtgId(null);
    } finally {
      setCancellingMtgId(null);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAF9F7] text-slate-900 flex flex-col">
      {/* Sticky 3-Zone Public Top Navigation Bar — Identical Structure Across Phone, Tablet & Laptop */}
      <header className="sticky top-0 z-40 min-h-14 sm:h-16 bg-white/95 backdrop-blur-md border-b border-stone-200/90">
        <div className="max-w-7xl mx-auto min-h-14 sm:h-full px-2.5 sm:px-6 lg:px-8 py-1.5 sm:py-0 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Clean Brand Logo + Rigid Title */}
          <button
            type="button"
            onClick={() => navigateSection('home')}
            className="flex items-center gap-2 text-left shrink-0 cursor-pointer group"
          >
            <img
              src="/pwa-192x192.png?v=2"
              alt={hotelName}
              className="w-8 h-8 rounded-lg object-cover shadow-xs shrink-0 border border-emerald-700/20"
            />
            <span className="text-sm sm:text-[17px] font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 group-hover:text-teal-800 transition-colors">
              {hotelName}
            </span>
          </button>

          {/* Zone 2: Center Navigation Links (Always Inline on Mobile, Tablet & Laptop) */}
          <nav className="flex items-center gap-0.5 sm:gap-1 order-3 sm:order-2 w-full sm:w-auto justify-center border-t sm:border-t-0 border-stone-100 pt-1 sm:pt-0">
            {(
              [
                { key: 'home', label: 'ໜ້າຫຼັກ' },
                { key: 'rooms', label: 'ຫ້ອງພັກ' },
                { key: 'booking', label: 'ຈອງຫ້ອງ' },
              ] as { key: PublicSection; label: string }[]
            ).map((item) => {
              const active = section === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => navigateSection(item.key)}
                  className={`flex-1 sm:flex-initial px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-teal-50 text-teal-900 font-semibold'
                      : 'text-slate-600 font-medium hover:text-slate-950 hover:bg-stone-100'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: Right Primary Action CTA */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 order-2 sm:order-3">
            <PWAInstallButton compact />
            {isAuthorized ? (
              <button
                type="button"
                onClick={onEnterManagement}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-gradient-to-r from-teal-700 to-emerald-700 text-white text-[11px] sm:text-sm font-semibold rounded-lg hover:from-teal-800 hover:to-emerald-800 transition-all whitespace-nowrap shrink-0 shadow-xs cursor-pointer"
              >
                <LayoutDashboard className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>ໜ້າຈັດການ</span>
              </button>
            ) : user ? (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 bg-amber-50 border border-amber-300 text-amber-900 text-[11px] sm:text-xs font-semibold rounded-lg hover:bg-amber-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>ລໍຖ້າ Admin</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowAuthModal(true)}
                className="inline-flex items-center gap-1.5 px-2.5 sm:px-4 py-1.5 sm:py-2 bg-slate-900 text-white text-[11px] sm:text-sm font-semibold rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                <span>ເຂົ້າສູ່ລະບົບ</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Public Content */}
      <main className="flex-1">
        {publicRulesNeeded && isAuthorized && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
              <span>
                ຖານຂໍ້ມູນ Firebase ໃໝ່ຍັງບໍ່ທັນໄດ້ Deploy <code className="font-mono font-semibold">firestore.rules</code> — ກະລຸນາເຂົ້າໄປທີ່ແຖບຕັ້ງຄ່າເພື່ອດາວໂຫຼດ &amp; Deploy Rules.
              </span>
              <button
                type="button"
                onClick={onEnterManagement}
                className="px-3 py-1 bg-amber-900 text-white font-semibold rounded-lg hover:bg-amber-950 cursor-pointer"
              >
                ເຂົ້າໜ້າຕັ້ງຄ່າ &amp; Deploy Rules
              </button>
            </div>
          </div>
        )}
        {/* SECTION: HOME */}
        {section === 'home' && (
          <>
            {/* Architectural Hero */}
            {(() => {
              const resolvedHeroImg = publicInfo.heroImageUrl
                ? convertGoogleDriveImageUrl(publicInfo.heroImageUrl)
                : '';
              const rawHeroTitle =
                (publicInfo.heroTitle ?? '').trim() ||
                DEFAULT_PUBLIC_HOTEL_INFO.heroTitle ||
                'ພັກຜ່ອນຢ່າງສະຫງົບ ແລະ ອົບອຸ່ນໃຈກາງເມືອງ';
              const heroTagline = rawHeroTitle.startsWith(hotelName)
                ? rawHeroTitle.slice(hotelName.length).replace(/^[\s—–\-:·]+/, '').trim()
                : rawHeroTitle;
              const resolvedHeroSubtitle =
                (publicInfo.heroSubtitle ?? '').trim() ||
                DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle ||
                '';

              return (
                <section className="relative overflow-hidden bg-slate-900 min-h-[520px] sm:min-h-[580px] flex items-center">
                  <img
                    src={resolvedHeroImg || lobbyHeroImg}
                    alt={hotelName}
                    referrerPolicy="no-referrer"
                    onError={(e) => {
                      if (e.currentTarget.src !== lobbyHeroImg) {
                        e.currentTarget.src = lobbyHeroImg;
                      }
                    }}
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/65 to-slate-950/35"
                    aria-hidden="true"
                  />

                  <div className="relative z-10 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-16 sm:py-24">
                    <div className="max-w-2xl space-y-4 sm:space-y-5">
                      <div>
                        <button
                          type="button"
                          onClick={() => setShowQrModal(true)}
                          className="inline-flex items-center gap-3 p-2.5 pr-4 rounded-2xl bg-white/15 hover:bg-white/25 backdrop-blur-md border border-white/30 text-left text-white transition-all shadow-lg cursor-pointer"
                          title="ກົດເພື່ອຂະຫຍາຍ QR Code & ສຳເນົາລິ້ງເວັບອອນລາຍ"
                        >
                          <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 shadow-sm">
                            {heroQrDataUrl ? (
                              <img
                                src={heroQrDataUrl}
                                alt="QR Code ຈອງຫ້ອງອອນລາຍ"
                                className="w-full h-full object-contain rounded-lg"
                              />
                            ) : (
                              <QrCode className="w-10 h-10 text-slate-800" />
                            )}
                          </div>
                          <div className="space-y-0.5">
                            <div className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-white">
                              <QrCode className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                              <span>ສະແກນ QR ຈອງຫ້ອງອອນລາຍ</span>
                            </div>
                            <div className="text-[11px] sm:text-xs text-slate-200">
                              ກົດເພື່ອຂະຫຍາຍ QR Code &amp; ແຊລິ້ງເວັບອອນລາຍ
                            </div>
                          </div>
                        </button>
                      </div>
                      <p className="text-xs sm:text-sm font-medium text-amber-300 tracking-wide">
                        ເຮືອນພັກ &amp; ໂຮງແຮມ · {publicInfo.address}
                      </p>
                      <div className="space-y-1.5">
                        <h1 className="text-[clamp(2.25rem,4.2vw,3.75rem)] font-bold text-white leading-[1.12] tracking-tight">
                          {hotelName}
                        </h1>
                        {heroTagline && (
                          <p className="text-lg sm:text-2xl font-semibold text-white/95 leading-snug">
                            {heroTagline}
                          </p>
                        )}
                      </div>
                      <p className="text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
                        {resolvedHeroSubtitle}
                      </p>

                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => navigateSection('booking')}
                      className="inline-flex items-center gap-2 px-6 py-3 bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 text-sm font-bold rounded-xl hover:from-amber-400 hover:to-amber-500 transition-all shadow-md cursor-pointer"
                    >
                      <CalendarCheck2 className="w-4 h-4" />
                      <span>ຈອງຫ້ອງ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateSection('rooms')}
                      className="inline-flex items-center gap-2 px-5 py-3 bg-white/10 backdrop-blur-sm border border-white/25 text-white text-sm font-medium rounded-xl hover:bg-white/20 transition-colors cursor-pointer"
                    >
                      <span>ເບິ່ງຫ້ອງພັກທັງໝົດ</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
              );
            })()}

            {/* 4 Facilities Grid */}
            <section className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 -mt-8 relative z-20">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
                {FEATURE_BLOCKS.map((feat, idx) => {
                  const Icon = feat.icon;
                  return (
                    <div
                      key={feat.title}
                      className="bg-white border border-stone-200 rounded-2xl p-3 sm:p-5 shadow-xs flex items-start gap-2.5 sm:gap-3.5"
                    >
                      <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-teal-50 border border-teal-100 text-teal-800 flex items-center justify-center shrink-0">
                        <Icon className="w-4 h-4 sm:w-5 sm:h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] sm:text-[11px] font-mono text-stone-400 mb-0.5">
                          0{idx + 1}
                        </div>
                        <h3 className="text-xs sm:text-sm font-bold text-slate-900 leading-snug">{feat.title}</h3>
                        <p className="text-[10px] sm:text-xs text-slate-600 mt-0.5 sm:mt-1 leading-relaxed">{feat.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Featured Room Types Section */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-8">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-5">
                <div>
                  <p className="text-xs font-semibold text-teal-800 tracking-wide mb-1">ຫ້ອງພັກ</p>
                  <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                    ເລືອກຫ້ອງທີ່ເໝາະກັບເຈົ້າ
                  </h2>
                  <p className="text-sm text-slate-600 mt-1">
                    ທຸກຫ້ອງມີຫ້ອງນ້ຳສ່ວນຕົວ, ເຄື່ອງປັບອາກາດ ແລະ Wi-Fi ຟຣີ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateSection('rooms')}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-teal-800 hover:text-teal-950 cursor-pointer"
                >
                  <span>ເບິ່ງທັງໝົດ</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-3 gap-2 sm:gap-4 lg:gap-6">
                {showcaseCards.map((card) => {
                  const matchingRooms = publicRooms.filter((r) =>
                    card.matchTypes.includes(r.roomType)
                  );
                  const availableCount = matchingRooms.filter((r) => r.status === 'available').length;
                  const liveRate =
                    matchingRooms.length > 0
                      ? Math.min(...matchingRooms.map((r) => r.nightlyRate))
                      : card.priceSample;

                  return (
                    <article
                      key={card.id}
                      className="bg-white border border-stone-200 rounded-xl sm:rounded-2xl overflow-hidden flex flex-col hover:border-teal-400 transition-colors"
                    >
                      <div className="relative aspect-[4/3] bg-stone-100 overflow-hidden">
                        <img
                          src={card.image}
                          alt={card.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== card.fallbackImage) {
                              e.currentTarget.src = card.fallbackImage;
                            }
                          }}
                          className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-500"
                        />
                        <div className="absolute inset-x-0 bottom-0 h-14 sm:h-20 bg-gradient-to-t from-slate-950/80 to-transparent" />
                        <div className="absolute bottom-1.5 sm:bottom-3 left-1.5 sm:left-4 right-1.5 sm:right-4 flex flex-wrap items-end justify-between gap-1 sm:gap-2">
                          <span className="inline-flex items-baseline gap-0.5 sm:gap-1 px-1.5 sm:px-3 py-0.5 sm:py-1 rounded-md sm:rounded-lg bg-white/95 text-slate-950 font-mono text-[9px] sm:text-sm font-bold tabular-nums shadow-xs">
                            {formatMoney(liveRate, currency)}
                            <span className="text-[8px] sm:text-[11px] font-sans font-medium text-slate-600">
                              / ຄືນ
                            </span>
                          </span>
                          {matchingRooms.length > 0 && (
                            <span className="text-[8px] sm:text-[11px] font-semibold text-emerald-100 bg-slate-950/65 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md font-mono tabular-nums">
                              ວ່າງ {availableCount}/{matchingRooms.length}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-2 sm:p-5 flex-1 flex flex-col justify-between space-y-2 sm:space-y-4">
                        <div>
                          <h3 className="text-[11px] sm:text-base lg:text-lg font-bold text-slate-900 leading-tight line-clamp-1 sm:line-clamp-none">
                            {card.title}
                          </h3>
                          <p className="text-[10px] sm:text-xs lg:text-sm text-slate-600 mt-1 leading-snug sm:leading-relaxed line-clamp-2 sm:line-clamp-none">
                            {card.description}
                          </p>
                        </div>

                        <div className="space-y-2 sm:space-y-4">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-4 pt-1.5 sm:pt-3 border-t border-stone-100 text-[9px] sm:text-xs text-slate-600 font-medium">
                            <span className="inline-flex items-center gap-1">
                              <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                              {card.capacityLabel}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Maximize2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                              {card.areaLabel}
                            </span>
                          </div>

                          <button
                            type="button"
                            onClick={() => goToBookingWithCategory(card)}
                            className="w-full inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-1.5 sm:py-2.5 bg-teal-800 text-white text-[10px] sm:text-xs lg:text-sm font-semibold rounded-lg sm:rounded-xl hover:bg-teal-900 transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <CalendarCheck2 className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                            <span>ຈອງຫ້ອງນີ້</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>

              <p className="text-xs text-slate-500">
                * {publicRooms.length > 0
                  ? `ກຳລັງສະແດງອັດຕາລາຄາ ແລະ ຫ້ອງວ່າງຕົວຈິງຈາກລະບົບ (${publicRooms.length} ຫ້ອງ)`
                  : 'ຂໍ້ມູນຫ້ອງພັກເປັນຕົວຢ່າງ — ປ້ອນຫ້ອງພັກ ແລະ ລາຄາຕົວຈິງຂອງທ່ານໄດ້ໃນໜ້າຈັດການ'}
              </p>
            </section>

            {/* About Us / Interior Showcase */}
            {(() => {
              const resolvedAboutImg = publicInfo.aboutImageUrl
                ? convertGoogleDriveImageUrl(publicInfo.aboutImageUrl)
                : '';
              const resolvedAboutTitle =
                (publicInfo.aboutTitle ?? '').trim() ||
                DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle ||
                'ບໍລິການດ້ວຍຄວາມເປັນມິດ ແບບຄົນລາວ';
              const resolvedAboutDesc =
                (publicInfo.aboutDescription ?? '').trim() ||
                DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription ||
                '';
              const resolvedHighlights =
                publicInfo.aboutHighlights && publicInfo.aboutHighlights.length > 0
                  ? publicInfo.aboutHighlights
                  : ABOUT_HIGHLIGHTS;

              return (
                <section className="bg-white border-y border-stone-200 py-16 sm:py-20">
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                    <div className="lg:col-span-6">
                      <div className="relative rounded-2xl overflow-hidden border border-stone-200 aspect-[16/10] bg-stone-100">
                        <img
                          src={resolvedAboutImg || suitePreviewImg}
                          alt={`ບັນຍາກາດພາຍໃນ ${hotelName}`}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            if (e.currentTarget.src !== suitePreviewImg) {
                              e.currentTarget.src = suitePreviewImg;
                            }
                          }}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-3 left-3 px-3 py-1.5 rounded-lg bg-slate-950/80 text-white text-xs font-medium">
                          ບັນຍາກາດພາຍໃນ
                        </div>
                      </div>
                    </div>

                    <div className="lg:col-span-6 space-y-5">
                      <p className="text-xs font-semibold text-teal-800 tracking-wide">
                        ກ່ຽວກັບພວກເຮົາ
                      </p>
                      <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight [text-wrap:balance]">
                        {resolvedAboutTitle}
                      </h2>
                      <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                        {resolvedAboutDesc}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                        {resolvedHighlights.map((item, idx) => (
                          <div
                            key={`${idx}_${item}`}
                            className="flex items-center gap-2.5 bg-[#FAF9F7] border border-stone-200 rounded-xl px-3.5 py-2.5 text-sm font-medium text-slate-800"
                          >
                            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" />
                            <span>{item}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </section>
              );
            })()}

            {/* Bottom Call To Action Strip */}
            <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
              <div className="rounded-3xl bg-gradient-to-r from-teal-900 via-teal-800 to-emerald-900 text-white p-8 sm:p-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                <div className="space-y-2 max-w-xl">
                  <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                    ພ້ອມຈະພັກແລ້ວບໍ?
                  </h2>
                  <p className="text-sm sm:text-base text-teal-100 leading-relaxed">
                    ຈອງຫ້ອງອອນລາຍພາຍໃນ 1 ນາທີ ພະນັກງານຈະຕິດຕໍ່ກັບໄປຢືນຢັນ.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigateSection('booking')}
                  className="inline-flex items-center gap-2 px-6 py-3.5 bg-amber-400 text-slate-950 text-sm font-bold rounded-xl hover:bg-amber-300 transition-colors shrink-0 cursor-pointer"
                >
                  <CalendarCheck2 className="w-4 h-4" />
                  <span>ຈອງຫ້ອງ</span>
                </button>
              </div>
            </section>
          </>
        )}

        {/* SECTION: ROOMS DIRECTORY */}
        {section === 'rooms' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
            <div className="flex flex-wrap items-end justify-between gap-4 border-b border-stone-200 pb-6">
              <div>
                <p className="text-xs font-semibold text-teal-800 mb-1">ຫ້ອງພັກທັງໝົດ</p>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                  ປະເພດຫ້ອງພັກ &amp; ຫ້ອງວ່າງຕາມຊັ້ນ
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  ທຸກຫ້ອງມີຫ້ອງນ້ຳສ່ວນຕົວ, ເຄື່ອງປັບອາກາດ ແລະ Wi-Fi ຟຣີ.
                </p>
              </div>
              <div className="text-right text-xs text-slate-600">
                <div>ຫ້ອງວ່າງພ້ອມຈອງ</div>
                <div className="text-xl font-bold font-mono text-teal-800 tabular-nums">
                  {publicRooms.filter((r) => r.status === 'available').length} / {publicRooms.length} ຫ້ອງ
                </div>
              </div>
            </div>

            {/* All Room Types Summary (3 Columns on Mobile, Tablet & Laptop) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-4 lg:gap-6">
              {showcaseCards.map((card) => {
                const matchingRooms = publicRooms.filter((r) =>
                  card.matchTypes.includes(r.roomType)
                );
                const availableCount = matchingRooms.filter((r) => r.status === 'available').length;
                const liveRate =
                  matchingRooms.length > 0
                    ? Math.min(...matchingRooms.map((r) => r.nightlyRate))
                    : card.priceSample;
                return (
                  <article
                    key={card.id}
                    className="bg-white border border-stone-200 rounded-xl sm:rounded-2xl overflow-hidden flex flex-col"
                  >
                    <div className="relative aspect-[4/3] bg-stone-100">
                      <img
                        src={card.image}
                        alt={card.title}
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          if (e.currentTarget.src !== card.fallbackImage) {
                            e.currentTarget.src = card.fallbackImage;
                          }
                        }}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-1.5 sm:bottom-3 left-1.5 sm:left-4 right-1.5 sm:right-4 flex flex-wrap items-center justify-between gap-1 sm:gap-2">
                        <span className="px-1.5 sm:px-3 py-0.5 sm:py-1 rounded-md sm:rounded-lg bg-white/95 text-slate-950 font-mono text-[9px] sm:text-sm font-bold tabular-nums">
                          {formatMoney(liveRate, currency)} / ຄືນ
                        </span>
                        {matchingRooms.length > 0 && (
                          <span className="text-[8px] sm:text-[11px] font-semibold text-emerald-100 bg-slate-950/70 px-1.5 sm:px-2.5 py-0.5 sm:py-1 rounded-md font-mono tabular-nums">
                            ວ່າງ {availableCount}/{matchingRooms.length}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="p-2 sm:p-5 flex-1 flex flex-col justify-between space-y-2 sm:space-y-4">
                      <div>
                        <h3 className="text-[11px] sm:text-base lg:text-lg font-bold text-slate-900 leading-tight line-clamp-1 sm:line-clamp-none">
                          {card.title}
                        </h3>
                        <p className="text-[10px] sm:text-xs lg:text-sm text-slate-600 mt-1 line-clamp-2 sm:line-clamp-none">
                          {card.description}
                        </p>
                      </div>
                      <div className="space-y-2 sm:space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5 sm:gap-4 text-[9px] sm:text-xs text-slate-600 pt-1.5 sm:pt-2 border-t border-stone-100">
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                            {card.capacityLabel}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Maximize2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-teal-700 shrink-0" />
                            {card.areaLabel}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => goToBookingWithCategory(card)}
                          className="w-full inline-flex items-center justify-center gap-1 sm:gap-2 px-1.5 sm:px-4 py-1.5 sm:py-2.5 bg-teal-800 text-white text-[10px] sm:text-xs lg:text-sm font-semibold rounded-lg sm:rounded-xl hover:bg-teal-900 cursor-pointer whitespace-nowrap"
                        >
                          <CalendarCheck2 className="w-3 h-3 sm:w-4 sm:h-4 shrink-0" />
                          <span>ຈອງຫ້ອງນີ້</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Real Floor-by-Floor Room Availability */}
            <div className="space-y-4 pt-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">ລາຍການຫ້ອງພັກແຕ່ລະຊັ້ນ &amp; ອາຄານ (Real-Time)</h2>
                  <p className="text-[11px] text-slate-500">
                    ຮູບແບບ: ຊັ້ນ · ອາຄານ (ຈຳນວນຫ້ອງທັງໝົດ / ເຕັມແລ້ວ)
                  </p>
                </div>
                {floorGroups.length > 0 && (
                  <DragScrollContainer className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedFloorKey('all')}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                        selectedFloorKey === 'all'
                          ? 'bg-teal-800 text-white border-teal-800'
                          : 'bg-white border-stone-200 text-slate-700'
                      }`}
                    >
                      ທັງໝົດ ({publicRooms.length})
                    </button>
                    {floorGroups.map((group) => {
                      const filled = group.rooms.filter((r) => r.status !== 'available').length;
                      return (
                        <button
                          key={group.key}
                          type="button"
                          onClick={() => setSelectedFloorKey(group.key)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer whitespace-nowrap font-mono tabular-nums ${
                            selectedFloorKey === group.key
                              ? 'bg-teal-800 text-white border-teal-800'
                              : 'bg-white border-stone-200 text-slate-700'
                          }`}
                        >
                          ຊັ້ນ {group.floorNumber} · {group.buildingName} ({group.rooms.length}/{filled})
                        </button>
                      );
                    })}
                  </DragScrollContainer>
                )}
              </div>

              {roomsLoading ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-xs text-slate-500">
                  ກຳລັງໂຫຼດລາຍການຫ້ອງພັກ...
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-2">
                  <p className="text-sm font-medium text-slate-800">
                    ຍັງບໍ່ມີຫ້ອງພັກຈາກຖານຂໍ້ມູນ (ກຳລັງໃຊ້ຂໍ້ມູນປະເພດຫ້ອງຕົວຢ່າງຂ້າງເທິງ)
                  </p>
                  <p className="text-xs text-slate-500">
                    ຜູ້ດູແລລະບົບສາມາດເຂົ້າໜ້າຈັດການເພື່ອຕັ້ງຄ່າຊັ້ນ ແລະ ຫ້ອງພັກຕົວຈິງໄດ້ທັນທີ.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleFloorGroups.map((group) => {
                    const availableFloorRooms = group.rooms.filter((r) => r.status === 'available');
                    const avail = availableFloorRooms.length;
                    const filled = group.rooms.length - avail;
                    return (
                      <div
                        key={group.key}
                        className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5 space-y-3"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 pb-3">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-bold shrink-0">
                              <Building2 className="w-3.5 h-3.5 text-teal-700" />
                              <span>{group.buildingName}</span>
                            </span>
                            <h3 className="text-sm font-bold text-slate-900">
                              {group.floorName}
                            </h3>
                          </div>
                          <span className="text-xs font-mono text-teal-800 tabular-nums">
                            ທັງໝົດ {group.rooms.length} ຫ້ອງ · ເຕັມ {filled} · ວ່າງ {avail}
                          </span>
                        </div>
                        {availableFloorRooms.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 py-6 text-center text-xs text-slate-500">
                            ຊັ້ນນີ້ເຕັມແລ້ວ (ບໍ່ມີຫ້ອງວ່າງໃນຂະນະນີ້)
                          </div>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2 sm:gap-2.5">
                            {availableFloorRooms.map((room) => {
                              const isPending = pendingRoomIds.has(room.roomId);
                              const style = getPublicRoomStyle(room.status, isPending, false);
                              return (
                                <div
                                  key={room.id}
                                  className={`border-2 rounded-xl px-2.5 py-2 flex flex-col justify-between gap-1.5 ${style.card}`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-sm sm:text-base font-bold font-mono text-slate-950 leading-none">
                                      {room.roomNumber}
                                    </span>
                                    <span className={`text-[10px] font-bold leading-none shrink-0 ${style.badge}`}>
                                      {style.label}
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
                                  <div className={`flex items-center justify-between gap-1 text-[11px] pt-1 border-t ${style.divider}`}>
                                    <span className="text-slate-700 font-medium truncate">
                                      {getRoomTypeLabel(room.roomType, publicRoomTypes)}
                                    </span>
                                    <span className="text-[10px] text-slate-600 shrink-0">
                                      {room.capacity} ຄົນ
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => goToBookingWithRoom(room)}
                                    className="w-full py-1 text-[11px] font-semibold rounded-lg bg-teal-800 text-white hover:bg-teal-900 cursor-pointer"
                                  >
                                    ຈອງຫ້ອງນີ້
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}

        {/* SECTION: PUBLIC ONLINE BOOKING (NO LOGIN REQUIRED!) */}
        {section === 'booking' && (
          <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-6">
            <div className="rounded-2xl border border-teal-200 bg-gradient-to-r from-teal-50 via-emerald-50/70 to-sky-50 p-5 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-teal-800 mb-1">
                    <Sparkles className="w-4 h-4 text-fuchsia-600" />
                    <span>ຈອງຫ້ອງພັກ &amp; ຫ້ອງປະຊຸມອອນລາຍ · ບໍ່ຕ້ອງລັອກອິນກໍຈອງໄດ້</span>
                  </div>
                  <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                    ເລືອກຫ້ອງພັກ ຫຼື ຈອງຫ້ອງປະຊຸມອອນລາຍ
                  </h1>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    ຫ້ອງທີ່ທ່ານເລືອກຈະສະແດງເປັນສີຊົມພູ-ມ່ວງເດັ່ນຊັດ · ເມື່ອພະນັກງານກົດຢືນຢັນ ທ່ານຈະເຫັນຂໍ້ຄວາມຕອບກັບຢູ່ໜ້ານີ້ທັນທີ
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMtgError(null);
                      setShowMeetingModal(true);
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs sm:text-sm font-semibold rounded-xl hover:from-indigo-700 hover:to-purple-700 shadow-xs cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    <span>ຈອງຫ້ອງປະຊຸມອອນລາຍ</span>
                  </button>
                  <div className="text-right text-xs text-slate-600 bg-white/80 border border-teal-200 rounded-xl px-3.5 py-2">
                    <div>ຫ້ອງວ່າງພ້ອມຈອງ</div>
                    <div className="text-lg font-bold font-mono text-teal-800 tabular-nums">
                      {publicRooms.filter((r) => r.status === 'available').length} / {publicRooms.length} ຫ້ອງ
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {submitSuccessCode && (
              <div className="rounded-xl border border-fuchsia-300 bg-gradient-to-r from-fuchsia-50 via-pink-50 to-purple-50 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-fuchsia-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-slate-800 space-y-1">
                  <div className="font-bold text-fuchsia-950">
                    ສົ່ງຄຳຂໍຈອງອອນລາຍສຳເລັດແລ້ວ! ລະຫັດການຈອງ:{' '}
                    <span className="font-mono">{submitSuccessCode}</span>
                  </div>
                  <p className="text-xs">
                    ຄຳຂໍຂອງທ່ານຖືກສົ່ງເຂົ້າລະບົບພະນັກງານແລ້ວ. ເມື່ອພະນັກງານຢືນຢັນຫ້ອງພັກ ຂໍ້ຄວາມຕອບກັບຈະສະແດງຂຶ້ນດ້ານລຸ່ມແບບ Real-time.
                  </p>
                </div>
              </div>
            )}

            {mtgSuccessCode && (
              <div className="rounded-xl border border-indigo-300 bg-gradient-to-r from-indigo-50 via-purple-50 to-sky-50 p-4 flex items-start gap-3">
                <CheckCircle2 className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
                <div className="text-xs sm:text-sm text-slate-800 space-y-1">
                  <div className="font-bold text-indigo-950">
                    ສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມອອນລາຍສຳເລັດແລ້ວ! ລະຫັດ:{' '}
                    <span className="font-mono">{mtgSuccessCode}</span>
                  </div>
                  <p className="text-xs">
                    ທີມງານໂຮງແຮມກຳລັງກວດສອບຕາຕະລາງຫ້ອງປະຊຸມ ແລະ ຈະຕອບກັບໃຫ້ທ່ານເຫັນໃນໜ້ານີ້ທັນທີ.
                  </p>
                </div>
              </div>
            )}

            {/* Tracked Online Meeting Room Replies */}
            {meetingRepliesList.length > 0 && (
              <div className="bg-white border border-indigo-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Building2 className="w-4 h-4 text-indigo-700" />
                    <h2 className="text-sm font-bold text-slate-900">
                      ສະຖານະການຈອງຫ້ອງປະຊຸມອອນລາຍຂອງທ່ານ ({meetingRepliesList.length})
                    </h2>
                  </div>
                  <span className="text-[11px] text-indigo-700 font-medium">
                    ຕິດຕາມຄຳຕອບຈາກພະນັກງານໂຮງແຮມແບບ Real-Time ໃນໜ້ານີ້
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {meetingRepliesList.map((rep) => {
                    const hasCancelAccess =
                      rep.status === 'pending' &&
                      (isAuthorized ||
                        (user && rep.requesterUid === user.uid) ||
                        (!user &&
                          rep.requesterUid === 'guest_public' &&
                          Boolean(meetingCancelTokenMap.get(rep.id))));
                    return (
                      <div
                        key={rep.id}
                        className={`rounded-xl border p-4 space-y-2 ${
                          rep.status === 'confirmed'
                            ? 'bg-gradient-to-br from-emerald-50 via-white to-teal-50/70 border-emerald-400'
                            : rep.status === 'rejected'
                            ? 'bg-gradient-to-br from-rose-50 via-white to-red-50/60 border-rose-300'
                            : rep.status === 'cancelled'
                            ? 'bg-slate-100 border-slate-300'
                            : 'bg-gradient-to-br from-indigo-50 via-purple-50/60 to-sky-50 border-indigo-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-bold text-sm text-slate-900 truncate block">
                              {rep.title}
                            </span>
                            <span className="text-[11px] font-mono text-slate-500">
                              [{rep.requestCode}] · {rep.locationOrRoom}
                            </span>
                          </div>
                          <span
                            className={`text-xs font-semibold shrink-0 ${
                              rep.status === 'confirmed'
                                ? 'text-emerald-800'
                                : rep.status === 'rejected'
                                ? 'text-rose-700'
                                : rep.status === 'cancelled'
                                ? 'text-slate-600'
                                : 'text-indigo-800'
                            }`}
                          >
                            {rep.status === 'confirmed'
                              ? 'ຢືນຢັນແລ້ວ'
                              : rep.status === 'rejected'
                              ? 'ບໍ່ວ່າງ / ປະຕິເສດ'
                              : rep.status === 'cancelled'
                              ? 'ຍົກເລີກແລ້ວ'
                              : 'ລໍຖ້າຢືນຢັນ'}
                          </span>
                        </div>
                        <div className="text-xs text-slate-700 flex items-center justify-between gap-2 font-mono tabular-nums">
                          <span>
                            {rep.date} · {rep.days} ມື້ · {rep.guestsCount} ທ່ານ
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatMoney(rep.estimatedTotal, currency)}
                          </span>
                        </div>
                        {rep.replyMessage ? (
                          <div className="bg-white/95 border border-slate-200 rounded-lg p-2.5 text-xs text-slate-800">
                            <div className="font-semibold text-indigo-900 mb-0.5">
                              ຂໍ້ຄວາມຕອບກັບຈາກໂຮງແຮມ:
                            </div>
                            <div>{rep.replyMessage}</div>
                          </div>
                        ) : (
                          <div className="bg-white/80 border border-indigo-200 rounded-lg px-3 py-2 text-[11px] text-indigo-900">
                            ກຳລັງລໍຖ້າພະນັກງານຕອບກັບ... ເມື່ອພະນັກງານຢືນຢັນຫຼືສົ່ງຂໍ້ຄວາມ ຈະສະແດງຂຶ້ນທີ່ນີ້ທັນທີ.
                          </div>
                        )}
                        {(hasCancelAccess || rep.status === 'rejected') && (
                          <div className="flex justify-end gap-2 pt-1">
                            {rep.status === 'rejected' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDismissedReplyIds((prev) =>
                                    prev.includes(rep.id) ? prev : [...prev, rep.id]
                                  )
                                }
                                className="px-3 py-1 text-xs font-semibold border border-stone-300 bg-white text-slate-700 rounded-lg hover:bg-stone-50 cursor-pointer"
                              >
                                ຮັບຊາບ &amp; ປິດອອກ
                              </button>
                            )}
                            {hasCancelAccess &&
                              (confirmCancelMtgId === rep.id ? (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelMtgId(null)}
                                    className="px-2.5 py-1 text-xs border border-stone-300 bg-white text-slate-700 rounded-lg cursor-pointer"
                                  >
                                    ບໍ່ຍົກເລີກ
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cancellingMtgId === rep.id}
                                    onClick={() => void handleCancelPublicMeeting(rep)}
                                    className="px-3 py-1 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 cursor-pointer"
                                  >
                                    {cancellingMtgId === rep.id ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelMtgId(rep.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold border border-rose-300 bg-white text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>ຍົກເລີກ</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Tracked Online Booking Confirmation Replies */}
            {repliesList.length > 0 && (
              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <MessageSquareText className="w-4 h-4 text-fuchsia-700" />
                    <h2 className="text-sm font-bold text-slate-900">
                      ສະຖານະການຈອງອອນລາຍຂອງທ່ານ &amp; ຂໍ້ຄວາມຢືນຢັນຈາກພະນັກງານ ({repliesList.length})
                    </h2>
                  </div>
                  <span className="text-[11px] text-fuchsia-700 font-medium">
                    ຕິດຕາມຄຳຕອບຈາກພະນັກງານໂຮງແຮມແບບ Real-Time ໃນໜ້ານີ້
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {repliesList.map((rep) => {
                    const hasCancelAccess =
                      rep.status === 'pending' &&
                      (isAuthorized ||
                        (user && rep.requesterUid === user.uid) ||
                        (!user && rep.requesterUid === 'guest_public' && Boolean(cancelTokenMap.get(rep.id))));
                    return (
                      <div
                        key={rep.id}
                        className={`rounded-xl border p-4 space-y-2.5 ${
                          rep.status === 'confirmed'
                            ? 'bg-gradient-to-br from-emerald-50/80 via-white to-teal-50/60 border-emerald-400'
                            : rep.status === 'rejected'
                            ? 'bg-rose-50/60 border-rose-300'
                            : rep.status === 'cancelled'
                            ? 'bg-slate-100 border-slate-300'
                            : 'bg-gradient-to-br from-fuchsia-50 via-pink-50/70 to-purple-50 border-fuchsia-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-sm text-slate-900">
                              ຫ້ອງ {rep.roomNumber}
                            </span>
                            <span className="text-xs text-slate-500">· ຊັ້ນ {rep.floorNumber}</span>
                            <span className="text-[11px] font-mono text-slate-500">
                              [{rep.requestCode}]
                            </span>
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-xs font-semibold ${
                              rep.status === 'confirmed'
                                ? 'text-emerald-800'
                                : rep.status === 'rejected'
                                ? 'text-rose-700'
                                : rep.status === 'cancelled'
                                ? 'text-slate-600'
                                : 'text-fuchsia-800'
                            }`}
                          >
                            {rep.status === 'confirmed' ? (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>ຢືນຢັນຈອງແລ້ວ</span>
                              </>
                            ) : rep.status === 'rejected' ? (
                              <>
                                <XCircle className="w-3.5 h-3.5" />
                                <span>ບໍ່ສາມາດຢືນຢັນ</span>
                              </>
                            ) : rep.status === 'cancelled' ? (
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

                        <div className="text-xs text-slate-700 flex items-center justify-between gap-2 font-mono tabular-nums">
                          <span>
                            {rep.checkInDate} → {rep.checkOutDate} ({rep.nights} ຄືນ)
                          </span>
                          <span className="font-semibold text-slate-900">
                            {formatMoney(rep.totalAmount, currency)}
                          </span>
                        </div>

                        {rep.replyMessage ? (
                          <div
                            className={`rounded-lg p-3 text-xs leading-relaxed border ${
                              rep.status === 'confirmed'
                                ? 'bg-white border-emerald-300 text-emerald-950'
                                : rep.status === 'cancelled'
                                ? 'bg-white border-slate-200 text-slate-700'
                                : 'bg-white border-rose-200 text-rose-900'
                            }`}
                          >
                            <div className="font-semibold mb-0.5">
                              ຂໍ້ຄວາມຕອບກັບ / ສະຖານະ:
                            </div>
                            <div>{rep.replyMessage}</div>
                          </div>
                        ) : (
                          <div className="text-[11px] text-fuchsia-900 bg-white/80 border border-fuchsia-200 rounded-lg px-3 py-2">
                            ກຳລັງລໍຖ້າພະນັກງານກວດສອບ ແລະ ຢືນຢັນຫ້ອງພັກໃຫ້ທ່ານ...
                          </div>
                        )}

                        {(hasCancelAccess || rep.status === 'rejected') && (
                          <div className="flex justify-end gap-2 pt-1">
                            {rep.status === 'rejected' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDismissedReplyIds((prev) =>
                                    prev.includes(rep.id) ? prev : [...prev, rep.id]
                                  )
                                }
                                className="px-3 py-1.5 text-xs font-semibold border border-stone-300 bg-white text-slate-700 rounded-lg hover:bg-stone-50 cursor-pointer"
                              >
                                ຮັບຊາບ &amp; ປິດອອກ
                              </button>
                            )}
                            {hasCancelAccess &&
                              (confirmCancelReqId === rep.id ? (
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setConfirmCancelReqId(null)}
                                    className="px-2.5 py-1 text-xs font-medium border border-stone-300 bg-white text-slate-700 rounded-lg cursor-pointer"
                                  >
                                    ບໍ່ຍົກເລີກ
                                  </button>
                                  <button
                                    type="button"
                                    disabled={cancellingId === rep.id}
                                    onClick={() => void handleCancelPublicRequest(rep)}
                                    className="px-3 py-1 text-xs font-semibold bg-rose-600 text-white rounded-lg hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
                                  >
                                    {cancellingId === rep.id ? 'ກຳລັງຍົກເລີກ...' : 'ຢືນຢັນຍົກເລີກ'}
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmCancelReqId(rep.id)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-rose-300 bg-white text-rose-700 rounded-lg hover:bg-rose-50 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>ຍົກເລີກການຈອງ</span>
                                </button>
                              ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Meeting & Banquet Halls Real-Time Availability Showcase */}
            <div className="bg-white border border-indigo-200 rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-end justify-between gap-3 border-b border-indigo-100 pb-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-800">
                    <Building2 className="w-4 h-4" />
                    <span>ຫ້ອງປະຊຸມ &amp; ຫ້ອງຈັດງານລ້ຽງ ({resolvedMeetingHalls.length} ຫ້ອງ)</span>
                  </div>
                  <h2 className="text-base font-bold text-slate-900 mt-0.5">
                    ກວດສອບຫ້ອງປະຊຸມວ່າງຕາມວັນທີ (Real-Time)
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    ເລືອກວັນທີ ແລະ ຈຳນວນມື້ ເພື່ອເບິ່ງຫ້ອງທີ່ວ່າງ ຫຼື ຖືກຈອງແລ້ວ (ກົດໃສ່ຫ້ອງທີ່ບໍ່ວ່າງຈະແຈ້ງເຕືອນໃຫ້ເລືອກຫ້ອງອື່ນ)
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ວັນທີຕ້ອງການໃຊ້</label>
                    <input
                      type="date"
                      value={mtgDate}
                      onChange={(e) => {
                        setMtgDate(e.target.value);
                        setHallSelectWarning(null);
                      }}
                      className="px-2.5 py-1.5 border border-indigo-200 rounded-lg font-mono text-xs bg-indigo-50/40"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] text-slate-500 mb-0.5">ຈຳນວນມື້</label>
                    <input
                      type="number"
                      min={1}
                      max={365}
                      value={mtgDays}
                      onChange={(e) => {
                        setMtgDays(Math.max(1, Number(e.target.value) || 1));
                        setHallSelectWarning(null);
                      }}
                      className="w-20 px-2.5 py-1.5 border border-indigo-200 rounded-lg font-mono text-xs bg-indigo-50/40"
                    />
                  </div>
                </div>
              </div>

              {hallSelectWarning && (
                <div className="rounded-xl border-2 border-rose-400 bg-rose-50 px-4 py-3 flex items-center justify-between gap-3 text-xs text-rose-900 font-semibold">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{hallSelectWarning}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHallSelectWarning(null)}
                    className="p-1 text-rose-600 hover:text-rose-900 cursor-pointer shrink-0"
                    aria-label="ປິດການແຈ້ງເຕືອນ"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3">
                {meetingHallAvailability.map(({ hall, conflicts, isAvailable }) => (
                  <div
                    key={hall.code}
                    className={`rounded-xl border-2 p-4 flex flex-col justify-between gap-3 transition-all ${
                      isAvailable
                        ? 'bg-gradient-to-br from-emerald-50/70 via-white to-teal-50/60 border-emerald-300'
                        : 'bg-gradient-to-br from-rose-50/90 via-white to-amber-50/70 border-rose-300 opacity-95'
                    }`}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-bold text-sm text-slate-900">{hall.name}</span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                            isAvailable
                              ? 'bg-emerald-100 text-emerald-900'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {isAvailable ? 'ວ່າງ · ຈອງໄດ້' : 'ບໍ່ວ່າງ'}
                        </span>
                      </div>
                      <div className="text-[11px] font-medium text-indigo-800">{hall.typeLabel}</div>
                      <p className="text-[11px] text-slate-600 leading-relaxed">{hall.description}</p>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-700 pt-1">
                        <span>ຮອງຮັບ {hall.capacity} ທ່ານ</span>
                        <span className="font-bold text-slate-900">
                          {formatMoney(hall.baseRatePerDay, currency)} / ມື້
                        </span>
                      </div>
                      {!isAvailable && conflicts[0] && (
                        <div className="text-[10px] text-rose-800 bg-rose-100/70 rounded px-2 py-1 font-mono">
                          ຕິດຈອງ: {conflicts[0].date} ({conflicts[0].days} ມື້)
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (!isAvailable) {
                          setHallSelectWarning(
                            `ກະລຸນາເລືອກຫ້ອງປະຊຸມຫ້ອງອື່ນ — ຫ້ອງ "${hall.name}" ບໍ່ວ່າງໃນຊ່ວງວັນທີ ${mtgDate} (${mtgDays} ມື້)`
                          );
                          return;
                        }
                        setHallSelectWarning(null);
                        setMtgError(null);
                        setMtgRoom(hall.name);
                        setMtgRoomRatePerDay(hall.baseRatePerDay);
                        setShowMeetingModal(true);
                      }}
                      className={`w-full py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                        isAvailable
                          ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white hover:from-indigo-700 hover:to-purple-700'
                          : 'bg-rose-100 border border-rose-300 text-rose-800 hover:bg-rose-200/80'
                      }`}
                    >
                      {isAvailable ? 'ຈອງຫ້ອງນີ້' : 'ບໍ່ວ່າງ — ກົດເບິ່ງແຈ້ງເຕືອນ'}
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Status Color Legend Bar & Multi-Room Toggle */}
            <div className="bg-white border border-stone-200 rounded-2xl px-4 py-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-semibold text-slate-700">
                  ຄຳອະທິບາຍສີຫ້ອງພັກ ({gridMultiSelectMode ? 'ກົດເລືອກໄດ້ຫຼາຍຫ້ອງພ້ອມກັນແລ້ວກົດຢືນຢັນ' : 'ສະແດງສະເພາະຫ້ອງວ່າງທີ່ສາມາດກົດຈອງໄດ້'}):
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span className="inline-flex items-center gap-1.5 text-emerald-900">
                    <span className="w-3.5 h-3.5 rounded bg-white border-2 border-emerald-500 inline-block" />
                    ວ່າງ (ກົດຈອງໄດ້)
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
                      onClick={openGridSelectedRoomsModal}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white font-semibold hover:from-fuchsia-800 hover:to-purple-800 disabled:opacity-50 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>ສືບຕໍ່ຈອງ ({gridSelectedRooms.length} ຫ້ອງ)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Full-Width Room Selection Grid (Click room -> opens Popup Form Modal) */}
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
                        ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-500 text-teal-950'
                        : 'bg-white border-stone-200 text-slate-600 hover:bg-stone-50'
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
                            ? 'bg-gradient-to-r from-teal-100 via-emerald-50 to-sky-100 border-teal-500 text-teal-950'
                            : isFull
                            ? 'bg-amber-50/70 border-amber-300 text-amber-950 hover:bg-amber-100/70'
                            : 'bg-white border-stone-200 text-slate-600 hover:bg-stone-50'
                        }`}
                      >
                        ຊັ້ນ {group.floorNumber} · {group.buildingName} ({group.rooms.length}/{filled})
                      </button>
                    );
                  })}
                </DragScrollContainer>
              </div>

              {roomsLoading ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-xs text-slate-500">
                  ກຳລັງໂຫຼດລາຍການຫ້ອງພັກ...
                </div>
              ) : publicRooms.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center space-y-3">
                  <BedDouble className="w-8 h-8 text-teal-700 mx-auto" />
                  <p className="text-sm font-semibold text-slate-900">
                    ຍັງບໍ່ມີຫ້ອງພັກເປີດໃຫ້ຈອງອອນລາຍໃນລະບົບ
                  </p>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    ກະລຸນາຕິດຕໍ່ໂດຍກົງຜ່ານເບີໂທ {publicInfo.phone} ຫຼື ໃຫ້ຜູ້ດູແລເຂົ້າໜ້າຈັດການເພື່ອເປີດຂໍ້ມູນຫ້ອງພັກ.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {visibleFloorGroups.map((group) => {
                    const availableFloorRooms = group.rooms.filter((r) => r.status === 'available');
                    const avail = availableFloorRooms.length;
                    const filled = group.rooms.length - avail;
                    return (
                      <div
                        key={group.key}
                        className="bg-white border border-stone-200 rounded-2xl p-4 sm:p-5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-stone-100">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-teal-50 border border-teal-200 text-teal-900 text-xs font-bold shrink-0">
                              <Building2 className="w-3.5 h-3.5 text-teal-700" />
                              <span>{group.buildingName}</span>
                            </span>
                            <h3 className="text-sm font-bold text-slate-900">
                              {group.floorName}
                            </h3>
                          </div>
                          <span className="text-xs text-slate-600 font-mono tabular-nums">
                            ທັງໝົດ {group.rooms.length} ຫ້ອງ · ເຕັມ {filled} · ວ່າງ {avail}
                          </span>
                        </div>

                        {availableFloorRooms.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-stone-200 bg-stone-50/70 py-6 text-center text-xs text-slate-500">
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
                              const isPending = pendingRoomIds.has(room.roomId);
                              const style = getPublicRoomStyle(room.status, isPending, isSelected);
                              const badgeText = isGridChecked
                                ? 'ເລືອກ ✓'
                                : gridMultiSelectMode && room.status === 'available' && !isPending
                                  ? 'ເລືອກ'
                                  : style.label;

                              return (
                                <button
                                  key={room.id}
                                  type="button"
                                  onClick={() => {
                                    setSubmitSuccessCode(null);
                                    if (gridMultiSelectMode) {
                                      toggleGridRoomSelection(room);
                                    } else {
                                      openRoomModal(room);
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
                                      {getRoomTypeLabel(room.roomType, publicRoomTypes)}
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
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      {/* Public Footer */}
      <footer className="bg-slate-950 text-slate-300 border-t border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 md:grid-cols-12 gap-8">
          <div className="md:col-span-5 space-y-3">
            <div className="flex items-center gap-2.5 text-white">
              <img
                src="/pwa-192x192.png?v=2"
                alt={hotelName}
                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-teal-500/40"
              />
              <div>
                <div className="text-base font-bold">{hotelName}</div>
                <div className="text-[11px] text-teal-300">ເຮືອນພັກ &amp; ໂຮງແຮມ</div>
              </div>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed max-w-md">
              ຫ້ອງພັກສະອາດ ສະຫງົບ ແລະ ເປັນກັນເອງ ໃນໃຈກາງເມືອງ. ເໝາະສຳລັບທັງຄົນທີ່ມາທ່ອງທ່ຽວ ແລະ ມາທຳທຸລະກິດ.
            </p>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">ເມນູ</h3>
            <ul className="space-y-2 text-xs sm:text-sm">
              <li>
                <button
                  type="button"
                  onClick={() => navigateSection('home')}
                  className="hover:text-white cursor-pointer"
                >
                  ໜ້າຫຼັກ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateSection('rooms')}
                  className="hover:text-white cursor-pointer"
                >
                  ຫ້ອງພັກ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigateSection('booking')}
                  className="hover:text-white cursor-pointer"
                >
                  ຈອງຫ້ອງ
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => (isAuthorized ? onEnterManagement() : setShowAuthModal(true))}
                  className="text-amber-300 hover:text-amber-200 font-medium cursor-pointer"
                >
                  {isAuthorized ? 'ເຂົ້າໜ້າຈັດການ (ສຳລັບພະນັກງານ)' : 'ສຳລັບພະນັກງານ'}
                </button>
              </li>
            </ul>
          </div>

          <div className="md:col-span-4 space-y-3">
            <h3 className="text-xs font-bold text-white uppercase tracking-wider">ຂໍ້ມູນຕິດຕໍ່</h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-slate-300">
              <li className="flex items-start gap-2.5">
                <MapPin className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
                <span>{publicInfo.address}</span>
              </li>
              <li className="flex items-center gap-2.5 font-mono">
                <Phone className="w-4 h-4 text-teal-400 shrink-0" />
                <span>{publicInfo.phone}</span>
              </li>
              <li className="flex items-center gap-2.5 font-mono">
                <Mail className="w-4 h-4 text-teal-400 shrink-0" />
                <span>{publicInfo.email}</span>
              </li>
              <li className="flex items-center gap-2.5 font-mono text-xs text-slate-400">
                <Clock className="w-4 h-4 text-teal-400 shrink-0" />
                <span>
                  ເຂົ້າ {publicInfo.checkInTime} AM · ອອກ {publicInfo.checkOutTime}
                </span>
              </li>
            </ul>
          </div>
        </div>
        {/* Clickable Hotel QR Code & Shareable Online Link Bar at Bottom of Public Page */}
        <div className="border-t border-slate-800/90 bg-slate-900/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-teal-600/20 border border-teal-500/40 flex items-center justify-center shrink-0">
                <QrCode className="w-5 h-5 text-teal-300" />
              </div>
              <div className="min-w-0">
                <div className="text-xs sm:text-sm font-semibold text-white">
                  QR Code &amp; ລິ້ງຈອງອອນລາຍ — {hotelName}
                </div>
                <div className="text-[11px] text-slate-400">
                  ກົດເພື່ອເບິ່ງ QR Code ສຳລັບສະແກນຈອງ ແລະ ຄັດລອກລິ້ງໄປເປີດຢູ່ໃສກໍໄດ້
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowQrModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 text-white text-xs font-semibold hover:from-teal-500 hover:to-emerald-500 shadow-xs cursor-pointer shrink-0"
            >
              <QrCode className="w-4 h-4" />
              <span>ເປີດ QR Code &amp; ລິ້ງເວັບອອນລາຍ</span>
            </button>
          </div>
        </div>

        <div className="border-t border-slate-900 py-4 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>© {new Date().getFullYear()} {hotelName}. All rights reserved.</span>
          <span>ເປີດບໍລິການ 24 ຊົ່ວໂມງ</span>
        </div>
      </footer>

      {/* Draggable Popup Modal: Online Room Booking Form */}
      <DraggableModal
        open={Boolean(showBookingModal && selectedRoom)}
        onClose={() => setShowBookingModal(false)}
        title="ແບບຟອມຈອງຫ້ອງອອນລາຍ"
        subtitle={
          selectedRoom
            ? `ຫ້ອງ ${selectedRoom.roomNumber} · ຊັ້ນ ${selectedRoom.floorNumber} · ${getBuildingLabel(selectedRoom.buildingId)} (${getRoomTypeLabel(
                selectedRoom.roomType,
                publicRoomTypes
              )})`
            : undefined
        }
        icon={<CalendarCheck2 className="w-5 h-5 text-fuchsia-700" />}
        maxWidthClass="max-w-lg"
        headerClassName="bg-gradient-to-r from-fuchsia-50 via-pink-50 to-purple-50"
      >
        {selectedRoom && (
          <form onSubmit={(e) => void handleSubmitBooking(e)} className="p-6 space-y-3.5">
            <div className="rounded-xl border-2 border-fuchsia-500 bg-gradient-to-br from-fuchsia-50 via-pink-50 to-purple-50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-fuchsia-800">
                    ຫ້ອງທີ່ທ່ານເລືອກ ({selectedBookingRooms.length} ຫ້ອງ)
                  </div>
                  <div className="text-lg font-bold font-mono text-slate-950">
                    ຫ້ອງ {selectedBookingRooms.map((r) => r.roomNumber).join(', ')}
                  </div>
                  <div className="text-xs text-slate-600">
                    {getRoomTypeLabel(selectedRoom.roomType, publicRoomTypes)}
                  </div>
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
              <div className="border border-stone-200 rounded-xl p-3 bg-[#FAF9F7] space-y-2">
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
                                : 'bg-white border-stone-200 text-slate-700'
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
                              ({getRoomTypeLabel(rm.roomType, publicRoomTypes).split(' ')[0]})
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ຜູ້ຈອງ / ຫົວໜ້າທົວ *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="ຊື່ ແລະ ນາມສະກຸນ"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ເບີໂທ / WhatsApp *
                </label>
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={guestPhone}
                  onChange={(e) => setGuestPhone(e.target.value)}
                  placeholder="020 xxxx xxxx"
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ຈຳນວນຜູ້ພັກ (ຕໍ່ຫ້ອງ)
                </label>
                <input
                  type="number"
                  min={1}
                  max={selectedRoom.capacity}
                  value={guestsCount}
                  onChange={(e) => setGuestsCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ວັນທີເຂົ້າພັກ
                </label>
                <input
                  type="date"
                  required
                  value={checkInDate}
                  onChange={(e) => setCheckInDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ວັນທີອອກ
                </label>
                <input
                  type="date"
                  required
                  value={checkOutDate}
                  onChange={(e) => setCheckOutDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
                />
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-teal-50/40 p-3 space-y-2">
              <div className="space-y-0.5">
                <span className="block text-xs font-semibold text-amber-950">
                  ບໍລິການອາຫານໃນໂຮງແຮມ (ທາງເລືອກ):
                </span>
                <p className="text-[11px] text-amber-800">
                  ສວຍ/ແລງ ເສີບໄດ້ຕັ້ງແຕ່ມື້ເຂົ້າ · ເຊົ້າເສີບມື້ຖັດໄປຈົນຮອດມື້ອອກ
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeBreakfast}
                    onChange={(e) => setIncludeBreakfast(e.target.checked)}
                  />
                  <Coffee className="w-3.5 h-3.5 text-amber-700" />
                  <span>ອາຫານເຊົ້າ</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeLunch}
                    onChange={(e) => setIncludeLunch(e.target.checked)}
                  />
                  <UtensilsCrossed className="w-3.5 h-3.5 text-teal-700" />
                  <span>ອາຫານທ່ຽງ (ສວາຍ)</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-800 cursor-pointer">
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
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຄວາມຕ້ອງການເພີ່ມເຕີມ / ໝາຍເຫດ
              </label>
              <input
                type="text"
                maxLength={500}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="ເຊັ່ນ: ຂໍຫ້ອງງຽບ, ທົວ, ຮັບສະໜາມບິນ..."
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>

            <div className="bg-[#FAF9F7] border border-stone-200 rounded-lg p-3 text-xs flex items-center justify-between font-mono tabular-nums">
              <span className="text-slate-600">
                ລວມ {selectedBookingRooms.length} ຫ້ອງ × {nights} ຄືນ:
              </span>
              <span className="text-base font-bold text-slate-950">
                {formatMoney(totalEstimated, currency)}
              </span>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowBookingModal(false)}
                className="px-4 py-2.5 text-xs font-semibold border border-stone-300 bg-white text-slate-700 rounded-xl hover:bg-stone-50 cursor-pointer"
              >
                ປິດໜ້າຕ່າງ
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-fuchsia-700 to-purple-700 text-white text-xs sm:text-sm font-semibold rounded-xl hover:from-fuchsia-800 hover:to-purple-800 disabled:opacity-60 transition-all cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'ກຳລັງສົ່ງຄຳຂໍ...' : 'ຢືນຢັນສົ່ງຄຳຂໍຈອງຫ້ອງ'}</span>
              </button>
            </div>
          </form>
        )}
      </DraggableModal>

      {/* Draggable Modal: Public Online Meeting Room Booking */}
      <DraggableModal
        open={showMeetingModal}
        onClose={() => setShowMeetingModal(false)}
        title="ຈອງຫ້ອງປະຊຸມອອນລາຍ"
        subtitle="ລະບຸຈຳນວນມື້, ແບບເພັກເກັດຕໍ່ຫົວຄົນ (ລວມອາຫານຫວ່າງ) ແລະ ການແປ"
        icon={<Building2 className="w-5 h-5 text-indigo-700" />}
        maxWidthClass="max-w-xl"
        headerClassName="bg-gradient-to-r from-indigo-50 via-purple-50 to-sky-50"
      >
        <form onSubmit={(e) => void handleSubmitMeeting(e)} className="p-6 space-y-3.5">
          {mtgError && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {mtgError}
            </div>
          )}

          {selectedHallConflicts.length > 0 && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-300 text-xs text-rose-900 font-medium">
              ແຈ້ງເຕືອນ: ຫ້ອງ <strong>{mtgRoom}</strong> ຖືກຈອງແລ້ວໃນຊ່ວງວັນທີ{' '}
              <span className="font-mono">{selectedHallConflicts[0].date}</span> (
              {selectedHallConflicts[0].days} ມື້). ກະລຸນາເລືອກຫ້ອງອື່ນທີ່ວ່າງ ຫຼື ປ່ຽນວັນທີ.
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/50 px-3 py-2">
            <span className="text-xs font-semibold text-indigo-950">ປະເພດງານ:</span>
            <div className="inline-flex rounded-lg border border-stone-300 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setMtgEventType('meeting')}
                className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  mtgEventType === 'meeting'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-stone-50'
                }`}
              >
                ກອງປະຊຸມ / ສຳມະນາ
              </button>
              <button
                type="button"
                onClick={() => {
                  setMtgEventType('banquet');
                  setMtgServices((prev) => (prev.includes('ງານລ້ຽງ') ? prev : ['ງານລ້ຽງ', ...prev]));
                }}
                className={`inline-flex items-center gap-1 px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                  mtgEventType === 'banquet'
                    ? 'bg-rose-600 text-white'
                    : 'text-slate-600 hover:bg-stone-50'
                }`}
              >
                <PartyPopper className="w-3.5 h-3.5" />
                <span>ງານລ້ຽງ (Banquet)</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ຫົວຂໍ້ງານ / ກອງປະຊຸມ *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={mtgTitle}
                onChange={(e) => setMtgTitle(e.target.value)}
                placeholder={
                  mtgEventType === 'banquet'
                    ? 'ເຊັ່ນ: ງານລ້ຽງປີໃໝ່ບໍລິສັດ, ງານແຕ່ງດອງ...'
                    : 'ເຊັ່ນ: ກອງປະຊຸມສະຫຼຸບປະຈຳປີ'
                }
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ເລືອກຫ້ອງປະຊຸມ / ຈັດງານ
              </label>
              <select
                value={mtgRoom}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setMtgRoom(nextName);
                  const found = resolvedMeetingHalls.find((h) => h.name === nextName);
                  if (found) setMtgRoomRatePerDay(found.baseRatePerDay);
                }}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg bg-white"
              >
                {meetingHallAvailability.map(({ hall, isAvailable }) => (
                  <option key={hall.code} value={hall.name}>
                    {hall.name} ({hall.capacity} ຄົນ) — {isAvailable ? 'ວ່າງ' : 'ບໍ່ວ່າງໃນວັນທີນີ້'}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ຊື່ຜູ້ຈອງ / ອົງກອນ *
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={mtgOrganizer}
                onChange={(e) => setMtgOrganizer(e.target.value)}
                placeholder="ຊື່ຜູ້ປະສານງານ"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ເບີໂທ / WhatsApp *
              </label>
              <input
                type="text"
                required
                maxLength={40}
                value={mtgPhone}
                onChange={(e) => setMtgPhone(e.target.value)}
                placeholder="020 xxxx xxxx"
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ວັນທີເລີ່ມ</label>
              <input
                type="date"
                required
                value={mtgDate}
                onChange={(e) => setMtgDate(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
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
                onChange={(e) => setMtgDays(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຈຳນວນຜູ້ຮ່ວມ (ຄົນ)</label>
              <input
                type="number"
                min={1}
                max={5000}
                required
                value={mtgGuests}
                onChange={(e) => setMtgGuests(Math.max(1, Number(e.target.value) || 1))}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ຊ່ວງເວລາ</label>
              <input
                type="text"
                value={mtgTimeSlot}
                onChange={(e) => setMtgTimeSlot(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Pricing Mode */}
          <div className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-purple-50/50 p-3.5 space-y-3">
            <div className="text-xs font-semibold text-indigo-950">ຮູບແບບການຄິດໄລ່ຄ່າຫ້ອງປະຊຸມ:</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMtgPricingMode('room_only')}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                  mtgPricingMode === 'room_only'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-stone-300'
                }`}
              >
                ເຊົ່າສະເພາະຫ້ອງປະຊຸມ (ຕໍ່ມື້)
              </button>
              <button
                type="button"
                onClick={() => {
                  setMtgPricingMode('package_per_person');
                  setMtgIncludeSnacks(true);
                }}
                className={`px-3 py-2 rounded-lg border text-xs font-semibold text-left cursor-pointer ${
                  mtgPricingMode === 'package_per_person'
                    ? 'bg-indigo-600 text-white border-indigo-600'
                    : 'bg-white text-slate-700 border-stone-300'
                }`}
              >
                ແບບເພັກເກັດ (ຕໍ່ຫົວຄົນ/ມື້ + ອາຫານຫວ່າງ)
              </button>
            </div>

            {mtgPricingMode === 'room_only' ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    ອັດຕາຄ່າເຊົ່າຫ້ອງ / ມື້ (ໂດຍປະມານ)
                  </label>
                  <FormattedNumberInput
                    min={0}
                    allowDecimal={currency === 'USD'}
                    value={mtgRoomRatePerDay}
                    onChange={setMtgRoomRatePerDay}
                    className="w-full px-3 py-1.5 text-sm border border-stone-300 rounded-lg bg-white font-mono"
                  />
                </div>
                <label className="inline-flex items-center gap-2 text-xs text-slate-700 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={mtgIncludeSnacks}
                    onChange={(e) => setMtgIncludeSnacks(e.target.checked)}
                  />
                  <span>ຕ້ອງການອາຫານຫວ່າງ / ຊາ-ກາເຟ ເສີມ</span>
                </label>
              </div>
            ) : (
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  ລາຄາເພັກເກັດຕໍ່ຫົວຄົນ / ມື້ (ລວມອາຫານຫວ່າງ)
                </label>
                <FormattedNumberInput
                  min={0}
                  allowDecimal={currency === 'USD'}
                  value={mtgPackageRatePerPerson}
                  onChange={setMtgPackageRatePerPerson}
                  className="w-full px-3 py-1.5 text-sm border border-stone-300 rounded-lg bg-white font-mono"
                />
              </div>
            )}
          </div>

          {/* Translation Options */}
          <div className="rounded-xl border border-teal-200 bg-gradient-to-br from-teal-50/50 via-white to-sky-50/50 p-3.5 space-y-2.5">
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-teal-950 cursor-pointer">
              <input
                type="checkbox"
                checked={mtgIncludeTranslation}
                onChange={(e) => setMtgIncludeTranslation(e.target.checked)}
              />
              <Languages className="w-4 h-4 text-teal-700" />
              <span>ຕ້ອງການບໍລິການແປພາສາ</span>
            </label>

            {mtgIncludeTranslation && (
              <div className="space-y-2.5 pt-1">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs cursor-pointer">
                    <input
                      type="radio"
                      checked={mtgTranslationProvider === 'self'}
                      onChange={() => setMtgTranslationProvider('self')}
                    />
                    <span>ນຳຜູ້ແປມາເອງ</span>
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 rounded-lg border border-stone-200 bg-white text-xs cursor-pointer">
                    <input
                      type="radio"
                      checked={mtgTranslationProvider === 'hotel'}
                      onChange={() => setMtgTranslationProvider('hotel')}
                    />
                    <span>ໃຫ້ໂຮງແຮມຊອກໃຫ້</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-700 mb-1">
                      ຄູ່ພາສາທີ່ຕ້ອງການ
                    </label>
                    <input
                      type="text"
                      value={mtgTranslationLanguage}
                      onChange={(e) => setMtgTranslationLanguage(e.target.value)}
                      placeholder="ເຊັ່ນ: ລາວ - ອັງກິດ / ຈີນ"
                      className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg bg-white"
                    />
                  </div>
                  {mtgTranslationProvider === 'hotel' && (
                    <div>
                      <label className="block text-[11px] font-medium text-slate-700 mb-1">
                        ງົບປະມານ / ຄ່າແປຕໍ່ມື້
                      </label>
                      <FormattedNumberInput
                        min={0}
                        allowDecimal={currency === 'USD'}
                        value={mtgTranslationRatePerDay}
                        onChange={setMtgTranslationRatePerDay}
                        className="w-full px-3 py-1.5 text-xs border border-stone-300 rounded-lg bg-white font-mono"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Extra Services */}
          <div className="space-y-1.5">
            <div className="text-xs font-medium text-slate-700">ອຸປະກອນ &amp; ບໍລິການເພີ່ມເຕີມ:</div>
            <div className="flex flex-wrap gap-1.5">
              {MEETING_EXTRA_SERVICES.map((srv) => {
                const active = mtgServices.includes(srv);
                return (
                  <button
                    key={srv}
                    type="button"
                    onClick={() =>
                      setMtgServices((prev) =>
                        prev.includes(srv) ? prev.filter((x) => x !== srv) : [...prev, srv]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium cursor-pointer ${
                      active
                        ? 'bg-indigo-100 border-indigo-400 text-indigo-950'
                        : 'bg-white border-stone-200 text-slate-600'
                    }`}
                  >
                    {srv}
                  </button>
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
              placeholder="ຮູບແບບການຈັດໂຕະ, ຄວາມຕ້ອງການພິເສດ..."
              className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
            />
          </div>

          <div className="bg-gradient-to-r from-indigo-50 via-white to-purple-50 border border-indigo-200 rounded-xl p-3 text-xs flex items-center justify-between font-mono tabular-nums">
            <span className="text-slate-700">
              ປະມານການ ({mtgDays} ມື້ · {mtgGuests} ທ່ານ):
            </span>
            <span className="text-base font-bold text-indigo-950">
              {formatMoney(mtgEstimatedTotal, currency)}
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowMeetingModal(false)}
              className="px-4 py-2.5 text-xs font-semibold border border-stone-300 bg-white text-slate-700 rounded-xl hover:bg-stone-50 cursor-pointer"
            >
              ປິດໜ້າຕ່າງ
            </button>
            <button
              type="submit"
              disabled={mtgSubmitting || selectedHallConflicts.length > 0}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs sm:text-sm font-semibold rounded-xl hover:from-indigo-700 hover:to-purple-700 disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {selectedHallConflicts.length > 0
                  ? 'ຫ້ອງບໍ່ວ່າງໃນວັນທີເລືອກ'
                  : mtgSubmitting
                  ? 'ກຳລັງສົ່ງຄຳຂໍ...'
                  : 'ສົ່ງຄຳຂໍຈອງຫ້ອງປະຊຸມ'}
              </span>
            </button>
          </div>
        </form>
      </DraggableModal>

      {/* Draggable Modal: Staff / Admin Gmail Sign-In & Pending Role Status */}
      <DraggableModal
        open={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        title={hotelName}
        subtitle="ລະບົບເຂົ້າສູ່ລະບົບດ້ວຍ Gmail"
        icon={<Building2 className="w-4 h-4 text-teal-800" />}
        maxWidthClass="max-w-md"
        headerClassName="bg-gradient-to-r from-teal-50 via-white to-emerald-50"
      >
        <div className="p-6 space-y-4">
          {user ? (
            <div className="space-y-4">
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-3.5 text-xs space-y-2">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ອີເມວ:</span>
                  <span className="font-mono text-slate-900">{user.email}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">ສະຖານະ:</span>
                  <span className="font-semibold text-amber-700">
                    {userRole === 'admin'
                      ? 'ເຈົ້າຂອງໂຮງແຮມ (Admin)'
                      : userRole === 'staff'
                      ? 'ພະນັກງານ (Staff)'
                      : 'ລໍຖ້າອະນຸມັດສິດພະນັກງານ'}
                  </span>
                </div>
              </div>

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 leading-relaxed">
                  {authError}
                </div>
              )}

              {!isAuthorized && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5 leading-relaxed">
                  <div className="font-semibold">
                    ບັນຊີນີ້ຍັງບໍ່ໄດ້ຮັບການອະນຸມັດສິດເຂົ້າໜ້າຈັດການ (ຕ້ອງໃຫ້ Admin ກົດອະນຸມັດກ່ອນ):
                  </div>
                  <div>
                    1. ຖ້າທ່ານເປັນ <strong>ເຈົ້າຂອງໂຮງແຮມ (Admin)</strong>: ກະລຸນາກົດປຸ່ມ{' '}
                    <strong>&quot;ອອກຈາກລະບົບ / ປ່ຽນບັນຊີ Gmail ອື່ນ&quot;</strong> ດ້ານລຸມ ແລ້ວເຂົ້າໃໝ່ດ້ວຍບັນຊີ Gmail ຂອງເຈົ້າຂອງໂຮງແຮມທີ່ໄດ້ຮັບສິດ.
                  </div>
                  <div>
                    2. ຖ້າທ່ານເປັນ <strong>ພະນັກງານ</strong>: ໃຫ້ແຈ້ງ Admin ເປີດເມນູ{' '}
                    <strong>ຕັ້ງຄ່າ → ກຳນົດສິດ</strong> ແລ້ວກົດ <strong>ອະນຸມັດເປັນພະນັກງານ</strong> ໃຫ້ອີເມວ{' '}
                    <span className="font-mono font-semibold">{user.email}</span>.
                  </div>
                </div>
              )}

              {isAuthorized && (
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthModal(false);
                    onEnterManagement();
                  }}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-teal-800 text-white text-sm font-semibold rounded-xl hover:bg-teal-900 cursor-pointer"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>ເຂົ້າໜ້າຈັດການໂຮງແຮມ</span>
                </button>
              )}

              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  const ok = await onSignIn();
                  if (ok) {
                    setShowAuthModal(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-teal-300 bg-teal-50 text-teal-900 text-xs font-semibold rounded-xl hover:bg-teal-100 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>ອອກຈາກລະບົບ / ປ່ຽນບັນຊີ Gmail ອື່ນ</span>
              </button>

              <button
                type="button"
                onClick={async () => {
                  await onSignOut();
                  setShowAuthModal(false);
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 border border-stone-300 bg-white text-slate-700 text-xs font-medium rounded-xl hover:bg-stone-50 cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>ອອກຈາກລະບົບເທົ່ານັ້ນ</span>
              </button>

              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="w-full px-4 py-2 text-xs font-semibold border border-stone-200 bg-stone-50 text-slate-600 rounded-xl hover:bg-stone-100 cursor-pointer"
              >
                ປິດໜ້າຕ່າງ
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                ເຂົ້າສູ່ລະບົບດ້ວຍບັນຊີ Google (Gmail) ສຳລັບຜູ້ບໍລິຫານ ແລະ ພະນັກງານໂຮງແຮມ. ຫຼັງຈາກເຂົ້າສູ່ລະບົບແລ້ວ ປຸ່ມເທິງສຸດຈະປ່ຽນເປັນ <span className="font-semibold text-teal-800">ໜ້າຈັດການ</span>.
              </p>

              {authError && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 space-y-2 leading-relaxed">
                  <div>{authError}</div>
                  {typeof window !== 'undefined' && window.self !== window.top && (
                    <div className="text-[11px] text-rose-700">
                      ຄຳແນະນຳ: ຖ້າກຳລັງເປີດຢູ່ໃນໜ້າຕ່າງຕົວຢ່າງ ໃຫ້ອະນຸຍາດ Pop-up ໃນບຣາວເຊີ ຫຼື ກົດເປີດເວັບໃນແທັບໃໝ່ແລ້ວລອງເຂົ້າສູ່ລະບົບອີກຄັ້ງ.
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={async () => {
                  const ok = await onSignIn();
                  if (ok) {
                    setShowAuthModal(false);
                  }
                }}
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3 bg-teal-800 text-white text-sm font-semibold rounded-xl hover:bg-teal-900 disabled:opacity-60 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{signingIn ? 'ກຳລັງເຂົ້າສູ່ລະບົບ...' : 'ເຂົ້າສູ່ລະບົບດ້ວຍ Google (Gmail)'}</span>
              </button>

              {authError &&
                onSignInRedirect &&
                typeof window !== 'undefined' &&
                window.self === window.top && (
                  <button
                    type="button"
                    disabled={signingIn}
                    onClick={() => void onSignInRedirect()}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 border border-teal-300 bg-teal-50 text-teal-900 text-xs font-semibold rounded-xl hover:bg-teal-100 disabled:opacity-60 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>ເຂົ້າສູ່ລະບົບແບບປ່ຽນໜ້າ (ສຳລັບມືຖື / Pop-up ຖືກບລັອກ)</span>
                  </button>
                )}

              <button
                type="button"
                onClick={() => setShowAuthModal(false)}
                className="w-full px-4 py-2 text-xs font-semibold border border-stone-200 bg-stone-50 text-slate-600 rounded-xl hover:bg-stone-100 cursor-pointer"
              >
                ຍົກເລີກ / ປິດໜ້າຕ່າງ
              </button>
            </div>
          )}
        </div>
      </DraggableModal>
      <HotelQrModal
        open={showQrModal}
        onClose={() => setShowQrModal(false)}
        hotelName={hotelName}
        allowOwnerShare={isAuthorized}
      />
      <OfflineIndicator />
    </div>
  );
}
