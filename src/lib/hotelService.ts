import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  BOOTSTRAPPED_ADMIN_EMAIL,
  BUILT_IN_ROOM_TYPE_PRESETS,
  addDaysISO,
  ALL_NAV_TABS,
  calcNights,
  DEFAULT_BUILDING_ID,
  DEFAULT_HOTEL_BUILDINGS,
  DEFAULT_PUBLIC_HOTEL_INFO,
  DEFAULT_STAFF_TABS,
  EMPLOYEE_POSITIONS,
  MEETING_HALLS,
  getPositionLabel,
  getTodayISO,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  type AdminRecord,
  type BanquetPricingMode,
  type BandProvider,
  type Booking,
  type BookingSource,
  type BookingStatus,
  type CurrencyCode,
  type DiscountMode,
  type DrinksProvider,
  type Employee,
  type EmployeeGender,
  type EmploymentType,
  type EntryUnitMode,
  type Floor,
  type HotelBuilding,
  type HotelNotification,
  type HotelOperation,
  type HotelSettings,
  type MealLog,
  type MealType,
  type MeetingEventType,
  type MeetingHallConfig,
  type MeetingPricingMode,
  type NavTab,
  type OnlineBooking,
  type OnlineMeetingRequest,
  type OperationKind,
  type OperationStatus,
  type PaymentMethod,
  type PublicRoom,
  type Room,
  type RoomStatus,
  type RoomType,
  type RoomTypeConfig,
  type StaffMember,
  type Transaction,
  type TransactionCategory,
  type TransactionType,
  type TranslationProvider,
} from '../types/hotel';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function clampStr(val: string | null | undefined, max: number, fallback = ''): string {
  const clean = (val ?? '').trim() || fallback.trim();
  return clean.slice(0, max);
}

function clampInt(val: number, min: number, max: number): number {
  const n = Math.round(Number(val) || 0);
  return Math.max(min, Math.min(max, n));
}

function clampNum(val: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, n));
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 100);
  return cleaned || `id_${Date.now()}`;
}

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return sanitizeId(`${prefix}_${Date.now()}_${rand}`);
}

function sanitizeStaffUids(uids: string[]): string[] {
  return Array.from(new Set(uids.filter((u) => /^[a-zA-Z0-9_-]{1,128}$/.test(u)))).slice(0, 20);
}

function sanitizeHighlights(arr: string[] | undefined): string[] {
  if (!Array.isArray(arr)) return [...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])];
  return arr
    .map((item) => clampStr(item, 100))
    .filter((s) => s.length > 0)
    .slice(0, 8);
}

const BOOKING_REQUIRED_KEYS = [
  'bookingCode',
  'roomId',
  'roomNumber',
  'floorId',
  'floorNumber',
  'guestName',
  'guestPhone',
  'guestIdNumber',
  'guestsCount',
  'checkInDate',
  'checkOutDate',
  'nights',
  'nightlyRate',
  'extraCharges',
  'totalAmount',
  'paidAmount',
  'status',
  'notes',
  'staffUids',
  'createdByUid',
  'createdAt',
  'updatedAt',
] as const;

const BOOKING_ALLOWED_KEYS = new Set<string>([
  ...BOOKING_REQUIRED_KEYS,
  'mealCharges',
  'discountAmount',
  'source',
  'groupCode',
  'groupName',
  'includeBreakfast',
  'freeBreakfast',
  'hotelDining',
  'includeLunch',
  'freeLunch',
  'includeDinner',
  'freeDinner',
  'diningChecklistClosed',
  'diningGuestNames',
  'diningExemptGuests',
  'bookedAt',
  'approvedAt',
  'checkedInAt',
  'checkedOutAt',
]);

const TRANSACTION_REQUIRED_KEYS = [
  'type',
  'category',
  'amount',
  'date',
  'description',
  'paymentMethod',
  'bookingId',
  'roomNumber',
  'floorNumber',
  'referenceNo',
  'staffUids',
  'createdByUid',
  'createdByName',
  'createdAt',
  'updatedAt',
] as const;

const TRANSACTION_ALLOWED_KEYS = new Set<string>([
  ...TRANSACTION_REQUIRED_KEYS,
  'customCategoryLabel',
  'itemName',
  'quantity',
  'unitLabel',
  'subUnitLabel',
  'packSize',
  'entryUnitMode',
  'baseQuantity',
  'unitPrice',
]);

const VALID_TRANSACTION_CATEGORIES = new Set<string>([
  'room_charge',
  'breakfast_dining',
  'meeting_rental',
  'fnb',
  'services',
  'deposit',
  'other_income',
  'payroll',
  'utilities',
  'kitchen_supplies',
  'supplies',
  'maintenance',
  'tax_fees',
  'marketing_other',
  'other_expense',
]);

function isFirestoreTimestampLike(v: unknown): boolean {
  return (
    typeof v === 'object' &&
    v !== null &&
    (('seconds' in (v as Record<string, unknown>)) ||
      ('_methodName' in (v as Record<string, unknown>)))
  );
}

function describeValueShape(val: unknown): string {
  if (val === null) return 'null';
  if (val === undefined) return 'undefined';
  if (typeof val === 'string') return `string(${val.length})`;
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return `number(${String(val)})`;
    return Number.isInteger(val) ? `int(${val})` : `float(${val})`;
  }
  if (typeof val === 'boolean') return `bool(${val})`;
  if (Array.isArray(val)) {
    if (val.length === 0) return 'array(0)[empty]';
    const elemShapes = Array.from(new Set(val.map((item) => describeValueShape(item))));
    return `array(${val.length})[${elemShapes.join('|')}]`;
  }
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if ('seconds' in obj && 'nanoseconds' in obj) return 'timestamp';
    if ('_methodName' in obj) return String(obj._methodName);
    return 'object';
  }
  return typeof val;
}

function buildSafeDocAudit(
  data: Record<string, unknown> | null,
  payload?: Record<string, unknown>
): string {
  if (!data) return 'missing_doc';
  const merged = payload ? { ...data, ...payload } : data;
  return Object.entries(merged)
    .map(([k, v]) => `${k}:${describeValueShape(v)}`)
    .join(',');
}

async function logBookingUpdateDiagnostic(
  fnName: string,
  bookingId: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    const payloadShapes: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      payloadShapes[k] = describeValueShape(v);
    }

    const snap = await getDoc(doc(db, 'bookings', bookingId)).catch(() => null);
    const exists = Boolean(snap?.exists());
    const data = exists && snap ? (snap.data() as Record<string, unknown>) : null;
    const docKeys = data ? Object.keys(data) : [];

    const missingRequiredKeys = data
      ? BOOKING_REQUIRED_KEYS.filter((k) => !(k in data))
      : [];
    const extraDisallowedKeys = data
      ? docKeys.filter((k) => !BOOKING_ALLOWED_KEYS.has(k))
      : [];
    const nullKeys = data ? docKeys.filter((k) => data[k] === null) : [];
    const merged = data ? { ...data, ...payload } : null;

    const checks = merged
      ? {
          bookingCodeLen:
            typeof merged.bookingCode === 'string' ? merged.bookingCode.length : -1,
          roomIdValid:
            typeof merged.roomId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(merged.roomId),
          roomNumberShape: describeValueShape(merged.roomNumber),
          floorIdValid:
            typeof merged.floorId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(merged.floorId),
          floorNumber: merged.floorNumber,
          floorNumberInt:
            typeof merged.floorNumber === 'number' && Number.isInteger(merged.floorNumber),
          guestNameLen: typeof merged.guestName === 'string' ? merged.guestName.length : -1,
          guestPhoneShape: describeValueShape(merged.guestPhone),
          guestIdNumberShape: describeValueShape(merged.guestIdNumber),
          guestsCount: merged.guestsCount,
          guestsCountInt:
            typeof merged.guestsCount === 'number' && Number.isInteger(merged.guestsCount),
          nights: merged.nights,
          nightsInt: typeof merged.nights === 'number' && Number.isInteger(merged.nights),
          nightlyRateShape: describeValueShape(merged.nightlyRate),
          extraChargesShape: describeValueShape(merged.extraCharges),
          mealChargesShape: describeValueShape(merged.mealCharges),
          discountAmountShape: describeValueShape(merged.discountAmount),
          totalAmountShape: describeValueShape(merged.totalAmount),
          paidAmountShape: describeValueShape(merged.paidAmount),
          checkInValid:
            typeof merged.checkInDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(merged.checkInDate),
          checkOutValid:
            typeof merged.checkOutDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(merged.checkOutDate),
          status: merged.status,
          source: merged.source ?? 'absent',
          groupCodeShape: describeValueShape(merged.groupCode),
          groupNameShape: describeValueShape(merged.groupName),
          notesShape: describeValueShape(merged.notes),
          staffUidsShape: describeValueShape(merged.staffUids),
          diningGuestNamesShape: describeValueShape(merged.diningGuestNames),
          diningExemptGuestsShape: describeValueShape(merged.diningExemptGuests),
          hasCreatedAtTs: isFirestoreTimestampLike(data?.createdAt),
          hasBookedAt: 'bookedAt' in (data ?? {}),
          bookedAtTs: data?.bookedAt === undefined ? 'absent' : isFirestoreTimestampLike(data.bookedAt),
          hasApprovedAt: 'approvedAt' in (data ?? {}),
          approvedAtTs:
            data?.approvedAt === undefined ? 'absent' : isFirestoreTimestampLike(data.approvedAt),
          hasCheckedInAt: 'checkedInAt' in (data ?? {}),
          checkedInAtTs:
            data?.checkedInAt === undefined ? 'absent' : isFirestoreTimestampLike(data.checkedInAt),
          hasCheckedOutAt: 'checkedOutAt' in (data ?? {}),
          checkedOutAtTs:
            data?.checkedOutAt === undefined
              ? 'absent'
              : isFirestoreTimestampLike(data.checkedOutAt),
          createdByMatchesAuth:
            Boolean(auth.currentUser?.uid) && data?.createdByUid === auth.currentUser?.uid,
        }
      : null;

    const ruleIssues = collectBookingRuleIssues(bookingId, data, payload, exists);
    console.error(
      'Booking Update Diagnostic:',
      JSON.stringify({
        fn: fnName,
        bookingId,
        payloadShapes,
        docExists: exists,
        missingRequiredKeys,
        extraDisallowedKeys,
        nullKeys,
        ruleIssues,
        docAudit: buildSafeDocAudit(data, payload),
        checks,
        authUidPresent: Boolean(auth.currentUser?.uid),
        authEmail: auth.currentUser?.email ?? null,
        authEmailVerified: auth.currentUser?.emailVerified ?? null,
      })
    );
  } catch {
    // Diagnostic must never mask handleFirestoreError
  }
}

const ROOM_REQUIRED_KEYS = [
  'floorId',
  'floorNumber',
  'roomNumber',
  'roomType',
  'nightlyRate',
  'capacity',
  'status',
  'currentBookingId',
  'currentGuestName',
  'notes',
  'staffUids',
  'createdByUid',
  'createdAt',
  'updatedAt',
] as const;

const ROOM_ALLOWED_KEYS = new Set<string>(ROOM_REQUIRED_KEYS);

async function logRoomUpdateDiagnostic(
  fnName: string,
  roomId: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    const payloadShapes: Record<string, string> = {};
    for (const [k, v] of Object.entries(payload)) {
      payloadShapes[k] = describeValueShape(v);
    }
    const snap = await getDoc(doc(db, 'rooms', roomId)).catch(() => null);
    const exists = Boolean(snap?.exists());
    const data = exists && snap ? (snap.data() as Record<string, unknown>) : null;
    const docKeys = data ? Object.keys(data) : [];
    const missingRequiredKeys = data
      ? ROOM_REQUIRED_KEYS.filter((k) => !(k in data))
      : [];
    const extraDisallowedKeys = data
      ? docKeys.filter((k) => !ROOM_ALLOWED_KEYS.has(k))
      : [];
    const nullKeys = data ? docKeys.filter((k) => data[k] === null) : [];
    const merged = data ? { ...data, ...payload } : null;

    const ruleIssues = collectRoomRuleIssues(roomId, data, payload, exists);
    console.error(
      'Room Update Diagnostic:',
      JSON.stringify({
        fn: fnName,
        roomId,
        payloadShapes,
        docExists: exists,
        missingRequiredKeys,
        extraDisallowedKeys,
        nullKeys,
        ruleIssues,
        docAudit: buildSafeDocAudit(data, payload),
        checks: merged
          ? {
              floorIdValid:
                typeof merged.floorId === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(merged.floorId),
              floorNumber: merged.floorNumber,
              floorNumberInt:
                typeof merged.floorNumber === 'number' && Number.isInteger(merged.floorNumber),
              roomNumberShape: describeValueShape(merged.roomNumber),
              roomTypeValid:
                typeof merged.roomType === 'string' &&
                /^[a-zA-Z0-9_-]{1,40}$/.test(merged.roomType),
              nightlyRateShape: describeValueShape(merged.nightlyRate),
              capacity: merged.capacity,
              capacityInt:
                typeof merged.capacity === 'number' && Number.isInteger(merged.capacity),
              status: merged.status,
              currentBookingIdShape: describeValueShape(merged.currentBookingId),
              currentGuestNameShape: describeValueShape(merged.currentGuestName),
              notesShape: describeValueShape(merged.notes),
              staffUidsShape: describeValueShape(merged.staffUids),
              hasCreatedAtTs: isFirestoreTimestampLike(data?.createdAt),
              createdByMatchesAuth:
                Boolean(auth.currentUser?.uid) && data?.createdByUid === auth.currentUser?.uid,
            }
          : null,
        authUidPresent: Boolean(auth.currentUser?.uid),
        authEmailVerified: auth.currentUser?.emailVerified ?? null,
      })
    );
  } catch {
    // Diagnostic must never mask handleFirestoreError
  }
}

async function appendMarkRequestNotificationsReadToBatch(
  batch: ReturnType<typeof writeBatch>,
  onlineRequestId: string
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !onlineRequestId) return;
  try {
    const isBootstrapped = currentUser.email === BOOTSTRAPPED_ADMIN_EMAIL;
    const notifQuery = isBootstrapped
      ? query(collection(db, 'notifications'), where('onlineRequestId', '==', onlineRequestId))
      : query(collection(db, 'notifications'), where('staffUids', 'array-contains', currentUser.uid));
    const snap = await getDocs(notifQuery);
    for (const d of snap.docs) {
      const data = d.data();
      if (data.onlineRequestId === onlineRequestId && data.read === false) {
        batch.update(d.ref, {
          read: true,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Non-blocking: ignore if caller lacks operator list permissions
  }
}

export async function ensureUserProfile(user: User): Promise<'admin' | 'staff' | 'pending'> {
  const uid = user.uid;
  const email = clampStr(user.email, 200);
  const displayName = clampStr(user.displayName || email.split('@')[0], 120, 'User');
  const photoURL = clampStr(user.photoURL, 500);
  const isBootstrapped =
    email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() && user.emailVerified;

  const userRef = doc(db, 'users', uid);
  try {
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const initialRole = isBootstrapped ? 'admin' : 'pending';
      await setDoc(userRef, {
        uid,
        email,
        displayName,
        photoURL,
        role: initialRole,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      if (isBootstrapped) {
        const adminRef = doc(db, 'admins', uid);
        const adminSnap = await getDoc(adminRef);
        if (!adminSnap.exists()) {
          await setDoc(adminRef, {
            uid,
            email,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
      return initialRole;
    }

    const existingData = snap.data();
    const role = (existingData.role as 'admin' | 'staff' | 'pending') || 'pending';

    if (isBootstrapped) {
      if (
        role !== 'admin' ||
        existingData.photoURL !== photoURL ||
        existingData.displayName !== displayName
      ) {
        await updateDoc(userRef, {
          role: 'admin',
          displayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      }
      const adminRef = doc(db, 'admins', uid);
      const adminSnap = await getDoc(adminRef);
      if (!adminSnap.exists()) {
        await setDoc(adminRef, {
          uid,
          email,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      return 'admin';
    }

    // Refresh avatar gently for returning verified user without overwriting custom display name
    const nextDisplayName = existingData.displayName ? existingData.displayName : displayName;
    if (existingData.displayName !== nextDisplayName || existingData.photoURL !== photoURL) {
      try {
        await updateDoc(userRef, {
          displayName: nextDisplayName,
          photoURL,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking profile cosmetic sync
      }
    }

    // Check if user is delegated Admin in /admins/{uid}
    try {
      const adminSnap = await getDoc(doc(db, 'admins', uid));
      if (adminSnap.exists()) {
        return 'admin';
      }
    } catch {
      // Ignore if not admin
    }

    // Check if user is active staff in /staff/{uid}
    if (role === 'staff' || role === 'pending') {
      try {
        const staffSnap = await getDoc(doc(db, 'staff', uid));
        if (staffSnap.exists() && staffSnap.data().active === true) {
          return 'staff';
        }
      } catch {
        // Ignore if not staff
      }
    }

    return role;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: unknown }).code ?? '')
        : '';
    const msg = error instanceof Error ? error.message : String(error ?? '');
    if (
      isBootstrapped &&
      (code === 'permission-denied' || msg.includes('Missing or insufficient permissions'))
    ) {
      console.warn(
        `Firestore rules not yet deployed for users/${uid}; continuing as bootstrapped admin so owner can deploy firestore.rules.`
      );
      return 'admin';
    }
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function initializeDefaultFiveFloorHotel(
  uid: string,
  staffUids: string[] = []
): Promise<void> {
  const safeStaff = sanitizeStaffUids(staffUids);
  const batch = writeBatch(db);

  const defaultPositionSalaries: Record<string, number> = {};
  for (const pos of EMPLOYEE_POSITIONS) {
    defaultPositionSalaries[pos.code] = pos.defaultSalary;
  }

  const settingsRef = doc(db, 'hotelSettings', 'main');
  batch.set(settingsRef, {
    hotelName: DEFAULT_PUBLIC_HOTEL_INFO.hotelName,
    address: DEFAULT_PUBLIC_HOTEL_INFO.address,
    phone: DEFAULT_PUBLIC_HOTEL_INFO.phone,
    currency: DEFAULT_PUBLIC_HOTEL_INFO.currency,
    checkInTime: DEFAULT_PUBLIC_HOTEL_INFO.checkInTime,
    checkOutTime: DEFAULT_PUBLIC_HOTEL_INFO.checkOutTime,
    breakfastPrice: DEFAULT_PUBLIC_HOTEL_INFO.breakfastPrice ?? 50000,
    lunchPrice: DEFAULT_PUBLIC_HOTEL_INFO.lunchPrice ?? 80000,
    dinnerPrice: DEFAULT_PUBLIC_HOTEL_INFO.dinnerPrice ?? 80000,
    heroTitle: DEFAULT_PUBLIC_HOTEL_INFO.heroTitle ?? '',
    heroSubtitle: DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle ?? '',
    heroImageUrl: '',
    aboutTitle: DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle ?? '',
    aboutDescription: DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription ?? '',
    aboutImageUrl: '',
    aboutHighlights: [...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])],
    positionSalaries: defaultPositionSalaries,
    initialized: true,
    staffUids: safeStaff,
    createdByUid: uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicHotelInfo', 'main'), {
    isPublic: true,
    hotelName: DEFAULT_PUBLIC_HOTEL_INFO.hotelName,
    address: DEFAULT_PUBLIC_HOTEL_INFO.address,
    phone: DEFAULT_PUBLIC_HOTEL_INFO.phone,
    email: DEFAULT_PUBLIC_HOTEL_INFO.email,
    currency: DEFAULT_PUBLIC_HOTEL_INFO.currency,
    checkInTime: DEFAULT_PUBLIC_HOTEL_INFO.checkInTime,
    checkOutTime: DEFAULT_PUBLIC_HOTEL_INFO.checkOutTime,
    breakfastPrice: DEFAULT_PUBLIC_HOTEL_INFO.breakfastPrice ?? 50000,
    lunchPrice: DEFAULT_PUBLIC_HOTEL_INFO.lunchPrice ?? 80000,
    dinnerPrice: DEFAULT_PUBLIC_HOTEL_INFO.dinnerPrice ?? 80000,
    heroTitle: DEFAULT_PUBLIC_HOTEL_INFO.heroTitle ?? '',
    heroSubtitle: DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle ?? '',
    heroImageUrl: '',
    aboutTitle: DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle ?? '',
    aboutDescription: DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription ?? '',
    aboutImageUrl: '',
    aboutHighlights: [...(DEFAULT_PUBLIC_HOTEL_INFO.aboutHighlights ?? [])],
    buildings: DEFAULT_HOTEL_BUILDINGS,
    updatedAt: serverTimestamp(),
  });

  const floorConfigs: {
    num: number;
    name: string;
    desc: string;
    rooms: { num: string; type: RoomType; rate: number; cap: number }[];
  }[] = [
    {
      num: 1,
      name: 'ຊັ້ນ 1 — ໂຖງຕ້ອນຮັບ & ຫ້ອງມາດຕະຖານ',
      desc: 'ໃກ້ບໍລິເວນ Lobby ແລະ ຮ້ານອາຫານ ເໝາະສຳລັບແຂກເຂົ້າພັກສະດວກສະບາຍ',
      rooms: [
        { num: '101', type: 'standard', rate: 450000, cap: 2 },
        { num: '102', type: 'standard', rate: 450000, cap: 2 },
        { num: '103', type: 'standard', rate: 450000, cap: 2 },
        { num: '104', type: 'standard', rate: 480000, cap: 2 },
        { num: '105', type: 'deluxe', rate: 620000, cap: 2 },
        { num: '106', type: 'deluxe', rate: 620000, cap: 3 },
      ],
    },
    {
      num: 2,
      name: 'ຊັ້ນ 2 — ຫ້ອງມາດຕະຖານ & ດີລັກ',
      desc: 'ບັນຍາກາດງຽບສະຫງົບ ພ້ອມລະບຽງສ່ວນຕົວ',
      rooms: [
        { num: '201', type: 'standard', rate: 480000, cap: 2 },
        { num: '202', type: 'standard', rate: 480000, cap: 2 },
        { num: '203', type: 'deluxe', rate: 650000, cap: 2 },
        { num: '204', type: 'deluxe', rate: 650000, cap: 2 },
        { num: '205', type: 'deluxe', rate: 680000, cap: 3 },
        { num: '206', type: 'deluxe', rate: 680000, cap: 3 },
      ],
    },
    {
      num: 3,
      name: 'ຊັ້ນ 3 — ຫ້ອງດີລັກ ວິວເມືອງ',
      desc: 'ຊັ້ນພິເສດສຳລັບນັກທຸລະກິດ ແລະ ຄອບຄົວ ພ້ອມອຸປະກອນຄົບຊຸດ',
      rooms: [
        { num: '301', type: 'deluxe', rate: 700000, cap: 2 },
        { num: '302', type: 'deluxe', rate: 700000, cap: 2 },
        { num: '303', type: 'deluxe', rate: 720000, cap: 3 },
        { num: '304', type: 'deluxe', rate: 720000, cap: 3 },
        { num: '305', type: 'suite', rate: 1100000, cap: 3 },
        { num: '306', type: 'suite', rate: 1100000, cap: 4 },
      ],
    },
    {
      num: 4,
      name: 'ຊັ້ນ 4 — ຊັ້ນ Executive Suite',
      desc: 'ຫ້ອງກວ້າງຂວາງ ແຍກຫ້ອງຮັບແຂກ ແລະ ຫ້ອງນອນຢ່າງເປັນສັດສ່ວນ',
      rooms: [
        { num: '401', type: 'deluxe', rate: 750000, cap: 2 },
        { num: '402', type: 'deluxe', rate: 750000, cap: 2 },
        { num: '403', type: 'suite', rate: 1200000, cap: 3 },
        { num: '404', type: 'suite', rate: 1200000, cap: 3 },
        { num: '405', type: 'suite', rate: 1250000, cap: 4 },
        { num: '406', type: 'suite', rate: 1250000, cap: 4 },
      ],
    },
    {
      num: 5,
      name: 'ຊັ້ນ 5 — VIP Penthouse & Grand Suite',
      desc: 'ຊັ້ນເທິງສຸດ ວິວພາໂນຣາມາ ສຳລັບແຂກລະດັບ VIP',
      rooms: [
        { num: '501', type: 'suite', rate: 1350000, cap: 3 },
        { num: '502', type: 'suite', rate: 1350000, cap: 3 },
        { num: '503', type: 'suite', rate: 1450000, cap: 4 },
        { num: '504', type: 'vip', rate: 2200000, cap: 4 },
        { num: '505', type: 'vip', rate: 2500000, cap: 4 },
        { num: '506', type: 'vip', rate: 2800000, cap: 6 },
      ],
    },
  ];

  for (const fl of floorConfigs) {
    const floorId = `floor_${fl.num}`;
    const floorRef = doc(db, 'floors', floorId);
    batch.set(floorRef, {
      floorNumber: fl.num,
      name: clampStr(fl.name, 100),
      description: clampStr(fl.desc, 300),
      staffUids: safeStaff,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    for (const rm of fl.rooms) {
      const roomId = `room_${rm.num}`;
      const roomRef = doc(db, 'rooms', roomId);
      batch.set(roomRef, {
        floorId,
        floorNumber: fl.num,
        roomNumber: rm.num,
        roomType: rm.type,
        nightlyRate: rm.rate,
        capacity: rm.cap,
        status: 'available',
        currentBookingId: '',
        currentGuestName: '',
        notes: '',
        staffUids: safeStaff,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      batch.set(doc(db, 'publicRooms', roomId), {
        isPublic: true,
        roomId,
        floorId,
        floorNumber: fl.num,
        floorName: clampStr(fl.name, 100),
        buildingId: DEFAULT_BUILDING_ID,
        roomNumber: rm.num,
        roomType: rm.type,
        nightlyRate: rm.rate,
        capacity: rm.cap,
        status: 'available',
        staffUids: safeStaff,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'floors/rooms/hotelSettings');
  }
}

export async function syncMissingPublicRooms(params: {
  floors: Floor[];
  rooms: Room[];
  publicRooms: PublicRoom[];
  uid: string;
  staffUids: string[];
}): Promise<void> {
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const floorMap = new Map(params.floors.map((f) => [f.id, f]));
  const existingPublicMap = new Map(params.publicRooms.map((p) => [p.id, p]));

  const missing: Room[] = [];
  const needsBuildingSync: { room: Room; buildingId: string; floorName: string }[] = [];

  for (const r of params.rooms) {
    const floor = floorMap.get(r.floorId);
    const expectedBuildingId = resolveRecordBuildingId(r.buildingId ?? floor?.buildingId);
    const expectedFloorName = clampStr(floor?.name ?? `ຊັ້ນ ${r.floorNumber}`, 100);
    const existing = existingPublicMap.get(r.id);
    if (!existing) {
      missing.push(r);
    } else if (
      existing.buildingId !== expectedBuildingId ||
      (expectedFloorName && existing.floorName !== expectedFloorName)
    ) {
      needsBuildingSync.push({
        room: r,
        buildingId: expectedBuildingId,
        floorName: expectedFloorName,
      });
    }
  }

  if (missing.length === 0 && needsBuildingSync.length === 0) return;

  const chunkSize = 400;
  try {
    for (let i = 0; i < missing.length; i += chunkSize) {
      const chunk = missing.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const r of chunk) {
        const floor = floorMap.get(r.floorId);
        const safeBuildingId = resolveRecordBuildingId(r.buildingId ?? floor?.buildingId);
        batch.set(doc(db, 'publicRooms', r.id), {
          isPublic: true,
          roomId: r.id,
          floorId: r.floorId,
          floorNumber: clampInt(r.floorNumber, 1, 50),
          floorName: clampStr(floor?.name ?? `ຊັ້ນ ${r.floorNumber}`, 100),
          buildingId: safeBuildingId,
          roomNumber: clampStr(r.roomNumber, 20),
          roomType: r.roomType,
          nightlyRate: clampNum(r.nightlyRate, 0, 1000000000),
          capacity: clampInt(r.capacity, 1, 20),
          status: r.status,
          staffUids: safeStaff,
          createdByUid: params.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    for (let i = 0; i < needsBuildingSync.length; i += chunkSize) {
      const chunk = needsBuildingSync.slice(i, i + chunkSize);
      const batch = writeBatch(db);
      for (const item of chunk) {
        batch.update(doc(db, 'publicRooms', item.room.id), {
          buildingId: item.buildingId,
          floorName: item.floorName,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'publicRooms');
  }
}

export async function ensurePublicHotelInfoSynced(settings: HotelSettings | null): Promise<void> {
  if (!settings) return;
  const pubInfoRef = doc(db, 'publicHotelInfo', 'main');
  let pubSnap;
  try {
    pubSnap = await getDoc(pubInfoRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'publicHotelInfo/main');
    return;
  }

  const resolvedBuildings = resolveHotelBuildings(settings);

  if (!pubSnap.exists()) {
    const safeCurrency: CurrencyCode =
      settings.currency === 'THB' || settings.currency === 'USD' ? settings.currency : 'LAK';
    const safeCheckIn = /^\d{2}:\d{2}$/.test(settings.checkInTime ?? '')
      ? settings.checkInTime
      : DEFAULT_PUBLIC_HOTEL_INFO.checkInTime;
    const safeCheckOut = /^\d{2}:\d{2}$/.test(settings.checkOutTime ?? '')
      ? settings.checkOutTime
      : DEFAULT_PUBLIC_HOTEL_INFO.checkOutTime;
    try {
      await setDoc(pubInfoRef, {
        isPublic: true,
        hotelName: clampStr(settings.hotelName, 120, DEFAULT_PUBLIC_HOTEL_INFO.hotelName),
        address: clampStr(settings.address, 300, DEFAULT_PUBLIC_HOTEL_INFO.address),
        phone: clampStr(settings.phone, 40, DEFAULT_PUBLIC_HOTEL_INFO.phone),
        email: clampStr(settings.email, 200, DEFAULT_PUBLIC_HOTEL_INFO.email),
        currency: safeCurrency,
        checkInTime: safeCheckIn,
        checkOutTime: safeCheckOut,
        breakfastPrice: clampNum(settings.breakfastPrice ?? 50000, 0, 100000000),
        lunchPrice: clampNum(settings.lunchPrice ?? 80000, 0, 100000000),
        dinnerPrice: clampNum(settings.dinnerPrice ?? 80000, 0, 100000000),
        heroTitle: clampStr(settings.heroTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.heroTitle),
        heroSubtitle: clampStr(settings.heroSubtitle, 400, DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle),
        heroImageUrl: clampStr(settings.heroImageUrl, 200000),
        aboutTitle: clampStr(settings.aboutTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle),
        aboutDescription: clampStr(
          settings.aboutDescription,
          600,
          DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription
        ),
        aboutImageUrl: clampStr(settings.aboutImageUrl, 200000),
        aboutHighlights: sanitizeHighlights(settings.aboutHighlights),
        buildings: resolvedBuildings,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'publicHotelInfo/main');
    }
  } else {
    const existingData = pubSnap.data() as { buildings?: HotelBuilding[] } | undefined;
    const existingBuildings = Array.isArray(existingData?.buildings) ? existingData.buildings : [];
    const needsBuildingsSync =
      existingBuildings.length !== resolvedBuildings.length ||
      resolvedBuildings.some(
        (b, idx) =>
          existingBuildings[idx]?.id !== b.id ||
          existingBuildings[idx]?.name !== b.name ||
          existingBuildings[idx]?.code !== b.code ||
          existingBuildings[idx]?.active !== b.active
      );
    if (needsBuildingsSync) {
      try {
        await updateDoc(pubInfoRef, {
          buildings: resolvedBuildings,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, 'publicHotelInfo/main');
      }
    }
  }
}

export async function updateHotelSettings(
  data: Partial<
    Pick<
      HotelSettings,
      | 'hotelName'
      | 'address'
      | 'phone'
      | 'email'
      | 'currency'
      | 'checkInTime'
      | 'checkOutTime'
      | 'breakfastPrice'
      | 'lunchPrice'
      | 'dinnerPrice'
      | 'positionSalaries'
      | 'heroTitle'
      | 'heroSubtitle'
      | 'heroImageUrl'
      | 'aboutTitle'
      | 'aboutDescription'
      | 'aboutImageUrl'
      | 'aboutHighlights'
      | 'buildings'
    >
  >,
  uid: string,
  staffUids: string[]
): Promise<void> {
  const ref = doc(db, 'hotelSettings', 'main');
  const pubInfoRef = doc(db, 'publicHotelInfo', 'main');
  try {
    const snap = await getDoc(ref);
    const existingSnap = snap.exists() ? (snap.data() as HotelSettings) : null;
    const nextHotelName =
      data.hotelName !== undefined
        ? clampStr(data.hotelName, 120, DEFAULT_PUBLIC_HOTEL_INFO.hotelName)
        : clampStr(existingSnap?.hotelName, 120, DEFAULT_PUBLIC_HOTEL_INFO.hotelName);
    const nextAddress =
      data.address !== undefined
        ? clampStr(data.address, 300, DEFAULT_PUBLIC_HOTEL_INFO.address)
        : clampStr(existingSnap?.address, 300, DEFAULT_PUBLIC_HOTEL_INFO.address);
    const nextPhone =
      data.phone !== undefined
        ? clampStr(data.phone, 40, DEFAULT_PUBLIC_HOTEL_INFO.phone)
        : clampStr(existingSnap?.phone, 40, DEFAULT_PUBLIC_HOTEL_INFO.phone);
    const nextEmail =
      data.email !== undefined
        ? clampStr(data.email, 200, DEFAULT_PUBLIC_HOTEL_INFO.email)
        : clampStr(existingSnap?.email, 200, DEFAULT_PUBLIC_HOTEL_INFO.email);
    const nextCurrency = (data.currency ?? existingSnap?.currency ?? 'LAK') as CurrencyCode;
    const nextCheckIn =
      data.checkInTime !== undefined && /^\d{2}:\d{2}$/.test(data.checkInTime)
        ? data.checkInTime
        : existingSnap?.checkInTime ?? '08:00';
    const nextCheckOut =
      data.checkOutTime !== undefined && /^\d{2}:\d{2}$/.test(data.checkOutTime)
        ? data.checkOutTime
        : existingSnap?.checkOutTime ?? '12:00';
    const nextBreakfast =
      data.breakfastPrice !== undefined
        ? clampNum(data.breakfastPrice, 0, 100000000)
        : clampNum(existingSnap?.breakfastPrice ?? 50000, 0, 100000000);
    const nextLunch =
      data.lunchPrice !== undefined
        ? clampNum(data.lunchPrice, 0, 100000000)
        : clampNum(existingSnap?.lunchPrice ?? 80000, 0, 100000000);
    const nextDinner =
      data.dinnerPrice !== undefined
        ? clampNum(data.dinnerPrice, 0, 100000000)
        : clampNum(existingSnap?.dinnerPrice ?? 80000, 0, 100000000);

    const nextHeroTitle =
      data.heroTitle !== undefined
        ? clampStr(data.heroTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.heroTitle)
        : clampStr(existingSnap?.heroTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.heroTitle);
    const nextHeroSubtitle =
      data.heroSubtitle !== undefined
        ? clampStr(data.heroSubtitle, 400, DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle)
        : clampStr(existingSnap?.heroSubtitle, 400, DEFAULT_PUBLIC_HOTEL_INFO.heroSubtitle);
    const nextHeroImageUrl =
      data.heroImageUrl !== undefined
        ? clampStr(data.heroImageUrl, 200000)
        : clampStr(existingSnap?.heroImageUrl, 200000);
    const nextAboutTitle =
      data.aboutTitle !== undefined
        ? clampStr(data.aboutTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle)
        : clampStr(existingSnap?.aboutTitle, 150, DEFAULT_PUBLIC_HOTEL_INFO.aboutTitle);
    const nextAboutDescription =
      data.aboutDescription !== undefined
        ? clampStr(data.aboutDescription, 600, DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription)
        : clampStr(
            existingSnap?.aboutDescription,
            600,
            DEFAULT_PUBLIC_HOTEL_INFO.aboutDescription
          );
    const nextAboutImageUrl =
      data.aboutImageUrl !== undefined
        ? clampStr(data.aboutImageUrl, 200000)
        : clampStr(existingSnap?.aboutImageUrl, 200000);
    const nextAboutHighlights =
      data.aboutHighlights !== undefined
        ? sanitizeHighlights(data.aboutHighlights)
        : sanitizeHighlights(existingSnap?.aboutHighlights);

    let sanitizedSalaries: Record<string, number> | undefined;
    if (data.positionSalaries !== undefined) {
      sanitizedSalaries = {};
      for (const [k, v] of Object.entries(data.positionSalaries).slice(0, 30)) {
        const cleanKey = sanitizeId(k).slice(0, 40);
        if (cleanKey) {
          sanitizedSalaries[cleanKey] = clampNum(v, 0, 10000000000);
        }
      }
    }

    let sanitizedBuildings: HotelBuilding[] | undefined;
    if (data.buildings !== undefined) {
      sanitizedBuildings = data.buildings
        .filter((b) => b && typeof b.name === 'string' && b.name.trim().length > 0)
        .slice(0, 10)
        .map((b, idx) => ({
          id: sanitizeId(b.id) || `bldg_${idx + 1}`,
          code: clampStr(b.code, 12, `B${idx + 1}`),
          name: clampStr(b.name, 80, `ຫຼັງທີ ${idx + 1}`),
          counterLabel: clampStr(b.counterLabel, 40, `ເຄົາເຕີ ${idx + 1}`),
          active: b.active !== false,
        }));
    }

    if (!snap.exists()) {
      await setDoc(ref, {
        hotelName: nextHotelName,
        address: nextAddress,
        phone: nextPhone,
        email: nextEmail,
        currency: nextCurrency,
        checkInTime: nextCheckIn,
        checkOutTime: nextCheckOut,
        breakfastPrice: nextBreakfast,
        lunchPrice: nextLunch,
        dinnerPrice: nextDinner,
        heroTitle: nextHeroTitle,
        heroSubtitle: nextHeroSubtitle,
        heroImageUrl: nextHeroImageUrl,
        aboutTitle: nextAboutTitle,
        aboutDescription: nextAboutDescription,
        aboutImageUrl: nextAboutImageUrl,
        aboutHighlights: nextAboutHighlights,
        ...(sanitizedSalaries ? { positionSalaries: sanitizedSalaries } : {}),
        ...(sanitizedBuildings ? { buildings: sanitizedBuildings } : {}),
        initialized: true,
        staffUids: sanitizeStaffUids(staffUids),
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        ...(data.hotelName !== undefined ? { hotelName: nextHotelName } : {}),
        ...(data.address !== undefined ? { address: nextAddress } : {}),
        ...(data.phone !== undefined ? { phone: nextPhone } : {}),
        ...(data.email !== undefined ? { email: nextEmail } : {}),
        ...(data.currency !== undefined ? { currency: nextCurrency } : {}),
        ...(data.checkInTime !== undefined && /^\d{2}:\d{2}$/.test(data.checkInTime) ? { checkInTime: nextCheckIn } : {}),
        ...(data.checkOutTime !== undefined && /^\d{2}:\d{2}$/.test(data.checkOutTime) ? { checkOutTime: nextCheckOut } : {}),
        ...(data.breakfastPrice !== undefined ? { breakfastPrice: nextBreakfast } : {}),
        ...(data.lunchPrice !== undefined ? { lunchPrice: nextLunch } : {}),
        ...(data.dinnerPrice !== undefined ? { dinnerPrice: nextDinner } : {}),
        ...(data.heroTitle !== undefined ? { heroTitle: nextHeroTitle } : {}),
        ...(data.heroSubtitle !== undefined ? { heroSubtitle: nextHeroSubtitle } : {}),
        ...(data.heroImageUrl !== undefined ? { heroImageUrl: nextHeroImageUrl } : {}),
        ...(data.aboutTitle !== undefined ? { aboutTitle: nextAboutTitle } : {}),
        ...(data.aboutDescription !== undefined ? { aboutDescription: nextAboutDescription } : {}),
        ...(data.aboutImageUrl !== undefined ? { aboutImageUrl: nextAboutImageUrl } : {}),
        ...(data.aboutHighlights !== undefined ? { aboutHighlights: nextAboutHighlights } : {}),
        ...(sanitizedSalaries !== undefined ? { positionSalaries: sanitizedSalaries } : {}),
        ...(sanitizedBuildings !== undefined ? { buildings: sanitizedBuildings } : {}),
        updatedAt: serverTimestamp(),
      });
    }

    await setDoc(pubInfoRef, {
      isPublic: true,
      hotelName: nextHotelName,
      address: nextAddress,
      phone: nextPhone,
      email: nextEmail,
      currency: nextCurrency,
      checkInTime: nextCheckIn,
      checkOutTime: nextCheckOut,
      breakfastPrice: nextBreakfast,
      lunchPrice: nextLunch,
      dinnerPrice: nextDinner,
      heroTitle: nextHeroTitle,
      heroSubtitle: nextHeroSubtitle,
      heroImageUrl: nextHeroImageUrl,
      aboutTitle: nextAboutTitle,
      aboutDescription: nextAboutDescription,
      aboutImageUrl: nextAboutImageUrl,
      aboutHighlights: nextAboutHighlights,
      buildings: sanitizedBuildings ?? resolveHotelBuildings(existingSnap),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'hotelSettings/main');
  }
}

export async function createFloorWithOptionalRooms(params: {
  floorNumber: number;
  name: string;
  description: string;
  buildingId?: string;
  autoGenerateCount: number;
  defaultRoomType: RoomType;
  defaultNightlyRate: number;
  defaultCapacity: number;
  uid: string;
  staffUids: string[];
}): Promise<void> {
  const floorNum = clampInt(params.floorNumber, 1, 50);
  const floorId = makeDocId(`floor_${floorNum}`);
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeBuildingId = resolveRecordBuildingId(params.buildingId);
  const batch = writeBatch(db);

  batch.set(doc(db, 'floors', floorId), {
    floorNumber: floorNum,
    name: clampStr(params.name, 100, `ຊັ້ນ ${floorNum}`),
    description: clampStr(params.description, 300),
    buildingId: safeBuildingId,
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const roomCount = clampInt(params.autoGenerateCount, 0, 30);
  const safeFloorName = clampStr(params.name, 100, `ຊັ້ນ ${floorNum}`);
  for (let i = 1; i <= roomCount; i++) {
    const roomNum = `${floorNum}${String(i).padStart(2, '0')}`;
    const roomId = makeDocId(`room_${roomNum}`);
    batch.set(doc(db, 'rooms', roomId), {
      floorId,
      floorNumber: floorNum,
      buildingId: safeBuildingId,
      roomNumber: clampStr(roomNum, 20),
      roomType: params.defaultRoomType,
      nightlyRate: clampNum(params.defaultNightlyRate, 0, 1000000000),
      capacity: clampInt(params.defaultCapacity, 1, 20),
      status: 'available' as RoomStatus,
      currentBookingId: '',
      currentGuestName: '',
      notes: '',
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicRooms', roomId), {
      isPublic: true,
      roomId,
      floorId,
      floorNumber: floorNum,
      floorName: safeFloorName,
      buildingId: safeBuildingId,
      roomNumber: clampStr(roomNum, 20),
      roomType: params.defaultRoomType,
      nightlyRate: clampNum(params.defaultNightlyRate, 0, 1000000000),
      capacity: clampInt(params.defaultCapacity, 1, 20),
      status: 'available' as RoomStatus,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `floors/${floorId}`);
  }
}

export async function assignFloorToBuilding(
  floorId: string,
  buildingId: string,
  roomsOnFloor: Room[]
): Promise<void> {
  const safeBuildingId = resolveRecordBuildingId(buildingId);
  try {
    const pubSnaps = await Promise.all(
      roomsOnFloor.map((r) => getDoc(doc(db, 'publicRooms', r.id)).catch(() => null))
    );
    const batch = writeBatch(db);
    batch.update(doc(db, 'floors', floorId), {
      buildingId: safeBuildingId,
      updatedAt: serverTimestamp(),
    });
    roomsOnFloor.forEach((r, idx) => {
      batch.update(doc(db, 'rooms', r.id), {
        buildingId: safeBuildingId,
        updatedAt: serverTimestamp(),
      });
      if (pubSnaps[idx]?.exists()) {
        batch.update(doc(db, 'publicRooms', r.id), {
          buildingId: safeBuildingId,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `floors/${floorId}`);
  }
}

export async function updateFloor(
  floorId: string,
  data: { name: string; description: string; buildingId?: string }
): Promise<void> {
  try {
    const safeName = clampStr(data.name, 100, 'ຊັ້ນ');
    const safeBuildingId = data.buildingId ? resolveRecordBuildingId(data.buildingId) : undefined;
    await updateDoc(doc(db, 'floors', floorId), {
      name: safeName,
      description: clampStr(data.description, 300),
      ...(safeBuildingId ? { buildingId: safeBuildingId } : {}),
      updatedAt: serverTimestamp(),
    });

    // Update floorName (and buildingId if changed) on matching publicRooms
    const pubSnap = await getDocs(collection(db, 'publicRooms'));
    const batch = writeBatch(db);
    let count = 0;
    pubSnap.forEach((d) => {
      if (d.data().floorId === floorId) {
        batch.update(d.ref, {
          floorName: safeName,
          ...(safeBuildingId ? { buildingId: safeBuildingId } : {}),
          updatedAt: serverTimestamp(),
        });
        count++;
      }
    });
    if (count > 0) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `floors/${floorId}`);
  }
}

export async function deleteFloor(floorId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'floors', floorId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `floors/${floorId}`);
  }
}

export async function deleteFloorWithRooms(floorId: string, roomsOnFloor: Room[]): Promise<void> {
  try {
    const pubSnaps = await Promise.all(
      roomsOnFloor.map((r) => getDoc(doc(db, 'publicRooms', r.id)))
    );
    const batch = writeBatch(db);
    roomsOnFloor.forEach((r, idx) => {
      batch.delete(doc(db, 'rooms', r.id));
      if (pubSnaps[idx]?.exists()) {
        batch.delete(doc(db, 'publicRooms', r.id));
      }
    });
    batch.delete(doc(db, 'floors', floorId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `floors/${floorId}`);
  }
}

export async function createRoom(params: {
  floor: Floor;
  roomNumber: string;
  roomType: RoomType;
  nightlyRate: number;
  capacity: number;
  notes: string;
  uid: string;
  staffUids: string[];
}): Promise<void> {
  const roomId = makeDocId(`room_${params.roomNumber}`);
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeNum = clampStr(params.roomNumber, 20, '101');
  const safeRate = clampNum(params.nightlyRate, 0, 1000000000);
  const safeCap = clampInt(params.capacity, 1, 20);
  const safeFloorNum = clampInt(params.floor.floorNumber, 1, 50);

  const batch = writeBatch(db);
  batch.set(doc(db, 'rooms', roomId), {
    floorId: params.floor.id,
    floorNumber: safeFloorNum,
    buildingId: resolveRecordBuildingId(params.floor.buildingId),
    roomNumber: safeNum,
    roomType: params.roomType,
    nightlyRate: safeRate,
    capacity: safeCap,
    status: 'available' as RoomStatus,
    currentBookingId: '',
    currentGuestName: '',
    notes: clampStr(params.notes, 500),
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'publicRooms', roomId), {
    isPublic: true,
    roomId,
    floorId: params.floor.id,
    floorNumber: safeFloorNum,
    floorName: clampStr(params.floor.name, 100, `ຊັ້ນ ${safeFloorNum}`),
    buildingId: resolveRecordBuildingId(params.floor.buildingId),
    roomNumber: safeNum,
    roomType: params.roomType,
    nightlyRate: safeRate,
    capacity: safeCap,
    status: 'available' as RoomStatus,
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${roomId}`);
  }
}

export async function createBulkRoomsOnFloor(params: {
  floor: Floor;
  roomType: RoomType;
  count: number;
  startRoomNumber?: number;
  nightlyRate: number;
  capacity: number;
  notes?: string;
  existingRoomNumbers: string[];
  uid: string;
  staffUids: string[];
}): Promise<number> {
  const safeCount = clampInt(params.count, 1, 30);
  const safeFloorNum = clampInt(params.floor.floorNumber, 1, 50);
  const safeFloorName = clampStr(params.floor.name, 100, `ຊັ້ນ ${safeFloorNum}`);
  const safeRate = clampNum(params.nightlyRate, 0, 1000000000);
  const safeCap = clampInt(params.capacity, 1, 20);
  const safeNotes = clampStr(params.notes, 500);
  const safeStaff = sanitizeStaffUids(params.staffUids);

  const taken = new Set(params.existingRoomNumbers.map((n) => n.trim().toUpperCase()));
  let candidateNum =
    params.startRoomNumber && Number.isFinite(params.startRoomNumber) && params.startRoomNumber >= 1
      ? Math.round(params.startRoomNumber)
      : safeFloorNum * 100 + 1;

  const batch = writeBatch(db);
  let created = 0;

  while (created < safeCount) {
    const roomNumStr = String(candidateNum);
    candidateNum++;
    if (taken.has(roomNumStr.toUpperCase())) continue;
    taken.add(roomNumStr.toUpperCase());

    const roomId = makeDocId(`room_${roomNumStr}`);
    batch.set(doc(db, 'rooms', roomId), {
      floorId: params.floor.id,
      floorNumber: safeFloorNum,
      buildingId: resolveRecordBuildingId(params.floor.buildingId),
      roomNumber: clampStr(roomNumStr, 20),
      roomType: params.roomType,
      nightlyRate: safeRate,
      capacity: safeCap,
      status: 'available' as RoomStatus,
      currentBookingId: '',
      currentGuestName: '',
      notes: safeNotes,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'publicRooms', roomId), {
      isPublic: true,
      roomId,
      floorId: params.floor.id,
      floorNumber: safeFloorNum,
      floorName: safeFloorName,
      buildingId: resolveRecordBuildingId(params.floor.buildingId),
      roomNumber: clampStr(roomNumStr, 20),
      roomType: params.roomType,
      nightlyRate: safeRate,
      capacity: safeCap,
      status: 'available' as RoomStatus,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created++;
  }

  try {
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/bulk_${params.floor.id}`);
  }
}

export async function updateRoomDetails(
  roomId: string,
  data: {
    roomNumber: string;
    roomType: RoomType;
    nightlyRate: number;
    capacity: number;
    status: RoomStatus;
    notes: string;
  }
): Promise<void> {
  try {
    const safeNum = clampStr(data.roomNumber, 20);
    const safeRate = clampNum(data.nightlyRate, 0, 1000000000);
    const safeCap = clampInt(data.capacity, 1, 20);

    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), {
      roomNumber: safeNum,
      roomType: data.roomType,
      nightlyRate: safeRate,
      capacity: safeCap,
      status: data.status,
      notes: clampStr(data.notes, 500),
      updatedAt: serverTimestamp(),
    });

    const pubRef = doc(db, 'publicRooms', roomId);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      batch.update(pubRef, {
        roomNumber: safeNum,
        roomType: data.roomType,
        nightlyRate: safeRate,
        capacity: safeCap,
        status: data.status,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export async function updateRoomStatus(
  roomId: string,
  status: RoomStatus,
  bookingId = '',
  guestName = ''
): Promise<void> {
  const roomPayload: Record<string, unknown> = {
    status,
    currentBookingId: clampStr(bookingId, 128),
    currentGuestName: clampStr(guestName, 120),
    updatedAt: serverTimestamp(),
  };
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'rooms', roomId), roomPayload);

    const pubRef = doc(db, 'publicRooms', roomId);
    const pubSnap = await getDoc(pubRef).catch(() => null);
    if (pubSnap?.exists()) {
      batch.update(pubRef, {
        status,
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    if (isPermissionDeniedError(error)) {
      try {
        await updateDoc(doc(db, 'rooms', roomId), roomPayload);
      } catch (rmErr) {
        await retryOrThrowRoomUpdateError('updateRoomStatus', roomId, roomPayload, rmErr);
      }

      try {
        const pubSnap = await getDoc(doc(db, 'publicRooms', roomId)).catch(() => null);
        if (pubSnap?.exists()) {
          await updateDoc(doc(db, 'publicRooms', roomId), {
            status,
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // Non-blocking: public storefront sync must not block room status update
      }
      return;
    }
    await logRoomUpdateDiagnostic('updateRoomStatus', roomId, roomPayload);
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${roomId}`);
  }
}

export async function markFloorCleaningAvailable(roomsToClean: Room[]): Promise<number> {
  const cleaning = roomsToClean.filter((r) => r.status === 'cleaning').slice(0, 100);
  if (cleaning.length === 0) return 0;

  try {
    const pubSnaps = await Promise.all(
      cleaning.map((r) => getDoc(doc(db, 'publicRooms', r.id)))
    );
    const batch = writeBatch(db);
    cleaning.forEach((room, idx) => {
      batch.update(doc(db, 'rooms', room.id), {
        status: 'available' as RoomStatus,
        currentBookingId: '',
        currentGuestName: '',
        updatedAt: serverTimestamp(),
      });
      if (pubSnaps[idx]?.exists()) {
        batch.update(doc(db, 'publicRooms', room.id), {
          status: 'available' as RoomStatus,
          updatedAt: serverTimestamp(),
        });
      }
    });
    await batch.commit();
    return cleaning.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'rooms/floor_cleaning_reset');
  }
}

export async function deleteRoom(roomId: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'rooms', roomId));
    const pubRef = doc(db, 'publicRooms', roomId);
    const pubSnap = await getDoc(pubRef);
    if (pubSnap.exists()) {
      batch.delete(pubRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${roomId}`);
  }
}

export async function createBookingWithSync(params: {
  room: Room;
  guestName: string;
  guestPhone: string;
  guestIdNumber: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  nightlyRate: number;
  discountAmount?: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  immediateCheckIn: boolean;
  recordAsCheckedOut?: boolean;
  includeBreakfast?: boolean;
  freeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  freeLunch?: boolean;
  includeDinner?: boolean;
  freeDinner?: boolean;
  notes: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<string> {
  const actorUid = auth.currentUser?.uid || params.uid || '';
  const today = getTodayISO();
  const safeCheckIn = /^\d{4}-\d{2}-\d{2}$/.test(params.checkInDate) ? params.checkInDate : today;
  const safeCheckOut = /^\d{4}-\d{2}-\d{2}$/.test(params.checkOutDate) ? params.checkOutDate : safeCheckIn;
  const bookingId = makeDocId('bk');
  const bookingCode = `TGH-${Date.now().toString().slice(-6)}`;
  const nights = clampInt(calcNights(safeCheckIn, safeCheckOut), 1, 365);
  const rate = clampNum(params.nightlyRate, 0, 1000000000);
  const grossAmount = nights * rate;
  const discountAmount = clampNum(params.discountAmount ?? 0, 0, grossAmount);
  const totalAmount = clampNum(grossAmount - discountAmount, 0, 10000000000);
  const paidAmount = clampNum(params.paidAmount, 0, 10000000000);
  const status: BookingStatus = params.recordAsCheckedOut
    ? 'checked_out'
    : params.immediateCheckIn
      ? 'checked_in'
      : 'confirmed';
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const includeLunchFlag = Boolean(params.includeLunch ?? params.hotelDining);

  const batch = writeBatch(db);

  batch.set(doc(db, 'bookings', bookingId), {
    bookingCode,
    roomId: params.room.id,
    roomNumber: clampStr(params.room.roomNumber, 20, '101'),
    floorId: params.room.floorId,
    floorNumber: clampInt(params.room.floorNumber, 1, 50),
    buildingId: resolveRecordBuildingId(params.room.buildingId),
    guestName: clampStr(params.guestName, 120, 'Guest'),
    guestPhone: clampStr(params.guestPhone, 40),
    guestIdNumber: clampStr(params.guestIdNumber, 60),
    guestsCount: clampInt(params.guestsCount, 1, 20),
    checkInDate: safeCheckIn,
    checkOutDate: safeCheckOut,
    nights,
    nightlyRate: rate,
    extraCharges: 0,
    mealCharges: 0,
    discountAmount,
    totalAmount,
    paidAmount,
    status,
    source: 'direct' as BookingSource,
    includeBreakfast: Boolean(params.includeBreakfast),
    freeBreakfast: Boolean(params.freeBreakfast),
    hotelDining: includeLunchFlag,
    includeLunch: includeLunchFlag,
    freeLunch: Boolean(params.freeLunch),
    includeDinner: Boolean(params.includeDinner),
    freeDinner: Boolean(params.freeDinner),
    notes: clampStr(params.notes, 500),
    staffUids: safeStaff,
    createdByUid: actorUid,
    bookedAt: serverTimestamp(),
    approvedAt: serverTimestamp(),
    ...(params.immediateCheckIn || params.recordAsCheckedOut ? { checkedInAt: serverTimestamp() } : {}),
    ...(params.recordAsCheckedOut ? { checkedOutAt: serverTimestamp() } : {}),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Update room status only for active stays and when room is not occupied by another active guest
  const nextRoomStatus: RoomStatus = params.immediateCheckIn ? 'occupied' : 'reserved';
  const shouldSyncRoom =
    !params.recordAsCheckedOut &&
    (!params.room.currentBookingId ||
      (params.room.status !== 'occupied' && !(params.room.status === 'reserved' && !params.immediateCheckIn)));
  if (shouldSyncRoom) {
    batch.update(doc(db, 'rooms', params.room.id), {
      status: nextRoomStatus,
      currentBookingId: bookingId,
      currentGuestName: clampStr(params.guestName, 120),
      updatedAt: serverTimestamp(),
    });

    const pubSnap = await getDoc(doc(db, 'publicRooms', params.room.id));
    if (pubSnap.exists()) {
      batch.update(doc(db, 'publicRooms', params.room.id), {
        status: nextRoomStatus,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // Emit real-time notification for new booking / check-in
  const notifTitle = params.recordAsCheckedOut
    ? 'ບັນທຶກຂໍ້ມູນແຂກຍ້ອນຫຼັງ (ເຊັກເອົາແລ້ວ)'
    : params.immediateCheckIn
      ? 'ແຈ້ງເຕືອນ: ມີແຂກ Check-In ໃໝ່'
      : safeCheckIn > today
        ? 'ແຈ້ງເຕືອນ: ຈອງຫ້ອງລ່ວງໜ້າ (ເຂົ້າມື້ຖັດໄປ)'
        : 'ແຈ້ງເຕືອນ: ຈອງຫ້ອງ (ເຂົ້າມື້ນີ້)';
  const notifId = makeDocId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    type: 'new_booking',
    title: clampStr(notifTitle, 120),
    message: clampStr(
      `ຫ້ອງ ${params.room.roomNumber} (ຊັ້ນ ${params.room.floorNumber}) · ແຂກ: ${params.guestName} (${params.checkInDate} → ${params.checkOutDate})`,
      400
    ),
    roomId: params.room.id,
    roomNumber: clampStr(params.room.roomNumber, 20),
    floorNumber: clampInt(params.room.floorNumber, 0, 50),
    bookingId,
    onlineRequestId: '',
    read: false,
    staffUids: safeStaff,
    createdByUid: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // If payment > 0 recorded immediately, log income transaction atomically
  if (paidAmount > 0) {
    const txId = makeDocId('tx');
    const isDeposit = !params.immediateCheckIn && paidAmount < totalAmount;
    batch.set(doc(db, 'transactions', txId), {
      type: 'income' as TransactionType,
      category: (isDeposit ? 'deposit' : 'room_charge') as TransactionCategory,
      amount: paidAmount,
      date: getTodayISO(),
      description: clampStr(
        `${isDeposit ? 'ມັດຈຳຫ້ອງ' : 'ຄ່າຫ້ອງພັກ'} ${params.room.roomNumber} (${params.guestName}) [${bookingCode}]`,
        300
      ),
      paymentMethod: params.paymentMethod,
      bookingId,
      roomNumber: clampStr(params.room.roomNumber, 20),
      floorNumber: clampInt(params.room.floorNumber, 0, 50),
      referenceNo: bookingCode,
      buildingId: resolveRecordBuildingId(params.room.buildingId),
      staffUids: safeStaff,
      createdByUid: actorUid,
      createdByName: clampStr(params.userName, 120, 'Staff'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return bookingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookings/${bookingId}`);
  }
}

export async function checkInBooking(
  booking: Booking,
  options?: { adjustCheckInToToday?: boolean }
): Promise<void> {
  const isBootstrappedUser =
    auth.currentUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const [bookingSnap, roomSnap] = await Promise.all([
    getDocFromServer(doc(db, 'bookings', booking.id)).catch(() =>
      getDoc(doc(db, 'bookings', booking.id)).catch(() => null)
    ),
    getDocFromServer(doc(db, 'rooms', booking.roomId)).catch(() =>
      getDoc(doc(db, 'rooms', booking.roomId)).catch(() => null)
    ),
  ]);
  const liveBooking = bookingSnap?.exists() ? (bookingSnap.data() as Record<string, unknown>) : null;
  const liveRoom = roomSnap?.exists() ? (roomSnap.data() as Record<string, unknown>) : null;
  const hasCheckedInAt = Boolean(liveBooking ? liveBooking.checkedInAt != null : booking.checkedInAt);

  const bookingUpdates: Record<string, unknown> = {
    status: 'checked_in' as BookingStatus,
    ...(hasCheckedInAt ? {} : { checkedInAt: serverTimestamp() }),
    updatedAt: serverTimestamp(),
    ...(liveBooking
      ? buildBookingSelfHealPatch(liveBooking, booking, isBootstrappedUser, sanitizeStaffUids(booking.staffUids ?? []))
      : {}),
  };

  if (options?.adjustCheckInToToday) {
    const today = getTodayISO();
    const nextCheckOut =
      booking.checkOutDate > today ? booking.checkOutDate : addDaysISO(today, 1);
    const nextNights = calcNights(today, nextCheckOut);
    const discount = clampNum(booking.discountAmount ?? 0, 0, 10000000000);
    const extra = clampNum(booking.extraCharges ?? 0, 0, 1000000000);
    const nextTotal = clampNum(
      Math.max(0, nextNights * booking.nightlyRate + extra - discount),
      0,
      10000000000
    );
    bookingUpdates.checkInDate = today;
    bookingUpdates.checkOutDate = nextCheckOut;
    bookingUpdates.nights = nextNights;
    bookingUpdates.totalAmount = nextTotal;
  }

  try {
    await updateDoc(doc(db, 'bookings', booking.id), bookingUpdates);
  } catch (error) {
    await retryOrThrowBookingUpdateError(
      'checkInBooking',
      booking.id,
      bookingUpdates,
      error,
      booking
    );
  }

  const roomOccupiedByOther = Boolean(
    liveRoom &&
      liveRoom.status === 'occupied' &&
      typeof liveRoom.currentBookingId === 'string' &&
      liveRoom.currentBookingId &&
      liveRoom.currentBookingId !== booking.id
  );

  if (roomSnap?.exists() && !roomOccupiedByOther) {
    const roomInPayload: Record<string, unknown> = {
      status: 'occupied' as RoomStatus,
      currentBookingId: booking.id,
      currentGuestName: clampStr(booking.guestName, 120),
      updatedAt: serverTimestamp(),
      ...(liveRoom && typeof liveRoom.notes !== 'string' ? { notes: '' } : {}),
    };
    try {
      await updateDoc(doc(db, 'rooms', booking.roomId), roomInPayload);
    } catch (error) {
      await retryOrThrowRoomUpdateError(
        'checkInBooking',
        booking.roomId,
        roomInPayload,
        error,
        booking
      );
    }

    try {
      const pubSnap = await getDoc(doc(db, 'publicRooms', booking.roomId));
      if (pubSnap.exists()) {
        await updateDoc(doc(db, 'publicRooms', booking.roomId), {
          status: 'occupied' as RoomStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking: public storefront cache sync must not block check-in
    }
  }
}

export async function createGroupBookingWithSync(params: {
  rooms: Room[];
  groupName: string;
  guestName: string;
  guestPhone: string;
  guestIdNumber: string;
  guestsPerRoom?: number;
  checkInDate: string;
  checkOutDate: string;
  groupDiscountAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  immediateCheckIn: boolean;
  includeBreakfast?: boolean;
  freeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  freeLunch?: boolean;
  includeDinner?: boolean;
  freeDinner?: boolean;
  notes: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<string> {
  if (params.rooms.length === 0) {
    throw new Error('ກະລຸນາເລືອກຫ້ອງຢ່າງໜ້ອຍ 1 ຫ້ອງ');
  }
  const actorUid = auth.currentUser?.uid || params.uid || '';
  const safeCheckIn = /^\d{4}-\d{2}-\d{2}$/.test(params.checkInDate) ? params.checkInDate : getTodayISO();
  const safeCheckOut = /^\d{4}-\d{2}-\d{2}$/.test(params.checkOutDate) ? params.checkOutDate : safeCheckIn;
  const groupCode = `GRP-${Date.now().toString().slice(-6)}`;
  const safeGroupName = clampStr(params.groupName || params.guestName, 120, 'Group Tour');
  const safeGuestName = clampStr(params.guestName, 120, safeGroupName);
  const nights = clampInt(calcNights(safeCheckIn, safeCheckOut), 1, 365);
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const status: BookingStatus = params.immediateCheckIn ? 'checked_in' : 'confirmed';
  const nextRoomStatus: RoomStatus = params.immediateCheckIn ? 'occupied' : 'reserved';

  const roomGrosses = params.rooms.map((r) => clampNum(r.nightlyRate, 0, 1000000000) * nights);
  const grossTotal = roomGrosses.reduce((sum, g) => sum + g, 0);
  const totalDiscount = clampNum(params.groupDiscountAmount, 0, grossTotal);
  const netTotal = Math.max(0, grossTotal - totalDiscount);
  const totalPaid = clampNum(params.paidAmount, 0, 10000000000);

  // Check publicRooms existence upfront
  const pubChecks = await Promise.all(
    params.rooms.map((r) => getDoc(doc(db, 'publicRooms', r.id)))
  );

  const batch = writeBatch(db);
  let remainingDiscount = totalDiscount;
  let remainingPaid = totalPaid;
  let firstBookingId = '';

  params.rooms.forEach((room, idx) => {
    const isLast = idx === params.rooms.length - 1;
    const gross = roomGrosses[idx];
    const ratio = grossTotal > 0 ? gross / grossTotal : 1 / params.rooms.length;
    const roomDiscount = isLast
      ? clampNum(remainingDiscount, 0, gross)
      : clampNum(Math.round(totalDiscount * ratio), 0, gross);
    remainingDiscount = Math.max(0, remainingDiscount - roomDiscount);

    const roomTotal = clampNum(gross - roomDiscount, 0, 10000000000);
    const roomNetRatio = netTotal > 0 ? roomTotal / netTotal : 1 / params.rooms.length;
    const roomPaid = isLast
      ? clampNum(remainingPaid, 0, 10000000000)
      : clampNum(Math.round(totalPaid * roomNetRatio), 0, 10000000000);
    remainingPaid = Math.max(0, remainingPaid - roomPaid);

    const bookingId = makeDocId(`bk_${idx + 1}`);
    if (!firstBookingId) firstBookingId = bookingId;
    const bookingCode = `${groupCode}-${String(idx + 1).padStart(2, '0')}`;

    const includeLunchFlag = Boolean(params.includeLunch ?? params.hotelDining);
    batch.set(doc(db, 'bookings', bookingId), {
      bookingCode,
      roomId: room.id,
      roomNumber: clampStr(room.roomNumber, 20, '101'),
      floorId: room.floorId,
      floorNumber: clampInt(room.floorNumber, 1, 50),
      buildingId: resolveRecordBuildingId(room.buildingId),
      guestName: clampStr(`${safeGuestName} (${safeGroupName})`, 120),
      guestPhone: clampStr(params.guestPhone, 40),
      guestIdNumber: clampStr(params.guestIdNumber, 60),
      guestsCount: clampInt(params.guestsPerRoom ?? room.capacity, 1, 20),
      checkInDate: safeCheckIn,
      checkOutDate: safeCheckOut,
      nights,
      nightlyRate: clampNum(room.nightlyRate, 0, 1000000000),
      extraCharges: 0,
      mealCharges: 0,
      discountAmount: roomDiscount,
      totalAmount: roomTotal,
      paidAmount: roomPaid,
      status,
      source: 'direct' as BookingSource,
      groupCode,
      groupName: safeGroupName,
      includeBreakfast: Boolean(params.includeBreakfast),
      freeBreakfast: Boolean(params.freeBreakfast),
      hotelDining: includeLunchFlag,
      includeLunch: includeLunchFlag,
      freeLunch: Boolean(params.freeLunch),
      includeDinner: Boolean(params.includeDinner),
      freeDinner: Boolean(params.freeDinner),
      notes: clampStr(
        `[ທົວ ${groupCode}: ${params.rooms.length} ຫ້ອງ${totalDiscount > 0 ? ` · ຫຼຸດລວມ ${totalDiscount}` : ''}] ${params.notes}`.trim(),
        500
      ),
      staffUids: safeStaff,
      createdByUid: actorUid,
      bookedAt: serverTimestamp(),
      approvedAt: serverTimestamp(),
      ...(params.immediateCheckIn ? { checkedInAt: serverTimestamp() } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'rooms', room.id), {
      status: nextRoomStatus,
      currentBookingId: bookingId,
      currentGuestName: clampStr(safeGroupName, 120),
      updatedAt: serverTimestamp(),
    });

    if (pubChecks[idx]?.exists()) {
      batch.update(doc(db, 'publicRooms', room.id), {
        status: nextRoomStatus,
        updatedAt: serverTimestamp(),
      });
    }
  });

  // One combined notification
  const roomListPreview = params.rooms
    .slice(0, 6)
    .map((r) => r.roomNumber)
    .join(', ');
  const notifId = makeDocId('ntf');
  const groupNotifPrefix = params.immediateCheckIn
    ? 'Check-In ທົວ'
    : safeCheckIn > getTodayISO()
      ? 'ຈອງທົວລ່ວງໜ້າ (ເຂົ້າມື້ຖັດໄປ)'
      : 'ຈອງທົວ (ເຂົ້າມື້ນີ້)';
  batch.set(doc(db, 'notifications', notifId), {
    type: 'new_booking',
    title: clampStr(
      `${groupNotifPrefix} / ຫຼາຍຫ້ອງ (${params.rooms.length} ຫ້ອງ)`,
      120
    ),
    message: clampStr(
      `${safeGroupName} (${safeGuestName}) · ຫ້ອງ: ${roomListPreview}${params.rooms.length > 6 ? '...' : ''} (${params.checkInDate} → ${params.checkOutDate})`,
      400
    ),
    roomId: params.rooms[0].id,
    roomNumber: clampStr(params.rooms[0].roomNumber, 20),
    floorNumber: clampInt(params.rooms[0].floorNumber, 0, 50),
    bookingId: firstBookingId,
    onlineRequestId: '',
    read: false,
    staffUids: safeStaff,
    createdByUid: actorUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if (totalPaid > 0) {
    const txId = makeDocId('tx');
    const isDeposit = !params.immediateCheckIn && totalPaid < netTotal;
    batch.set(doc(db, 'transactions', txId), {
      type: 'income' as TransactionType,
      category: (isDeposit ? 'deposit' : 'room_charge') as TransactionCategory,
      amount: totalPaid,
      date: getTodayISO(),
      description: clampStr(
        `${isDeposit ? 'ມັດຈຳທົວ' : 'ຄ່າຫ້ອງທົວ'} ${safeGroupName} (${params.rooms.length} ຫ້ອງ) [${groupCode}]`,
        300
      ),
      paymentMethod: params.paymentMethod,
      bookingId: firstBookingId,
      roomNumber: clampStr(`${params.rooms.length} ຫ້ອງ`, 20),
      floorNumber: clampInt(params.rooms[0].floorNumber, 0, 50),
      referenceNo: groupCode,
      buildingId: resolveRecordBuildingId(params.rooms[0].buildingId),
      staffUids: safeStaff,
      createdByUid: actorUid,
      createdByName: clampStr(params.userName, 120, 'Staff'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return groupCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `bookings/${groupCode}`);
  }
}

export async function addExtraChargeToBooking(params: {
  booking: Booking;
  chargeAmount: number;
  description: string;
  category: TransactionCategory;
  payNow: boolean;
  paymentMethod: PaymentMethod;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<void> {
  const actorUid = auth.currentUser?.uid || params.uid || '';
  const extra = clampNum(params.chargeAmount, 1, 1000000000);
  const newExtraTotal = clampNum(params.booking.extraCharges + extra, 0, 1000000000);
  const discount = clampNum(params.booking.discountAmount ?? 0, 0, 10000000000);
  const newTotal = clampNum(
    Math.max(0, params.booking.nights * params.booking.nightlyRate + newExtraTotal - discount),
    0,
    10000000000
  );
  const newPaid = params.payNow
    ? clampNum(params.booking.paidAmount + extra, 0, 10000000000)
    : params.booking.paidAmount;

  const cleanDesc = clampStr(params.description || 'ຄ່າບໍລິການເພີ່ມເຕີມ', 120);
  const extraTag = `[ຄ່າເສີມ/ປັບໃໝ: ${cleanDesc} | ${extra}]`;
  const mergedNotes = clampStr(
    params.booking.notes ? `${params.booking.notes} ${extraTag}` : extraTag,
    500
  );

  const bookingPayload = {
    extraCharges: newExtraTotal,
    totalAmount: newTotal,
    paidAmount: newPaid,
    notes: mergedNotes,
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'bookings', params.booking.id), bookingPayload);
  } catch (error) {
    await retryOrThrowBookingUpdateError(
      'addExtraChargeToBooking',
      params.booking.id,
      bookingPayload,
      error,
      params.booking
    );
  }

  if (params.payNow) {
    const txId = makeDocId('tx');
    try {
      await setDoc(doc(db, 'transactions', txId), {
        type: 'income' as TransactionType,
        category: params.category,
        amount: extra,
        date: getTodayISO(),
        description: clampStr(
          `ຫ້ອງ ${params.booking.roomNumber}: ${params.description} [${params.booking.bookingCode}]`,
          300
        ),
        paymentMethod: params.paymentMethod,
        bookingId: params.booking.id,
        roomNumber: clampStr(params.booking.roomNumber, 20),
        floorNumber: clampInt(params.booking.floorNumber, 0, 50),
        referenceNo: clampStr(params.booking.bookingCode, 60),
        buildingId: resolveRecordBuildingId(params.booking.buildingId),
        staffUids: sanitizeStaffUids(params.staffUids),
        createdByUid: actorUid,
        createdByName: clampStr(params.userName, 120, 'Staff'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `transactions/${txId}`);
    }
  }
}

function collectBookingRuleIssues(
  bookingId: string,
  liveData: Record<string, unknown> | null,
  payload: Record<string, unknown>,
  docExists: boolean
): string[] {
  const issues: string[] = [];
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(bookingId)) {
    issues.push('booking.id');
  }
  if (!auth.currentUser) {
    issues.push('auth.signed_out');
  } else if (!auth.currentUser.emailVerified) {
    issues.push('auth.email_unverified');
  }
  if (!docExists || !liveData) {
    issues.push('booking.missing_doc');
    return issues;
  }
  const merged: Record<string, unknown> = { ...liveData, ...payload };
  const missingReq = BOOKING_REQUIRED_KEYS.filter((k) => !(k in merged));
  if (missingReq.length > 0) issues.push(`booking.missing_keys:${missingReq.join(',')}`);
  const extraKeys = Object.keys(merged).filter((k) => !BOOKING_ALLOWED_KEYS.has(k));
  if (extraKeys.length > 0) issues.push(`booking.extra_keys:${extraKeys.join(',')}`);

  if (typeof merged.bookingCode !== 'string' || merged.bookingCode.length < 3 || merged.bookingCode.length > 30) {
    issues.push('booking.bookingCode');
  }
  if (typeof merged.roomId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(merged.roomId)) {
    issues.push('booking.roomId');
  }
  if (typeof merged.roomNumber !== 'string' || merged.roomNumber.length < 1 || merged.roomNumber.length > 20) {
    issues.push('booking.roomNumber');
  }
  if (typeof merged.floorId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(merged.floorId)) {
    issues.push('booking.floorId');
  }
  if (typeof merged.floorNumber !== 'number' || !Number.isInteger(merged.floorNumber) || merged.floorNumber < 1 || merged.floorNumber > 50) {
    issues.push('booking.floorNumber');
  }
  if (typeof merged.guestName !== 'string' || merged.guestName.length < 1 || merged.guestName.length > 120) {
    issues.push('booking.guestName');
  }
  if (merged.guestPhone !== null && (typeof merged.guestPhone !== 'string' || merged.guestPhone.length > 40)) {
    issues.push('booking.guestPhone');
  }
  if (merged.guestIdNumber !== null && (typeof merged.guestIdNumber !== 'string' || merged.guestIdNumber.length > 60)) {
    issues.push('booking.guestIdNumber');
  }
  if (typeof merged.guestsCount !== 'number' || !Number.isInteger(merged.guestsCount) || merged.guestsCount < 1 || merged.guestsCount > 20) {
    issues.push('booking.guestsCount');
  }
  if (typeof merged.checkInDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(merged.checkInDate)) {
    issues.push('booking.checkInDate');
  }
  if (typeof merged.checkOutDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(merged.checkOutDate)) {
    issues.push('booking.checkOutDate');
  }
  if (typeof merged.nights !== 'number' || !Number.isInteger(merged.nights) || merged.nights < 1 || merged.nights > 365) {
    issues.push('booking.nights');
  }
  if (typeof merged.nightlyRate !== 'number' || !Number.isFinite(merged.nightlyRate) || merged.nightlyRate < 0 || merged.nightlyRate > 1000000000) {
    issues.push('booking.nightlyRate');
  }
  if (typeof merged.extraCharges !== 'number' || !Number.isFinite(merged.extraCharges) || merged.extraCharges < 0 || merged.extraCharges > 1000000000) {
    issues.push('booking.extraCharges');
  }
  if ('mealCharges' in merged && merged.mealCharges !== null && (typeof merged.mealCharges !== 'number' || !Number.isFinite(merged.mealCharges) || merged.mealCharges < 0 || merged.mealCharges > 1000000000)) {
    issues.push('booking.mealCharges');
  }
  if ('discountAmount' in merged && merged.discountAmount !== null && (typeof merged.discountAmount !== 'number' || !Number.isFinite(merged.discountAmount) || merged.discountAmount < 0 || merged.discountAmount > 10000000000)) {
    issues.push('booking.discountAmount');
  }
  if (typeof merged.totalAmount !== 'number' || !Number.isFinite(merged.totalAmount) || merged.totalAmount < 0 || merged.totalAmount > 10000000000) {
    issues.push('booking.totalAmount');
  }
  if (typeof merged.paidAmount !== 'number' || !Number.isFinite(merged.paidAmount) || merged.paidAmount < 0 || merged.paidAmount > 10000000000) {
    issues.push('booking.paidAmount');
  }
  if (typeof merged.status !== 'string' || !['confirmed', 'checked_in', 'checked_out', 'cancelled'].includes(merged.status)) {
    issues.push('booking.status');
  }
  if ('source' in merged && merged.source !== null && (typeof merged.source !== 'string' || !['direct', 'online'].includes(merged.source))) {
    issues.push('booking.source');
  }
  if ('groupCode' in merged && merged.groupCode !== null && (typeof merged.groupCode !== 'string' || merged.groupCode.length > 30)) {
    issues.push('booking.groupCode');
  }
  if ('groupName' in merged && merged.groupName !== null && (typeof merged.groupName !== 'string' || merged.groupName.length > 120)) {
    issues.push('booking.groupName');
  }
  for (const boolKey of [
    'includeBreakfast',
    'freeBreakfast',
    'hotelDining',
    'includeLunch',
    'freeLunch',
    'includeDinner',
    'freeDinner',
    'diningChecklistClosed',
  ] as const) {
    if (boolKey in merged && merged[boolKey] !== null && typeof merged[boolKey] !== 'boolean') {
      issues.push(`booking.${boolKey}`);
    }
  }
  if (
    'diningGuestNames' in merged &&
    merged.diningGuestNames !== null &&
    (!Array.isArray(merged.diningGuestNames) ||
      merged.diningGuestNames.length > 20 ||
      (merged.diningGuestNames.length > 0 &&
        (typeof merged.diningGuestNames[0] !== 'string' || merged.diningGuestNames[0].length > 60)))
  ) {
    issues.push('booking.diningGuestNames');
  }
  if (
    'diningExemptGuests' in merged &&
    merged.diningExemptGuests !== null &&
    (!Array.isArray(merged.diningExemptGuests) ||
      merged.diningExemptGuests.length > 20 ||
      (merged.diningExemptGuests.length > 0 &&
        (typeof merged.diningExemptGuests[0] !== 'string' || merged.diningExemptGuests[0].length > 60)))
  ) {
    issues.push('booking.diningExemptGuests');
  }
  if (merged.notes !== null && (typeof merged.notes !== 'string' || merged.notes.length > 500)) {
    issues.push('booking.notes');
  }
  if (!Array.isArray(merged.staffUids) || merged.staffUids.length > 20 || (merged.staffUids.length > 0 && typeof merged.staffUids[0] !== 'string')) {
    issues.push('booking.staffUids');
  }
  if (typeof merged.createdByUid !== 'string' || merged.createdByUid.length < 1 || merged.createdByUid.length > 128) {
    issues.push('booking.createdByUid');
  }
  if ('bookedAt' in merged && merged.bookedAt !== null && !isFirestoreTimestampLike(merged.bookedAt)) {
    issues.push('booking.bookedAt');
  }
  if ('approvedAt' in merged && merged.approvedAt !== null && !isFirestoreTimestampLike(merged.approvedAt)) {
    issues.push('booking.approvedAt');
  }
  if ('checkedInAt' in merged && merged.checkedInAt !== null && !isFirestoreTimestampLike(merged.checkedInAt)) {
    issues.push('booking.checkedInAt');
  }
  if ('checkedOutAt' in merged && merged.checkedOutAt !== null && !isFirestoreTimestampLike(merged.checkedOutAt)) {
    issues.push('booking.checkedOutAt');
  }
  if (!isFirestoreTimestampLike(liveData.createdAt)) {
    issues.push('booking.createdAt');
  }
  if (liveData.checkedOutAt != null && 'checkedOutAt' in payload) {
    issues.push('booking.checkedOutAt_immutable');
  }
  return issues;
}

function collectRoomRuleIssues(
  roomId: string,
  liveData: Record<string, unknown> | null,
  payload: Record<string, unknown>,
  docExists: boolean
): string[] {
  const issues: string[] = [];
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    issues.push('room.id');
  }
  if (!auth.currentUser) {
    issues.push('auth.signed_out');
  } else if (!auth.currentUser.emailVerified) {
    issues.push('auth.email_unverified');
  }
  if (!docExists || !liveData) {
    issues.push('room.missing_doc');
    return issues;
  }
  const merged: Record<string, unknown> = { ...liveData, ...payload };
  const missingReq = ROOM_REQUIRED_KEYS.filter((k) => !(k in merged));
  if (missingReq.length > 0) issues.push(`room.missing_keys:${missingReq.join(',')}`);
  const extraKeys = Object.keys(merged).filter((k) => !ROOM_ALLOWED_KEYS.has(k));
  if (extraKeys.length > 0) issues.push(`room.extra_keys:${extraKeys.join(',')}`);

  if (typeof merged.floorId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(merged.floorId)) {
    issues.push('room.floorId');
  }
  if (typeof merged.floorNumber !== 'number' || !Number.isInteger(merged.floorNumber) || merged.floorNumber < 1 || merged.floorNumber > 50) {
    issues.push('room.floorNumber');
  }
  if (typeof merged.roomNumber !== 'string' || merged.roomNumber.length < 1 || merged.roomNumber.length > 20) {
    issues.push('room.roomNumber');
  }
  if (typeof merged.roomType !== 'string' || !/^[a-zA-Z0-9_-]{1,40}$/.test(merged.roomType)) {
    issues.push('room.roomType');
  }
  if (typeof merged.nightlyRate !== 'number' || !Number.isFinite(merged.nightlyRate) || merged.nightlyRate < 0 || merged.nightlyRate > 1000000000) {
    issues.push('room.nightlyRate');
  }
  if (typeof merged.capacity !== 'number' || !Number.isInteger(merged.capacity) || merged.capacity < 1 || merged.capacity > 20) {
    issues.push('room.capacity');
  }
  if (typeof merged.status !== 'string' || !['available', 'occupied', 'reserved', 'cleaning', 'maintenance'].includes(merged.status)) {
    issues.push('room.status');
  }
  if (typeof merged.currentBookingId !== 'string' || merged.currentBookingId.length > 128) {
    issues.push('room.currentBookingId');
  }
  if (typeof merged.currentGuestName !== 'string' || merged.currentGuestName.length > 120) {
    issues.push('room.currentGuestName');
  }
  if (merged.notes !== null && (typeof merged.notes !== 'string' || merged.notes.length > 500)) {
    issues.push('room.notes');
  }
  if (!Array.isArray(merged.staffUids) || merged.staffUids.length > 20 || (merged.staffUids.length > 0 && typeof merged.staffUids[0] !== 'string')) {
    issues.push('room.staffUids');
  }
  if (typeof merged.createdByUid !== 'string' || merged.createdByUid.length < 1 || merged.createdByUid.length > 128) {
    issues.push('room.createdByUid');
  }
  if (!isFirestoreTimestampLike(liveData.createdAt)) {
    issues.push('room.createdAt');
  }
  return issues;
}

function collectTransactionRuleIssues(
  txId: string,
  txData: Record<string, unknown>
): string[] {
  const issues: string[] = [];
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(txId)) {
    issues.push('tx.id');
  }
  if (!auth.currentUser) {
    issues.push('auth.signed_out');
  } else if (!auth.currentUser.emailVerified) {
    issues.push('auth.email_unverified');
  }
  const missingReq = TRANSACTION_REQUIRED_KEYS.filter((k) => !(k in txData));
  if (missingReq.length > 0) issues.push(`tx.missing_keys:${missingReq.join(',')}`);
  const extraKeys = Object.keys(txData).filter((k) => !TRANSACTION_ALLOWED_KEYS.has(k));
  if (extraKeys.length > 0) issues.push(`tx.extra_keys:${extraKeys.join(',')}`);
  if (txData.type !== 'income' && txData.type !== 'expense') issues.push('tx.type');
  if (typeof txData.category !== 'string' || !VALID_TRANSACTION_CATEGORIES.has(txData.category)) {
    issues.push('tx.category');
  }
  if (typeof txData.amount !== 'number' || !Number.isFinite(txData.amount) || txData.amount <= 0 || txData.amount > 10000000000) {
    issues.push('tx.amount');
  }
  if (typeof txData.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(txData.date)) {
    issues.push('tx.date');
  }
  if (typeof txData.description !== 'string' || txData.description.length < 1 || txData.description.length > 300) {
    issues.push('tx.description');
  }
  if (typeof txData.paymentMethod !== 'string' || !['cash', 'bank_transfer', 'card'].includes(txData.paymentMethod)) {
    issues.push('tx.paymentMethod');
  }
  if (typeof txData.bookingId !== 'string' || txData.bookingId.length > 128) {
    issues.push('tx.bookingId');
  }
  if (typeof txData.roomNumber !== 'string' || txData.roomNumber.length > 20) {
    issues.push('tx.roomNumber');
  }
  if (typeof txData.floorNumber !== 'number' || !Number.isInteger(txData.floorNumber) || txData.floorNumber < 0 || txData.floorNumber > 50) {
    issues.push('tx.floorNumber');
  }
  if (typeof txData.referenceNo !== 'string' || txData.referenceNo.length > 60) {
    issues.push('tx.referenceNo');
  }
  if (!Array.isArray(txData.staffUids) || txData.staffUids.length > 20 || (txData.staffUids.length > 0 && typeof txData.staffUids[0] !== 'string')) {
    issues.push('tx.staffUids');
  }
  if (typeof txData.createdByUid !== 'string' || txData.createdByUid.length < 1 || txData.createdByUid.length > 128 || txData.createdByUid !== auth.currentUser?.uid) {
    issues.push('tx.createdByUid');
  }
  if (typeof txData.createdByName !== 'string' || txData.createdByName.length < 1 || txData.createdByName.length > 120) {
    issues.push('tx.createdByName');
  }
  return issues;
}

function isPermissionDeniedError(err: unknown): boolean {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return (
    code === 'permission-denied' ||
    msg.includes('Missing or insufficient permissions') ||
    msg.includes('PERMISSION_DENIED')
  );
}

function buildBookingSelfHealPatch(
  liveBooking: Record<string, unknown>,
  fallbackBooking: Booking | null,
  isBootstrappedUser: boolean,
  safeStaff: string[]
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (typeof liveBooking.guestPhone !== 'string' || liveBooking.guestPhone.length > 40) {
    patch.guestPhone = clampStr(
      typeof liveBooking.guestPhone === 'string'
        ? liveBooking.guestPhone
        : fallbackBooking?.guestPhone,
      40
    );
  }
  if (typeof liveBooking.guestIdNumber !== 'string' || liveBooking.guestIdNumber.length > 60) {
    patch.guestIdNumber = clampStr(
      typeof liveBooking.guestIdNumber === 'string'
        ? liveBooking.guestIdNumber
        : fallbackBooking?.guestIdNumber,
      60
    );
  }
  if (typeof liveBooking.notes !== 'string' || liveBooking.notes.length > 500) {
    patch.notes = clampStr(
      typeof liveBooking.notes === 'string' ? liveBooking.notes : fallbackBooking?.notes,
      500
    );
  }
  if (
    typeof liveBooking.guestName !== 'string' ||
    liveBooking.guestName.length < 1 ||
    liveBooking.guestName.length > 120
  ) {
    patch.guestName = clampStr(
      typeof liveBooking.guestName === 'string'
        ? liveBooking.guestName
        : fallbackBooking?.guestName,
      120,
      'Guest'
    );
  }
  if (
    typeof liveBooking.guestsCount !== 'number' ||
    !Number.isInteger(liveBooking.guestsCount) ||
    liveBooking.guestsCount < 1 ||
    liveBooking.guestsCount > 20
  ) {
    patch.guestsCount = clampInt(
      typeof liveBooking.guestsCount === 'number'
        ? liveBooking.guestsCount
        : fallbackBooking?.guestsCount ?? 1,
      1,
      20
    );
  }
  if (
    typeof liveBooking.checkInDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(liveBooking.checkInDate)
  ) {
    patch.checkInDate =
      fallbackBooking?.checkInDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackBooking.checkInDate)
        ? fallbackBooking.checkInDate
        : getTodayISO();
  }
  if (
    typeof liveBooking.checkOutDate !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(liveBooking.checkOutDate)
  ) {
    patch.checkOutDate =
      fallbackBooking?.checkOutDate && /^\d{4}-\d{2}-\d{2}$/.test(fallbackBooking.checkOutDate)
        ? fallbackBooking.checkOutDate
        : getTodayISO();
  }
  if (
    typeof liveBooking.nights !== 'number' ||
    !Number.isInteger(liveBooking.nights) ||
    liveBooking.nights < 1 ||
    liveBooking.nights > 365
  ) {
    patch.nights = clampInt(
      typeof liveBooking.nights === 'number'
        ? liveBooking.nights
        : fallbackBooking?.nights ?? 1,
      1,
      365
    );
  }
  if (
    typeof liveBooking.nightlyRate !== 'number' ||
    !Number.isFinite(liveBooking.nightlyRate) ||
    liveBooking.nightlyRate < 0 ||
    liveBooking.nightlyRate > 1000000000
  ) {
    patch.nightlyRate = clampNum(
      typeof liveBooking.nightlyRate === 'number'
        ? liveBooking.nightlyRate
        : fallbackBooking?.nightlyRate ?? 0,
      0,
      1000000000
    );
  }
  if (
    typeof liveBooking.extraCharges !== 'number' ||
    !Number.isFinite(liveBooking.extraCharges) ||
    liveBooking.extraCharges < 0 ||
    liveBooking.extraCharges > 1000000000
  ) {
    patch.extraCharges = clampNum(
      typeof liveBooking.extraCharges === 'number'
        ? liveBooking.extraCharges
        : fallbackBooking?.extraCharges ?? 0,
      0,
      1000000000
    );
  }
  if (
    'mealCharges' in liveBooking &&
    liveBooking.mealCharges !== null &&
    (typeof liveBooking.mealCharges !== 'number' ||
      !Number.isFinite(liveBooking.mealCharges) ||
      liveBooking.mealCharges < 0 ||
      liveBooking.mealCharges > 1000000000)
  ) {
    patch.mealCharges = clampNum(
      typeof liveBooking.mealCharges === 'number'
        ? liveBooking.mealCharges
        : fallbackBooking?.mealCharges ?? 0,
      0,
      1000000000
    );
  }
  if (
    'discountAmount' in liveBooking &&
    liveBooking.discountAmount !== null &&
    (typeof liveBooking.discountAmount !== 'number' ||
      !Number.isFinite(liveBooking.discountAmount) ||
      liveBooking.discountAmount < 0 ||
      liveBooking.discountAmount > 10000000000)
  ) {
    patch.discountAmount = clampNum(
      typeof liveBooking.discountAmount === 'number'
        ? liveBooking.discountAmount
        : fallbackBooking?.discountAmount ?? 0,
      0,
      10000000000
    );
  }
  if (
    typeof liveBooking.totalAmount !== 'number' ||
    !Number.isFinite(liveBooking.totalAmount) ||
    liveBooking.totalAmount < 0 ||
    liveBooking.totalAmount > 10000000000
  ) {
    patch.totalAmount = clampNum(
      typeof liveBooking.totalAmount === 'number'
        ? liveBooking.totalAmount
        : fallbackBooking?.totalAmount ?? 0,
      0,
      10000000000
    );
  }
  if (
    typeof liveBooking.paidAmount !== 'number' ||
    !Number.isFinite(liveBooking.paidAmount) ||
    liveBooking.paidAmount < 0 ||
    liveBooking.paidAmount > 10000000000
  ) {
    patch.paidAmount = clampNum(
      typeof liveBooking.paidAmount === 'number'
        ? liveBooking.paidAmount
        : fallbackBooking?.paidAmount ?? 0,
      0,
      10000000000
    );
  }
  for (const boolKey of [
    'includeBreakfast',
    'freeBreakfast',
    'hotelDining',
    'includeLunch',
    'freeLunch',
    'includeDinner',
    'freeDinner',
    'diningChecklistClosed',
  ] as const) {
    if (
      boolKey in liveBooking &&
      liveBooking[boolKey] !== null &&
      typeof liveBooking[boolKey] !== 'boolean'
    ) {
      patch[boolKey] = Boolean(liveBooking[boolKey]);
    }
  }
  if (
    'diningGuestNames' in liveBooking &&
    liveBooking.diningGuestNames !== null &&
    (!Array.isArray(liveBooking.diningGuestNames) ||
      liveBooking.diningGuestNames.length > 20 ||
      liveBooking.diningGuestNames.some(
        (n) => typeof n !== 'string' || n.length === 0 || n.length > 60
      ))
  ) {
    patch.diningGuestNames = Array.isArray(liveBooking.diningGuestNames)
      ? liveBooking.diningGuestNames
          .map((n) => clampStr(String(n ?? ''), 60))
          .filter(Boolean)
          .slice(0, 20)
      : [];
  }
  if (
    'diningExemptGuests' in liveBooking &&
    liveBooking.diningExemptGuests !== null &&
    (!Array.isArray(liveBooking.diningExemptGuests) ||
      liveBooking.diningExemptGuests.length > 20 ||
      liveBooking.diningExemptGuests.some(
        (n) => typeof n !== 'string' || n.length === 0 || n.length > 60
      ))
  ) {
    patch.diningExemptGuests = Array.isArray(liveBooking.diningExemptGuests)
      ? liveBooking.diningExemptGuests
          .map((n) => clampStr(String(n ?? ''), 60))
          .filter(Boolean)
          .slice(0, 20)
      : [];
  }
  if (
    isBootstrappedUser &&
    (!Array.isArray(liveBooking.staffUids) ||
      liveBooking.staffUids.length > 20 ||
      liveBooking.staffUids.some((u) => typeof u !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(u)))
  ) {
    patch.staffUids = safeStaff;
  }

  return patch;
}

async function isCurrentUserAdminActor(): Promise<boolean> {
  const user = auth.currentUser;
  if (!user) return false;
  if ((user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const userSnap = await getDocFromServer(doc(db, 'users', user.uid)).catch(() => null);
  return Boolean(userSnap?.exists() && userSnap.data()?.role === 'admin');
}

function buildRoomSelfHealPatch(
  liveRoom: Record<string, unknown>,
  fallbackBooking: Booking | null,
  isAdminActor: boolean,
  safeStaff: string[]
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (typeof liveRoom.notes !== 'string' || liveRoom.notes.length > 500) {
    patch.notes = clampStr(typeof liveRoom.notes === 'string' ? liveRoom.notes : '', 500);
  }
  if (typeof liveRoom.currentBookingId !== 'string' || liveRoom.currentBookingId.length > 128) {
    patch.currentBookingId = clampStr(
      typeof liveRoom.currentBookingId === 'string' ? liveRoom.currentBookingId : '',
      128
    );
  }
  if (typeof liveRoom.currentGuestName !== 'string' || liveRoom.currentGuestName.length > 120) {
    patch.currentGuestName = clampStr(
      typeof liveRoom.currentGuestName === 'string' ? liveRoom.currentGuestName : '',
      120
    );
  }

  if (isAdminActor) {
    if (
      typeof liveRoom.roomNumber !== 'string' ||
      liveRoom.roomNumber.length < 1 ||
      liveRoom.roomNumber.length > 20
    ) {
      patch.roomNumber = clampStr(
        typeof liveRoom.roomNumber === 'string'
          ? liveRoom.roomNumber
          : fallbackBooking?.roomNumber,
        20,
        '101'
      );
    }
    if (
      typeof liveRoom.roomType !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,40}$/.test(liveRoom.roomType)
    ) {
      patch.roomType = 'standard';
    }
    if (
      typeof liveRoom.nightlyRate !== 'number' ||
      !Number.isFinite(liveRoom.nightlyRate) ||
      liveRoom.nightlyRate < 0 ||
      liveRoom.nightlyRate > 1000000000
    ) {
      patch.nightlyRate = clampNum(
        typeof liveRoom.nightlyRate === 'number'
          ? liveRoom.nightlyRate
          : fallbackBooking?.nightlyRate ?? 0,
        0,
        1000000000
      );
    }
    if (
      typeof liveRoom.capacity !== 'number' ||
      !Number.isInteger(liveRoom.capacity) ||
      liveRoom.capacity < 1 ||
      liveRoom.capacity > 20
    ) {
      patch.capacity = clampInt(
        typeof liveRoom.capacity === 'number'
          ? liveRoom.capacity
          : fallbackBooking?.guestsCount ?? 2,
        1,
        20
      );
    }
    if (
      !Array.isArray(liveRoom.staffUids) ||
      liveRoom.staffUids.length > 20 ||
      liveRoom.staffUids.some((u) => typeof u !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(u))
    ) {
      patch.staffUids = safeStaff;
    }
  }

  return patch;
}

async function resolveShouldResetRoomOnCancel(
  liveRoom: Record<string, unknown> | null,
  roomExists: boolean,
  targetBookingId: string
): Promise<boolean> {
  if (!roomExists || !liveRoom) return false;
  const currentId = typeof liveRoom.currentBookingId === 'string' ? liveRoom.currentBookingId : '';
  if (!currentId || currentId === targetBookingId) return true;
  const linkedSnap = await getDoc(doc(db, 'bookings', currentId)).catch(() => null);
  if (!linkedSnap?.exists()) return true;
  const linkedStatus = linkedSnap.data()?.status;
  return linkedStatus === 'cancelled' || linkedStatus === 'checked_out';
}

async function getSafeAuthRoleSummary(): Promise<string> {
  const user = auth.currentUser;
  if (!user) return 'auth:none';
  const [tokRes, userSnap] = await Promise.all([
    user.getIdTokenResult().catch(() => null),
    getDocFromServer(doc(db, 'users', user.uid)).catch(() => null),
  ]);
  const tokV = tokRes?.claims?.email_verified;
  const boot =
    (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const userRole = userSnap?.exists() ? String(userSnap.data()?.role ?? 'unknown') : 'missing';
  return `auth:v=${user.emailVerified},tokV=${String(tokV)},boot=${boot ? 1 : 0},userRole=${userRole}`;
}

async function retryOrThrowBookingUpdateError(
  fnName: string,
  bookingId: string,
  payload: Record<string, unknown>,
  error: unknown,
  fallbackBooking: Booking | null = null
): Promise<void> {
  await logBookingUpdateDiagnostic(fnName, bookingId, payload);

  let finalErr: unknown = error;
  let serverExists = false;
  let serverData: Record<string, unknown> | null = null;
  let effectivePayload = payload;

  if (isPermissionDeniedError(error)) {
    const [serverSnap, isAdminActor] = await Promise.all([
      getDocFromServer(doc(db, 'bookings', bookingId)).catch(() => null),
      isCurrentUserAdminActor(),
    ]);
    serverExists = Boolean(serverSnap?.exists());
    serverData = serverExists && serverSnap ? (serverSnap.data() as Record<string, unknown>) : null;

    if (serverData) {
      const safeStaff = sanitizeStaffUids(
        fallbackBooking?.staffUids ??
          (Array.isArray(serverData.staffUids)
            ? serverData.staffUids.filter((u): u is string => typeof u === 'string')
            : [])
      );
      const healPatch = buildBookingSelfHealPatch(
        serverData,
        fallbackBooking,
        isAdminActor,
        safeStaff
      );
      const retryPayload: Record<string, unknown> = { ...healPatch, ...payload };
      if ('checkedInAt' in retryPayload && serverData.checkedInAt != null) {
        delete retryPayload.checkedInAt;
      }
      if ('checkedOutAt' in retryPayload && serverData.checkedOutAt != null) {
        delete retryPayload.checkedOutAt;
      }

      const payloadChanged =
        Object.keys(retryPayload).length !== Object.keys(payload).length ||
        Object.keys(retryPayload).some((k) => !(k in payload)) ||
        Object.keys(payload).some((k) => !(k in retryPayload));

      if (payloadChanged) {
        effectivePayload = retryPayload;
        try {
          await updateDoc(doc(db, 'bookings', bookingId), retryPayload);
          return;
        } catch (retryErr) {
          finalErr = retryErr;
        }
      }
    }
  }

  const bkIssues = serverData
    ? collectBookingRuleIssues(bookingId, serverData, effectivePayload, serverExists)
    : [];
  const bkAudit = serverData ? buildSafeDocAudit(serverData, effectivePayload) : 'no_server_doc';
  const exStatus = serverData ? String(serverData.status ?? 'none') : 'none';
  const pKeys = Object.keys(effectivePayload).join(',');
  const authSummary = await getSafeAuthRoleSummary();
  const baseMsg = finalErr instanceof Error ? finalErr.message : String(finalErr);
  const detail = bkIssues.length > 0 ? bkIssues.join('; ') : `serverAudit:${bkAudit}`;
  handleFirestoreError(
    new Error(`${baseMsg} [${authSummary}; fn=${fnName}; exStatus=${exStatus}; pKeys=${pKeys}; ${detail}]`),
    OperationType.UPDATE,
    `bookings/${bookingId}`
  );
}

async function retryOrThrowRoomUpdateError(
  fnName: string,
  roomId: string,
  payload: Record<string, unknown>,
  error: unknown,
  fallbackBooking: Booking | null = null
): Promise<void> {
  await logRoomUpdateDiagnostic(fnName, roomId, payload);

  let finalErr: unknown = error;
  let serverExists = false;
  let serverData: Record<string, unknown> | null = null;
  let effectivePayload = payload;

  if (isPermissionDeniedError(error)) {
    const [serverSnap, isAdminActor] = await Promise.all([
      getDocFromServer(doc(db, 'rooms', roomId)).catch(() => null),
      isCurrentUserAdminActor(),
    ]);
    serverExists = Boolean(serverSnap?.exists());
    serverData = serverExists && serverSnap ? (serverSnap.data() as Record<string, unknown>) : null;

    if (serverData) {
      const safeStaff = sanitizeStaffUids(
        fallbackBooking?.staffUids ??
          (Array.isArray(serverData.staffUids)
            ? serverData.staffUids.filter((u): u is string => typeof u === 'string')
            : [])
      );
      const healPatch = buildRoomSelfHealPatch(
        serverData,
        fallbackBooking,
        isAdminActor,
        safeStaff
      );
      const retryPayload: Record<string, unknown> = { ...healPatch, ...payload };

      const payloadChanged =
        Object.keys(retryPayload).length !== Object.keys(payload).length ||
        Object.keys(retryPayload).some((k) => !(k in payload)) ||
        Object.keys(payload).some((k) => !(k in retryPayload));

      if (payloadChanged) {
        effectivePayload = retryPayload;
        try {
          await updateDoc(doc(db, 'rooms', roomId), retryPayload);
          return;
        } catch (retryErr) {
          finalErr = retryErr;
        }
      }
    }
  }

  const rmIssues = serverData
    ? collectRoomRuleIssues(roomId, serverData, effectivePayload, serverExists)
    : [];
  const rmAudit = serverData ? buildSafeDocAudit(serverData, effectivePayload) : 'no_server_doc';
  const authSummary = await getSafeAuthRoleSummary();
  const baseMsg = finalErr instanceof Error ? finalErr.message : String(finalErr);
  const detail = rmIssues.length > 0 ? rmIssues.join('; ') : `serverAudit:${rmAudit}`;
  handleFirestoreError(
    new Error(`${baseMsg} [${authSummary}; fn=${fnName}; ${detail}]`),
    OperationType.UPDATE,
    `rooms/${roomId}`
  );
}

function buildBookingCheckoutPayload(params: {
  booking: Booking;
  liveBooking: Record<string, unknown> | null;
  newPaid: number;
  safeStaff: string[];
  isBootstrappedUser: boolean;
}): Record<string, unknown> {
  const { booking, liveBooking, newPaid, safeStaff, isBootstrappedUser } = params;
  const hasExistingCheckedOutAt = Boolean(
    liveBooking ? liveBooking.checkedOutAt != null : booking.checkedOutAt
  );

  const healPatch = liveBooking
    ? buildBookingSelfHealPatch(liveBooking, booking, isBootstrappedUser, safeStaff)
    : {};

  return {
    ...healPatch,
    status: 'checked_out' as BookingStatus,
    paidAmount: newPaid,
    ...(hasExistingCheckedOutAt ? {} : { checkedOutAt: serverTimestamp() }),
    updatedAt: serverTimestamp(),
  };
}

export async function checkOutBookingAndSettle(params: {
  booking: Booking;
  settlementAmount: number;
  paymentMethod: PaymentMethod;
  markRoomCleaning: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<void> {
  const actorUid = auth.currentUser?.uid || params.uid || '';
  const isBootstrappedUser =
    auth.currentUser?.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
  const safePaymentMethod: PaymentMethod = (['cash', 'bank_transfer', 'card'] as const).includes(
    params.paymentMethod
  )
    ? params.paymentMethod
    : 'cash';

  const [bookingSnap, roomSnap] = await Promise.all([
    getDoc(doc(db, 'bookings', params.booking.id)).catch(() => null),
    getDoc(doc(db, 'rooms', params.booking.roomId)).catch(() => null),
  ]);
  const bookingExists = Boolean(bookingSnap?.exists());
  const liveBooking = bookingExists && bookingSnap
    ? (bookingSnap.data() as Record<string, unknown>)
    : null;
  const roomExists = Boolean(roomSnap?.exists());
  const liveRoom = roomExists && roomSnap
    ? (roomSnap.data() as Record<string, unknown>)
    : null;

  const livePaid =
    typeof liveBooking?.paidAmount === 'number' && Number.isFinite(liveBooking.paidAmount)
      ? liveBooking.paidAmount
      : params.booking.paidAmount;
  const settle = clampNum(params.settlementAmount, 0, 10000000000);
  const newPaid = clampNum(livePaid + settle, 0, 10000000000);
  const nextStatus: RoomStatus = params.markRoomCleaning ? 'cleaning' : 'available';
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeRef = clampStr(params.booking.bookingCode, 60);
  const alreadyCheckedOut =
    (typeof liveBooking?.status === 'string' ? liveBooking.status : params.booking.status) ===
    'checked_out';
  const shouldUpdateBooking = !alreadyCheckedOut || settle > 0;
  const shouldResetRoom = Boolean(
    roomExists &&
      (!liveRoom?.currentBookingId || liveRoom.currentBookingId === params.booking.id)
  );

  const checkoutPayload = buildBookingCheckoutPayload({
    booking: params.booking,
    liveBooking,
    newPaid,
    safeStaff,
    isBootstrappedUser,
  });

  const roomOutPayload: Record<string, unknown> = {
    status: nextStatus,
    currentBookingId: '',
    currentGuestName: '',
    updatedAt: serverTimestamp(),
    ...(liveRoom && (typeof liveRoom.notes !== 'string' || liveRoom.notes.length > 500)
      ? { notes: clampStr(typeof liveRoom.notes === 'string' ? liveRoom.notes : '', 500) }
      : {}),
  };

  if (liveRoom && isBootstrappedUser) {
    if (
      typeof liveRoom.roomNumber !== 'string' ||
      liveRoom.roomNumber.length < 1 ||
      liveRoom.roomNumber.length > 20
    ) {
      roomOutPayload.roomNumber = clampStr(params.booking.roomNumber, 20, '101');
    }
    if (
      typeof liveRoom.roomType !== 'string' ||
      !/^[a-zA-Z0-9_-]{1,40}$/.test(liveRoom.roomType)
    ) {
      roomOutPayload.roomType = 'standard';
    }
    if (
      typeof liveRoom.nightlyRate !== 'number' ||
      !Number.isFinite(liveRoom.nightlyRate) ||
      liveRoom.nightlyRate < 0 ||
      liveRoom.nightlyRate > 1000000000
    ) {
      roomOutPayload.nightlyRate = clampNum(params.booking.nightlyRate, 0, 1000000000);
    }
    if (
      typeof liveRoom.capacity !== 'number' ||
      !Number.isInteger(liveRoom.capacity) ||
      liveRoom.capacity < 1 ||
      liveRoom.capacity > 20
    ) {
      roomOutPayload.capacity = clampInt(params.booking.guestsCount, 1, 20);
    }
    if (
      !Array.isArray(liveRoom.staffUids) ||
      liveRoom.staffUids.length > 20 ||
      (liveRoom.staffUids.length > 0 && typeof liveRoom.staffUids[0] !== 'string')
    ) {
      roomOutPayload.staffUids = safeStaff;
    }
  }

  const batch = writeBatch(db);
  let hasBatchOps = false;
  let mealTxId: string | null = null;
  let mealTxPayload: Record<string, unknown> | null = null;
  let roomTxId: string | null = null;
  let roomTxPayload: Record<string, unknown> | null = null;

  if (shouldUpdateBooking) {
    batch.update(doc(db, 'bookings', params.booking.id), checkoutPayload);
    hasBatchOps = true;

    if (settle > 0) {
      const mealPoolSource =
        typeof liveBooking?.mealCharges === 'number' && Number.isFinite(liveBooking.mealCharges)
          ? liveBooking.mealCharges
          : params.booking.mealCharges ?? 0;
      const unpaidMealPool = clampNum(mealPoolSource, 0, settle);
      const roomPortion = clampNum(Math.max(0, settle - unpaidMealPool), 0, 10000000000);
      const todayStr = getTodayISO();

      if (unpaidMealPool > 0) {
        mealTxId = makeDocId('tx_meal');
        mealTxPayload = {
          type: 'income' as TransactionType,
          category: 'breakfast_dining' as TransactionCategory,
          amount: unpaidMealPool,
          date: todayStr,
          description: clampStr(
            `ຊຳລະຄ່າອາຫານ Check-Out ຫ້ອງ ${params.booking.roomNumber} (${params.booking.guestName}) [${params.booking.bookingCode}]`,
            300,
            'Meal checkout settlement'
          ),
          paymentMethod: safePaymentMethod,
          bookingId: params.booking.id,
          roomNumber: clampStr(params.booking.roomNumber, 20),
          floorNumber: clampInt(params.booking.floorNumber, 0, 50),
          referenceNo: safeRef,
          buildingId: resolveRecordBuildingId(params.booking.buildingId),
          staffUids: safeStaff,
          createdByUid: actorUid,
          createdByName: clampStr(params.userName, 120, 'Staff'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'transactions', mealTxId), mealTxPayload);
      }

      if (roomPortion > 0) {
        roomTxId = makeDocId('tx');
        roomTxPayload = {
          type: 'income' as TransactionType,
          category: 'room_charge' as TransactionCategory,
          amount: roomPortion,
          date: todayStr,
          description: clampStr(
            `ຊຳລະຄ່າຫ້ອງ Check-Out ຫ້ອງ ${params.booking.roomNumber} (${params.booking.guestName}) [${params.booking.bookingCode}]`,
            300,
            'Room checkout settlement'
          ),
          paymentMethod: safePaymentMethod,
          bookingId: params.booking.id,
          roomNumber: clampStr(params.booking.roomNumber, 20),
          floorNumber: clampInt(params.booking.floorNumber, 0, 50),
          referenceNo: safeRef,
          buildingId: resolveRecordBuildingId(params.booking.buildingId),
          staffUids: safeStaff,
          createdByUid: actorUid,
          createdByName: clampStr(params.userName, 120, 'Staff'),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        batch.set(doc(db, 'transactions', roomTxId), roomTxPayload);
      }
    }
  }

  if (shouldResetRoom) {
    batch.update(doc(db, 'rooms', params.booking.roomId), roomOutPayload);
    hasBatchOps = true;
  }

  if (hasBatchOps) {
    try {
      await batch.commit();
    } catch (batchError) {
      await Promise.all([
        shouldUpdateBooking
          ? logBookingUpdateDiagnostic('checkOutBookingAndSettle', params.booking.id, checkoutPayload)
          : Promise.resolve(),
        shouldResetRoom
          ? logRoomUpdateDiagnostic('checkOutBookingAndSettle', params.booking.roomId, roomOutPayload)
          : Promise.resolve(),
      ]);

      // If batch was denied permissions, execute each pending operation individually
      // so valid writes unblock immediately and any single failing rule/doc is pinpointed accurately.
      if (isPermissionDeniedError(batchError)) {
        if (shouldUpdateBooking) {
          try {
            await updateDoc(doc(db, 'bookings', params.booking.id), checkoutPayload);
          } catch (bkErr) {
            let finalBkErr: unknown = bkErr;
            let resolvedOnRetry = false;
            const serverSnap = await getDocFromServer(doc(db, 'bookings', params.booking.id)).catch(
              () => null
            );
            const serverExists = Boolean(serverSnap?.exists());
            const serverData =
              serverExists && serverSnap ? (serverSnap.data() as Record<string, unknown>) : null;
            const serverPaid =
              typeof serverData?.paidAmount === 'number' && Number.isFinite(serverData.paidAmount)
                ? clampNum(serverData.paidAmount + settle, 0, 10000000000)
                : newPaid;
            const serverPayload = buildBookingCheckoutPayload({
              booking: params.booking,
              liveBooking: serverData,
              newPaid: serverPaid,
              safeStaff,
              isBootstrappedUser,
            });

            if (serverData && serverData.status === 'checked_out') {
              resolvedOnRetry = true;
            } else if (serverData) {
              const payloadChanged =
                Object.keys(serverPayload).length !== Object.keys(checkoutPayload).length ||
                Object.keys(serverPayload).some((k) => !(k in checkoutPayload)) ||
                Object.keys(checkoutPayload).some((k) => !(k in serverPayload));
              if (payloadChanged) {
                try {
                  await updateDoc(doc(db, 'bookings', params.booking.id), serverPayload);
                  resolvedOnRetry = true;
                } catch (retryErr) {
                  finalBkErr = retryErr;
                }
              }
            }

            if (!resolvedOnRetry) {
              const auditData = serverData ?? liveBooking;
              const auditExists = serverData ? serverExists : bookingExists;
              const auditPayload = serverData ? serverPayload : checkoutPayload;
              const bkIssues = collectBookingRuleIssues(
                params.booking.id,
                auditData,
                auditPayload,
                auditExists
              );
              const bkAudit = buildSafeDocAudit(auditData, auditPayload);
              const authSummary = await getSafeAuthRoleSummary();
              const msg = finalBkErr instanceof Error ? finalBkErr.message : String(finalBkErr);
              const suffix = bkIssues.length > 0 ? bkIssues.join('; ') : `serverAudit:${bkAudit}`;
              handleFirestoreError(
                new Error(`${msg} [${authSummary}; fn=checkOutBookingAndSettle; ${suffix}]`),
                OperationType.UPDATE,
                `bookings/${params.booking.id}`
              );
            }
          }
        }

        if (shouldResetRoom) {
          try {
            await updateDoc(doc(db, 'rooms', params.booking.roomId), roomOutPayload);
          } catch (rmErr) {
            await retryOrThrowRoomUpdateError(
              'checkOutBookingAndSettle',
              params.booking.roomId,
              roomOutPayload,
              rmErr,
              params.booking
            );
          }
        }

        if (mealTxId && mealTxPayload) {
          try {
            await setDoc(doc(db, 'transactions', mealTxId), mealTxPayload);
          } catch (mTxErr) {
            const mIssues = collectTransactionRuleIssues(mealTxId, mealTxPayload);
            const mAudit = buildSafeDocAudit(mealTxPayload);
            const msg = mTxErr instanceof Error ? mTxErr.message : String(mTxErr);
            const suffix = mIssues.length > 0 ? mIssues.join('; ') : `audit:${mAudit}`;
            handleFirestoreError(
              new Error(`${msg} [${suffix}]`),
              OperationType.CREATE,
              `transactions/${mealTxId}`
            );
          }
        }

        if (roomTxId && roomTxPayload) {
          try {
            await setDoc(doc(db, 'transactions', roomTxId), roomTxPayload);
          } catch (rTxErr) {
            const rIssues = collectTransactionRuleIssues(roomTxId, roomTxPayload);
            const rAudit = buildSafeDocAudit(roomTxPayload);
            const msg = rTxErr instanceof Error ? rTxErr.message : String(rTxErr);
            const suffix = rIssues.length > 0 ? rIssues.join('; ') : `audit:${rAudit}`;
            handleFirestoreError(
              new Error(`${msg} [${suffix}]`),
              OperationType.CREATE,
              `transactions/${roomTxId}`
            );
          }
        }
      } else {
        const bookingIssues = !alreadyCheckedOut
          ? collectBookingRuleIssues(params.booking.id, liveBooking, checkoutPayload, bookingExists)
          : [];
        const roomIssues = roomExists
          ? collectRoomRuleIssues(params.booking.roomId, liveRoom, roomOutPayload, roomExists)
          : [];
        const mealTxIssues =
          mealTxId && mealTxPayload ? collectTransactionRuleIssues(mealTxId, mealTxPayload) : [];
        const roomTxIssues =
          roomTxId && roomTxPayload ? collectTransactionRuleIssues(roomTxId, roomTxPayload) : [];

        let failingOp = OperationType.UPDATE;
        let failingPath = alreadyCheckedOut
          ? `rooms/${params.booking.roomId}`
          : `bookings/${params.booking.id}`;

        if (bookingIssues.length > 0) {
          failingOp = OperationType.UPDATE;
          failingPath = `bookings/${params.booking.id}`;
        } else if (roomIssues.length > 0) {
          failingOp = OperationType.UPDATE;
          failingPath = `rooms/${params.booking.roomId}`;
        } else if (mealTxIssues.length > 0 && mealTxId) {
          failingOp = OperationType.CREATE;
          failingPath = `transactions/${mealTxId}`;
        } else if (roomTxIssues.length > 0 && roomTxId) {
          failingOp = OperationType.CREATE;
          failingPath = `transactions/${roomTxId}`;
        }

        const diagTags = [...bookingIssues, ...roomIssues, ...mealTxIssues, ...roomTxIssues];
        const baseMsg = batchError instanceof Error ? batchError.message : String(batchError);
        const enrichedError =
          diagTags.length > 0 ? new Error(`${baseMsg} [${diagTags.join('; ')}]`) : batchError;

        handleFirestoreError(enrichedError, failingOp, failingPath);
      }
    }
  }

  // Sync public storefront room availability (non-blocking)
  if (shouldResetRoom) {
    try {
      const pubSnap = await getDoc(doc(db, 'publicRooms', params.booking.roomId));
      if (pubSnap.exists()) {
        await updateDoc(doc(db, 'publicRooms', params.booking.roomId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking: public storefront cache sync must not block Check-Out
    }
  }

  // Emit real-time checkout notification (non-blocking)
  if (!alreadyCheckedOut) {
    try {
      const notifId = makeDocId('ntf');
      await setDoc(doc(db, 'notifications', notifId), {
        type: 'checkout',
        title: 'ແຈ້ງເຕືອນ: ມີຫ້ອງອອກ (Check-Out)',
        message: clampStr(
          `ຫ້ອງ ${params.booking.roomNumber} (ຊັ້ນ ${params.booking.floorNumber}) · ແຂກ ${params.booking.guestName} ໄດ້ Check-Out ແລ້ວ (${params.markRoomCleaning ? 'ລໍຖ້າອະນາໄມ' : 'ຫ້ອງວ່າງ'})`,
          400
        ),
        roomId: params.booking.roomId,
        roomNumber: clampStr(params.booking.roomNumber, 20),
        floorNumber: clampInt(params.booking.floorNumber, 0, 50),
        bookingId: params.booking.id,
        onlineRequestId: '',
        read: false,
        staffUids: safeStaff,
        createdByUid: actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking: alert creation failure must not block Check-Out
    }
  }
}

export async function cancelBooking(booking: Booking): Promise<void> {
  const [bookingSnap, roomSnap] = await Promise.all([
    getDoc(doc(db, 'bookings', booking.id)).catch(() => null),
    getDoc(doc(db, 'rooms', booking.roomId)).catch(() => null),
  ]);
  const liveBooking = bookingSnap?.exists() ? (bookingSnap.data() as Record<string, unknown>) : null;
  const roomExists = Boolean(roomSnap?.exists());
  const liveRoom = roomExists && roomSnap ? (roomSnap.data() as Record<string, unknown>) : null;

  if (bookingSnap?.exists() && liveBooking?.status !== 'cancelled') {
    const cancelPayload: Record<string, unknown> = {
      status: 'cancelled' as BookingStatus,
      updatedAt: serverTimestamp(),
      ...(liveBooking && typeof liveBooking.guestPhone !== 'string'
        ? { guestPhone: clampStr(booking.guestPhone, 40) }
        : {}),
      ...(liveBooking && typeof liveBooking.guestIdNumber !== 'string'
        ? { guestIdNumber: clampStr(booking.guestIdNumber, 60) }
        : {}),
      ...(liveBooking && typeof liveBooking.notes !== 'string'
        ? { notes: clampStr(booking.notes, 500) }
        : {}),
    };
    try {
      await updateDoc(doc(db, 'bookings', booking.id), cancelPayload);
    } catch (error) {
      await retryOrThrowBookingUpdateError('cancelBooking', booking.id, cancelPayload, error, booking);
    }
  }

  const shouldResetRoom = await resolveShouldResetRoomOnCancel(liveRoom, roomExists, booking.id);
  if (shouldResetRoom) {
    const roomCancelPayload: Record<string, unknown> = {
      status: 'available' as RoomStatus,
      currentBookingId: '',
      currentGuestName: '',
      updatedAt: serverTimestamp(),
      ...(liveRoom && typeof liveRoom.notes !== 'string' ? { notes: '' } : {}),
    };
    try {
      await updateDoc(doc(db, 'rooms', booking.roomId), roomCancelPayload);
    } catch (error) {
      await retryOrThrowRoomUpdateError(
        'cancelBooking',
        booking.roomId,
        roomCancelPayload,
        error,
        booking
      );
    }

    try {
      const pubSnap = await getDoc(doc(db, 'publicRooms', booking.roomId));
      if (pubSnap.exists()) {
        await updateDoc(doc(db, 'publicRooms', booking.roomId), {
          status: 'available' as RoomStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking
    }
  }

  // Sync linked onlineBooking & reply if booking came from online
  if (booking.source === 'online') {
    try {
      const linkedSnap = await getDocs(
        query(collection(db, 'onlineBookings'), where('bookingId', '==', booking.id))
      );
      const batch = writeBatch(db);
      for (const d of linkedSnap.docs) {
        batch.update(d.ref, {
          status: 'cancelled',
          replyMessage: 'ການຈອງຖືກຍົກເລີກແລ້ວ.',
          updatedAt: serverTimestamp(),
        });
        const repRef = doc(db, 'onlineBookingReplies', d.id);
        const repSnap = await getDoc(repRef);
        if (repSnap.exists()) {
          batch.update(repRef, {
            status: 'cancelled',
            replyMessage: 'ການຈອງຖືກຍົກເລີກແລ້ວ.',
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (!linkedSnap.empty) {
        await batch.commit();
      }
    } catch {
      // Non-blocking
    }
  }
}

export async function cancelBookingWithPenaltyAndRefund(params: {
  booking: Booking;
  penaltyAmount: number;
  refundAmount: number;
  extraPenaltyCollected?: number;
  paymentMethod: PaymentMethod;
  reason?: string;
  markRoomCleaning?: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<void> {
  const actorUid = auth.currentUser?.uid || params.uid || '';
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const origPaid = clampNum(params.booking.paidAmount, 0, 10000000000);
  const penalty = clampNum(params.penaltyAmount, 0, 10000000000);
  const refund = clampNum(params.refundAmount, 0, origPaid);
  const extraCollect = clampNum(params.extraPenaltyCollected ?? 0, 0, 10000000000);
  const netRetained = clampNum(Math.max(0, origPaid - refund + extraCollect), 0, 10000000000);
  const nextStatus: RoomStatus = params.markRoomCleaning ? 'cleaning' : 'available';
  const cleanReason = clampStr(params.reason || 'ແຂກຂໍຍ້າຍບ່ອນພັກ / ຍົກເລີກກ່ອນເຂົ້າພັກ', 160);
  const cancelNote = `[ຍົກເລີກ: ປັບໃໝ ${penalty.toLocaleString()} · ສົ່ງຄືນ ${refund.toLocaleString()} · ${cleanReason}]`;
  const mergedNotes = clampStr(
    params.booking.notes ? `${params.booking.notes} | ${cancelNote}` : cancelNote,
    500
  );

  const [bookingSnap, roomSnap] = await Promise.all([
    getDoc(doc(db, 'bookings', params.booking.id)).catch(() => null),
    getDoc(doc(db, 'rooms', params.booking.roomId)).catch(() => null),
  ]);
  const liveBooking = bookingSnap?.exists() ? (bookingSnap.data() as Record<string, unknown>) : null;
  const roomExists = Boolean(roomSnap?.exists());
  const liveRoom = roomExists && roomSnap ? (roomSnap.data() as Record<string, unknown>) : null;

  if (bookingSnap?.exists()) {
    const cancelPenaltyPayload: Record<string, unknown> = {
      status: 'cancelled' as BookingStatus,
      totalAmount: penalty,
      paidAmount: netRetained,
      notes: mergedNotes,
      updatedAt: serverTimestamp(),
      ...(liveBooking && typeof liveBooking.guestPhone !== 'string'
        ? { guestPhone: clampStr(params.booking.guestPhone, 40) }
        : {}),
      ...(liveBooking && typeof liveBooking.guestIdNumber !== 'string'
        ? { guestIdNumber: clampStr(params.booking.guestIdNumber, 60) }
        : {}),
    };
    try {
      await updateDoc(doc(db, 'bookings', params.booking.id), cancelPenaltyPayload);
    } catch (error) {
      await retryOrThrowBookingUpdateError(
        'cancelBookingWithPenaltyAndRefund',
        params.booking.id,
        cancelPenaltyPayload,
        error,
        params.booking
      );
    }
  }

  const shouldResetRoom = await resolveShouldResetRoomOnCancel(
    liveRoom,
    roomExists,
    params.booking.id
  );
  if (shouldResetRoom) {
    const roomPenaltyPayload: Record<string, unknown> = {
      status: nextStatus,
      currentBookingId: '',
      currentGuestName: '',
      updatedAt: serverTimestamp(),
      ...(liveRoom && typeof liveRoom.notes !== 'string' ? { notes: '' } : {}),
    };
    try {
      await updateDoc(doc(db, 'rooms', params.booking.roomId), roomPenaltyPayload);
    } catch (error) {
      await retryOrThrowRoomUpdateError(
        'cancelBookingWithPenaltyAndRefund',
        params.booking.roomId,
        roomPenaltyPayload,
        error,
        params.booking
      );
    }
  }

  const todayStr = getTodayISO();
  const safeRef = clampStr(params.booking.bookingCode, 60);
  if (refund > 0) {
    const refundTxId = makeDocId('tx_ref');
    try {
      await setDoc(doc(db, 'transactions', refundTxId), {
        type: 'expense' as TransactionType,
        category: 'other_expense' as TransactionCategory,
        customCategoryLabel: 'ສົ່ງເງິນຄືນແຂກຍົກເລີກ',
        amount: refund,
        date: todayStr,
        description: clampStr(
          `ສົ່ງເງິນຄືນແຂກຍົກເລີກ ຫ້ອງ ${params.booking.roomNumber} (${params.booking.guestName}) · ປັບໃໝ ${penalty.toLocaleString()} [${params.booking.bookingCode}]`,
          300
        ),
        paymentMethod: params.paymentMethod,
        bookingId: params.booking.id,
        roomNumber: clampStr(params.booking.roomNumber, 20),
        floorNumber: clampInt(params.booking.floorNumber, 0, 50),
        referenceNo: safeRef,
        buildingId: resolveRecordBuildingId(params.booking.buildingId),
        staffUids: safeStaff,
        createdByUid: actorUid,
        createdByName: clampStr(params.userName, 120, 'Staff'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `transactions/${refundTxId}`);
    }
  }

  if (extraCollect > 0) {
    const penaltyTxId = makeDocId('tx_pen');
    try {
      await setDoc(doc(db, 'transactions', penaltyTxId), {
        type: 'income' as TransactionType,
        category: 'services' as TransactionCategory,
        customCategoryLabel: 'ຄ່າປັບໃໝຍົກເລີກຫ້ອງ',
        amount: extraCollect,
        date: todayStr,
        description: clampStr(
          `ຄ່າປັບໃໝຍົກເລີກ ຫ້ອງ ${params.booking.roomNumber} (${params.booking.guestName}) [${params.booking.bookingCode}]`,
          300
        ),
        paymentMethod: params.paymentMethod,
        bookingId: params.booking.id,
        roomNumber: clampStr(params.booking.roomNumber, 20),
        floorNumber: clampInt(params.booking.floorNumber, 0, 50),
        referenceNo: safeRef,
        buildingId: resolveRecordBuildingId(params.booking.buildingId),
        staffUids: safeStaff,
        createdByUid: actorUid,
        createdByName: clampStr(params.userName, 120, 'Staff'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `transactions/${penaltyTxId}`);
    }
  }

  if (shouldResetRoom) {
    try {
      const pubSnap = await getDoc(doc(db, 'publicRooms', params.booking.roomId));
      if (pubSnap.exists()) {
        await updateDoc(doc(db, 'publicRooms', params.booking.roomId), {
          status: nextStatus,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Non-blocking
    }
  }

  if (params.booking.source === 'online') {
    try {
      const linkedSnap = await getDocs(
        query(collection(db, 'onlineBookings'), where('bookingId', '==', params.booking.id))
      );
      const batch = writeBatch(db);
      for (const d of linkedSnap.docs) {
        batch.update(d.ref, {
          status: 'cancelled',
          replyMessage: clampStr(`ຍົກເລີກການພັກ (${cleanReason})`, 500),
          updatedAt: serverTimestamp(),
        });
        const repRef = doc(db, 'onlineBookingReplies', d.id);
        const repSnap = await getDoc(repRef);
        if (repSnap.exists()) {
          batch.update(repRef, {
            status: 'cancelled',
            replyMessage: clampStr(`ຍົກເລີກການພັກ (${cleanReason})`, 500),
            updatedAt: serverTimestamp(),
          });
        }
      }
      if (!linkedSnap.empty) {
        await batch.commit();
      }
    } catch {
      // Non-blocking
    }
  }

  try {
    const notifId = makeDocId('ntf');
    await setDoc(doc(db, 'notifications', notifId), {
      type: 'checkout',
      title: 'ແຈ້ງເຕືອນ: ຍົກເລີກຫ້ອງ (ປັບໃໝ / ສົ່ງເງິນຄືນ)',
      message: clampStr(
        `ຫ້ອງ ${params.booking.roomNumber} · ${params.booking.guestName} ຍົກເລີກ (${cleanReason}) · ປັບໃໝ ${penalty.toLocaleString()} · ສົ່ງຄືນ ${refund.toLocaleString()}`,
        400
      ),
      roomId: params.booking.roomId,
      roomNumber: clampStr(params.booking.roomNumber, 20),
      floorNumber: clampInt(params.booking.floorNumber, 0, 50),
      bookingId: params.booking.id,
      onlineRequestId: '',
      read: false,
      staffUids: safeStaff,
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking
  }
}

function generateCancelToken(): string {
  const partA = Math.random().toString(36).slice(2, 10);
  const partB = Math.random().toString(36).slice(2, 10);
  return `tk_${partA}${partB}`.slice(0, 32);
}

export async function updateBookingMeals(
  bookingId: string,
  meals: {
    includeBreakfast?: boolean;
    freeBreakfast?: boolean;
    hotelDining?: boolean;
    includeLunch?: boolean;
    freeLunch?: boolean;
    includeDinner?: boolean;
    freeDinner?: boolean;
  }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (meals.includeBreakfast !== undefined) {
    payload.includeBreakfast = Boolean(meals.includeBreakfast);
  }
  if (meals.freeBreakfast !== undefined) {
    payload.freeBreakfast = Boolean(meals.freeBreakfast);
  }
  if (meals.includeLunch !== undefined || meals.hotelDining !== undefined) {
    const includeLunchFlag = Boolean(meals.includeLunch ?? meals.hotelDining);
    payload.hotelDining = includeLunchFlag;
    payload.includeLunch = includeLunchFlag;
  }
  if (meals.freeLunch !== undefined) {
    payload.freeLunch = Boolean(meals.freeLunch);
  }
  if (meals.includeDinner !== undefined) {
    payload.includeDinner = Boolean(meals.includeDinner);
  }
  if (meals.freeDinner !== undefined) {
    payload.freeDinner = Boolean(meals.freeDinner);
  }
  try {
    await updateDoc(doc(db, 'bookings', bookingId), payload);
  } catch (error) {
    await retryOrThrowBookingUpdateError('updateBookingMeals', bookingId, payload, error);
  }
}

export async function setBookingDiningChecklistClosed(
  bookingId: string,
  closed: boolean
): Promise<void> {
  const payload = {
    diningChecklistClosed: Boolean(closed),
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'bookings', bookingId), payload);
  } catch (error) {
    await retryOrThrowBookingUpdateError('setBookingDiningChecklistClosed', bookingId, payload, error);
  }
}

export async function updateBookingDetails(
  booking: Booking,
  updates: {
    guestName: string;
    guestPhone: string;
    guestIdNumber: string;
    guestsCount: number;
    checkInDate: string;
    checkOutDate: string;
    nightlyRate: number;
    extraCharges: number;
    discountAmount: number;
    paidAmount: number;
    includeBreakfast?: boolean;
    freeBreakfast?: boolean;
    includeLunch?: boolean;
    freeLunch?: boolean;
    includeDinner?: boolean;
    freeDinner?: boolean;
    notes: string;
  }
): Promise<void> {
  const safeCheckIn = /^\d{4}-\d{2}-\d{2}$/.test(updates.checkInDate)
    ? updates.checkInDate
    : booking.checkInDate;
  const safeCheckOut = /^\d{4}-\d{2}-\d{2}$/.test(updates.checkOutDate)
    ? updates.checkOutDate
    : booking.checkOutDate;
  const nights = clampInt(calcNights(safeCheckIn, safeCheckOut), 1, 365);
  const safeRate = clampNum(updates.nightlyRate, 0, 1000000000);
  const safeExtra = clampNum(updates.extraCharges, 0, 1000000000);
  const gross = nights * safeRate + safeExtra;
  const safeDiscount = clampNum(updates.discountAmount, 0, gross);
  const totalAmount = clampNum(Math.max(0, gross - safeDiscount), 0, 10000000000);
  const safePaid = clampNum(updates.paidAmount, 0, 10000000000);
  const safeGuestName = clampStr(updates.guestName, 120, booking.guestName);
  const includeLunchFlag = Boolean(updates.includeLunch);

  const detailsPayload = {
    guestName: safeGuestName,
    guestPhone: clampStr(updates.guestPhone, 40),
    guestIdNumber: clampStr(updates.guestIdNumber, 60),
    guestsCount: clampInt(updates.guestsCount, 1, 20),
    checkInDate: safeCheckIn,
    checkOutDate: safeCheckOut,
    nights,
    nightlyRate: safeRate,
    extraCharges: safeExtra,
    discountAmount: safeDiscount,
    totalAmount,
    paidAmount: safePaid,
    includeBreakfast: Boolean(updates.includeBreakfast),
    freeBreakfast: Boolean(updates.freeBreakfast),
    hotelDining: includeLunchFlag,
    includeLunch: includeLunchFlag,
    freeLunch: Boolean(updates.freeLunch),
    includeDinner: Boolean(updates.includeDinner),
    freeDinner: Boolean(updates.freeDinner),
    notes: clampStr(updates.notes, 500),
    updatedAt: serverTimestamp(),
  };

  try {
    await updateDoc(doc(db, 'bookings', booking.id), detailsPayload);
  } catch (error) {
    await retryOrThrowBookingUpdateError(
      'updateBookingDetails',
      booking.id,
      detailsPayload,
      error,
      booking
    );
  }

  if (booking.status === 'confirmed' || booking.status === 'checked_in') {
    const roomRef = doc(db, 'rooms', booking.roomId);
    const roomSnap = await getDoc(roomRef).catch(() => null);
    if (roomSnap?.exists() && roomSnap.data().currentBookingId === booking.id) {
      const roomGuestPayload = {
        currentGuestName: safeGuestName,
        updatedAt: serverTimestamp(),
      };
      try {
        await updateDoc(roomRef, roomGuestPayload);
      } catch (error) {
        await retryOrThrowRoomUpdateError(
          'updateBookingDetails',
          booking.roomId,
          roomGuestPayload,
          error,
          booking
        );
      }
    }
  }
}

export async function updateBookingDiningGuests(
  bookingId: string,
  diningGuestNames: string[],
  diningExemptGuests: string[]
): Promise<void> {
  const safeNames = diningGuestNames
    .map((n) => clampStr(n, 60))
    .filter(Boolean)
    .slice(0, 20);
  const safeExempt = diningExemptGuests
    .map((n) => clampStr(n, 60))
    .filter(Boolean)
    .slice(0, 20);
  const guestsPayload = {
    diningGuestNames: safeNames,
    diningExemptGuests: safeExempt,
    updatedAt: serverTimestamp(),
  };
  try {
    await updateDoc(doc(db, 'bookings', bookingId), guestsPayload);
  } catch (error) {
    await retryOrThrowBookingUpdateError('updateBookingDiningGuests', bookingId, guestsPayload, error);
  }
}

export async function recordRoomMealServed(params: {
  booking: Booking;
  mealType: MealType;
  unitPrice: number;
  isFree: boolean;
  guestsCount?: number;
  paidGuestsCount?: number;
  dinerNames?: string[];
  date?: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<string> {
  const logId = makeDocId('meal');
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeDate = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getTodayISO();
  const count = clampInt(params.guestsCount ?? params.booking.guestsCount, 1, 20);
  const safePaidCount = params.isFree
    ? 0
    : clampInt(params.paidGuestsCount ?? count, 0, 20);
  const safeUnit = clampNum(params.unitPrice, 0, 100000000);
  const charge = params.isFree || safePaidCount === 0
    ? 0
    : clampNum(safeUnit * safePaidCount, 0, 1000000000);
  const safeDiners = (params.dinerNames ?? [])
    .map((n) => clampStr(n, 60))
    .filter(Boolean)
    .slice(0, 20);

  const batch = writeBatch(db);
  batch.set(doc(db, 'mealLogs', logId), {
    bookingId: params.booking.id,
    roomId: params.booking.roomId,
    roomNumber: clampStr(params.booking.roomNumber, 20),
    guestName: clampStr(params.booking.guestName, 120, 'Guest'),
    guestsCount: count,
    paidGuestsCount: safePaidCount,
    ...(safeDiners.length > 0 ? { dinerNames: safeDiners } : {}),
    date: safeDate,
    mealType: params.mealType,
    unitPrice: safeUnit,
    isFree: Boolean(params.isFree || safePaidCount === 0),
    totalCharge: charge,
    servedByUid: auth.currentUser?.uid || params.uid || '',
    servedByName: clampStr(params.userName, 120, 'Staff'),
    staffUids: safeStaff,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let mealBookingPayload: Record<string, unknown> | null = null;
  if (charge > 0) {
    const newExtra = clampNum((params.booking.extraCharges ?? 0) + charge, 0, 1000000000);
    const newMealCharges = clampNum((params.booking.mealCharges ?? 0) + charge, 0, 1000000000);
    const discount = clampNum(params.booking.discountAmount ?? 0, 0, 10000000000);
    const newTotal = clampNum(
      Math.max(0, params.booking.nights * params.booking.nightlyRate + newExtra - discount),
      0,
      10000000000
    );
    mealBookingPayload = {
      extraCharges: newExtra,
      mealCharges: newMealCharges,
      totalAmount: newTotal,
      updatedAt: serverTimestamp(),
    };
    batch.update(doc(db, 'bookings', params.booking.id), mealBookingPayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    let diagTag = '';
    if (mealBookingPayload) {
      await logBookingUpdateDiagnostic('recordRoomMealServed', params.booking.id, mealBookingPayload);
      const serverSnap = await getDocFromServer(doc(db, 'bookings', params.booking.id)).catch(() => null);
      const sData = serverSnap?.exists() ? (serverSnap.data() as Record<string, unknown>) : null;
      const issues = sData
        ? collectBookingRuleIssues(params.booking.id, sData, mealBookingPayload, true)
        : ['booking.missing_doc'];
      const audit = sData ? buildSafeDocAudit(sData, mealBookingPayload) : 'no_server_doc';
      const authSummary = await getSafeAuthRoleSummary();
      diagTag = ` [${authSummary}; fn=recordRoomMealServed; ${issues.length > 0 ? issues.join('; ') : `serverAudit:${audit}`}]`;
    } else {
      const authSummary = await getSafeAuthRoleSummary();
      diagTag = ` [${authSummary}; fn=recordRoomMealServed; mealLogOnly]`;
    }
    const baseMsg = error instanceof Error ? error.message : String(error);
    handleFirestoreError(
      new Error(`${baseMsg}${diagTag}`),
      mealBookingPayload ? OperationType.WRITE : OperationType.CREATE,
      mealBookingPayload ? `bookings/${params.booking.id}` : `mealLogs/${logId}`
    );
  }

  return logId;
}

export async function saveRoomMealPortions(params: {
  booking: Booking;
  existingLog?: MealLog | null;
  mealType: MealType;
  date: string;
  guestsCount: number;
  paidGuestsCount: number;
  dinerNames: string[];
  unitPrice: number;
  isFree: boolean;
  uid: string;
  userName: string;
  staffUids: string[];
  diningGuestNames?: string[];
  diningExemptGuests?: string[];
}): Promise<void> {
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getTodayISO();
  const totalDiners = Math.max(0, Math.min(20, Math.round(params.guestsCount)));
  const safePaidCount = params.isFree ? 0 : Math.max(0, Math.min(20, Math.round(params.paidGuestsCount)));
  const safeUnit = clampNum(params.unitPrice, 0, 100000000);
  const safeDiners = params.dinerNames
    .map((n) => clampStr(n, 60))
    .filter(Boolean)
    .slice(0, 20);

  const oldCharge = params.existingLog
    ? params.existingLog.isFree
      ? 0
      : clampNum(params.existingLog.totalCharge ?? 0, 0, 1000000000)
    : 0;
  const newCharge =
    totalDiners > 0 && !params.isFree && safePaidCount > 0
      ? clampNum(safeUnit * safePaidCount, 0, 1000000000)
      : 0;
  const chargeDelta = newCharge - oldCharge;

  const batch = writeBatch(db);
  let hasBatchOps = false;
  let newLogId: string | null = null;

  if (params.existingLog) {
    batch.delete(doc(db, 'mealLogs', params.existingLog.id));
    hasBatchOps = true;
  }

  if (totalDiners > 0) {
    newLogId = makeDocId('meal');
    batch.set(doc(db, 'mealLogs', newLogId), {
      bookingId: params.booking.id,
      roomId: params.booking.roomId,
      roomNumber: clampStr(params.booking.roomNumber, 20),
      guestName: clampStr(params.booking.guestName, 120, 'Guest'),
      guestsCount: totalDiners,
      paidGuestsCount: safePaidCount,
      ...(safeDiners.length > 0 ? { dinerNames: safeDiners } : {}),
      date: safeDate,
      mealType: params.mealType,
      unitPrice: safeUnit,
      isFree: Boolean(params.isFree || safePaidCount === 0),
      totalCharge: newCharge,
      servedByUid: auth.currentUser?.uid || params.uid || '',
      servedByName: clampStr(params.userName, 120, 'Staff'),
      staffUids: safeStaff,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    hasBatchOps = true;
  }

  const bookingUpdate: Record<string, unknown> = {};
  if (chargeDelta !== 0) {
    const newExtra = clampNum(Math.max(0, (params.booking.extraCharges ?? 0) + chargeDelta), 0, 1000000000);
    const newMealCharges = clampNum(
      Math.max(0, (params.booking.mealCharges ?? 0) + chargeDelta),
      0,
      1000000000
    );
    const discount = clampNum(params.booking.discountAmount ?? 0, 0, 10000000000);
    const newTotal = clampNum(
      Math.max(0, params.booking.nights * params.booking.nightlyRate + newExtra - discount),
      0,
      10000000000
    );
    bookingUpdate.extraCharges = newExtra;
    bookingUpdate.mealCharges = newMealCharges;
    bookingUpdate.totalAmount = newTotal;
  }

  if (params.diningGuestNames) {
    bookingUpdate.diningGuestNames = params.diningGuestNames
      .map((n) => clampStr(n, 60))
      .filter(Boolean)
      .slice(0, 20);
  }
  if (params.diningExemptGuests) {
    bookingUpdate.diningExemptGuests = params.diningExemptGuests
      .map((n) => clampStr(n, 60))
      .filter(Boolean)
      .slice(0, 20);
  }

  const hasBookingUpdate = Object.keys(bookingUpdate).length > 0;
  if (hasBookingUpdate) {
    bookingUpdate.updatedAt = serverTimestamp();
    batch.update(doc(db, 'bookings', params.booking.id), bookingUpdate);
    hasBatchOps = true;
  }

  if (hasBatchOps) {
    try {
      await batch.commit();
    } catch (error) {
      let diagTag = '';
      if (hasBookingUpdate) {
        await logBookingUpdateDiagnostic('saveRoomMealPortions', params.booking.id, bookingUpdate);
        const serverSnap = await getDocFromServer(doc(db, 'bookings', params.booking.id)).catch(() => null);
        const sData = serverSnap?.exists() ? (serverSnap.data() as Record<string, unknown>) : null;
        const issues = sData
          ? collectBookingRuleIssues(params.booking.id, sData, bookingUpdate, true)
          : ['booking.missing_doc'];
        const audit = sData ? buildSafeDocAudit(sData, bookingUpdate) : 'no_server_doc';
        const authSummary = await getSafeAuthRoleSummary();
        diagTag = ` [${authSummary}; fn=saveRoomMealPortions; ${issues.length > 0 ? issues.join('; ') : `serverAudit:${audit}`}]`;
      } else {
        const authSummary = await getSafeAuthRoleSummary();
        diagTag = ` [${authSummary}; fn=saveRoomMealPortions; mealLogOnly]`;
      }
      const baseMsg = error instanceof Error ? error.message : String(error);
      handleFirestoreError(
        new Error(`${baseMsg}${diagTag}`),
        hasBookingUpdate ? OperationType.WRITE : newLogId ? OperationType.CREATE : OperationType.DELETE,
        hasBookingUpdate
          ? `bookings/${params.booking.id}`
          : newLogId
          ? `mealLogs/${newLogId}`
          : `mealLogs/${params.existingLog?.id ?? ''}`
      );
    }
  }
}

export async function unserveRoomMeal(params: {
  booking: Booking;
  mealLog: MealLog;
}): Promise<void> {
  const charge = clampNum(params.mealLog.totalCharge ?? 0, 0, 1000000000);
  const batch = writeBatch(db);
  batch.delete(doc(db, 'mealLogs', params.mealLog.id));

  let unservePayload: Record<string, unknown> | null = null;
  if (!params.mealLog.isFree && charge > 0) {
    const newExtra = clampNum(
      Math.max(0, (params.booking.extraCharges ?? 0) - charge),
      0,
      1000000000
    );
    const newMealCharges = clampNum(
      Math.max(0, (params.booking.mealCharges ?? 0) - charge),
      0,
      1000000000
    );
    const discount = clampNum(params.booking.discountAmount ?? 0, 0, 10000000000);
    const newTotal = clampNum(
      Math.max(0, params.booking.nights * params.booking.nightlyRate + newExtra - discount),
      0,
      10000000000
    );
    unservePayload = {
      extraCharges: newExtra,
      mealCharges: newMealCharges,
      totalAmount: newTotal,
      updatedAt: serverTimestamp(),
    };
    batch.update(doc(db, 'bookings', params.booking.id), unservePayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    let diagTag = '';
    if (unservePayload) {
      await logBookingUpdateDiagnostic('unserveRoomMeal', params.booking.id, unservePayload);
      const serverSnap = await getDocFromServer(doc(db, 'bookings', params.booking.id)).catch(() => null);
      const sData = serverSnap?.exists() ? (serverSnap.data() as Record<string, unknown>) : null;
      const issues = sData
        ? collectBookingRuleIssues(params.booking.id, sData, unservePayload, true)
        : ['booking.missing_doc'];
      const audit = sData ? buildSafeDocAudit(sData, unservePayload) : 'no_server_doc';
      const authSummary = await getSafeAuthRoleSummary();
      diagTag = ` [${authSummary}; fn=unserveRoomMeal; ${issues.length > 0 ? issues.join('; ') : `serverAudit:${audit}`}]`;
    } else {
      const authSummary = await getSafeAuthRoleSummary();
      diagTag = ` [${authSummary}; fn=unserveRoomMeal; mealLogOnly]`;
    }
    const baseMsg = error instanceof Error ? error.message : String(error);
    handleFirestoreError(
      new Error(`${baseMsg}${diagTag}`),
      unservePayload ? OperationType.WRITE : OperationType.DELETE,
      unservePayload ? `bookings/${params.booking.id}` : `mealLogs/${params.mealLog.id}`
    );
  }
}

export async function submitOnlineBooking(params: {
  publicRoom: PublicRoom;
  guestName: string;
  guestPhone: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  includeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  includeDinner?: boolean;
  notes: string;
  requesterUid?: string;
  requesterEmail?: string;
}): Promise<{ requestId: string; requestCode: string; cancelToken: string }> {
  const requestId = makeDocId('ob');
  const requestCode = `ONL-${Date.now().toString().slice(-6)}`;
  const cancelToken = generateCancelToken();
  const nights = calcNights(params.checkInDate, params.checkOutDate);
  const totalAmount = clampNum(nights * params.publicRoom.nightlyRate, 0, 10000000000);
  const safeStaff = sanitizeStaffUids(params.publicRoom.staffUids);
  const safeRequesterUid = params.requesterUid && /^[a-zA-Z0-9_-]{1,128}$/.test(params.requesterUid)
    ? params.requesterUid
    : 'guest_public';
  const safeRequesterEmail = safeRequesterUid === 'guest_public'
    ? ''
    : clampStr(params.requesterEmail, 200);

  const batch = writeBatch(db);
  batch.set(doc(db, 'onlineBookings', requestId), {
    requestCode,
    roomId: params.publicRoom.roomId,
    roomNumber: clampStr(params.publicRoom.roomNumber, 20),
    floorId: params.publicRoom.floorId,
    floorNumber: clampInt(params.publicRoom.floorNumber, 1, 50),
    roomType: params.publicRoom.roomType,
    nightlyRate: clampNum(params.publicRoom.nightlyRate, 0, 1000000000),
    guestName: clampStr(params.guestName, 120, 'Guest'),
    guestPhone: clampStr(params.guestPhone, 40),
    guestsCount: clampInt(params.guestsCount, 1, 20),
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    nights,
    totalAmount,
    includeBreakfast: Boolean(params.includeBreakfast),
    hotelDining: Boolean(params.includeLunch ?? params.hotelDining),
    includeLunch: Boolean(params.includeLunch ?? params.hotelDining),
    includeDinner: Boolean(params.includeDinner),
    notes: clampStr(params.notes, 500),
    status: 'pending',
    replyMessage: '',
    bookingId: '',
    cancelToken,
    cancelProof: '',
    requesterUid: safeRequesterUid,
    requesterEmail: safeRequesterEmail,
    staffUids: safeStaff,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Non-PII status & reply mirror so unauthenticated public guests can track confirmation safely
  batch.set(doc(db, 'onlineBookingReplies', requestId), {
    requestCode,
    roomId: params.publicRoom.roomId,
    roomNumber: clampStr(params.publicRoom.roomNumber, 20),
    floorNumber: clampInt(params.publicRoom.floorNumber, 1, 50),
    roomType: params.publicRoom.roomType,
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    nights,
    totalAmount,
    status: 'pending',
    replyMessage: '',
    bookingId: '',
    requesterUid: safeRequesterUid,
    staffUids: safeStaff,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const notifId = makeDocId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    type: 'online_booking',
    title: 'ແຈ້ງເຕືອນ: ມີການຈອງຫ້ອງອອນລາຍໃໝ່!',
    message: clampStr(
      `ຫ້ອງ ${params.publicRoom.roomNumber} (ຊັ້ນ ${params.publicRoom.floorNumber}) · ແຂກ: ${params.guestName} (${params.checkInDate} → ${params.checkOutDate})`,
      400
    ),
    roomId: params.publicRoom.roomId,
    roomNumber: clampStr(params.publicRoom.roomNumber, 20),
    floorNumber: clampInt(params.publicRoom.floorNumber, 0, 50),
    bookingId: '',
    onlineRequestId: requestId,
    read: false,
    staffUids: safeStaff,
    createdByUid: safeRequesterUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { requestId, requestCode, cancelToken };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onlineBookings/${requestId}`);
  }
}

export async function submitMultipleOnlineBookings(params: {
  publicRooms: PublicRoom[];
  guestName: string;
  guestPhone: string;
  guestsPerRoom: number;
  checkInDate: string;
  checkOutDate: string;
  includeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  includeDinner?: boolean;
  notes: string;
  requesterUid?: string;
  requesterEmail?: string;
}): Promise<Array<{ requestId: string; requestCode: string; cancelToken: string; roomNumber: string }>> {
  const roomsToBook = params.publicRooms.slice(0, 30);
  if (roomsToBook.length === 0) return [];
  const nights = calcNights(params.checkInDate, params.checkOutDate);
  const safeRequesterUid = params.requesterUid && /^[a-zA-Z0-9_-]{1,128}$/.test(params.requesterUid)
    ? params.requesterUid
    : 'guest_public';
  const safeRequesterEmail = safeRequesterUid === 'guest_public'
    ? ''
    : clampStr(params.requesterEmail, 200);
  const baseStamp = Date.now().toString().slice(-5);
  const batch = writeBatch(db);
  const createdList: Array<{ requestId: string; requestCode: string; cancelToken: string; roomNumber: string }> = [];

  roomsToBook.forEach((pubRoom, idx) => {
    const requestId = makeDocId(`ob_${idx + 1}`);
    const requestCode = `ONL-${baseStamp}${String(idx + 1).padStart(2, '0')}`;
    const cancelToken = generateCancelToken();
    const totalAmount = clampNum(nights * pubRoom.nightlyRate, 0, 10000000000);
    const safeStaff = sanitizeStaffUids(pubRoom.staffUids);
    const tourNote = roomsToBook.length > 1
      ? `[ຈອງຫຼາຍຫ້ອງ / ທົວ ${roomsToBook.length} ຫ້ອງ] ${params.notes}`.trim()
      : params.notes;

    batch.set(doc(db, 'onlineBookings', requestId), {
      requestCode,
      roomId: pubRoom.roomId,
      roomNumber: clampStr(pubRoom.roomNumber, 20),
      floorId: pubRoom.floorId,
      floorNumber: clampInt(pubRoom.floorNumber, 1, 50),
      roomType: pubRoom.roomType,
      nightlyRate: clampNum(pubRoom.nightlyRate, 0, 1000000000),
      guestName: clampStr(params.guestName, 120, 'Guest'),
      guestPhone: clampStr(params.guestPhone, 40),
      guestsCount: clampInt(Math.min(pubRoom.capacity, params.guestsPerRoom), 1, 20),
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      nights,
      totalAmount,
      includeBreakfast: Boolean(params.includeBreakfast),
      hotelDining: Boolean(params.includeLunch ?? params.hotelDining),
      includeLunch: Boolean(params.includeLunch ?? params.hotelDining),
      includeDinner: Boolean(params.includeDinner),
      notes: clampStr(tourNote, 500),
      status: 'pending',
      replyMessage: '',
      bookingId: '',
      cancelToken,
      cancelProof: '',
      requesterUid: safeRequesterUid,
      requesterEmail: safeRequesterEmail,
      staffUids: safeStaff,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'onlineBookingReplies', requestId), {
      requestCode,
      roomId: pubRoom.roomId,
      roomNumber: clampStr(pubRoom.roomNumber, 20),
      floorNumber: clampInt(pubRoom.floorNumber, 1, 50),
      roomType: pubRoom.roomType,
      checkInDate: params.checkInDate,
      checkOutDate: params.checkOutDate,
      nights,
      totalAmount,
      status: 'pending',
      replyMessage: '',
      bookingId: '',
      requesterUid: safeRequesterUid,
      staffUids: safeStaff,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    createdList.push({
      requestId,
      requestCode,
      cancelToken,
      roomNumber: pubRoom.roomNumber,
    });
  });

  const firstRoom = roomsToBook[0];
  const notifId = makeDocId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    type: 'online_booking',
    title: roomsToBook.length > 1
      ? `ແຈ້ງເຕືອນ: ມີການຈອງອອນລາຍແບບທົວ (${roomsToBook.length} ຫ້ອງ)!`
      : 'ແຈ້ງເຕືອນ: ມີການຈອງຫ້ອງອອນລາຍໃໝ່!',
    message: clampStr(
      `ຫ້ອງ ${roomsToBook.slice(0, 5).map((r) => r.roomNumber).join(', ')}${roomsToBook.length > 5 ? '...' : ''} · ແຂກ: ${params.guestName} (${params.checkInDate} → ${params.checkOutDate})`,
      400
    ),
    roomId: firstRoom.roomId,
    roomNumber: clampStr(firstRoom.roomNumber, 20),
    floorNumber: clampInt(firstRoom.floorNumber, 0, 50),
    bookingId: '',
    onlineRequestId: createdList[0].requestId,
    read: false,
    staffUids: sanitizeStaffUids(firstRoom.staffUids),
    createdByUid: safeRequesterUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return createdList;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'onlineBookings/multi');
  }
}

export async function cancelOnlineBookingRequest(params: {
  requestId: string;
  requestCode: string;
  roomId: string;
  roomNumber: string;
  floorNumber: number;
  requesterUid: string;
  staffUids: string[];
  cancelToken?: string;
  isOperator?: boolean;
}): Promise<void> {
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const replyMsg = params.isOperator
    ? 'ຍົກເລີກຄຳຂໍຈອງໂດຍພະນັກງານໂຮງແຮມ'
    : 'ຍົກເລີກການຈອງໂດຍຜູ້ຈອງ';
  const batch = writeBatch(db);

  const updatePayload: Record<string, unknown> = {
    status: 'cancelled',
    replyMessage: replyMsg,
    updatedAt: serverTimestamp(),
  };

  if (!params.isOperator && params.requesterUid === 'guest_public') {
    updatePayload.cancelProof = clampStr(params.cancelToken, 64);
  }

  batch.update(doc(db, 'onlineBookings', params.requestId), updatePayload);

  const replyRef = doc(db, 'onlineBookingReplies', params.requestId);
  const replySnap = await getDoc(replyRef);
  if (replySnap.exists()) {
    batch.update(replyRef, {
      status: 'cancelled',
      replyMessage: replyMsg,
      updatedAt: serverTimestamp(),
    });
  }

  if (params.isOperator) {
    await appendMarkRequestNotificationsReadToBatch(batch, params.requestId);
  } else {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      type: 'online_cancelled',
      title: 'ແຈ້ງເຕືອນ: ຍົກເລີກຄຳຂໍຈອງອອນລາຍ',
      message: clampStr(
        `ຫ້ອງ ${params.roomNumber} (ຊັ້ນ ${params.floorNumber}) · ລະຫັດ ${params.requestCode} ໄດ້ຖືກຍົກເລີກແລ້ວ`,
        400
      ),
      roomId: params.roomId,
      roomNumber: clampStr(params.roomNumber, 20),
      floorNumber: clampInt(params.floorNumber, 0, 50),
      bookingId: '',
      onlineRequestId: params.requestId,
      read: false,
      staffUids: safeStaff,
      createdByUid: params.requesterUid || 'guest_public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineBookings/${params.requestId}`);
  }
}

export async function confirmOnlineBooking(params: {
  onlineBooking: OnlineBooking;
  room: Room;
  replyMessage: string;
  uid: string;
  staffUids: string[];
}): Promise<string> {
  const bookingId = makeDocId('bk');
  const bookingCode = params.onlineBooking.requestCode;
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const defaultReply = `ຢືນຢັນການຈອງສຳເລັດ: ຫ້ອງ ${params.room.roomNumber} (ຊັ້ນ ${params.room.floorNumber}) ຂອງທ່ານ ${params.onlineBooking.guestName} (${params.onlineBooking.checkInDate} → ${params.onlineBooking.checkOutDate}) ຖືກຈອງໄດ້ແລ້ວ! ລະຫັດ: ${bookingCode}`;
  const finalReply = clampStr(params.replyMessage || defaultReply, 500, defaultReply);

  const batch = writeBatch(db);

  batch.set(doc(db, 'bookings', bookingId), {
    bookingCode,
    roomId: params.room.id,
    roomNumber: clampStr(params.room.roomNumber, 20),
    floorId: params.room.floorId,
    floorNumber: clampInt(params.room.floorNumber, 1, 50),
    guestName: clampStr(params.onlineBooking.guestName, 120, 'Guest'),
    guestPhone: clampStr(params.onlineBooking.guestPhone, 40),
    guestIdNumber: '',
    guestsCount: clampInt(params.onlineBooking.guestsCount, 1, 20),
    checkInDate: params.onlineBooking.checkInDate,
    checkOutDate: params.onlineBooking.checkOutDate,
    nights: clampInt(params.onlineBooking.nights, 1, 365),
    nightlyRate: clampNum(params.onlineBooking.nightlyRate, 0, 1000000000),
    extraCharges: 0,
    mealCharges: 0,
    totalAmount: clampNum(params.onlineBooking.totalAmount, 0, 10000000000),
    paidAmount: 0,
    status: 'confirmed' as BookingStatus,
    source: 'online' as BookingSource,
    includeBreakfast: Boolean(params.onlineBooking.includeBreakfast),
    freeBreakfast: false,
    hotelDining: Boolean(params.onlineBooking.includeLunch ?? params.onlineBooking.hotelDining),
    includeLunch: Boolean(params.onlineBooking.includeLunch ?? params.onlineBooking.hotelDining),
    freeLunch: false,
    includeDinner: Boolean(params.onlineBooking.includeDinner),
    freeDinner: false,
    notes: clampStr(params.onlineBooking.notes || 'ຈອງຜ່ານລະບົບອອນລາຍ', 500),
    staffUids: safeStaff,
    createdByUid: params.uid,
    bookedAt: params.onlineBooking.createdAt ?? serverTimestamp(),
    approvedAt: serverTimestamp(),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.update(doc(db, 'rooms', params.room.id), {
    status: 'reserved' as RoomStatus,
    currentBookingId: bookingId,
    currentGuestName: clampStr(params.onlineBooking.guestName, 120),
    updatedAt: serverTimestamp(),
  });

  const pubSnap = await getDoc(doc(db, 'publicRooms', params.room.id));
  if (pubSnap.exists()) {
    batch.update(doc(db, 'publicRooms', params.room.id), {
      status: 'reserved' as RoomStatus,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'onlineBookings', params.onlineBooking.id), {
    status: 'confirmed',
    replyMessage: finalReply,
    bookingId,
    staffUids: safeStaff,
    updatedAt: serverTimestamp(),
  });

  const replyRef = doc(db, 'onlineBookingReplies', params.onlineBooking.id);
  const replySnap = await getDoc(replyRef);
  if (replySnap.exists()) {
    batch.update(replyRef, {
      status: 'confirmed',
      replyMessage: finalReply,
      bookingId,
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
  }

  await appendMarkRequestNotificationsReadToBatch(batch, params.onlineBooking.id);

  try {
    await batch.commit();
    return bookingId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onlineBookings/${params.onlineBooking.id}`);
  }
}

export async function rejectOnlineBooking(params: {
  onlineBooking: OnlineBooking;
  replyMessage: string;
  staffUids: string[];
}): Promise<void> {
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const finalReply = clampStr(
    params.replyMessage || `ຂໍອະໄພ: ຫ້ອງ ${params.onlineBooking.roomNumber} ບໍ່ສາມາດຢືນຢັນໄດ້ໃນຊ່ວງເວລາດັ່ງກ່າວ.`,
    500
  );
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'onlineBookings', params.onlineBooking.id), {
      status: 'rejected',
      replyMessage: finalReply,
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
    const replyRef = doc(db, 'onlineBookingReplies', params.onlineBooking.id);
    const replySnap = await getDoc(replyRef);
    if (replySnap.exists()) {
      batch.update(replyRef, {
        status: 'rejected',
        replyMessage: finalReply,
        staffUids: safeStaff,
        updatedAt: serverTimestamp(),
      });
    }
    await appendMarkRequestNotificationsReadToBatch(batch, params.onlineBooking.id);
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineBookings/${params.onlineBooking.id}`);
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notifId}`);
  }
}

export async function markAllNotificationsRead(items: HotelNotification[]): Promise<void> {
  const unread = items.filter((n) => !n.read);
  if (unread.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const n of unread.slice(0, 400)) {
      batch.update(doc(db, 'notifications', n.id), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

function buildTransactionPayload(params: {
  type: TransactionType;
  category: TransactionCategory;
  customCategoryLabel?: string;
  itemName?: string;
  quantity?: number;
  unitLabel?: string;
  subUnitLabel?: string;
  packSize?: number;
  entryUnitMode?: EntryUnitMode;
  baseQuantity?: number;
  unitPrice?: number;
  amount: number;
  date: string;
  description: string;
  paymentMethod: PaymentMethod;
  roomNumber: string;
  floorNumber: number;
  referenceNo: string;
  buildingId?: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Record<string, unknown> {
  const safeAmount = clampNum(params.amount, 1, 10000000000);
  const customLabel = clampStr(params.customCategoryLabel, 80);
  const safeItemName = clampStr(params.itemName, 100);
  const safeUnitLabel = clampStr(params.unitLabel, 40);
  const safeSubUnitLabel = clampStr(params.subUnitLabel, 40);
  const hasQty = params.quantity !== undefined && Number.isFinite(params.quantity) && params.quantity > 0;
  const hasPackSize = params.packSize !== undefined && Number.isFinite(params.packSize) && params.packSize >= 1;
  const safePackSize = hasPackSize ? clampInt(params.packSize!, 1, 100000) : 1;
  const safeEntryMode: EntryUnitMode = params.entryUnitMode === 'sub' ? 'sub' : 'pack';
  const computedBaseQty =
    params.baseQuantity !== undefined && Number.isFinite(params.baseQuantity) && params.baseQuantity > 0
      ? clampNum(params.baseQuantity, 0, 100000000)
      : hasQty
      ? clampNum(
          safeEntryMode === 'pack' ? params.quantity! * safePackSize : params.quantity!,
          0,
          100000000
        )
      : 0;
  const hasUnitPrice =
    params.unitPrice !== undefined && Number.isFinite(params.unitPrice) && params.unitPrice > 0;

  const payload: Record<string, unknown> = {
    type: params.type,
    category: params.category,
    amount: safeAmount,
    date: /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getTodayISO(),
    description: clampStr(params.description, 300, 'ລາຍການບັນຊີ'),
    paymentMethod: params.paymentMethod,
    bookingId: '',
    roomNumber: clampStr(params.roomNumber, 20),
    floorNumber: clampInt(params.floorNumber, 0, 50),
    referenceNo: clampStr(params.referenceNo, 60),
    buildingId: resolveRecordBuildingId(params.buildingId),
    staffUids: sanitizeStaffUids(params.staffUids),
    createdByUid: params.uid,
    createdByName: clampStr(params.userName, 120, 'Admin'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (customLabel) {
    payload.customCategoryLabel = customLabel;
  }
  if (safeItemName) {
    payload.itemName = safeItemName;
  }
  if (hasQty) {
    payload.quantity = clampNum(params.quantity!, 0, 1000000);
  }
  if (safeUnitLabel) {
    payload.unitLabel = safeUnitLabel;
  }
  if (safeSubUnitLabel) {
    payload.subUnitLabel = safeSubUnitLabel;
  }
  if (hasPackSize) {
    payload.packSize = safePackSize;
  }
  if (safeItemName && hasQty) {
    payload.entryUnitMode = safeEntryMode;
    payload.baseQuantity = computedBaseQty;
  }
  if (hasUnitPrice) {
    payload.unitPrice = clampNum(params.unitPrice!, 0, 10000000000);
  }
  return payload;
}

export async function createTransaction(params: {
  type: TransactionType;
  category: TransactionCategory;
  customCategoryLabel?: string;
  itemName?: string;
  quantity?: number;
  unitLabel?: string;
  subUnitLabel?: string;
  packSize?: number;
  entryUnitMode?: EntryUnitMode;
  baseQuantity?: number;
  unitPrice?: number;
  amount: number;
  date: string;
  description: string;
  paymentMethod: PaymentMethod;
  roomNumber: string;
  floorNumber: number;
  referenceNo: string;
  buildingId?: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<void> {
  const txId = makeDocId('tx');
  try {
    const payload = buildTransactionPayload(params);
    await setDoc(doc(db, 'transactions', txId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `transactions/${txId}`);
  }
}

export async function createTransactionsBatch(
  items: Array<{
    type: TransactionType;
    category: TransactionCategory;
    customCategoryLabel?: string;
    itemName?: string;
    quantity?: number;
    unitLabel?: string;
    subUnitLabel?: string;
    packSize?: number;
    entryUnitMode?: EntryUnitMode;
    baseQuantity?: number;
    unitPrice?: number;
    amount: number;
    date: string;
    description: string;
    paymentMethod: PaymentMethod;
    roomNumber: string;
    floorNumber: number;
    referenceNo: string;
    buildingId?: string;
    uid: string;
    userName: string;
    staffUids: string[];
  }>
): Promise<void> {
  if (items.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const item of items.slice(0, 400)) {
      const txId = makeDocId('tx');
      const payload = buildTransactionPayload(item);
      batch.set(doc(db, 'transactions', txId), payload);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'transactions');
  }
}

export async function updateTransaction(
  txId: string,
  data: {
    type: TransactionType;
    category: TransactionCategory;
    customCategoryLabel?: string;
    itemName?: string;
    quantity?: number;
    unitLabel?: string;
    subUnitLabel?: string;
    packSize?: number;
    entryUnitMode?: EntryUnitMode;
    baseQuantity?: number;
    unitPrice?: number;
    amount: number;
    date: string;
    description: string;
    paymentMethod: PaymentMethod;
    roomNumber: string;
    floorNumber: number;
    referenceNo: string;
  }
): Promise<void> {
  try {
    const customLabel = clampStr(data.customCategoryLabel, 80);
    const safePackSize = clampInt(data.packSize ?? 1, 1, 100000);
    const safeMode: EntryUnitMode = data.entryUnitMode === 'sub' ? 'sub' : 'pack';
    const safeQty = clampNum(data.quantity ?? 0, 0, 1000000);
    const safeBaseQty =
      data.baseQuantity !== undefined && Number.isFinite(data.baseQuantity)
        ? clampNum(data.baseQuantity, 0, 100000000)
        : clampNum(safeMode === 'pack' ? safeQty * safePackSize : safeQty, 0, 100000000);
    await updateDoc(doc(db, 'transactions', txId), {
      type: data.type,
      category: data.category,
      customCategoryLabel: customLabel,
      itemName: clampStr(data.itemName, 100),
      quantity: safeQty,
      unitLabel: clampStr(data.unitLabel, 40),
      subUnitLabel: clampStr(data.subUnitLabel, 40),
      packSize: safePackSize,
      entryUnitMode: safeMode,
      baseQuantity: safeBaseQty,
      unitPrice: clampNum(data.unitPrice ?? 0, 0, 10000000000),
      amount: clampNum(data.amount, 1, 10000000000),
      date: /^\d{4}-\d{2}-\d{2}$/.test(data.date) ? data.date : getTodayISO(),
      description: clampStr(data.description, 300, 'ລາຍການບັນຊີ'),
      paymentMethod: data.paymentMethod,
      roomNumber: clampStr(data.roomNumber, 20),
      floorNumber: clampInt(data.floorNumber, 0, 50),
      referenceNo: clampStr(data.referenceNo, 60),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `transactions/${txId}`);
  }
}

export async function deleteTransaction(txId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'transactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${txId}`);
  }
}

export async function upsertRoomTypeConfig(params: {
  code: string;
  name: string;
  defaultRate: number;
  capacity: number;
  areaSqm: number;
  description: string;
  photoUrl: string;
  isPublic: boolean;
  sortOrder: number;
  uid: string;
  staffUids: string[];
  existing?: RoomTypeConfig | null;
}): Promise<string> {
  const safeCode = clampStr(params.code, 40)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const finalCode = safeCode && /^[a-zA-Z0-9_-]{1,40}$/.test(safeCode)
    ? safeCode
    : `type_${Date.now().toString().slice(-6)}`;
  const ref = doc(db, 'roomTypes', finalCode);
  try {
    await setDoc(ref, {
      code: finalCode,
      name: clampStr(params.name, 100, finalCode),
      defaultRate: clampNum(params.defaultRate, 0, 1000000000),
      capacity: clampInt(params.capacity, 1, 50),
      areaSqm: clampNum(params.areaSqm, 0, 2000),
      description: clampStr(params.description, 500),
      photoUrl: clampStr(params.photoUrl, 1000),
      isPublic: Boolean(params.isPublic),
      sortOrder: clampInt(params.sortOrder, 0, 1000),
      staffUids: sanitizeStaffUids(params.staffUids),
      createdByUid: params.existing?.createdByUid || params.uid,
      createdAt: params.existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return finalCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `roomTypes/${finalCode}`);
  }
}

export async function seedDefaultRoomTypes(params: {
  existingCodes: string[];
  uid: string;
  staffUids: string[];
}): Promise<void> {
  const existingSet = new Set(params.existingCodes);
  const missing = BUILT_IN_ROOM_TYPE_PRESETS.filter((p) => !existingSet.has(p.code));
  if (missing.length === 0) return;
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const batch = writeBatch(db);
  for (const preset of missing) {
    batch.set(doc(db, 'roomTypes', preset.code), {
      code: preset.code,
      name: preset.name,
      defaultRate: preset.defaultRate,
      capacity: preset.capacity,
      areaSqm: preset.areaSqm,
      description: preset.description,
      photoUrl: '',
      isPublic: true,
      sortOrder: preset.sortOrder,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'roomTypes/seed');
  }
}

export async function deleteRoomTypeConfig(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'roomTypes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `roomTypes/${code}`);
  }
}

export async function upsertMeetingHallConfig(params: {
  code: string;
  name: string;
  typeLabel: string;
  capacity: number;
  baseRatePerDay: number;
  supportsBanquet: boolean;
  description: string;
  isPublic: boolean;
  sortOrder: number;
  uid: string;
  staffUids: string[];
  existing?: MeetingHallConfig | null;
}): Promise<string> {
  const safeCode = clampStr(params.code, 40)
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  const finalCode =
    safeCode && /^[a-zA-Z0-9_-]{1,40}$/.test(safeCode)
      ? safeCode
      : `hall_${Date.now().toString().slice(-6)}`;
  const ref = doc(db, 'meetingHalls', finalCode);
  try {
    await setDoc(ref, {
      code: finalCode,
      name: clampStr(params.name, 100, finalCode),
      typeLabel: clampStr(params.typeLabel, 100, 'ຫ້ອງປະຊຸມ & ຈັດງານ'),
      capacity: clampInt(params.capacity, 1, 5000),
      baseRatePerDay: clampNum(params.baseRatePerDay, 0, 1000000000),
      supportsBanquet: Boolean(params.supportsBanquet),
      description: clampStr(params.description, 500),
      isPublic: Boolean(params.isPublic),
      sortOrder: clampInt(params.sortOrder, 0, 1000),
      staffUids: sanitizeStaffUids(params.staffUids),
      createdByUid: params.existing?.createdByUid || params.uid,
      createdAt: params.existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return finalCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `meetingHalls/${finalCode}`);
  }
}

export async function seedDefaultMeetingHalls(params: {
  existingCodes: string[];
  uid: string;
  staffUids: string[];
}): Promise<void> {
  const existingSet = new Set(params.existingCodes);
  const missing = MEETING_HALLS.filter((h) => !existingSet.has(h.code));
  if (missing.length === 0) return;
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const batch = writeBatch(db);
  missing.forEach((preset, idx) => {
    batch.set(doc(db, 'meetingHalls', preset.code), {
      code: preset.code,
      name: preset.name,
      typeLabel: preset.typeLabel,
      capacity: preset.capacity,
      baseRatePerDay: preset.baseRatePerDay,
      supportsBanquet: preset.supportsBanquet,
      description: preset.description,
      isPublic: true,
      sortOrder: idx + 1,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'meetingHalls/seed');
  }
}

export async function deleteMeetingHallConfig(code: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'meetingHalls', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `meetingHalls/${code}`);
  }
}

function sanitizeExtraServices(services?: string[]): string[] {
  if (!Array.isArray(services)) return [];
  return Array.from(
    new Set(
      services
        .map((s) => clampStr(s, 60))
        .filter((s) => s.length > 0)
    )
  ).slice(0, 20);
}

function isBanquetOperation(eventType?: MeetingEventType, extraServices?: string[]): boolean {
  return eventType === 'banquet' || Boolean(extraServices?.some((s) => s.includes('ງານລ້ຽງ')));
}

export async function createHotelOperationWithSync(params: {
  kind: OperationKind;
  title: string;
  locationOrRoom: string;
  date: string;
  days?: number;
  timeSlot: string;
  customerOrAssignee: string;
  customerPhone: string;
  guestsCount: number;
  eventType?: MeetingEventType;
  pricingMode?: MeetingPricingMode;
  banquetPricingMode?: BanquetPricingMode;
  roomRatePerDay?: number;
  packageRatePerPerson?: number;
  tablesCount?: number;
  ratePerTable?: number;
  drinksProvider?: DrinksProvider;
  drinksFee?: number;
  bandProvider?: BandProvider;
  bandFee?: number;
  amount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  status: OperationStatus;
  recordToLedger: boolean;
  includeSnacks?: boolean;
  includeTranslation?: boolean;
  translationProvider?: TranslationProvider;
  translationLanguage?: string;
  translationRatePerDay?: number;
  discountMode?: DiscountMode;
  discountValue?: number;
  discountAmount?: number;
  onlineMeetingRequestId?: string;
  extraServices?: string[];
  notes: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<string> {
  const opId = makeDocId('op');
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getTodayISO();
  const safeDays = clampInt(params.days ?? 1, 1, 365);
  const safeAmount = clampNum(params.amount, 0, 10000000000);
  const safePaid = clampNum(params.paidAmount, 0, 10000000000);
  const safeServices = sanitizeExtraServices(params.extraServices);
  const safeLang = params.includeTranslation ? clampStr(params.translationLanguage, 60) : '';
  const safePricingMode: MeetingPricingMode =
    params.pricingMode === 'package_per_person' ? 'package_per_person' : 'room_only';
  const safeEventType: MeetingEventType = isBanquetOperation(params.eventType, safeServices)
    ? 'banquet'
    : 'meeting';
  const safeBanquetMode: BanquetPricingMode =
    params.banquetPricingMode === 'per_table' || params.banquetPricingMode === 'package_per_person'
      ? params.banquetPricingMode
      : 'venue_only';
  const safeDrinksProvider: DrinksProvider = params.drinksProvider === 'hotel' ? 'hotel' : 'self';
  const safeBandProvider: BandProvider =
    params.bandProvider === 'hotel' || params.bandProvider === 'self' ? params.bandProvider : 'none';
  const safeProvider: TranslationProvider =
    params.translationProvider === 'hotel' ? 'hotel' : 'self';
  const safeDiscountMode: DiscountMode = params.discountMode === 'percent' ? 'percent' : 'amount';
  const safeGuests = clampInt(params.guestsCount, 0, 5000);
  const safeLoc = clampStr(params.locationOrRoom, 100);
  const safeTitle = clampStr(params.title, 200, 'ລາຍການບໍລິການ');

  let linkedTransactionId = '';
  const batch = writeBatch(db);

  if (params.recordToLedger) {
    if (params.kind === 'maintenance' && safeAmount > 0) {
      linkedTransactionId = makeDocId('tx');
      batch.set(doc(db, 'transactions', linkedTransactionId), {
        type: 'expense' as TransactionType,
        category: 'maintenance' as TransactionCategory,
        amount: safeAmount,
        date: safeDate,
        description: clampStr(`ບູລະນະ/ສ້ອມແປງ: ${safeTitle} (${safeLoc})`, 300),
        paymentMethod: params.paymentMethod,
        bookingId: '',
        roomNumber: clampStr(safeLoc, 20),
        floorNumber: 0,
        referenceNo: opId.slice(0, 14),
        staffUids: safeStaff,
        createdByUid: params.uid,
        createdByName: clampStr(params.userName, 120, 'Admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (params.kind !== 'maintenance' && safePaid > 0) {
      linkedTransactionId = makeDocId('tx');
      const txCategory: TransactionCategory =
        params.kind === 'meeting_rental' ? 'meeting_rental' : 'breakfast_dining';
      const prefix = params.kind === 'meeting_rental' ? 'ຫ້ອງປະຊຸມ/ການເຊົ່າ' : 'ຫ້ອງອາຫານ/ອາຫານເຊົ້າ';
      batch.set(doc(db, 'transactions', linkedTransactionId), {
        type: 'income' as TransactionType,
        category: txCategory,
        amount: safePaid,
        date: safeDate,
        description: clampStr(`${prefix}: ${safeTitle} · ${params.customerOrAssignee}`, 300),
        paymentMethod: params.paymentMethod,
        bookingId: '',
        roomNumber: clampStr(safeLoc, 20),
        floorNumber: 0,
        referenceNo: opId.slice(0, 14),
        staffUids: safeStaff,
        createdByUid: params.uid,
        createdByName: clampStr(params.userName, 120, 'Admin'),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  batch.set(doc(db, 'hotelOperations', opId), {
    kind: params.kind,
    title: safeTitle,
    locationOrRoom: safeLoc,
    date: safeDate,
    days: safeDays,
    timeSlot: clampStr(params.timeSlot, 80),
    customerOrAssignee: clampStr(params.customerOrAssignee, 120),
    customerPhone: clampStr(params.customerPhone, 40),
    guestsCount: safeGuests,
    eventType: safeEventType,
    pricingMode: safePricingMode,
    banquetPricingMode: safeBanquetMode,
    roomRatePerDay: clampNum(params.roomRatePerDay ?? 0, 0, 1000000000),
    packageRatePerPerson: clampNum(params.packageRatePerPerson ?? 0, 0, 1000000000),
    tablesCount: clampInt(params.tablesCount ?? 0, 0, 500),
    ratePerTable: clampNum(params.ratePerTable ?? 0, 0, 1000000000),
    drinksProvider: safeDrinksProvider,
    drinksFee: safeDrinksProvider === 'hotel' ? clampNum(params.drinksFee ?? 0, 0, 10000000000) : 0,
    bandProvider: safeBandProvider,
    bandFee: safeBandProvider === 'hotel' ? clampNum(params.bandFee ?? 0, 0, 10000000000) : 0,
    amount: safeAmount,
    paidAmount: safePaid,
    paymentMethod: params.paymentMethod,
    status: params.status,
    linkedTransactionId,
    includeSnacks: Boolean(params.includeSnacks),
    includeTranslation: Boolean(params.includeTranslation),
    translationProvider: safeProvider,
    translationLanguage: safeLang,
    translationRatePerDay: params.includeTranslation && safeProvider === 'hotel'
      ? clampNum(params.translationRatePerDay ?? 0, 0, 1000000000)
      : 0,
    discountMode: safeDiscountMode,
    discountValue: clampNum(params.discountValue ?? 0, 0, 10000000000),
    discountAmount: clampNum(params.discountAmount ?? 0, 0, 10000000000),
    onlineMeetingRequestId: clampStr(params.onlineMeetingRequestId, 128),
    extraServices: safeServices,
    notes: clampStr(params.notes, 500),
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdByName: clampStr(params.userName, 120, 'Admin'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  if ((params.kind === 'meeting_rental' || (params.kind === 'dining_breakfast' && safeEventType === 'banquet')) && safeLoc) {
    const isSlotActive = params.status === 'pending' || params.status === 'in_progress';
    batch.set(doc(db, 'publicMeetingSlots', opId), {
      isPublic: isSlotActive,
      locationOrRoom: safeLoc,
      date: safeDate,
      days: safeDays,
      timeSlot: clampStr(params.timeSlot, 80, '08:00 - 17:00'),
      status: params.status,
      sourceKind: 'operation',
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  if (
    (params.kind === 'meeting_rental' || params.kind === 'dining_breakfast') &&
    params.status !== 'cancelled' &&
    safeEventType === 'banquet' &&
    safeGuests > 0
  ) {
    const notifId = makeDocId('ntf');
    const modeNote =
      safeBanquetMode === 'per_table'
        ? `ໂຕະອາຫານ ${clampInt(params.tablesCount ?? 0, 0, 500)} ໂຕະ`
        : safeBanquetMode === 'package_per_person'
        ? 'ແພັກເກັດຕໍ່ຫົວຄົນ'
        : 'ຈອງສະຖານທີ່';
    batch.set(doc(db, 'notifications', notifId), {
      type: 'banquet_kitchen',
      title: 'ແຈ້ງເຕືອນຫ້ອງອາຫານ: ມີຈອງງານລ້ຽງໃໝ່!',
      message: clampStr(
        `${safeTitle} (${safeLoc || 'ຫ້ອງຈັດລ້ຽງ'}) · ${safeDate} · ${safeGuests} ຄົນ (${modeNote}) · ກົດເພື່ອແກ້ໄຂ/ປັບປຸງ`,
        400
      ),
      roomId: '',
      roomNumber: clampStr(safeLoc, 20),
      floorNumber: 0,
      bookingId: '',
      onlineRequestId: clampStr(params.onlineMeetingRequestId, 128),
      operationId: opId,
      read: false,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
    return opId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `hotelOperations/${opId}`);
  }
}

export async function updateHotelOperationWithSync(
  op: HotelOperation,
  updates: {
    title?: string;
    locationOrRoom?: string;
    date?: string;
    days?: number;
    timeSlot?: string;
    customerOrAssignee?: string;
    customerPhone?: string;
    guestsCount?: number;
    eventType?: MeetingEventType;
    pricingMode?: MeetingPricingMode;
    banquetPricingMode?: BanquetPricingMode;
    roomRatePerDay?: number;
    packageRatePerPerson?: number;
    tablesCount?: number;
    ratePerTable?: number;
    drinksProvider?: DrinksProvider;
    drinksFee?: number;
    bandProvider?: BandProvider;
    bandFee?: number;
    amount?: number;
    paidAmount?: number;
    paymentMethod?: PaymentMethod;
    status?: OperationStatus;
    includeSnacks?: boolean;
    includeTranslation?: boolean;
    translationProvider?: TranslationProvider;
    translationLanguage?: string;
    translationRatePerDay?: number;
    discountMode?: DiscountMode;
    discountValue?: number;
    discountAmount?: number;
    extraServices?: string[];
    notes?: string;
    addPaymentDelta?: number;
  },
  actor?: { uid: string; userName: string; staffUids: string[] }
): Promise<void> {
  const batch = writeBatch(db);
  const nextTitle = updates.title !== undefined ? clampStr(updates.title, 200, op.title) : op.title;
  const nextLoc = updates.locationOrRoom !== undefined ? clampStr(updates.locationOrRoom, 100) : op.locationOrRoom;
  const nextDate = updates.date && /^\d{4}-\d{2}-\d{2}$/.test(updates.date) ? updates.date : op.date;
  const nextDays = updates.days !== undefined ? clampInt(updates.days, 1, 365) : clampInt(op.days ?? 1, 1, 365);
  const nextTimeSlot = updates.timeSlot !== undefined ? clampStr(updates.timeSlot, 80) : op.timeSlot;
  const nextStatus = updates.status ?? op.status;
  const nextGuests = updates.guestsCount !== undefined ? clampInt(updates.guestsCount, 0, 5000) : op.guestsCount;
  const nextAmount = updates.amount !== undefined ? clampNum(updates.amount, 0, 10000000000) : op.amount;
  const delta = updates.addPaymentDelta ? clampNum(updates.addPaymentDelta, 0, 10000000000) : 0;
  const nextPaid = updates.paidAmount !== undefined
    ? clampNum(updates.paidAmount, 0, 10000000000)
    : clampNum(op.paidAmount + delta, 0, 10000000000);
  const nextMethod = updates.paymentMethod ?? op.paymentMethod;
  const nextSnacks = updates.includeSnacks !== undefined ? Boolean(updates.includeSnacks) : Boolean(op.includeSnacks);
  const nextTranslation = updates.includeTranslation !== undefined ? Boolean(updates.includeTranslation) : Boolean(op.includeTranslation);
  const nextProvider: TranslationProvider = updates.translationProvider ?? op.translationProvider ?? 'self';
  const nextLang = nextTranslation
    ? clampStr(updates.translationLanguage !== undefined ? updates.translationLanguage : op.translationLanguage, 60)
    : '';
  const nextTransRate = nextTranslation && nextProvider === 'hotel'
    ? clampNum(updates.translationRatePerDay ?? op.translationRatePerDay ?? 0, 0, 1000000000)
    : 0;
  const nextServices = updates.extraServices !== undefined
    ? sanitizeExtraServices(updates.extraServices)
    : sanitizeExtraServices(op.extraServices);
  const nextEventType: MeetingEventType = isBanquetOperation(
    updates.eventType ?? op.eventType,
    nextServices
  )
    ? 'banquet'
    : 'meeting';
  const nextBanquetMode: BanquetPricingMode =
    updates.banquetPricingMode ?? op.banquetPricingMode ?? 'venue_only';
  const nextDrinksProvider: DrinksProvider =
    updates.drinksProvider ?? op.drinksProvider ?? 'self';
  const nextBandProvider: BandProvider =
    updates.bandProvider ?? op.bandProvider ?? 'none';

  batch.update(doc(db, 'hotelOperations', op.id), {
    title: nextTitle,
    locationOrRoom: nextLoc,
    date: nextDate,
    days: nextDays,
    timeSlot: nextTimeSlot,
    customerOrAssignee:
      updates.customerOrAssignee !== undefined
        ? clampStr(updates.customerOrAssignee, 120)
        : op.customerOrAssignee,
    customerPhone:
      updates.customerPhone !== undefined ? clampStr(updates.customerPhone, 40) : op.customerPhone,
    guestsCount: nextGuests,
    eventType: nextEventType,
    pricingMode: updates.pricingMode ?? op.pricingMode ?? 'room_only',
    banquetPricingMode: nextBanquetMode,
    roomRatePerDay: clampNum(updates.roomRatePerDay ?? op.roomRatePerDay ?? 0, 0, 1000000000),
    packageRatePerPerson: clampNum(updates.packageRatePerPerson ?? op.packageRatePerPerson ?? 0, 0, 1000000000),
    tablesCount: clampInt(updates.tablesCount ?? op.tablesCount ?? 0, 0, 500),
    ratePerTable: clampNum(updates.ratePerTable ?? op.ratePerTable ?? 0, 0, 1000000000),
    drinksProvider: nextDrinksProvider,
    drinksFee: nextDrinksProvider === 'hotel' ? clampNum(updates.drinksFee ?? op.drinksFee ?? 0, 0, 10000000000) : 0,
    bandProvider: nextBandProvider,
    bandFee: nextBandProvider === 'hotel' ? clampNum(updates.bandFee ?? op.bandFee ?? 0, 0, 10000000000) : 0,
    amount: nextAmount,
    paidAmount: nextPaid,
    paymentMethod: nextMethod,
    status: nextStatus,
    includeSnacks: nextSnacks,
    includeTranslation: nextTranslation,
    translationProvider: nextProvider,
    translationLanguage: nextLang,
    translationRatePerDay: nextTransRate,
    discountMode: updates.discountMode ?? op.discountMode ?? 'amount',
    discountValue: clampNum(updates.discountValue ?? op.discountValue ?? 0, 0, 10000000000),
    discountAmount: clampNum(updates.discountAmount ?? op.discountAmount ?? 0, 0, 10000000000),
    extraServices: nextServices,
    notes: updates.notes !== undefined ? clampStr(updates.notes, 500) : op.notes,
    updatedAt: serverTimestamp(),
  });

  if (op.kind === 'meeting_rental' || (op.kind === 'dining_breakfast' && nextEventType === 'banquet')) {
    const slotRef = doc(db, 'publicMeetingSlots', op.id);
    const slotSnap = await getDoc(slotRef);
    const isSlotActive = nextStatus === 'pending' || nextStatus === 'in_progress';
    if (slotSnap.exists()) {
      batch.update(slotRef, {
        isPublic: isSlotActive,
        locationOrRoom: nextLoc || 'ຫ້ອງປະຊຸມ',
        date: nextDate,
        days: nextDays,
        timeSlot: nextTimeSlot || '08:00 - 17:00',
        status: nextStatus,
        updatedAt: serverTimestamp(),
      });
    } else if (isSlotActive && nextLoc && actor) {
      batch.set(slotRef, {
        isPublic: true,
        locationOrRoom: nextLoc,
        date: nextDate,
        days: nextDays,
        timeSlot: nextTimeSlot || '08:00 - 17:00',
        status: nextStatus,
        sourceKind: 'operation',
        staffUids: sanitizeStaffUids(actor.staffUids),
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const wasBanquet = isBanquetOperation(op.eventType, op.extraServices);
    if (
      actor &&
      nextStatus !== 'cancelled' &&
      nextEventType === 'banquet' &&
      nextGuests > 0 &&
      (!wasBanquet || nextGuests !== op.guestsCount || nextDate !== op.date)
    ) {
      const notifId = makeDocId('ntf');
      batch.set(doc(db, 'notifications', notifId), {
        type: 'banquet_kitchen',
        title: 'ອັບເດດງານລ້ຽງ → ແຈ້ງຫ້ອງອາຫານ!',
        message: clampStr(
          `${nextTitle} (${nextLoc || 'ຫ້ອງຈັດລ້ຽງ'}) · ${nextDate} · ${nextGuests} ຄົນ · ກົດເພື່ອເປີດຟອມປັບປຸງ`,
          400
        ),
        roomId: '',
        roomNumber: clampStr(nextLoc, 20),
        floorNumber: 0,
        bookingId: '',
        onlineRequestId: clampStr(op.onlineMeetingRequestId, 128),
        operationId: op.id,
        read: false,
        staffUids: sanitizeStaffUids(actor.staffUids),
        createdByUid: actor.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  }

  if (delta > 0 && op.kind !== 'maintenance' && actor) {
    const txId = makeDocId('tx');
    const txCategory: TransactionCategory =
      op.kind === 'meeting_rental' ? 'meeting_rental' : 'breakfast_dining';
    batch.set(doc(db, 'transactions', txId), {
      type: 'income' as TransactionType,
      category: txCategory,
      amount: delta,
      date: getTodayISO(),
      description: clampStr(`ຊຳລະເພີ່ມ (${nextTitle}) · ${op.customerOrAssignee}`, 300),
      paymentMethod: nextMethod,
      bookingId: '',
      roomNumber: clampStr(nextLoc, 20),
      floorNumber: 0,
      referenceNo: op.id.slice(0, 14),
      staffUids: sanitizeStaffUids(actor.staffUids),
      createdByUid: actor.uid,
      createdByName: clampStr(actor.userName, 120, 'Admin'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `hotelOperations/${op.id}`);
  }
}

export async function deleteHotelOperation(opId: string): Promise<void> {
  try {
    const slotRef = doc(db, 'publicMeetingSlots', opId);
    const slotSnap = await getDoc(slotRef);
    const batch = writeBatch(db);
    batch.delete(doc(db, 'hotelOperations', opId));
    if (slotSnap.exists()) {
      batch.delete(slotRef);
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `hotelOperations/${opId}`);
  }
}

// ==========================================
// Online Meeting Room Booking Requests
// ==========================================
export async function submitOnlineMeetingRequest(params: {
  title: string;
  locationOrRoom: string;
  organizerName: string;
  organizerPhone: string;
  date: string;
  days: number;
  timeSlot: string;
  guestsCount: number;
  eventType?: MeetingEventType;
  pricingMode: MeetingPricingMode;
  roomRatePerDay: number;
  packageRatePerPerson: number;
  includeSnacks: boolean;
  includeTranslation: boolean;
  translationProvider: TranslationProvider;
  translationLanguage: string;
  translationRatePerDay: number;
  extraServices: string[];
  estimatedTotal: number;
  notes: string;
  requesterUid?: string;
  requesterEmail?: string;
  staffUids?: string[];
}): Promise<{ requestId: string; requestCode: string; cancelToken: string }> {
  const requestId = makeDocId('mtg');
  const requestCode = `MTG-${Date.now().toString().slice(-6)}`;
  const cancelToken = generateCancelToken();
  const safeStaff = sanitizeStaffUids(params.staffUids ?? []);
  const safeRequesterUid =
    params.requesterUid && /^[a-zA-Z0-9_-]{1,128}$/.test(params.requesterUid)
      ? params.requesterUid
      : 'guest_public';
  const safeRequesterEmail =
    safeRequesterUid === 'guest_public' ? '' : clampStr(params.requesterEmail, 200);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date) ? params.date : getTodayISO();
  const safeDays = clampInt(params.days, 1, 365);
  const safeGuests = clampInt(params.guestsCount, 1, 5000);
  const safeServices = sanitizeExtraServices(params.extraServices);
  const safeEventType: MeetingEventType = isBanquetOperation(params.eventType, safeServices)
    ? 'banquet'
    : 'meeting';
  const safeTotal = clampNum(params.estimatedTotal, 0, 10000000000);
  const safeTitle = clampStr(params.title, 200, 'ຈອງຫ້ອງປະຊຸມອອນລາຍ');
  const safeRoom = clampStr(params.locationOrRoom, 100, 'ຫ້ອງປະຊຸມຊັ້ນ 2');
  const safeTimeSlot = clampStr(params.timeSlot, 80, '08:00 - 17:00');

  const batch = writeBatch(db);
  batch.set(doc(db, 'onlineMeetingRequests', requestId), {
    requestCode,
    title: safeTitle,
    locationOrRoom: safeRoom,
    organizerName: clampStr(params.organizerName, 120, 'Organizer'),
    organizerPhone: clampStr(params.organizerPhone, 40),
    date: safeDate,
    days: safeDays,
    timeSlot: safeTimeSlot,
    guestsCount: safeGuests,
    eventType: safeEventType,
    pricingMode: params.pricingMode,
    roomRatePerDay: clampNum(params.roomRatePerDay, 0, 1000000000),
    packageRatePerPerson: clampNum(params.packageRatePerPerson, 0, 1000000000),
    includeSnacks: Boolean(params.includeSnacks || params.pricingMode === 'package_per_person'),
    includeTranslation: Boolean(params.includeTranslation),
    translationProvider: params.translationProvider,
    translationLanguage: params.includeTranslation ? clampStr(params.translationLanguage, 60) : '',
    translationRatePerDay: params.includeTranslation && params.translationProvider === 'hotel'
      ? clampNum(params.translationRatePerDay, 0, 1000000000)
      : 0,
    extraServices: safeServices,
    estimatedTotal: safeTotal,
    notes: clampStr(params.notes, 500),
    status: 'pending',
    replyMessage: '',
    operationId: '',
    cancelToken,
    cancelProof: '',
    requesterUid: safeRequesterUid,
    requesterEmail: safeRequesterEmail,
    staffUids: safeStaff,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'onlineMeetingReplies', requestId), {
    requestCode,
    title: safeTitle,
    locationOrRoom: safeRoom,
    date: safeDate,
    days: safeDays,
    guestsCount: safeGuests,
    eventType: safeEventType,
    pricingMode: params.pricingMode,
    estimatedTotal: safeTotal,
    status: 'pending',
    replyMessage: '',
    operationId: '',
    requesterUid: safeRequesterUid,
    staffUids: safeStaff,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'publicMeetingSlots', requestId), {
    isPublic: true,
    locationOrRoom: safeRoom,
    date: safeDate,
    days: safeDays,
    timeSlot: safeTimeSlot,
    status: 'pending',
    sourceKind: 'online_request',
    staffUids: safeStaff,
    createdByUid: safeRequesterUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const notifId = makeDocId('ntf');
  batch.set(doc(db, 'notifications', notifId), {
    type: 'online_meeting',
    title:
      safeEventType === 'banquet'
        ? 'ແຈ້ງເຕືອນ: ມີການຈອງງານລ້ຽງ/ຫ້ອງປະຊຸມອອນລາຍໃໝ່!'
        : 'ແຈ້ງເຕືອນ: ມີການຈອງຫ້ອງປະຊຸມອອນລາຍໃໝ່!',
    message: clampStr(
      `${safeTitle} (${safeRoom}) · ${safeDate} · ${safeDays} ມື້ · ${safeGuests} ທ່ານ · ຜູ້ຈອງ: ${params.organizerName}`,
      400
    ),
    roomId: '',
    roomNumber: clampStr(safeRoom, 20),
    floorNumber: 0,
    bookingId: '',
    onlineRequestId: requestId,
    operationId: '',
    read: false,
    staffUids: safeStaff,
    createdByUid: safeRequesterUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return { requestId, requestCode, cancelToken };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onlineMeetingRequests/${requestId}`);
  }
}

export async function confirmOnlineMeetingRequest(params: {
  request: OnlineMeetingRequest;
  days?: number;
  guestsCount?: number;
  eventType?: MeetingEventType;
  pricingMode?: MeetingPricingMode;
  banquetPricingMode?: BanquetPricingMode;
  tablesCount?: number;
  ratePerTable?: number;
  drinksProvider?: DrinksProvider;
  drinksFee?: number;
  bandProvider?: BandProvider;
  bandFee?: number;
  translationProvider?: TranslationProvider;
  finalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  roomRatePerDay: number;
  packageRatePerPerson: number;
  translationRatePerDay: number;
  discountMode: DiscountMode;
  discountValue: number;
  discountAmount: number;
  replyMessage: string;
  uid: string;
  userName: string;
  staffUids: string[];
}): Promise<string> {
  const opId = makeDocId('op');
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeDays = clampInt(params.days ?? params.request.days, 1, 365);
  const safeGuests = clampInt(params.guestsCount ?? params.request.guestsCount, 1, 5000);
  const safePricingMode = params.pricingMode ?? params.request.pricingMode;
  const safeServices = sanitizeExtraServices(params.request.extraServices);
  const safeEventType: MeetingEventType = isBanquetOperation(
    params.eventType ?? params.request.eventType,
    safeServices
  )
    ? 'banquet'
    : 'meeting';
  const safeBanquetMode: BanquetPricingMode = params.banquetPricingMode ?? 'venue_only';
  const safeDrinksProvider: DrinksProvider = params.drinksProvider === 'hotel' ? 'hotel' : 'self';
  const safeBandProvider: BandProvider =
    params.bandProvider === 'hotel' || params.bandProvider === 'self' ? params.bandProvider : 'none';
  const safeTransProvider = params.translationProvider ?? params.request.translationProvider;
  const safeAmount = clampNum(params.finalAmount, 0, 10000000000);
  const safePaid = clampNum(params.paidAmount, 0, 10000000000);
  const defaultReply = `ຢືນຢັນຈອງຫ້ອງປະຊຸມສຳເລັດ: ${params.request.title} (${params.request.locationOrRoom}) ວັນທີ ${params.request.date} (${safeDays} ມື້) ລະຫັດ ${params.request.requestCode}`;
  const finalReply = clampStr(params.replyMessage || defaultReply, 500, defaultReply);

  let linkedTransactionId = '';
  const batch = writeBatch(db);

  if (safePaid > 0) {
    linkedTransactionId = makeDocId('tx');
    batch.set(doc(db, 'transactions', linkedTransactionId), {
      type: 'income' as TransactionType,
      category: 'meeting_rental' as TransactionCategory,
      amount: safePaid,
      date: getTodayISO(),
      description: clampStr(
        `ຫ້ອງປະຊຸມ (ອອນລາຍ): ${params.request.title} · ${params.request.organizerName} [${params.request.requestCode}]`,
        300
      ),
      paymentMethod: params.paymentMethod,
      bookingId: '',
      roomNumber: clampStr(params.request.locationOrRoom, 20),
      floorNumber: 0,
      referenceNo: params.request.requestCode,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdByName: clampStr(params.userName, 120, 'Staff'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  batch.set(doc(db, 'hotelOperations', opId), {
    kind: 'meeting_rental' as OperationKind,
    title: clampStr(params.request.title, 200),
    locationOrRoom: clampStr(params.request.locationOrRoom, 100),
    date: params.request.date,
    days: safeDays,
    timeSlot: clampStr(params.request.timeSlot, 80),
    customerOrAssignee: clampStr(params.request.organizerName, 120),
    customerPhone: clampStr(params.request.organizerPhone, 40),
    guestsCount: safeGuests,
    eventType: safeEventType,
    pricingMode: safePricingMode,
    banquetPricingMode: safeBanquetMode,
    roomRatePerDay: clampNum(params.roomRatePerDay, 0, 1000000000),
    packageRatePerPerson: clampNum(params.packageRatePerPerson, 0, 1000000000),
    tablesCount: clampInt(params.tablesCount ?? 0, 0, 500),
    ratePerTable: clampNum(params.ratePerTable ?? 0, 0, 1000000000),
    drinksProvider: safeDrinksProvider,
    drinksFee: safeDrinksProvider === 'hotel' ? clampNum(params.drinksFee ?? 0, 0, 10000000000) : 0,
    bandProvider: safeBandProvider,
    bandFee: safeBandProvider === 'hotel' ? clampNum(params.bandFee ?? 0, 0, 10000000000) : 0,
    amount: safeAmount,
    paidAmount: safePaid,
    paymentMethod: params.paymentMethod,
    status: 'pending' as OperationStatus,
    linkedTransactionId,
    includeSnacks: Boolean(params.request.includeSnacks),
    includeTranslation: Boolean(params.request.includeTranslation),
    translationProvider: safeTransProvider,
    translationLanguage: clampStr(params.request.translationLanguage, 60),
    translationRatePerDay: clampNum(params.translationRatePerDay, 0, 1000000000),
    discountMode: params.discountMode,
    discountValue: clampNum(params.discountValue, 0, 10000000000),
    discountAmount: clampNum(params.discountAmount, 0, 10000000000),
    onlineMeetingRequestId: params.request.id,
    extraServices: safeServices,
    notes: clampStr(`[ອອນລາຍ ${params.request.requestCode}] ${params.request.notes}`.trim(), 500),
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdByName: clampStr(params.userName, 120, 'Staff'),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // Create active publicMeetingSlot for the confirmed operation & retire online request slot
  batch.set(doc(db, 'publicMeetingSlots', opId), {
    isPublic: true,
    locationOrRoom: clampStr(params.request.locationOrRoom, 100, 'ຫ້ອງປະຊຸມ'),
    date: params.request.date,
    days: safeDays,
    timeSlot: clampStr(params.request.timeSlot, 80, '08:00 - 17:00'),
    status: 'pending',
    sourceKind: 'operation',
    staffUids: safeStaff,
    createdByUid: params.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  const reqSlotRef = doc(db, 'publicMeetingSlots', params.request.id);
  const reqSlotSnap = await getDoc(reqSlotRef);
  if (reqSlotSnap.exists()) {
    batch.update(reqSlotRef, {
      isPublic: false,
      status: 'confirmed',
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
  }

  batch.update(doc(db, 'onlineMeetingRequests', params.request.id), {
    days: safeDays,
    guestsCount: safeGuests,
    pricingMode: safePricingMode,
    translationProvider: safeTransProvider,
    status: 'confirmed',
    replyMessage: finalReply,
    operationId: opId,
    staffUids: safeStaff,
    updatedAt: serverTimestamp(),
  });

  const repRef = doc(db, 'onlineMeetingReplies', params.request.id);
  const repSnap = await getDoc(repRef);
  if (repSnap.exists()) {
    batch.update(repRef, {
      days: safeDays,
      guestsCount: safeGuests,
      pricingMode: safePricingMode,
      estimatedTotal: safeAmount,
      status: 'confirmed',
      replyMessage: finalReply,
      operationId: opId,
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
  }

  if (safeEventType === 'banquet' && safeGuests > 0) {
    const notifId = makeDocId('ntf');
    batch.set(doc(db, 'notifications', notifId), {
      type: 'banquet_kitchen',
      title: 'ແຈ້ງເຕືອນຫ້ອງອາຫານ: ຢືນຢັນງານລ້ຽງແລ້ວ!',
      message: clampStr(
        `${params.request.title} (${params.request.locationOrRoom}) · ${params.request.date} · ${safeGuests} ຄົນ · ກົດເພື່ອເປີດຟອມປັບປຸງ`,
        400
      ),
      roomId: '',
      roomNumber: clampStr(params.request.locationOrRoom, 20),
      floorNumber: 0,
      bookingId: '',
      onlineRequestId: params.request.id,
      operationId: opId,
      read: false,
      staffUids: safeStaff,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await appendMarkRequestNotificationsReadToBatch(batch, params.request.id);

  try {
    await batch.commit();
    return opId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `onlineMeetingRequests/${params.request.id}`);
  }
}

export async function rejectOnlineMeetingRequest(params: {
  request: OnlineMeetingRequest;
  replyMessage: string;
  staffUids: string[];
}): Promise<void> {
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const finalReply = clampStr(
    params.replyMessage || `ຂໍອະໄພ: ຫ້ອງປະຊຸມ ${params.request.locationOrRoom} ບໍ່ວ່າງໃນວັນທີ ${params.request.date}`,
    500
  );
  const batch = writeBatch(db);
  batch.update(doc(db, 'onlineMeetingRequests', params.request.id), {
    status: 'rejected',
    replyMessage: finalReply,
    staffUids: safeStaff,
    updatedAt: serverTimestamp(),
  });
  const repRef = doc(db, 'onlineMeetingReplies', params.request.id);
  const repSnap = await getDoc(repRef);
  if (repSnap.exists()) {
    batch.update(repRef, {
      status: 'rejected',
      replyMessage: finalReply,
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
  }
  const reqSlotRef = doc(db, 'publicMeetingSlots', params.request.id);
  const reqSlotSnap = await getDoc(reqSlotRef);
  if (reqSlotSnap.exists()) {
    batch.update(reqSlotRef, {
      isPublic: false,
      status: 'cancelled',
      staffUids: safeStaff,
      updatedAt: serverTimestamp(),
    });
  }
  await appendMarkRequestNotificationsReadToBatch(batch, params.request.id);
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineMeetingRequests/${params.request.id}`);
  }
}

export async function cancelOnlineMeetingRequest(params: {
  requestId: string;
  requesterUid: string;
  cancelToken?: string;
  isOperator?: boolean;
}): Promise<void> {
  const replyMsg = params.isOperator
    ? 'ຍົກເລີກຄຳຂໍຈອງຫ້ອງປະຊຸມໂດຍພະນັກງານໂຮງແຮມ'
    : 'ຍົກເລີກການຈອງຫ້ອງປະຊຸມໂດຍຜູ້ຈອງ';
  const batch = writeBatch(db);
  const payload: Record<string, unknown> = {
    status: 'cancelled',
    replyMessage: replyMsg,
    updatedAt: serverTimestamp(),
  };
  if (!params.isOperator && params.requesterUid === 'guest_public') {
    payload.cancelProof = clampStr(params.cancelToken, 64);
  }
  batch.update(doc(db, 'onlineMeetingRequests', params.requestId), payload);
  const repRef = doc(db, 'onlineMeetingReplies', params.requestId);
  const repSnap = await getDoc(repRef);
  if (repSnap.exists()) {
    batch.update(repRef, {
      status: 'cancelled',
      replyMessage: replyMsg,
      updatedAt: serverTimestamp(),
    });
  }
  const reqSlotRef = doc(db, 'publicMeetingSlots', params.requestId);
  const reqSlotSnap = await getDoc(reqSlotRef);
  if (reqSlotSnap.exists()) {
    batch.update(reqSlotRef, {
      isPublic: false,
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  }
  if (params.isOperator) {
    await appendMarkRequestNotificationsReadToBatch(batch, params.requestId);
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `onlineMeetingRequests/${params.requestId}`);
  }
}

export async function createCustomCategory(params: {
  type: TransactionType;
  label: string;
  uid: string;
  staffUids: string[];
}): Promise<string> {
  const catId = makeDocId('cat');
  const cleanLabel = clampStr(params.label, 80);
  if (!cleanLabel) throw new Error('ກະລຸນາປ້ອນຊື່ໝວດໝູ່');
  try {
    await setDoc(doc(db, 'customCategories', catId), {
      type: params.type,
      label: cleanLabel,
      staffUids: sanitizeStaffUids(params.staffUids),
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return cleanLabel;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `customCategories/${catId}`);
  }
}

export async function deleteCustomCategory(catId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'customCategories', catId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `customCategories/${catId}`);
  }
}

function haveSameUids(existing: unknown, target: string[]): boolean {
  if (!Array.isArray(existing) || existing.length !== target.length) return false;
  const setA = new Set(existing.map(String));
  if (setA.size !== target.length) return false;
  return target.every((u) => setA.has(u));
}

export async function syncStaffUidsAcrossCollections(
  nextStaffUids: string[]
): Promise<{ updatedCount: number; failedCount: number }> {
  const safeUids = sanitizeStaffUids(nextStaffUids);
  const collectionNames = [
    'hotelSettings',
    'floors',
    'rooms',
    'publicRooms',
    'roomTypes',
    'meetingHalls',
    'bookings',
    'mealLogs',
    'onlineBookings',
    'onlineBookingReplies',
    'onlineMeetingRequests',
    'onlineMeetingReplies',
    'publicMeetingSlots',
    'notifications',
    'transactions',
    'hotelOperations',
    'customCategories',
    'employees',
    'payrollRecords',
  ];

  let updatedCount = 0;
  let failedCount = 0;
  const currentUser = auth.currentUser;
  const isBoot =
    Boolean(currentUser?.email) &&
    currentUser!.email!.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

  for (const colName of collectionNames) {
    let docsToUpdate: ReturnType<typeof doc>[] = [];
    try {
      if (colName === 'hotelSettings') {
        const mainSnap = await getDoc(doc(db, 'hotelSettings', 'main'));
        if (mainSnap.exists() && !haveSameUids(mainSnap.data().staffUids, safeUids)) {
          docsToUpdate.push(doc(db, 'hotelSettings', 'main'));
        }
      } else {
        const q =
          isBoot || !currentUser
            ? collection(db, colName)
            : query(collection(db, colName), where('staffUids', 'array-contains', currentUser.uid));
        const snap = await getDocs(q);
        snap.forEach((d) => {
          const current = d.data().staffUids;
          if (!haveSameUids(current, safeUids)) {
            docsToUpdate.push(doc(db, colName, d.id));
          }
        });
      }
    } catch (err) {
      console.warn(`Skipped reading ${colName} during staffUids sync:`, err);
      continue;
    }

    if (docsToUpdate.length === 0) continue;

    const chunkSize = 400;
    for (let i = 0; i < docsToUpdate.length; i += chunkSize) {
      const chunk = docsToUpdate.slice(i, i + chunkSize);
      try {
        const batch = writeBatch(db);
        for (const ref of chunk) {
          batch.update(ref, {
            staffUids: safeUids,
            updatedAt: serverTimestamp(),
          });
        }
        await batch.commit();
        updatedCount += chunk.length;
      } catch {
        // Fallback: update individually so one legacy doc cannot block remaining docs
        for (const ref of chunk) {
          try {
            await updateDoc(ref, {
              staffUids: safeUids,
              updatedAt: serverTimestamp(),
            });
            updatedCount += 1;
          } catch (docErr) {
            failedCount += 1;
            console.warn(`Failed syncing staffUids on ${ref.path}:`, docErr);
          }
        }
      }
    }
  }

  return { updatedCount, failedCount };
}

function collectOperatorUids(
  staffList: StaffMember[],
  adminsList: AdminRecord[] = [],
  extraInclude: string[] = [],
  excludeUids: string[] = []
): string[] {
  const exclude = new Set(excludeUids);
  return sanitizeStaffUids([
    ...staffList.filter((s) => s.active && !exclude.has(s.uid)).map((s) => s.uid),
    ...adminsList.filter((a) => !exclude.has(a.uid)).map((a) => a.uid),
    ...extraInclude.filter((u) => !exclude.has(u)),
  ]);
}

export async function syncAllOperatorAccess(params: {
  currentStaffList: StaffMember[];
  currentAdminsList?: AdminRecord[];
}): Promise<{ updatedCount: number; failedCount: number }> {
  const nextUids = collectOperatorUids(
    params.currentStaffList,
    params.currentAdminsList ?? []
  );
  return syncStaffUidsAcrossCollections(nextUids);
}

export async function approveStaffMember(params: {
  targetUid: string;
  email: string;
  displayName: string;
  position?: string;
  permissions?: NavTab[];
  assignedBuildingId?: string;
  adminUid: string;
  currentStaffList: StaffMember[];
  currentAdminsList?: AdminRecord[];
}): Promise<void> {
  const staffRef = doc(db, 'staff', params.targetUid);
  const userRef = doc(db, 'users', params.targetUid);
  const safePosition = clampStr(params.position, 60, 'counter');
  const safePermissions =
    params.permissions && params.permissions.length > 0
      ? params.permissions.slice(0, 20)
      : DEFAULT_STAFF_TABS;
  const safeAssignedBuilding =
    params.assignedBuildingId && params.assignedBuildingId.trim()
      ? sanitizeId(params.assignedBuildingId.trim()).slice(0, 64)
      : 'all';

  try {
    await setDoc(staffRef, {
      uid: params.targetUid,
      email: clampStr(params.email, 200),
      displayName: clampStr(params.displayName, 120, 'Staff'),
      active: true,
      position: safePosition,
      permissions: safePermissions,
      assignedBuildingId: safeAssignedBuilding,
      addedByUid: params.adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(userRef, {
      role: 'staff',
      position: safePosition,
      permissions: safePermissions,
      assignedBuildingId: safeAssignedBuilding,
      updatedAt: serverTimestamp(),
    });

    const nextUids = collectOperatorUids(
      params.currentStaffList,
      params.currentAdminsList ?? [],
      [params.targetUid]
    );
    await syncStaffUidsAcrossCollections(nextUids);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `staff/${params.targetUid}`);
  }
}

export async function updateStaffPermissions(params: {
  targetUid: string;
  position: string;
  permissions: NavTab[];
  assignedBuildingId?: string;
  active?: boolean;
  currentStaffList?: StaffMember[];
  currentAdminsList?: AdminRecord[];
}): Promise<void> {
  const safePosition = clampStr(params.position, 60, 'counter');
  const safePermissions = params.permissions.slice(0, 20);
  const safeAssignedBuilding =
    params.assignedBuildingId !== undefined
      ? params.assignedBuildingId.trim()
        ? sanitizeId(params.assignedBuildingId.trim()).slice(0, 64)
        : 'all'
      : undefined;
  try {
    await updateDoc(doc(db, 'staff', params.targetUid), {
      position: safePosition,
      permissions: safePermissions,
      ...(safeAssignedBuilding !== undefined ? { assignedBuildingId: safeAssignedBuilding } : {}),
      ...(params.active !== undefined ? { active: Boolean(params.active) } : {}),
      updatedAt: serverTimestamp(),
    });
    const userSnap = await getDoc(doc(db, 'users', params.targetUid));
    if (userSnap.exists()) {
      const currentUserRole = userSnap.data()?.role;
      await updateDoc(doc(db, 'users', params.targetUid), {
        position: safePosition,
        permissions: safePermissions,
        ...(safeAssignedBuilding !== undefined ? { assignedBuildingId: safeAssignedBuilding } : {}),
        ...(params.active !== undefined && currentUserRole !== 'admin'
          ? { role: params.active ? 'staff' : 'pending' }
          : {}),
        updatedAt: serverTimestamp(),
      });
    }

    if (params.currentStaffList) {
      const nextUids = collectOperatorUids(
        params.currentStaffList,
        params.currentAdminsList ?? [],
        params.active === false ? [] : [params.targetUid],
        params.active === false ? [params.targetUid] : []
      );
      await syncStaffUidsAcrossCollections(nextUids);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `staff/${params.targetUid}`);
  }
}

export async function setAdminDelegation(params: {
  targetUid: string;
  email: string;
  displayName: string;
  roleLabel?: string;
  displayAsOwner?: boolean;
  makeAdmin: boolean;
  adminUid: string;
  currentStaffList: StaffMember[];
  currentAdminsList: AdminRecord[];
}): Promise<void> {
  try {
    const adminRef = doc(db, 'admins', params.targetUid);
    const userRef = doc(db, 'users', params.targetUid);
    const staffRef = doc(db, 'staff', params.targetUid);

    if (params.makeAdmin) {
      const safeName = clampStr(params.displayName, 120, 'ເຈົ້າຂອງໂຮງແຮມ');
      const displayAsOwner = params.displayAsOwner ?? true;
      const safeRoleLabel = clampStr(
        params.roleLabel,
        80,
        displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'
      );

      await setDoc(adminRef, {
        uid: params.targetUid,
        email: clampStr(params.email, 200),
        displayName: safeName,
        roleLabel: safeRoleLabel,
        displayAsOwner,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const staffSnap = await getDoc(staffRef);
      if (!staffSnap.exists()) {
        await setDoc(staffRef, {
          uid: params.targetUid,
          email: clampStr(params.email, 200),
          displayName: safeName,
          active: true,
          position: 'deputy',
          permissions: ALL_NAV_TABS,
          addedByUid: params.adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(staffRef, {
          displayName: safeName,
          active: true,
          position: 'deputy',
          permissions: ALL_NAV_TABS,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(userRef, {
        displayName: safeName,
        role: 'admin',
        position: 'deputy',
        permissions: ALL_NAV_TABS,
        updatedAt: serverTimestamp(),
      });

      const nextUids = collectOperatorUids(
        params.currentStaffList,
        params.currentAdminsList,
        [params.targetUid]
      );
      await syncStaffUidsAcrossCollections(nextUids);
    } else {
      await deleteDoc(adminRef);
      const staffSnap = await getDoc(staffRef);
      const hasActiveStaff = staffSnap.exists() && staffSnap.data().active === true;
      await updateDoc(userRef, {
        role: hasActiveStaff ? 'staff' : 'pending',
        updatedAt: serverTimestamp(),
      });

      const nextUids = collectOperatorUids(
        params.currentStaffList,
        params.currentAdminsList,
        hasActiveStaff ? [params.targetUid] : [],
        hasActiveStaff ? [] : [params.targetUid]
      );
      await syncStaffUidsAcrossCollections(nextUids);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${params.targetUid}`);
  }
}

export async function updateAdminProfile(params: {
  targetUid: string;
  displayName: string;
  roleLabel: string;
  displayAsOwner: boolean;
}): Promise<void> {
  try {
    const safeName = clampStr(params.displayName, 120, 'ເຈົ້າຂອງໂຮງແຮມ');
    const safeRoleLabel = clampStr(
      params.roleLabel,
      80,
      params.displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'
    );

    const adminRef = doc(db, 'admins', params.targetUid);
    const adminSnap = await getDoc(adminRef);
    if (adminSnap.exists()) {
      await updateDoc(adminRef, {
        displayName: safeName,
        roleLabel: safeRoleLabel,
        displayAsOwner: Boolean(params.displayAsOwner),
        updatedAt: serverTimestamp(),
      });
    }

    const userRef = doc(db, 'users', params.targetUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }

    const staffRef = doc(db, 'staff', params.targetUid);
    const staffSnap = await getDoc(staffRef);
    if (staffSnap.exists()) {
      await updateDoc(staffRef, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `admins/${params.targetUid}`);
  }
}

export async function updateUserDisplayName(params: {
  targetUid: string;
  displayName: string;
}): Promise<void> {
  try {
    const safeName = clampStr(params.displayName, 120, 'Staff');
    const userRef = doc(db, 'users', params.targetUid);
    const userSnap = await getDoc(userRef);
    if (userSnap.exists()) {
      await updateDoc(userRef, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
    const staffRef = doc(db, 'staff', params.targetUid);
    const staffSnap = await getDoc(staffRef);
    if (staffSnap.exists()) {
      await updateDoc(staffRef, {
        displayName: safeName,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${params.targetUid}`);
  }
}

export async function replaceAdminDelegation(params: {
  oldAdminUid: string;
  newTargetUid: string;
  newEmail: string;
  newDisplayName: string;
  roleLabel?: string;
  displayAsOwner?: boolean;
  removeOldFromUsers?: boolean;
  adminUid: string;
  currentStaffList: StaffMember[];
  currentAdminsList: AdminRecord[];
}): Promise<void> {
  try {
    if (params.oldAdminUid && params.oldAdminUid !== params.newTargetUid) {
      const oldAdminRef = doc(db, 'admins', params.oldAdminUid);
      if ((await getDoc(oldAdminRef)).exists()) {
        await deleteDoc(oldAdminRef);
      }
      const oldStaffRef = doc(db, 'staff', params.oldAdminUid);
      if ((await getDoc(oldStaffRef)).exists()) {
        await deleteDoc(oldStaffRef);
      }
      const oldUserRef = doc(db, 'users', params.oldAdminUid);
      if ((await getDoc(oldUserRef)).exists()) {
        if (params.removeOldFromUsers) {
          await deleteDoc(oldUserRef);
        } else {
          await updateDoc(oldUserRef, {
            role: 'pending',
            updatedAt: serverTimestamp(),
          });
        }
      }
    }

    const safeName = clampStr(params.newDisplayName, 120, 'ເຈົ້າຂອງໂຮງແຮມ');
    const displayAsOwner = params.displayAsOwner ?? true;
    const safeRoleLabel = clampStr(
      params.roleLabel,
      80,
      displayAsOwner ? 'ເຈົ້າຂອງໂຮງແຮມ' : 'ຜູ້ບໍລິຫານ (Admin)'
    );

    await setDoc(doc(db, 'admins', params.newTargetUid), {
      uid: params.newTargetUid,
      email: clampStr(params.newEmail, 200),
      displayName: safeName,
      roleLabel: safeRoleLabel,
      displayAsOwner,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const newStaffRef = doc(db, 'staff', params.newTargetUid);
    if ((await getDoc(newStaffRef)).exists()) {
      await updateDoc(newStaffRef, {
        displayName: safeName,
        active: true,
        position: 'deputy',
        permissions: ALL_NAV_TABS,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(newStaffRef, {
        uid: params.newTargetUid,
        email: clampStr(params.newEmail, 200),
        displayName: safeName,
        active: true,
        position: 'deputy',
        permissions: ALL_NAV_TABS,
        addedByUid: params.adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(doc(db, 'users', params.newTargetUid), {
      displayName: safeName,
      role: 'admin',
      position: 'deputy',
      permissions: ALL_NAV_TABS,
      updatedAt: serverTimestamp(),
    });

    const nextUids = collectOperatorUids(
      params.currentStaffList,
      params.currentAdminsList,
      [params.newTargetUid],
      params.oldAdminUid && params.oldAdminUid !== params.newTargetUid ? [params.oldAdminUid] : []
    );
    await syncStaffUidsAcrossCollections(nextUids);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `admins/${params.newTargetUid}`);
  }
}

export async function deleteUserAccountRecord(params: {
  targetUid: string;
  currentStaffList: StaffMember[];
  currentAdminsList: AdminRecord[];
}): Promise<void> {
  try {
    const adminSnap = await getDoc(doc(db, 'admins', params.targetUid));
    if (adminSnap.exists()) {
      await deleteDoc(doc(db, 'admins', params.targetUid));
    }
    const staffSnap = await getDoc(doc(db, 'staff', params.targetUid));
    if (staffSnap.exists()) {
      await deleteDoc(doc(db, 'staff', params.targetUid));
    }
    const userSnap = await getDoc(doc(db, 'users', params.targetUid));
    if (userSnap.exists()) {
      await deleteDoc(doc(db, 'users', params.targetUid));
    }

    const nextUids = collectOperatorUids(
      params.currentStaffList,
      params.currentAdminsList,
      [],
      [params.targetUid]
    );
    await syncStaffUidsAcrossCollections(nextUids);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${params.targetUid}`);
  }
}

export async function revokeStaffMember(params: {
  targetUid: string;
  currentStaffList: StaffMember[];
  currentAdminsList?: AdminRecord[];
}): Promise<void> {
  try {
    const adminSnap = await getDoc(doc(db, 'admins', params.targetUid));
    if (adminSnap.exists()) {
      await deleteDoc(doc(db, 'admins', params.targetUid));
    }
    const staffSnap = await getDoc(doc(db, 'staff', params.targetUid));
    if (staffSnap.exists()) {
      await deleteDoc(doc(db, 'staff', params.targetUid));
    }
    await updateDoc(doc(db, 'users', params.targetUid), {
      role: 'pending',
      updatedAt: serverTimestamp(),
    });

    const nextUids = collectOperatorUids(
      params.currentStaffList,
      params.currentAdminsList ?? [],
      [],
      [params.targetUid]
    );
    await syncStaffUidsAcrossCollections(nextUids);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `staff/${params.targetUid}`);
  }
}

// ==========================================
// HR Employee Registry & One-Click Payroll
// ==========================================
export async function createEmployee(params: {
  fullName: string;
  positionCode: string;
  positionLabel?: string;
  gender: EmployeeGender;
  phone: string;
  email?: string;
  linkedUid?: string;
  startDate: string;
  employmentType: EmploymentType;
  monthlySalary: number;
  photoUrl?: string;
  notes?: string;
  uid: string;
  staffUids: string[];
}): Promise<string> {
  const empId = makeDocId('emp');
  const safePosCode = clampStr(params.positionCode, 40, 'other');
  const safePosLabel = clampStr(params.positionLabel || getPositionLabel(safePosCode), 80, 'ພະນັກງານ');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.startDate) ? params.startDate : getTodayISO();
  const safePhoto = clampStr(params.photoUrl, 150000);

  try {
    await setDoc(doc(db, 'employees', empId), {
      fullName: clampStr(params.fullName, 120, 'ພະນັກງານ'),
      positionCode: safePosCode,
      positionLabel: safePosLabel,
      gender: params.gender === 'male' ? 'male' : 'female',
      phone: clampStr(params.phone, 40),
      email: clampStr(params.email, 200),
      linkedUid: clampStr(params.linkedUid, 128),
      startDate: safeDate,
      employmentType: params.employmentType === 'existing' ? 'existing' : 'new',
      monthlySalary: clampNum(params.monthlySalary, 0, 10000000000),
      status: 'active',
      resignedDate: '',
      resignReason: '',
      photoUrl: safePhoto,
      notes: clampStr(params.notes, 500),
      staffUids: sanitizeStaffUids(params.staffUids),
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return empId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `employees/${empId}`);
  }
}

export async function updateEmployee(
  employeeId: string,
  updates: {
    fullName?: string;
    positionCode?: string;
    positionLabel?: string;
    gender?: EmployeeGender;
    phone?: string;
    email?: string;
    startDate?: string;
    employmentType?: EmploymentType;
    monthlySalary?: number;
    photoUrl?: string;
    notes?: string;
  }
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.fullName !== undefined) payload.fullName = clampStr(updates.fullName, 120, 'ພະນັກງານ');
  if (updates.positionCode !== undefined) {
    const safeCode = clampStr(updates.positionCode, 40, 'other');
    payload.positionCode = safeCode;
    payload.positionLabel = clampStr(updates.positionLabel || getPositionLabel(safeCode), 80);
  }
  if (updates.gender !== undefined) payload.gender = updates.gender === 'male' ? 'male' : 'female';
  if (updates.phone !== undefined) payload.phone = clampStr(updates.phone, 40);
  if (updates.email !== undefined) payload.email = clampStr(updates.email, 200);
  if (updates.startDate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(updates.startDate)) {
    payload.startDate = updates.startDate;
  }
  if (updates.employmentType !== undefined) {
    payload.employmentType = updates.employmentType === 'existing' ? 'existing' : 'new';
  }
  if (updates.monthlySalary !== undefined) {
    payload.monthlySalary = clampNum(updates.monthlySalary, 0, 10000000000);
  }
  if (updates.photoUrl !== undefined) {
    payload.photoUrl = clampStr(updates.photoUrl, 150000);
  }
  if (updates.notes !== undefined) payload.notes = clampStr(updates.notes, 500);

  try {
    await updateDoc(doc(db, 'employees', employeeId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employees/${employeeId}`);
  }
}

export async function markEmployeeResigned(params: {
  employeeId: string;
  resignedDate: string;
  resignReason: string;
}): Promise<void> {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.resignedDate)
    ? params.resignedDate
    : getTodayISO();
  try {
    await updateDoc(doc(db, 'employees', params.employeeId), {
      status: 'resigned',
      resignedDate: safeDate,
      resignReason: clampStr(params.resignReason, 300),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employees/${params.employeeId}`);
  }
}

export async function rehireEmployee(employeeId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'employees', employeeId), {
      status: 'active',
      resignedDate: '',
      resignReason: '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `employees/${employeeId}`);
  }
}

export async function deleteEmployee(employeeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'employees', employeeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `employees/${employeeId}`);
  }
}

export async function payEmployeeSalary(params: {
  employee: Employee;
  monthKey: string;
  amount: number;
  paidDate: string;
  paymentMethod: PaymentMethod;
  verifiedByUid: string;
  verifiedByName: string;
  notes?: string;
  staffUids: string[];
}): Promise<string> {
  const payrollId = makeDocId('pay');
  const txId = makeDocId('tx');
  const safeStaff = sanitizeStaffUids(params.staffUids);
  const safeAmount = clampNum(params.amount, 1, 10000000000);
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.paidDate) ? params.paidDate : getTodayISO();
  const safeMonth = /^\d{4}-\d{2}$/.test(params.monthKey) ? params.monthKey : safeDate.slice(0, 7);
  const safeVerifier = clampStr(params.verifiedByName, 120, 'Admin');

  const batch = writeBatch(db);
  batch.set(doc(db, 'transactions', txId), {
    type: 'expense' as TransactionType,
    category: 'payroll' as TransactionCategory,
    amount: safeAmount,
    date: safeDate,
    description: clampStr(
      `ຈ່າຍເງິນເດືອນ ${safeMonth}: ${params.employee.fullName} (${params.employee.positionLabel}) · ຢັ້ງຢືນໂດຍ ${safeVerifier}`,
      300
    ),
    paymentMethod: params.paymentMethod,
    bookingId: '',
    roomNumber: '',
    floorNumber: 0,
    referenceNo: `PAY-${safeMonth}`,
    staffUids: safeStaff,
    createdByUid: params.verifiedByUid,
    createdByName: safeVerifier,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  batch.set(doc(db, 'payrollRecords', payrollId), {
    employeeId: params.employee.id,
    employeeName: clampStr(params.employee.fullName, 120),
    positionLabel: clampStr(params.employee.positionLabel, 80),
    monthKey: safeMonth,
    amount: safeAmount,
    paidDate: safeDate,
    paymentMethod: params.paymentMethod,
    verifiedByUid: params.verifiedByUid,
    verifiedByName: safeVerifier,
    linkedTransactionId: txId,
    notes: clampStr(params.notes, 300),
    staffUids: safeStaff,
    createdByUid: params.verifiedByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
    return payrollId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `payrollRecords/${payrollId}`);
  }
}
