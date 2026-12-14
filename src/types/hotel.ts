import type { Timestamp } from 'firebase/firestore';

export type CurrencyCode = 'LAK' | 'THB' | 'USD';

export type RoomType = string;

export const DEFAULT_ROOM_TYPE_CODES = [
  'single',
  'twin',
  'standard',
  'deluxe',
  'suite',
  'vip',
] as const;

export type RoomStatus = 'available' | 'occupied' | 'reserved' | 'cleaning' | 'maintenance';

export type BookingStatus = 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled';

export type BookingSource = 'direct' | 'online';

export type TransactionType = 'income' | 'expense';

export type TransactionCategory =
  | 'room_charge'
  | 'breakfast_dining'
  | 'meeting_rental'
  | 'fnb'
  | 'services'
  | 'deposit'
  | 'other_income'
  | 'payroll'
  | 'utilities'
  | 'kitchen_supplies'
  | 'supplies'
  | 'maintenance'
  | 'tax_fees'
  | 'marketing_other'
  | 'other_expense';

export type PaymentMethod = 'cash' | 'bank_transfer' | 'card';

export type UserRole = 'admin' | 'staff' | 'pending';

export type OperationKind = 'meeting_rental' | 'dining_breakfast' | 'maintenance';

export type OperationStatus = 'pending' | 'in_progress' | 'completed' | 'cancelled';

export type NavTab =
  | 'dashboard'
  | 'floors'
  | 'bookings'
  | 'dining'
  | 'meetings'
  | 'maintenance'
  | 'online'
  | 'ledger'
  | 'room_types'
  | 'analytics'
  | 'settings';

export const ALL_NAV_TABS: NavTab[] = [
  'dashboard',
  'floors',
  'bookings',
  'dining',
  'meetings',
  'maintenance',
  'online',
  'ledger',
  'room_types',
  'analytics',
  'settings',
];

export const DEFAULT_STAFF_TABS: NavTab[] = [
  'dashboard',
  'floors',
  'bookings',
  'dining',
  'meetings',
  'maintenance',
  'online',
  'ledger',
  'room_types',
];

export const NAV_TAB_LABELS: Record<NavTab, string> = {
  dashboard: 'ພາບລວມທັງໝົດ',
  floors: 'ຫ້ອງພັກ & ຊັ້ນ',
  bookings: 'ການຈອງ & ແຂກພັກ',
  dining: 'ອາຫານ & ງານລ້ຽງ',
  meetings: 'ຫ້ອງປະຊຸມ & ການເຊົ່າ',
  maintenance: 'ບູລະນະ & ສ້ອມແປງ',
  online: 'ໜ້າຈອງອອນລາຍ',
  ledger: 'ລາຍຮັບ-ລາຍຈ່າຍ',
  room_types: 'ປະເພດຫ້ອງ & ຫ້ອງປະຊຸມ',
  analytics: 'ສະຫຼຸບ & ກຣາຟ',
  settings: 'ຕັ້ງຄ່າ & ພະນັກງານ',
};

export function normalizeNavPermissions(raw?: readonly string[] | null): NavTab[] {
  if (!raw || raw.length === 0) return [];
  const expanded: NavTab[] = [];
  for (const key of raw) {
    if (key === 'operations') {
      expanded.push('dining', 'meetings', 'maintenance');
    } else if ((ALL_NAV_TABS as readonly string[]).includes(key)) {
      expanded.push(key as NavTab);
    }
  }
  return Array.from(new Set(expanded));
}

export interface EmployeePositionPreset {
  code: string;
  label: string;
  defaultSalary: number;
  defaultPermissions: NavTab[];
}

export const EMPLOYEE_POSITIONS: EmployeePositionPreset[] = [
  {
    code: 'admin',
    label: 'ຜູ້ບໍລິຫານ / Admin',
    defaultSalary: 6000000,
    defaultPermissions: ALL_NAV_TABS,
  },
  {
    code: 'deputy',
    label: 'ຮອງຜູ້ອຳນວຍການ / ຮອງ',
    defaultSalary: 5000000,
    defaultPermissions: ALL_NAV_TABS,
  },
  {
    code: 'assistant',
    label: 'ຜູ້ຊ່ວຍຜູ້ຈັດການ',
    defaultSalary: 4000000,
    defaultPermissions: [
      'dashboard',
      'floors',
      'bookings',
      'dining',
      'meetings',
      'maintenance',
      'online',
      'ledger',
      'room_types',
      'analytics',
    ],
  },
  {
    code: 'counter',
    label: 'ພະນັກງານເຄົາເຕີ',
    defaultSalary: 2800000,
    defaultPermissions: [
      'dashboard',
      'floors',
      'bookings',
      'dining',
      'meetings',
      'maintenance',
      'online',
      'ledger',
    ],
  },
  {
    code: 'reception',
    label: 'ພະນັກງານຕ້ອນຮັບ',
    defaultSalary: 2500000,
    defaultPermissions: ['dashboard', 'floors', 'bookings', 'online'],
  },
  {
    code: 'cleaning',
    label: 'ພະນັກງານອະນາໄມ',
    defaultSalary: 2000000,
    defaultPermissions: ['dashboard', 'floors', 'maintenance'],
  },
  {
    code: 'kitchen',
    label: 'ພະນັກງານແຕ່ງກິນ (ຄົວ)',
    defaultSalary: 2600000,
    defaultPermissions: ['dashboard', 'dining'],
  },
  {
    code: 'server',
    label: 'ພະນັກງານເສີບອາຫານ',
    defaultSalary: 2200000,
    defaultPermissions: ['dashboard', 'dining'],
  },
  {
    code: 'other',
    label: 'ຕຳແໜ່ງອື່ນໆ',
    defaultSalary: 2200000,
    defaultPermissions: ['dashboard'],
  },
];

export const SYSTEM_ROLE_PRESETS: EmployeePositionPreset[] = [
  {
    code: 'deputy',
    label: 'ຮອງຜູ້ອຳນວຍການ / ຜູ້ບໍລິຫານ (Admin)',
    defaultSalary: 5000000,
    defaultPermissions: ALL_NAV_TABS,
  },
  {
    code: 'assistant',
    label: 'ຜູ້ຈັດການ / ບັນຊີການເງິນ',
    defaultSalary: 4000000,
    defaultPermissions: [
      'dashboard',
      'floors',
      'bookings',
      'dining',
      'meetings',
      'maintenance',
      'online',
      'ledger',
      'room_types',
      'analytics',
    ],
  },
  {
    code: 'counter',
    label: 'ພະນັກງານເຄົາເຕີ / ຕ້ອນຮັບ',
    defaultSalary: 2800000,
    defaultPermissions: [
      'dashboard',
      'floors',
      'bookings',
      'dining',
      'meetings',
      'maintenance',
      'online',
      'ledger',
    ],
  },
  {
    code: 'kitchen',
    label: 'ພະນັກງານຄົວ / ຫ້ອງອາຫານ & ບູລະນະ',
    defaultSalary: 2600000,
    defaultPermissions: ['dashboard', 'dining', 'maintenance'],
  },
];

export function getPositionLabel(code: string): string {
  return (
    SYSTEM_ROLE_PRESETS.find((p) => p.code === code)?.label ||
    EMPLOYEE_POSITIONS.find((p) => p.code === code)?.label ||
    code
  );
}

export interface HotelBuilding {
  id: string;
  code: string;
  name: string;
  counterLabel?: string;
  active: boolean;
}

export const DEFAULT_BUILDING_ID = 'bldg_1';

export const DEFAULT_HOTEL_BUILDINGS: HotelBuilding[] = [
  { id: 'bldg_1', code: 'B1', name: 'ຫຼັງທີ 1 (ຕຶກຫຼັກ)', counterLabel: 'ເຄົາເຕີ 1', active: true },
  { id: 'bldg_2', code: 'B2', name: 'ຫຼັງທີ 2', counterLabel: 'ເຄົາເຕີ 2', active: true },
  { id: 'bldg_3', code: 'B3', name: 'ຫຼັງທີ 3', counterLabel: 'ເຄົາເຕີ 3', active: true },
  { id: 'bldg_4', code: 'B4', name: 'ຫຼັງທີ 4', counterLabel: 'ເຄົາເຕີ 4', active: true },
];

export function resolveHotelBuildings(settings?: HotelSettings | null): HotelBuilding[] {
  if (settings?.buildings && settings.buildings.length > 0) {
    const valid = settings.buildings.filter((b) => b && b.id && b.name);
    if (valid.length > 0) return valid;
  }
  return DEFAULT_HOTEL_BUILDINGS;
}

export function resolveRecordBuildingId(buildingId?: string | null): string {
  const trimmed = (buildingId || '').trim();
  return trimmed && trimmed !== 'all' ? trimmed : DEFAULT_BUILDING_ID;
}

export interface HotelSettings {
  id: string;
  hotelName: string;
  address: string;
  phone: string;
  email?: string;
  currency: CurrencyCode;
  checkInTime: string;
  checkOutTime: string;
  breakfastPrice?: number;
  lunchPrice?: number;
  dinnerPrice?: number;
  bankName?: string;
  bankAccount?: string;
  bankAccountName?: string;
  positionSalaries?: Record<string, number>;
  heroTitle?: string;
  heroSubtitle?: string;
  heroImageUrl?: string;
  aboutTitle?: string;
  aboutDescription?: string;
  aboutImageUrl?: string;
  aboutHighlights?: string[];
  buildings?: HotelBuilding[];
  initialized: boolean;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Floor {
  id: string;
  floorNumber: number;
  name: string;
  description: string;
  buildingId?: string;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Room {
  id: string;
  floorId: string;
  floorNumber: number;
  buildingId?: string;
  roomNumber: string;
  roomType: RoomType;
  nightlyRate: number;
  capacity: number;
  status: RoomStatus;
  currentBookingId: string;
  currentGuestName: string;
  notes: string;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface RoomTypeConfig {
  id: string;
  code: string;
  name: string;
  defaultRate: number;
  capacity: number;
  areaSqm: number;
  description: string;
  photoUrl: string;
  isPublic: boolean;
  sortOrder: number;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MeetingPricingMode = 'room_only' | 'package_per_person';
export type MeetingEventType = 'meeting' | 'banquet';
export type BanquetPricingMode = 'venue_only' | 'per_table' | 'package_per_person';
export type DrinksProvider = 'self' | 'hotel';
export type BandProvider = 'none' | 'self' | 'hotel';
export type TranslationProvider = 'self' | 'hotel';
export type DiscountMode = 'amount' | 'percent';

export interface MeetingHallPreset {
  code: string;
  name: string;
  typeLabel: string;
  capacity: number;
  baseRatePerDay: number;
  supportsBanquet: boolean;
  description: string;
}

export const MEETING_HALLS: MeetingHallPreset[] = [
  {
    code: 'hall_f2',
    name: 'ຫ້ອງປະຊຸມຊັ້ນ 2',
    typeLabel: 'ຫ້ອງປະຊຸມມາດຕະຖານ / ຝຶກອົບຮົມ',
    capacity: 60,
    baseRatePerDay: 1500000,
    supportsBanquet: true,
    description: 'ເໝາະສຳລັບກອງປະຊຸມສຳມະນາ, ຝຶກອົບຮົມ ແລະ ງານລ້ຽງຂະໜາດກາງ.',
  },
  {
    code: 'hall_vip',
    name: 'ຫ້ອງປະຊຸມໃຫຍ່ VIP',
    typeLabel: 'ຫ້ອງປະຊຸມໃຫຍ່ & ຫ້ອງຈັດງານລ້ຽງ',
    capacity: 250,
    baseRatePerDay: 3500000,
    supportsBanquet: true,
    description: 'ຮອງຮັບກອງປະຊຸມໃຫຍ່, ງານແຕ່ງດອງ, ງານລ້ຽງສັງສັນ ພ້ອມເວທີ ແລະ ລະບົບສຽງ.',
  },
  {
    code: 'hall_dining',
    name: 'ຫ້ອງອາຫານ',
    typeLabel: 'ໂຊນຫ້ອງອາຫານ & ຈັດງານລ້ຽງ',
    capacity: 120,
    baseRatePerDay: 1200000,
    supportsBanquet: true,
    description: 'ສະດວກສຳລັບງານລ້ຽງໂຕະຈີນ, ບຸບເຟ່ ແລະ ງານລ້ຽງອົງກອນ.',
  },
  {
    code: 'hall_lobby',
    name: 'ໂຖງຕ້ອນຮັບ',
    typeLabel: 'ໂຖງກິດຈະກຳ & ງານວາງສະແດງ',
    capacity: 150,
    baseRatePerDay: 2000000,
    supportsBanquet: true,
    description: 'ພື້ນທີ່ກວ້າງຂວາງສຳລັບຕ້ອນຮັບຄະນະແຂກ ຫຼື ຈັດກິດຈະກຳພິເສດ.',
  },
];

export interface MeetingHallConfig {
  id: string;
  code: string;
  name: string;
  typeLabel: string;
  capacity: number;
  baseRatePerDay: number;
  supportsBanquet: boolean;
  description: string;
  isPublic: boolean;
  sortOrder: number;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface ResolvedMeetingHallOption {
  code: string;
  name: string;
  typeLabel: string;
  capacity: number;
  baseRatePerDay: number;
  supportsBanquet: boolean;
  description: string;
  isPublic: boolean;
  sortOrder: number;
  isCustom: boolean;
}

export function getMeetingHallOptions(
  meetingHalls?: MeetingHallConfig[]
): ResolvedMeetingHallOption[] {
  if (meetingHalls && meetingHalls.length > 0) {
    return [...meetingHalls]
      .map((mh, idx) => ({
        code: mh.code || mh.id,
        name: mh.name,
        typeLabel: mh.typeLabel || 'ຫ້ອງປະຊຸມ & ຈັດງານ',
        capacity: Number.isFinite(mh.capacity) && mh.capacity > 0 ? mh.capacity : 50,
        baseRatePerDay: Number.isFinite(mh.baseRatePerDay) ? mh.baseRatePerDay : 1000000,
        supportsBanquet: typeof mh.supportsBanquet === 'boolean' ? mh.supportsBanquet : true,
        description: mh.description || '',
        isPublic: typeof mh.isPublic === 'boolean' ? mh.isPublic : true,
        sortOrder: Number.isFinite(mh.sortOrder) ? mh.sortOrder : idx + 1,
        isCustom: !MEETING_HALLS.some((p) => p.code === (mh.code || mh.id)),
      }))
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
  }

  return MEETING_HALLS.map((p, idx) => ({
    ...p,
    isPublic: true,
    sortOrder: idx + 1,
    isCustom: false,
  }));
}

export interface HotelOperation {
  id: string;
  kind: OperationKind;
  buildingId?: string;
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
  linkedTransactionId?: string;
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
  staffUids: string[];
  createdByUid: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface CustomTransactionCategory {
  id: string;
  type: TransactionType;
  label: string;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Booking {
  id: string;
  bookingCode: string;
  roomId: string;
  roomNumber: string;
  floorId: string;
  floorNumber: number;
  buildingId?: string;
  guestName: string;
  guestPhone: string;
  guestIdNumber: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  nightlyRate: number;
  extraCharges: number;
  mealCharges?: number;
  discountAmount?: number;
  totalAmount: number;
  paidAmount: number;
  status: BookingStatus;
  source?: BookingSource;
  groupCode?: string;
  groupName?: string;
  includeBreakfast?: boolean;
  freeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  freeLunch?: boolean;
  includeDinner?: boolean;
  freeDinner?: boolean;
  diningChecklistClosed?: boolean;
  diningGuestNames?: string[];
  diningExemptGuests?: string[];
  notes: string;
  staffUids: string[];
  createdByUid: string;
  bookedAt?: Timestamp;
  approvedAt?: Timestamp;
  checkedInAt?: Timestamp;
  checkedOutAt?: Timestamp;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner';

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'ອາຫານເຊົ້າ',
  lunch: 'ອາຫານທ່ຽງ',
  dinner: 'ອາຫານແລງ',
};

export interface MealLog {
  id: string;
  bookingId: string;
  roomId: string;
  roomNumber: string;
  buildingId?: string;
  guestName: string;
  guestsCount: number;
  paidGuestsCount?: number;
  dinerNames?: string[];
  date: string;
  mealType: MealType;
  unitPrice: number;
  isFree: boolean;
  totalCharge: number;
  servedByUid: string;
  servedByName: string;
  staffUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicRoom {
  id: string;
  isPublic: boolean;
  roomId: string;
  floorId: string;
  floorNumber: number;
  floorName: string;
  buildingId?: string;
  roomNumber: string;
  roomType: RoomType;
  nightlyRate: number;
  capacity: number;
  status: RoomStatus;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type OnlineBookingStatus = 'pending' | 'confirmed' | 'rejected' | 'cancelled';

export interface OnlineBooking {
  id: string;
  requestCode: string;
  roomId: string;
  roomNumber: string;
  floorId: string;
  floorNumber: number;
  roomType: RoomType;
  nightlyRate: number;
  guestName: string;
  guestPhone: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  totalAmount: number;
  includeBreakfast?: boolean;
  hotelDining?: boolean;
  includeLunch?: boolean;
  includeDinner?: boolean;
  notes: string;
  status: OnlineBookingStatus;
  replyMessage: string;
  bookingId: string;
  cancelToken?: string;
  cancelProof?: string;
  requesterUid: string;
  requesterEmail: string;
  staffUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineMeetingRequest {
  id: string;
  requestCode: string;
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
  status: OnlineBookingStatus;
  replyMessage: string;
  operationId: string;
  cancelToken?: string;
  cancelProof?: string;
  requesterUid: string;
  requesterEmail: string;
  staffUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface OnlineMeetingReply {
  id: string;
  requestCode: string;
  title: string;
  locationOrRoom: string;
  date: string;
  days: number;
  guestsCount: number;
  eventType?: MeetingEventType;
  pricingMode: MeetingPricingMode;
  estimatedTotal: number;
  status: OnlineBookingStatus;
  replyMessage: string;
  operationId: string;
  requesterUid: string;
  staffUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicMeetingSlot {
  id: string;
  isPublic: boolean;
  locationOrRoom: string;
  date: string;
  days: number;
  timeSlot: string;
  status: 'pending' | 'in_progress' | 'completed' | 'confirmed' | 'cancelled';
  sourceKind: 'operation' | 'online_request';
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PublicHotelInfo {
  id: string;
  isPublic: boolean;
  hotelName: string;
  address: string;
  phone: string;
  email: string;
  currency: CurrencyCode;
  checkInTime: string;
  checkOutTime: string;
  breakfastPrice?: number;
  lunchPrice?: number;
  dinnerPrice?: number;
  heroTitle?: string;
  heroSubtitle?: string;
  heroImageUrl?: string;
  aboutTitle?: string;
  aboutDescription?: string;
  aboutImageUrl?: string;
  aboutHighlights?: string[];
  buildings?: HotelBuilding[];
  updatedAt?: Timestamp;
}

export interface OnlineBookingReply {
  id: string;
  requestCode: string;
  roomId: string;
  roomNumber: string;
  floorNumber: number;
  roomType: RoomType;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  totalAmount: number;
  status: OnlineBookingStatus;
  replyMessage: string;
  bookingId: string;
  requesterUid: string;
  staffUids: string[];
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const DEFAULT_PUBLIC_HOTEL_INFO: Omit<PublicHotelInfo, 'id' | 'updatedAt'> = {
  isPublic: true,
  hotelName: 'Model App Hotel',
  address: 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ',
  phone: '020 22248543',
  email: 'designingwebappsalls@gmail.com',
  currency: 'LAK',
  checkInTime: '08:00',
  checkOutTime: '12:00',
  breakfastPrice: 50000,
  lunchPrice: 80000,
  dinnerPrice: 80000,
  heroTitle: 'ພັກຜ່ອນຢ່າງສະຫງົບ ແລະ ອົບອຸ່ນໃຈກາງເມືອງ',
  heroSubtitle:
    'ຫ້ອງພັກສະອາດ ສະດວກສະບາຍ ທຸກຫ້ອງມີຫ້ອງນ້ຳສ່ວນຕົວ ເຄື່ອງປັບອາກາດ ແລະ Wi-Fi ຟຣີ ພ້ອມການຕ້ອນຮັບທີ່ອົບອຸ່ນຕະຫຼອດ 24 ຊົ່ວໂມງ.',
  heroImageUrl: '',
  aboutTitle: 'ບໍລິການດ້ວຍຄວາມເປັນມິດ ແບບຄົນລາວ',
  aboutDescription:
    'ພວກເຮົາເປີດບໍລິການມາຫຼາຍປີ ດ້ວຍຫ້ອງພັກຫຼາຍຊະນິດ ໃນອາຄານຫຼາຍຊັ້ນ. ທຸກຫ້ອງໄດ້ຮັບການດູແລຢ່າງດີ ແລະ ພະນັກງານພ້ອມຊ່ວຍເຫຼືອ 24 ຊົ່ວໂມງ.',
  aboutImageUrl: '',
  aboutHighlights: [
    'ຫ້ອງຫຼາຍປະເພດ',
    'ອາຫານເຊົ້າໃຫ້ເລືອກ',
    'ຮອງຮັບກຸ່ມໃຫຍ່',
    'ໃກ້ຕະຫຼາດ ແລະ ແມ່ນ້ຳຂອງ',
  ],
};

export type NotificationType =
  | 'new_booking'
  | 'online_booking'
  | 'online_meeting'
  | 'banquet_kitchen'
  | 'online_confirmed'
  | 'online_cancelled'
  | 'checkout';

export interface HotelNotification {
  id: string;
  type: NotificationType;
  title: string;
  message: string;
  roomId: string;
  roomNumber: string;
  floorNumber: number;
  bookingId: string;
  onlineRequestId: string;
  operationId?: string;
  read: boolean;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type EntryUnitMode = 'pack' | 'sub';

export interface Transaction {
  id: string;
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
  bookingId: string;
  roomNumber: string;
  floorNumber: number;
  referenceNo: string;
  buildingId?: string;
  staffUids: string[];
  createdByUid: string;
  createdByName: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export function formatDualUnitQty(
  baseQty: number,
  packSize = 1,
  packLabel = '',
  subLabel = ''
): string {
  const safePack = packSize > 1 ? Math.round(packSize) : 1;
  const pLbl = packLabel.trim();
  const sLbl = subLabel.trim();
  const sign = baseQty < 0 ? '-' : '';
  const abs = Math.round(Math.abs(baseQty) * 100) / 100;

  if (safePack <= 1) {
    const unit = pLbl || sLbl;
    return unit ? `${sign}${abs} ${unit}` : `${sign}${abs}`;
  }

  const packs = Math.floor(abs / safePack);
  const rem = Math.round((abs - packs * safePack) * 100) / 100;
  const pText = pLbl || 'ແພັກ';
  const sText = sLbl || 'ອັນ';

  if (packs > 0 && rem > 0) {
    return `${sign}${packs} ${pText} ກັບ ${rem} ${sText}`;
  }
  if (packs > 0) {
    return `${sign}${packs} ${pText}`;
  }
  return `${sign}${rem} ${sText}`;
}

export interface UserProfile {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  photoURL: string;
  role: UserRole;
  position?: string;
  permissions?: NavTab[];
  assignedBuildingId?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface StaffMember {
  id: string;
  uid: string;
  email: string;
  displayName: string;
  active: boolean;
  position?: string;
  permissions?: NavTab[];
  assignedBuildingId?: string;
  addedByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export type EmployeeGender = 'female' | 'male';
export type EmployeeStatus = 'active' | 'resigned';
export type EmploymentType = 'new' | 'existing';

export interface AdminRecord {
  id: string;
  uid: string;
  email: string;
  displayName?: string;
  roleLabel?: string;
  displayAsOwner?: boolean;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Employee {
  id: string;
  fullName: string;
  positionCode: string;
  positionLabel: string;
  gender: EmployeeGender;
  phone: string;
  email: string;
  linkedUid: string;
  startDate: string;
  employmentType: EmploymentType;
  monthlySalary: number;
  status: EmployeeStatus;
  resignedDate: string;
  resignReason: string;
  photoUrl?: string;
  notes: string;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface PayrollRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  positionLabel: string;
  monthKey: string;
  amount: number;
  paidDate: string;
  paymentMethod: PaymentMethod;
  verifiedByUid: string;
  verifiedByName: string;
  linkedTransactionId: string;
  notes: string;
  staffUids: string[];
  createdByUid: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'designingwebappsalls@gmail.com';

export const ROOM_TYPE_LABELS: Record<string, string> = {
  single: 'ຫ້ອງຕຽງດຽວ (Single Bed)',
  twin: 'ຫ້ອງສອງຕຽງ (Twin Beds)',
  standard: 'ມາດຕະຖານ (Standard)',
  deluxe: 'ດີລັກ (Deluxe)',
  suite: 'ສູດພິເສດ (Suite)',
  vip: 'ວີໄອພີ (VIP Penthouse)',
};

export const ROOM_TYPE_DEFAULTS: Record<string, { rate: number; cap: number }> = {
  single: { rate: 350000, cap: 1 },
  twin: { rate: 480000, cap: 2 },
  standard: { rate: 450000, cap: 2 },
  deluxe: { rate: 650000, cap: 2 },
  suite: { rate: 1150000, cap: 4 },
  vip: { rate: 2200000, cap: 4 },
};

export interface BuiltInRoomTypePreset {
  code: string;
  name: string;
  defaultRate: number;
  capacity: number;
  areaSqm: number;
  description: string;
  sortOrder: number;
}

export const BUILT_IN_ROOM_TYPE_PRESETS: BuiltInRoomTypePreset[] = [
  {
    code: 'single',
    name: 'ຫ້ອງຕຽງດຽວ (Single Bed)',
    defaultRate: 350000,
    capacity: 1,
    areaSqm: 20,
    description:
      'ຫ້ອງຕຽງດ່ຽວກະທັດຮັດ ງຽບສະຫງົບ ພ້ອມເຄື່ອງປັບອາກາດ, Wi-Fi ຄວາມໄວສູງ ແລະ ຫ້ອງນ້ຳສ່ວນຕົວ.',
    sortOrder: 1,
  },
  {
    code: 'twin',
    name: 'ຫ້ອງສອງຕຽງ (Twin Beds)',
    defaultRate: 480000,
    capacity: 2,
    areaSqm: 26,
    description:
      'ຫ້ອງ 2 ຕຽງນອນແຍກສ່ວນຕົວ ເໝາະສຳລັບເພື່ອນຮ່ວມເດີນທາງ, ຄະນະທົວ ຫຼື ພະນັກງານບໍລິສັດ.',
    sortOrder: 2,
  },
  {
    code: 'standard',
    name: 'ຫ້ອງມາດຕະຖານ (Standard)',
    defaultRate: 450000,
    capacity: 2,
    areaSqm: 24,
    description:
      'ຫ້ອງນອນຂະໜາດມາດຕະຖານ ພ້ອມຕຽງຄູ່ ແລະ ຫ້ອງນ້ຳສ່ວນຕົວ ເໝາະສຳລັບນັກທ່ອງທ່ຽວ.',
    sortOrder: 3,
  },
  {
    code: 'deluxe',
    name: 'ຫ້ອງດີລັກ (Deluxe)',
    defaultRate: 650000,
    capacity: 2,
    areaSqm: 32,
    description: 'ຫ້ອງກວ້າງ ມີລະບຽງ ແລະ ວິວເມືອງ ພ້ອມສິ່ງອຳນວຍຄວາມສະດວກຄົບຊຸດ.',
    sortOrder: 4,
  },
  {
    code: 'suite',
    name: 'ຫ້ອງສູດພິເສດ (Suite)',
    defaultRate: 1150000,
    capacity: 4,
    areaSqm: 48,
    description:
      'ຫ້ອງກວ້າງຂວາງ ແຍກໂຊນຮັບແຂກ ແລະ ຫ້ອງນອນຢ່າງເປັນສັດສ່ວນ ເໝາະສຳລັບຄອບຄົວ.',
    sortOrder: 5,
  },
  {
    code: 'vip',
    name: 'ຫ້ອງ VIP Penthouse',
    defaultRate: 2200000,
    capacity: 4,
    areaSqm: 68,
    description:
      'ຫ້ອງລະດັບ VIP ຊັ້ນເທິງສຸດ ວິວພາໂນຣາມາ ພ້ອມຫ້ອງຮັບແຂກສ່ວນຕົວ ແລະ ບໍລິການພິເສດ.',
    sortOrder: 6,
  },
];

export interface ResolvedRoomTypeOption {
  code: string;
  name: string;
  defaultRate: number;
  capacity: number;
  areaSqm: number;
  description: string;
  photoUrl: string;
  isPublic: boolean;
  sortOrder: number;
  isCustom: boolean;
}

export function getRoomTypeOptions(roomTypes?: RoomTypeConfig[]): ResolvedRoomTypeOption[] {
  const byCode = new Map<string, ResolvedRoomTypeOption>();

  for (const preset of BUILT_IN_ROOM_TYPE_PRESETS) {
    byCode.set(preset.code, {
      ...preset,
      photoUrl: '',
      isPublic: true,
      isCustom: false,
    });
  }

  if (roomTypes && roomTypes.length > 0) {
    for (const rt of roomTypes) {
      const code = rt.code || rt.id;
      if (!code) continue;
      const existing = byCode.get(code);
      byCode.set(code, {
        code,
        name: rt.name || existing?.name || code,
        defaultRate: Number.isFinite(rt.defaultRate) ? rt.defaultRate : existing?.defaultRate ?? 450000,
        capacity: Number.isFinite(rt.capacity) && rt.capacity > 0 ? rt.capacity : existing?.capacity ?? 2,
        areaSqm: Number.isFinite(rt.areaSqm) ? rt.areaSqm : existing?.areaSqm ?? 24,
        description: rt.description || existing?.description || '',
        photoUrl: rt.photoUrl || existing?.photoUrl || '',
        isPublic: typeof rt.isPublic === 'boolean' ? rt.isPublic : true,
        sortOrder: Number.isFinite(rt.sortOrder) ? rt.sortOrder : existing?.sortOrder ?? 99,
        isCustom: !BUILT_IN_ROOM_TYPE_PRESETS.some((p) => p.code === code),
      });
    }
  }

  return Array.from(byCode.values()).sort(
    (a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)
  );
}

export function getRoomTypeLabel(code: string, roomTypes?: RoomTypeConfig[]): string {
  const custom = roomTypes?.find((r) => (r.code || r.id) === code);
  if (custom?.name) return custom.name;
  return ROOM_TYPE_LABELS[code] || code;
}

export function getRoomTypeDefaults(
  code: string,
  roomTypes?: RoomTypeConfig[]
): { rate: number; cap: number } {
  const custom = roomTypes?.find((r) => (r.code || r.id) === code);
  if (custom) {
    return {
      rate: custom.defaultRate || 450000,
      cap: custom.capacity || 2,
    };
  }
  return ROOM_TYPE_DEFAULTS[code] || { rate: 450000, cap: 2 };
}

export function convertGoogleDriveImageUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return '';

  // Match /file/d/<ID>/ or /d/<ID>
  const filePathMatch = trimmed.match(/drive\.google\.com\/(?:file\/)?d\/([a-zA-Z0-9_-]{10,})/);
  if (filePathMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${filePathMatch[1]}&sz=w1200`;
  }

  // Match ?id=<ID> or &id=<ID> in open/uc/thumbnail links
  if (trimmed.includes('drive.google.com')) {
    const idParamMatch = trimmed.match(/[?&]id=([a-zA-Z0-9_-]{10,})/);
    if (idParamMatch?.[1]) {
      return `https://drive.google.com/thumbnail?id=${idParamMatch[1]}&sz=w1200`;
    }
  }

  return trimmed;
}

export const ROOM_STATUS_LABELS: Record<RoomStatus, string> = {
  available: 'ວ່າງ',
  occupied: 'ມີແຂກພັກ',
  reserved: 'ຈອງແລ້ວ',
  cleaning: 'ກຳລັງອະນາໄມ',
  maintenance: 'ປັບປຸງ / ສ້ອມແປງ',
};

export const BOOKING_STATUS_LABELS: Record<BookingStatus, string> = {
  confirmed: 'ຈອງລ່ວງໜ້າ',
  checked_in: 'ກຳລັງພັກ',
  checked_out: 'ເຊັກເອົາແລ້ວ',
  cancelled: 'ຍົກເລີກ',
};

export const OPERATION_KIND_LABELS: Record<OperationKind, string> = {
  meeting_rental: 'ຫ້ອງປະຊຸມ & ການເຊົ່າ',
  dining_breakfast: 'ຫ້ອງອາຫານ & ອາຫານເຊົ້າ',
  maintenance: 'ບູລະນະ & ສ້ອມແປງ',
};

export const OPERATION_STATUS_LABELS: Record<OperationStatus, string> = {
  pending: 'ລໍຖ້າ / ຈອງແລ້ວ',
  in_progress: 'ກຳລັງດຳເນີນການ',
  completed: 'ສຳເລັດແລ້ວ',
  cancelled: 'ຍົກເລີກ',
};

export const INCOME_CATEGORIES: { value: TransactionCategory; label: string }[] = [
  { value: 'room_charge', label: 'ຄ່າຫ້ອງພັກ' },
  { value: 'breakfast_dining', label: 'ອາຫານເຊົ້າ & ຫ້ອງອາຫານ' },
  { value: 'meeting_rental', label: 'ຄ່າເຊົ່າຫ້ອງປະຊຸມ / ສະຖານທີ່ / ລົດ' },
  { value: 'fnb', label: 'ເຄື່ອງດື່ມ & ມິນິບາ' },
  { value: 'services', label: 'ບໍລິການເສີມ / ຊັກລີດ / ສະປາ' },
  { value: 'deposit', label: 'ເງິນມັດຈຳການຈອງ' },
  { value: 'other_income', label: 'ລາຍຮັບອື່ນໆ (ລະບຸເອງໄດ້)' },
];

export const EXPENSE_CATEGORIES: { value: TransactionCategory; label: string }[] = [
  { value: 'payroll', label: 'ເງິນເດືອນ & ສະຫວັດດີການພະນັກງານ' },
  { value: 'utilities', label: 'ຄ່າໄຟຟ້າ - ນ້ຳປະປາ - ອິນເຕີເນັດ' },
  { value: 'kitchen_supplies', label: 'ວັດຖຸດິບເຮືອນຄົວ & ອາຫານເຊົ້າ' },
  { value: 'fnb', label: 'ເຄື່ອງດື່ມ & ມິນິບາ (ຊື້ມາຂາຍ)' },
  { value: 'supplies', label: 'ເຄື່ອງໃຊ້ຫ້ອງພັກ & ນ້ຳຢາອະນາໄມ' },
  { value: 'maintenance', label: 'ຄ່າບູລະນະ & ສ້ອມແປງອາຄານ/ອຸປະກອນ' },
  { value: 'tax_fees', label: 'ຄ່າພາສີ, ອາກອນ & ຄ່າທຳນຽມ' },
  { value: 'marketing_other', label: 'ການຕະຫຼາດ & ໂຄສະນາ' },
  { value: 'other_expense', label: 'ລາຍຈ່າຍອື່ນໆ (ລະບຸເອງໄດ້)' },
];

export const CATEGORY_LABELS: Record<TransactionCategory, string> = {
  room_charge: 'ຄ່າຫ້ອງພັກ',
  breakfast_dining: 'ອາຫານເຊົ້າ & ຫ້ອງອາຫານ',
  meeting_rental: 'ຫ້ອງປະຊຸມ & ການເຊົ່າ',
  fnb: 'ເຄື່ອງດື່ມ & ມິນິບາ',
  services: 'ບໍລິການເສີມ',
  deposit: 'ເງິນມັດຈຳ',
  other_income: 'ລາຍຮັບອື່ນໆ',
  payroll: 'ເງິນເດືອນພະນັກງານ',
  utilities: 'ຄ່າໄຟຟ້າ-ນ້ຳປະປາ-ເນັດ',
  kitchen_supplies: 'ວັດຖຸດິບຄົວ & ອາຫານເຊົ້າ',
  supplies: 'ເຄື່ອງໃຊ້ຫ້ອງພັກ & ອະນາໄມ',
  maintenance: 'ບູລະນະ & ສ້ອມແປງ',
  tax_fees: 'ພາສີ & ຄ່າທຳນຽມ',
  marketing_other: 'ການຕະຫຼາດ & ໂຄສະນາ',
  other_expense: 'ລາຍຈ່າຍອື່ນໆ',
};

export function getTransactionCategoryLabel(
  tx: Pick<Transaction, 'category' | 'customCategoryLabel'>
): string {
  if (tx.customCategoryLabel && tx.customCategoryLabel.trim()) {
    return tx.customCategoryLabel.trim();
  }
  return CATEGORY_LABELS[tx.category] || tx.category;
}

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'ເງິນສົດ',
  bank_transfer: 'ໂອນທະນາຄານ / QR',
  card: 'ບັດເຄຣດິດ',
};

export const CURRENCY_SYMBOLS: Record<CurrencyCode, string> = {
  LAK: '₭',
  THB: '฿',
  USD: '$',
};

export function formatMoney(amount: number, currency: CurrencyCode = 'LAK'): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const symbol = CURRENCY_SYMBOLS[currency] ?? '₭';
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: currency === 'USD' ? 2 : 0,
  }).format(Math.round(currency === 'USD' ? safe * 100 : safe) / (currency === 'USD' ? 100 : 1));
  return `${symbol} ${formatted}`;
}

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(baseDate: string, days: number): string {
  const [y, m, d] = baseDate.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  dt.setDate(dt.getDate() + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export function calcNights(checkIn: string, checkOut: string): number {
  const start = new Date(`${checkIn}T00:00:00`);
  const end = new Date(`${checkOut}T00:00:00`);
  const diff = Math.round((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24));
  return Math.max(1, Math.min(365, Number.isFinite(diff) ? diff : 1));
}

export function buildWhatsAppUrl(phone: string, message: string): string | null {
  let digits = (phone || '').replace(/[^\d]/g, '');
  if (digits.length < 6) return null;
  if (digits.startsWith('00')) {
    digits = digits.slice(2);
  }
  if (digits.startsWith('8560')) {
    digits = `856${digits.slice(4)}`;
  } else if (
    digits.startsWith('020') ||
    digits.startsWith('030') ||
    digits.startsWith('021') ||
    digits.startsWith('031') ||
    digits.startsWith('041') ||
    digits.startsWith('051') ||
    digits.startsWith('061') ||
    digits.startsWith('071') ||
    digits.startsWith('081')
  ) {
    digits = `856${digits.slice(1)}`;
  } else if (digits.startsWith('0') && digits.length >= 9 && digits.length <= 10) {
    digits = `66${digits.slice(1)}`;
  } else if ((digits.startsWith('20') || digits.startsWith('30')) && (digits.length === 9 || digits.length === 10)) {
    digits = `856${digits}`;
  }
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function timestampToDate(ts?: Timestamp | null): Date | null {
  if (!ts) return null;
  if (typeof ts.toDate === 'function') {
    const dt = ts.toDate();
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (typeof ts.seconds === 'number') {
    const dt = new Date(ts.seconds * 1000);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

export function formatTimestampHHMM(ts?: Timestamp | null): string {
  const dt = timestampToDate(ts);
  if (!dt) return '';
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function formatTimestampShortDateTime(ts?: Timestamp | null): string {
  const dt = timestampToDate(ts);
  if (!dt) return '';
  const dd = String(dt.getDate()).padStart(2, '0');
  const mo = String(dt.getMonth() + 1).padStart(2, '0');
  const hh = String(dt.getHours()).padStart(2, '0');
  const mm = String(dt.getMinutes()).padStart(2, '0');
  return `${dd}/${mo} ${hh}:${mm}`;
}

export function isTimestampToday(ts?: Timestamp | null, todayISO = getTodayISO()): boolean {
  const dt = timestampToDate(ts);
  if (!dt) return false;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}` === todayISO;
}

export function isBookingNewCheckInToday(
  booking?: Booking | null,
  todayISO = getTodayISO()
): boolean {
  if (!booking || booking.status !== 'checked_in') return false;
  if (booking.checkedInAt) {
    return isTimestampToday(booking.checkedInAt, todayISO);
  }
  return booking.checkInDate === todayISO;
}

export function getDefaultDiningGuestNames(guestsCount: number, existingNames?: string[]): string[] {
  const count = Math.max(1, Math.min(20, Math.round(guestsCount || 1)));
  const out: string[] = [];
  const used = new Set<string>();
  for (let i = 0; i < count; i++) {
    const raw = typeof existingNames?.[i] === 'string' ? existingNames[i].trim() : '';
    const fallback = i < 26 ? `ຜູ້ ${String.fromCharCode(65 + i)}` : `ຜູ້ ${i + 1}`;
    let candidate = raw || fallback;
    if (used.has(candidate)) {
      candidate = `${candidate} (${i + 1})`;
    }
    used.add(candidate);
    out.push(candidate);
  }
  return out;
}

export function getMealLogPortionCount(log: MealLog): number {
  return Math.max(1, Math.round(log.guestsCount || 1));
}

export function getMealLogPaidCount(log: MealLog): number {
  if (log.isFree) return 0;
  if (typeof log.paidGuestsCount === 'number' && Number.isFinite(log.paidGuestsCount)) {
    return Math.max(0, Math.min(20, Math.round(log.paidGuestsCount)));
  }
  return Math.max(1, Math.round(log.guestsCount || 1));
}

export interface MealTypeBreakdown {
  portions: number;
  paidPortions: number;
  days: number;
  charge: number;
  dates: string[];
  isFreeAll: boolean;
}

export interface PersonMealBreakdown {
  name: string;
  isExempt: boolean;
  breakfast: number;
  lunch: number;
  dinner: number;
  total: number;
}

export interface BookingMealsSummary {
  breakfast: MealTypeBreakdown;
  lunch: MealTypeBreakdown;
  dinner: MealTypeBreakdown;
  totalPortions: number;
  totalPaidPortions: number;
  totalDays: number;
  perPerson: PersonMealBreakdown[];
}

export function summarizeBookingMeals(booking: Booking, mealLogs: MealLog[]): BookingMealsSummary {
  const logsForBooking = mealLogs
    .filter((l) => l.bookingId === booking.id)
    .sort((a, b) => a.date.localeCompare(b.date));

  const summarizeType = (type: MealType, bookingFreeFlag?: boolean): MealTypeBreakdown => {
    const matched = logsForBooking.filter((l) => l.mealType === type);
    const portions = matched.reduce((s, l) => s + getMealLogPortionCount(l), 0);
    const paidPortions = matched.reduce((s, l) => s + getMealLogPaidCount(l), 0);
    const days = matched.length;
    const charge = matched.reduce((s, l) => s + (l.totalCharge ?? 0), 0);
    const dates = Array.from(new Set(matched.map((l) => l.date))).map((d) => d.slice(5));
    const isFreeAll =
      Boolean(bookingFreeFlag) ||
      (portions > 0 && matched.every((l) => l.isFree || (l.totalCharge ?? 0) === 0));
    return { portions, paidPortions, days, charge, dates, isFreeAll };
  };

  const breakfast = summarizeType('breakfast', booking.freeBreakfast);
  const lunch = summarizeType('lunch', booking.freeLunch);
  const dinner = summarizeType('dinner', booking.freeDinner);

  const exemptSet = new Set((booking.diningExemptGuests ?? []).map((n) => n.trim()).filter(Boolean));
  const defaultNames = getDefaultDiningGuestNames(booking.guestsCount, booking.diningGuestNames);
  const personMap = new Map<string, PersonMealBreakdown>();

  for (const name of defaultNames) {
    personMap.set(name, {
      name,
      isExempt: exemptSet.has(name),
      breakfast: 0,
      lunch: 0,
      dinner: 0,
      total: 0,
    });
  }

  for (const log of logsForBooking) {
    if (!log.dinerNames || log.dinerNames.length === 0) continue;
    for (const rawName of log.dinerNames) {
      const name = (rawName || '').trim();
      if (!name) continue;
      const cur = personMap.get(name) ?? {
        name,
        isExempt: exemptSet.has(name),
        breakfast: 0,
        lunch: 0,
        dinner: 0,
        total: 0,
      };
      cur[log.mealType] += 1;
      cur.total += 1;
      personMap.set(name, cur);
    }
  }

  return {
    breakfast,
    lunch,
    dinner,
    totalPortions: breakfast.portions + lunch.portions + dinner.portions,
    totalPaidPortions: breakfast.paidPortions + lunch.paidPortions + dinner.paidPortions,
    totalDays: breakfast.days + lunch.days + dinner.days,
    perPerson: Array.from(personMap.values()),
  };
}

export function hasBookingMealsMarked(booking?: Booking | null): boolean {
  if (!booking) return false;
  return Boolean(
    booking.includeBreakfast ||
      booking.includeLunch ||
      booking.hotelDining ||
      booking.includeDinner
  );
}

export function needsDiningCardClosureBeforeCheckout(booking?: Booking | null): boolean {
  if (!booking) return false;
  if (booking.status !== 'checked_in' && booking.status !== 'confirmed') return false;
  return hasBookingMealsMarked(booking) && !booking.diningChecklistClosed;
}



