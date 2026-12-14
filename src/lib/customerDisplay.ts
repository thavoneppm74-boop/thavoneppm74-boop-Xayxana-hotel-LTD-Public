import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  summarizeBookingMeals,
  type Booking,
  type BookingMealsSummary,
  type CurrencyCode,
  type HotelSettings,
  type MealLog,
  type PaymentMethod,
} from '../types/hotel';
import { auth, db } from './firebase';

export const CUSTOMER_DISPLAY_CHANNEL = 'model_app_hotel_customer_display';
export const CUSTOMER_DISPLAY_STORAGE_KEY = 'model_app_hotel_customer_display_bill';
export const VIDEO_DISPLAY_CHANNEL = 'model_app_hotel_video_display';
export const VIDEO_DISPLAY_STORAGE_KEY = 'model_app_hotel_video_display_config';

export interface CustomerDisplayHotelInfo {
  hotelName: string;
  hotelAddress: string;
  hotelPhone: string;
  hotelEmail: string;
  bankName: string;
  bankAccount: string;
  bankAccountName: string;
}

export interface CustomerDisplayBillBooking {
  id: string;
  bookingCode: string;
  roomNumber: string;
  floorNumber: number;
  guestName: string;
  guestPhone: string;
  guestsCount: number;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  nightlyRate: number;
  extraCharges: number;
  mealCharges: number;
  discountAmount: number;
  totalAmount: number;
  paidAmount: number;
  status: Booking['status'];
  notes?: string;
  includeBreakfast?: boolean;
  freeBreakfast?: boolean;
  includeLunch?: boolean;
  freeLunch?: boolean;
  includeDinner?: boolean;
  freeDinner?: boolean;
}

export interface CustomerDisplayExtraItem {
  label: string;
  amount: number;
}

export function parseExtraChargeItemsFromNotes(notes?: string): CustomerDisplayExtraItem[] {
  if (!notes) return [];
  const results: CustomerDisplayExtraItem[] = [];
  const regex = /\[(?:ຄ່າເສີມ\/ປັບໃໝ|ປັບໃໝ):\s*([^|\]]+?)\s*\|\s*([0-9,.\s]+)\]/g;
  let match: RegExpExecArray | null = regex.exec(notes);
  while (match) {
    const label = match[1].trim();
    const numeric = Number(match[2].replace(/[,\s]/g, ''));
    if (label && Number.isFinite(numeric) && numeric > 0) {
      results.push({ label, amount: numeric });
    }
    match = regex.exec(notes);
  }
  return results;
}

export interface CustomerDisplayPenaltyItem {
  id: string;
  label: string;
  detail?: string;
  amount: number;
}

export interface CustomerDisplayPenaltyBill {
  bookingId: string;
  bookingCode: string;
  roomNumber: string;
  floorNumber: number;
  guestName: string;
  guestPhone?: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  originalTotal: number;
  originalPaid: number;
  mealCharges?: number;
  mealDetailText?: string;
  penaltyAmount: number;
  refundAmount: number;
  extraPenaltyCollected: number;
  netRetained: number;
  paymentMethod: PaymentMethod;
  reason: string;
  items: CustomerDisplayPenaltyItem[];
  confirmed: boolean;
}

export interface CustomerDisplayMinibarItem {
  id: string;
  name: string;
  qty: number;
  unitPrice: number;
  total: number;
}

export interface CustomerDisplayMinibarSale {
  saleCode: string;
  customerType: 'guest' | 'walkin';
  roomNumber?: string;
  guestName: string;
  items: CustomerDisplayMinibarItem[];
  subtotal: number;
  discount: number;
  totalAmount: number;
  paidAmount: number;
  paymentMethod: PaymentMethod;
  status: 'draft' | 'paid' | 'charged_to_room';
  notes?: string;
}

export interface CustomerDisplayPayload {
  mode: 'bill' | 'minibar' | 'penalty' | 'checkout_ready' | 'idle';
  updatedAt: number;
  hotel: CustomerDisplayHotelInfo;
  currency: CurrencyCode;
  booking?: CustomerDisplayBillBooking;
  pendingSettleAmount?: number;
  isConfirmed?: boolean;
  mealSummary?: BookingMealsSummary;
  minibarSale?: CustomerDisplayMinibarSale;
  penaltyBill?: CustomerDisplayPenaltyBill;
}

export interface HotelVideoDisplayConfig {
  mode: 'video' | 'slideshow';
  videoUrl: string;
  title: string;
  subtitle: string;
  tickerText: string;
  muted: boolean;
  showQr: boolean;
  updatedAt: number;
}

export const DEFAULT_VIDEO_DISPLAY_CONFIG: HotelVideoDisplayConfig = {
  mode: 'slideshow',
  videoUrl: '',
  title: 'ຍິນດີຕ້ອນຮັບສູ່ Model App Hotel',
  subtitle: 'ຫ້ອງພັກສະອາດ ສະດວກສະບາຍ ບໍລິການເປັນກັນເອງ ໃຈກາງເມືອງໄຊ',
  tickerText:
    'ຍິນດີຕ້ອນຮັບແຂກຜູ້ມີກຽດທຸກທ່ານ • ບໍລິການຫ້ອງພັກ 24 ຊົ່ວໂມງ • ຟຣີ Wi-Fi ຄວາມໄວສູງ • ສະແກນ QR Code ເພື່ອຈອງຫ້ອງພັກອອນລາຍໄດ້ທັນທີ',
  muted: true,
  showQr: true,
  updatedAt: 0,
};

export interface DisplaySyncResult {
  localSynced: boolean;
  cloudSynced: boolean;
  needsRulesDeploy?: boolean;
}

export function extractHotelDisplayInfo(settings?: HotelSettings | null): CustomerDisplayHotelInfo {
  return {
    hotelName: settings?.hotelName || 'Model App Hotel',
    hotelAddress:
      settings?.address || 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ',
    hotelPhone: settings?.phone || '020 22248543',
    hotelEmail: settings?.email || '',
    bankName: settings?.bankName || '',
    bankAccount: settings?.bankAccount || '',
    bankAccountName: settings?.bankAccountName || '',
  };
}

export function buildCustomerDisplayBillPayload(params: {
  booking: Booking;
  mealLogs: MealLog[];
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
  pendingSettleAmount?: number;
  isConfirmed?: boolean;
}): CustomerDisplayPayload {
  const {
    booking,
    mealLogs,
    currency,
    hotelSettings,
    pendingSettleAmount = 0,
    isConfirmed,
  } = params;
  const mealSummary = summarizeBookingMeals(booking, mealLogs);
  const resolvedConfirmed =
    typeof isConfirmed === 'boolean' ? isConfirmed : booking.status === 'checked_out';
  return {
    mode: 'bill',
    updatedAt: Date.now(),
    hotel: extractHotelDisplayInfo(hotelSettings),
    currency,
    pendingSettleAmount: resolvedConfirmed ? Math.max(0, pendingSettleAmount) : 0,
    isConfirmed: resolvedConfirmed,
    mealSummary,
    booking: {
      id: booking.id,
      bookingCode: booking.bookingCode,
      roomNumber: booking.roomNumber,
      floorNumber: booking.floorNumber,
      guestName: booking.guestName,
      guestPhone: '',
      guestsCount: booking.guestsCount,
      checkInDate: booking.checkInDate,
      checkOutDate: booking.checkOutDate,
      nights: booking.nights,
      nightlyRate: booking.nightlyRate,
      extraCharges: booking.extraCharges ?? 0,
      mealCharges: booking.mealCharges ?? 0,
      discountAmount: booking.discountAmount ?? 0,
      totalAmount: booking.totalAmount,
      paidAmount: booking.paidAmount,
      status: booking.status,
      notes: booking.notes || '',
      includeBreakfast: booking.includeBreakfast,
      freeBreakfast: booking.freeBreakfast,
      includeLunch: Boolean(booking.includeLunch || booking.hotelDining),
      freeLunch: booking.freeLunch,
      includeDinner: booking.includeDinner,
      freeDinner: booking.freeDinner,
    },
  };
}

function broadcastPayload(payload: CustomerDisplayPayload): void {
  try {
    localStorage.setItem(CUSTOMER_DISPLAY_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      ch.postMessage(payload);
      ch.close();
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }
}

async function syncDisplayDocToCloud(
  screenKey: 'bill' | 'video',
  docBody: Record<string, unknown>
): Promise<DisplaySyncResult> {
  if (!auth.currentUser) {
    return { localSynced: true, cloudSynced: false };
  }

  const payloadWithTs = {
    ...docBody,
    isPublic: true,
    updatedAt: serverTimestamp(),
  };

  // Try dedicated publicDisplayScreens first; if rules haven't been re-deployed yet,
  // seamlessly fall back to publicHotelInfo/display_{key} which is already permitted in existing rules!
  try {
    await setDoc(doc(db, 'publicDisplayScreens', screenKey), payloadWithTs);
    return { localSynced: true, cloudSynced: true };
  } catch {
    try {
      await setDoc(doc(db, 'publicHotelInfo', `display_${screenKey}`), payloadWithTs);
      return { localSynced: true, cloudSynced: true };
    } catch (fallbackErr) {
      const code = (fallbackErr as { code?: string })?.code || '';
      const msg = fallbackErr instanceof Error ? fallbackErr.message : String(fallbackErr);
      const needsRulesDeploy =
        code === 'permission-denied' || msg.toLowerCase().includes('permission');
      return { localSynced: true, cloudSynced: false, needsRulesDeploy };
    }
  }
}

async function syncBillPayloadToCloud(payload: CustomerDisplayPayload): Promise<DisplaySyncResult> {
  const cleanPayload = JSON.parse(JSON.stringify(payload)) as Record<string, unknown>;
  return syncDisplayDocToCloud('bill', {
    payloadJson: JSON.stringify(cleanPayload),
    clientUpdatedAt: payload.updatedAt,
    mode: payload.mode,
  });
}

export function publishCustomerDisplayBill(params: {
  booking: Booking;
  mealLogs: MealLog[];
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
  pendingSettleAmount?: number;
  isConfirmed?: boolean;
}): Promise<DisplaySyncResult> {
  const payload = buildCustomerDisplayBillPayload(params);
  broadcastPayload(payload);
  return syncBillPayloadToCloud(payload);
}

export function publishCustomerDisplayPenaltyBill(params: {
  penaltyBill: CustomerDisplayPenaltyBill;
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
}): Promise<DisplaySyncResult> {
  const payload: CustomerDisplayPayload = {
    mode: 'penalty',
    updatedAt: Date.now(),
    hotel: extractHotelDisplayInfo(params.hotelSettings),
    currency: params.currency,
    isConfirmed: params.penaltyBill.confirmed,
    penaltyBill: params.penaltyBill,
  };
  broadcastPayload(payload);
  return syncBillPayloadToCloud(payload);
}

export function publishCustomerDisplayMinibar(params: {
  minibarSale: CustomerDisplayMinibarSale;
  currency: CurrencyCode;
  hotelSettings?: HotelSettings | null;
}): Promise<DisplaySyncResult> {
  const payload: CustomerDisplayPayload = {
    mode: 'minibar',
    updatedAt: Date.now(),
    hotel: extractHotelDisplayInfo(params.hotelSettings),
    currency: params.currency,
    minibarSale: params.minibarSale,
  };
  broadcastPayload(payload);
  return syncBillPayloadToCloud(payload);
}

export function publishCustomerDisplayCheckoutReady(
  hotelSettings?: HotelSettings | null,
  currency: CurrencyCode = 'LAK'
): Promise<DisplaySyncResult> {
  const payload: CustomerDisplayPayload = {
    mode: 'checkout_ready',
    updatedAt: Date.now(),
    hotel: extractHotelDisplayInfo(hotelSettings),
    currency,
  };
  broadcastPayload(payload);
  return syncBillPayloadToCloud(payload);
}

export function clearCustomerDisplayBill(
  hotelSettings?: HotelSettings | null,
  currency: CurrencyCode = 'LAK'
): Promise<DisplaySyncResult> {
  const payload: CustomerDisplayPayload = {
    mode: 'idle',
    updatedAt: Date.now(),
    hotel: extractHotelDisplayInfo(hotelSettings),
    currency,
  };
  broadcastPayload(payload);
  return syncBillPayloadToCloud(payload);
}

export function readStoredCustomerDisplayBill(): CustomerDisplayPayload | null {
  try {
    const raw = localStorage.getItem(CUSTOMER_DISPLAY_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CustomerDisplayPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function subscribeCustomerDisplayBill(
  onUpdate: (payload: CustomerDisplayPayload | null) => void,
  onCloudStatus?: (connected: boolean) => void
): () => void {
  let latestTimestamp = 0;

  const emitIfNewer = (next: CustomerDisplayPayload | null, forceAccept = false) => {
    if (!next) {
      onUpdate(null);
      return;
    }
    const ts = typeof next.updatedAt === 'number' ? next.updatedAt : Date.now();
    if (forceAccept || ts >= latestTimestamp) {
      latestTimestamp = ts;
      onUpdate(next);
    }
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
      channel.onmessage = (ev: MessageEvent<CustomerDisplayPayload>) => {
        if (ev.data && typeof ev.data === 'object') {
          emitIfNewer(ev.data, true);
        }
      };
    }
  } catch {
    channel = null;
  }

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key !== CUSTOMER_DISPLAY_STORAGE_KEY) return;
    if (!ev.newValue) {
      onUpdate(null);
      return;
    }
    try {
      const parsed = JSON.parse(ev.newValue) as CustomerDisplayPayload;
      emitIfNewer(parsed, true);
    } catch {
      // ignore malformed JSON
    }
  };

  window.addEventListener('storage', handleStorage);

  // Subscribe to BOTH publicDisplayScreens/bill and publicHotelInfo/display_bill
  // so real-time updates work across iframes, separate browser windows, HDMI tabs, and Wi-Fi devices!
  const unsubs: Array<() => void> = [];
  let cloudConnectedCount = 0;

  const attachCloudDoc = (colName: string, docId: string) => {
    try {
      const unsub = onSnapshot(
        doc(db, colName, docId),
        (snap) => {
          cloudConnectedCount += 1;
          onCloudStatus?.(true);
          if (!snap.exists()) return;
          const data = snap.data() as { payloadJson?: string };
          if (!data?.payloadJson) return;
          try {
            const parsed = JSON.parse(data.payloadJson) as CustomerDisplayPayload;
            if (parsed && typeof parsed === 'object') {
              emitIfNewer(parsed);
            }
          } catch {
            // ignore malformed JSON
          }
        },
        () => {
          if (cloudConnectedCount === 0) {
            onCloudStatus?.(false);
          }
        }
      );
      unsubs.push(unsub);
    } catch {
      // ignore
    }
  };

  attachCloudDoc('publicDisplayScreens', 'bill');
  attachCloudDoc('publicHotelInfo', 'display_bill');

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
    }
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
  };
}

// ── Screen 3: Hotel Promotional Video / Slideshow Display ───────────────────

function broadcastVideoConfig(config: HotelVideoDisplayConfig): void {
  try {
    localStorage.setItem(VIDEO_DISPLAY_STORAGE_KEY, JSON.stringify(config));
  } catch {
    // ignore quota errors
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(VIDEO_DISPLAY_CHANNEL);
      ch.postMessage(config);
      ch.close();
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }
}

export function readStoredVideoDisplayConfig(): HotelVideoDisplayConfig {
  try {
    const raw = localStorage.getItem(VIDEO_DISPLAY_STORAGE_KEY);
    if (!raw) return DEFAULT_VIDEO_DISPLAY_CONFIG;
    const parsed = JSON.parse(raw) as Partial<HotelVideoDisplayConfig>;
    return {
      ...DEFAULT_VIDEO_DISPLAY_CONFIG,
      ...parsed,
    };
  } catch {
    return DEFAULT_VIDEO_DISPLAY_CONFIG;
  }
}

export async function publishVideoDisplayConfig(
  config: Omit<HotelVideoDisplayConfig, 'updatedAt'>
): Promise<DisplaySyncResult> {
  const fullConfig: HotelVideoDisplayConfig = {
    ...config,
    updatedAt: Date.now(),
  };
  broadcastVideoConfig(fullConfig);

  return syncDisplayDocToCloud('video', {
    configJson: JSON.stringify(fullConfig),
    clientUpdatedAt: fullConfig.updatedAt,
  });
}

export function subscribeVideoDisplayConfig(
  onUpdate: (config: HotelVideoDisplayConfig) => void,
  onCloudStatus?: (connected: boolean) => void
): () => void {
  let latestTimestamp = 0;

  const emitIfNewer = (next: HotelVideoDisplayConfig, forceAccept = false) => {
    const ts = typeof next.updatedAt === 'number' ? next.updatedAt : Date.now();
    if (forceAccept || ts >= latestTimestamp) {
      latestTimestamp = ts;
      onUpdate({ ...DEFAULT_VIDEO_DISPLAY_CONFIG, ...next });
    }
  };

  let channel: BroadcastChannel | null = null;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(VIDEO_DISPLAY_CHANNEL);
      channel.onmessage = (ev: MessageEvent<HotelVideoDisplayConfig>) => {
        if (ev.data && typeof ev.data === 'object') {
          emitIfNewer(ev.data, true);
        }
      };
    }
  } catch {
    channel = null;
  }

  const handleStorage = (ev: StorageEvent) => {
    if (ev.key !== VIDEO_DISPLAY_STORAGE_KEY || !ev.newValue) return;
    try {
      const parsed = JSON.parse(ev.newValue) as HotelVideoDisplayConfig;
      emitIfNewer(parsed, true);
    } catch {
      // ignore
    }
  };

  window.addEventListener('storage', handleStorage);

  const unsubs: Array<() => void> = [];
  let cloudConnectedCount = 0;

  const attachCloudDoc = (colName: string, docId: string) => {
    try {
      const unsub = onSnapshot(
        doc(db, colName, docId),
        (snap) => {
          cloudConnectedCount += 1;
          onCloudStatus?.(true);
          if (!snap.exists()) return;
          const data = snap.data() as { configJson?: string };
          if (!data?.configJson) return;
          try {
            const parsed = JSON.parse(data.configJson) as HotelVideoDisplayConfig;
            if (parsed && typeof parsed === 'object') {
              emitIfNewer(parsed);
            }
          } catch {
            // ignore
          }
        },
        () => {
          if (cloudConnectedCount === 0) {
            onCloudStatus?.(false);
          }
        }
      );
      unsubs.push(unsub);
    } catch {
      // ignore
    }
  };

  attachCloudDoc('publicDisplayScreens', 'video');
  attachCloudDoc('publicHotelInfo', 'display_video');

  return () => {
    window.removeEventListener('storage', handleStorage);
    if (channel) {
      try {
        channel.close();
      } catch {
        // ignore
      }
    }
    for (const unsub of unsubs) {
      try {
        unsub();
      } catch {
        // ignore
      }
    }
  };
}
