import { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import {
  BarChart3,
  Bell,
  Building2,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Layers,
  Lock,
  LogOut,
  MapPin,
  Menu,
  Monitor,
  Phone,
  Plus,
  QrCode,
  Settings,
  ShieldAlert,
  Sparkles,
  UserCheck,
  UtensilsCrossed,
  Volume2,
  VolumeX,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { CustomerDisplayView } from './components/CustomerDisplayView';
import { HotelVideoDisplayView } from './components/HotelVideoDisplayView';
import { CustomerBillingHubModal } from './components/CustomerBillingHubModal';
import { OwnerAppPortal } from './components/OwnerAppPortal';
import { HotelQrModal } from './components/HotelQrModal';
import { PublicWebsiteView } from './components/PublicWebsiteView';
import { DashboardView } from './components/DashboardView';
import { FloorsRoomsView } from './components/FloorsRoomsView';
import { BookingsView } from './components/BookingsView';
import { LedgerView } from './components/LedgerView';
import { AnalyticsView } from './components/AnalyticsView';
import { SettingsView } from './components/SettingsView';
import { OnlineBookingView } from './components/OnlineBookingView';
import { RoomTypesView } from './components/RoomTypesView';
import { OperationsView } from './components/OperationsView';
import { DraggableModal } from './components/DraggableModal';
import { DragScrollContainer } from './components/DragScrollContainer';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  InstallActivationGateModal,
  LicenseExpiredAlertModal,
  LicenseWarningModal,
} from './components/SystemAboutPanel';
import {
  dismissWarningMilestone,
  evaluateSystemLicense,
  getCurrentProjectId,
  readCachedSystemLicense,
  subscribeSystemLicense,
  type SystemLicenseDoc,
} from './lib/licenseService';
import firebaseAppletConfig from '../firebase-applet-config.json';
import firestoreRulesRaw from '../firestore.rules?raw';
import heroLobbyImg from './assets/images/hotel_lobby_hero_1795515484333.jpg';
import {
  auth,
  db,
  deployFirestoreRulesFromBrowser,
  formatFirebaseAuthError,
  handleFirestoreError,
  OperationType,
  resolveGoogleRedirectResult,
  signInWithGoogle,
  signInWithGoogleRedirect,
  signOutUser,
} from './lib/firebase';
import {
  ensurePublicHotelInfoSynced,
  ensureUserProfile,
  initializeDefaultFiveFloorHotel,
  markAllNotificationsRead,
  markNotificationRead,
  syncAllOperatorAccess,
  syncMissingPublicRooms,
} from './lib/hotelService';
import {
  installSoundUnlockListener,
  isBookingSoundEnabled,
  playOnlineBookingAlertSound,
  setBookingSoundEnabled,
} from './lib/soundAlert';
import {
  addDaysISO,
  ALL_NAV_TABS,
  BOOTSTRAPPED_ADMIN_EMAIL,
  DEFAULT_BUILDING_ID,
  DEFAULT_STAFF_TABS,
  formatMoney,
  formatTimestampHHMM,
  getPositionLabel,
  getTodayISO,
  isBookingNewCheckInToday,
  normalizeNavPermissions,
  resolveHotelBuildings,
  resolveRecordBuildingId,
  type AdminRecord,
  type Booking,
  type CustomTransactionCategory,
  type Employee,
  type Floor,
  type HotelNotification,
  type HotelOperation,
  type HotelSettings,
  type MealLog,
  type MeetingHallConfig,
  type NavTab,
  type OnlineBooking,
  type OnlineMeetingRequest,
  type OperationKind,
  type PayrollRecord,
  type PublicRoom,
  type Room,
  type RoomTypeConfig,
  type StaffMember,
  type Transaction,
  type TransactionType,
  type UserProfile,
  type UserRole,
} from './types/hotel';

const NAV_ITEMS: { key: NavTab; label: string; icon: typeof LayoutDashboard }[] = [
  { key: 'dashboard', label: 'ພາບລວມທັງໝົດ', icon: LayoutDashboard },
  { key: 'floors', label: 'ຫ້ອງພັກ & ຊັ້ນ', icon: Layers },
  { key: 'bookings', label: 'ການຈອງ & ແຂກພັກ', icon: CalendarCheck2 },
  { key: 'dining', label: 'ອາຫານ & ງານລ້ຽງ', icon: UtensilsCrossed },
  { key: 'meetings', label: 'ຫ້ອງປະຊຸມ & ການເຊົ່າ', icon: Building2 },
  { key: 'maintenance', label: 'ບູລະນະ & ສ້ອມແປງ', icon: Wrench },
  { key: 'online', label: 'ໜ້າຈອງອອນລາຍ', icon: Globe },
  { key: 'ledger', label: 'ລາຍຮັບ-ລາຍຈ່າຍ', icon: Wallet },
  { key: 'room_types', label: 'ປະເພດຫ້ອງ & ຫ້ອງປະຊຸມ', icon: ImagePlus },
  { key: 'analytics', label: 'ສະຫຼຸບ & ກຣາຟ', icon: BarChart3 },
  { key: 'settings', label: 'ຕັ້ງຄ່າ & ພະນັກງານ', icon: Settings },
];

function operationKindToNavTab(kind: OperationKind): NavTab {
  if (kind === 'dining_breakfast') return 'dining';
  if (kind === 'maintenance') return 'maintenance';
  return 'meetings';
}

const HERO_IMAGE = heroLobbyImg;

function HotelAppShell() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [userRole, setUserRole] = useState<UserRole>('pending');
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  // Firestore synced state
  const [dataLoading, setDataLoading] = useState(true);
  const [firestoreRulesBlocked, setFirestoreRulesBlocked] = useState(false);
  const [bannerDeployingRules, setBannerDeployingRules] = useState(false);
  const [bannerDeployNotice, setBannerDeployNotice] = useState<string | null>(null);
  const [settings, setSettings] = useState<HotelSettings | null>(null);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [floors, setFloors] = useState<Floor[]>([]);
  const [floorsLoaded, setFloorsLoaded] = useState(false);
  const [rooms, setRooms] = useState<Room[]>([]);
  const [roomsLoaded, setRoomsLoaded] = useState(false);
  const [publicRooms, setPublicRooms] = useState<PublicRoom[]>([]);
  const [publicRoomsLoaded, setPublicRoomsLoaded] = useState(false);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [onlineBookings, setOnlineBookings] = useState<OnlineBooking[]>([]);
  const [onlineMeetingRequests, setOnlineMeetingRequests] = useState<OnlineMeetingRequest[]>([]);
  const [mealLogs, setMealLogs] = useState<MealLog[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [payrollRecords, setPayrollRecords] = useState<PayrollRecord[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomTypeConfig[]>([]);
  const [meetingHalls, setMeetingHalls] = useState<MeetingHallConfig[]>([]);
  const [hotelOperations, setHotelOperations] = useState<HotelOperation[]>([]);
  const [customCategories, setCustomCategories] = useState<CustomTransactionCategory[]>([]);
  const [notifications, setNotifications] = useState<HotelNotification[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [staffLoaded, setStaffLoaded] = useState(false);
  const [adminsList, setAdminsList] = useState<AdminRecord[]>([]);
  const [adminsLoaded, setAdminsLoaded] = useState(false);
  const [staffSelfMember, setStaffSelfMember] = useState<StaffMember | null>(null);
  const [selfAdminRecord, setSelfAdminRecord] = useState<AdminRecord | null>(null);

  // UI Navigation & Interactive Modals
  const [viewMode, setViewMode] = useState<'public' | 'admin'>('public');
  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [floorJumpId, setFloorJumpId] = useState<string | undefined>(undefined);
  const [roomJumpTarget, setRoomJumpTarget] = useState<{
    roomId?: string;
    roomNumber?: string;
    floorId?: string;
    nonce: number;
  } | undefined>(undefined);
  const [operationJumpTarget, setOperationJumpTarget] = useState<{
    kind: 'meeting_rental' | 'dining_breakfast' | 'maintenance';
    operationId?: string;
    nonce: number;
  } | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarHidden, setSidebarHidden] = useState(false);
  const [quickTxModalType, setQuickTxModalType] = useState<TransactionType | null>(null);
  const [quickBookingModal, setQuickBookingModal] = useState(false);
  const [showHotelPopup, setShowHotelPopup] = useState(false);
  const [showHotelQrModal, setShowHotelQrModal] = useState(false);
  const [showCustomerBillingHub, setShowCustomerBillingHub] = useState(false);
  const [selectedBuildingId, setSelectedBuildingId] = useState<string>('all');
  const [ownerPortalMode, setOwnerPortalMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    return params.get('app') === 'owner' || params.get('install') === 'owner';
  });
  const [showNotifPanel, setShowNotifPanel] = useState(false);
  const [toastAlerts, setToastAlerts] = useState<HotelNotification[]>([]);
  const [heroImgError, setHeroImgError] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => isBookingSoundEnabled());

  const autoSeedTriggeredRef = useRef(false);
  const publicSyncRef = useRef(false);
  const publicInfoSyncRef = useRef(false);
  const autoAccessRepairRef = useRef(false);
  const seenNotifIdsRef = useRef<Set<string>>(new Set());
  const notifBootstrappedRef = useRef(false);
  const seenPendingOnlineIdsRef = useRef<Set<string>>(new Set());
  const onlineBookingsBootstrappedRef = useRef(false);
  const seenPendingMeetingIdsRef = useRef<Set<string>>(new Set());
  const onlineMeetingsBootstrappedRef = useRef(false);
  const lastAlertSoundAtRef = useRef<number>(0);

  // System License, Trial Expiry & Anti-Piracy Install Lock State
  const [licenseDoc, setLicenseDoc] = useState<SystemLicenseDoc | null>(() =>
    readCachedSystemLicense()
  );
  const [licensePermissionBlocked, setLicensePermissionBlocked] = useState(false);
  const [licenseWarningPreview, setLicenseWarningPreview] = useState(false);
  const [licenseWarningAckTick, setLicenseWarningAckTick] = useState(0);
  const [showExpiredAlertModal, setShowExpiredAlertModal] = useState(false);
  const [settingsSubTabJump, setSettingsSubTabJump] = useState<{
    tab?: 'hotel' | 'hr' | 'payroll' | 'permissions' | 'about';
    nonce: number;
  }>({ nonce: 0 });
  const prevExpiredRef = useRef<boolean>(false);

  function triggerBookingAlertSound(kind: 'room' | 'meeting' | 'general') {
    const now = Date.now();
    if (now - lastAlertSoundAtRef.current < 1500) {
      return;
    }
    lastAlertSoundAtRef.current = now;
    void playOnlineBookingAlertSound(kind);
  }

  useEffect(() => {
    return installSoundUnlockListener();
  }, []);

  useEffect(() => {
    void resolveGoogleRedirectResult().catch((err) => {
      setAuthError(formatFirebaseAuthError(err));
    });

    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (!firebaseUser) {
        setUserRole('pending');
        setAuthReady(true);
        setDataLoading(false);
        return;
      }

      try {
        const role = await ensureUserProfile(firebaseUser);
        setUserRole(role);
        setAuthError(null);
      } catch (err) {
        const isBoot =
          (firebaseUser.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
          firebaseUser.emailVerified;
        if (isBoot) {
          setUserRole('admin');
        } else {
          setAuthError(err instanceof Error ? err.message : 'ບໍ່ສາມາດກວດສອບສິດຜູ້ໃຊ້ໄດ້');
        }
      } finally {
        setAuthReady(true);
      }
    });
    return () => unsub();
  }, []);

  const isBootstrappedEmail = Boolean(
    user?.email &&
      user.email.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase() &&
      user.emailVerified
  );
  const isAuthorized = Boolean(
    user && (isBootstrappedEmail || userRole === 'admin' || userRole === 'staff')
  );
  const isAdmin = isBootstrappedEmail || userRole === 'admin';

  // Attach Firestore listeners only when authenticated AND authorized
  useEffect(() => {
    if (!authReady || !user || !isAuthorized) {
      return;
    }

    setDataLoading(true);
    setFirestoreRulesBlocked(false);
    notifBootstrappedRef.current = false;
    seenNotifIdsRef.current = new Set();

    const isBootstrapped =
      (user.email || '').toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();
    const listQuery = (colName: string) =>
      isBootstrapped
        ? collection(db, colName)
        : query(collection(db, colName), where('staffUids', 'array-contains', user.uid));

    const handleListenerError = (err: unknown, op: OperationType, path: string) => {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      const msg = err instanceof Error ? err.message : String(err ?? '');
      if (
        isBootstrapped &&
        (code === 'permission-denied' || msg.includes('Missing or insufficient permissions'))
      ) {
        setFirestoreRulesBlocked(true);
        setDataLoading(false);
        console.warn(`Firestore rules not yet deployed for ${path}.`);
        return;
      }
      handleFirestoreError(err, op, path);
    };

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        doc(db, 'hotelSettings', 'main'),
        (snap) => {
          if (snap.exists()) {
            setSettings({ id: snap.id, ...(snap.data() as Omit<HotelSettings, 'id'>) });
          } else {
            setSettings(null);
          }
          setSettingsLoaded(true);
        },
        (error) => handleListenerError(error, OperationType.GET, 'hotelSettings/main')
      )
    );

    unsubs.push(
      subscribeSystemLicense(
        (docData) => {
          setLicenseDoc(docData);
          setLicensePermissionBlocked(false);
        },
        () => {
          setLicensePermissionBlocked(true);
        }
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('floors'),
        (snap) => {
          setFloors(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Floor, 'id'>) })));
          setFloorsLoaded(true);
          setDataLoading(false);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'floors')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('rooms'),
        (snap) => {
          setRooms(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Room, 'id'>) })));
          setRoomsLoaded(true);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'rooms')
      )
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'publicRooms'), where('isPublic', '==', true)),
        (snap) => {
          setPublicRooms(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicRoom, 'id'>) }))
          );
          setPublicRoomsLoaded(true);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'publicRooms')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('bookings'),
        (snap) => {
          setBookings(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Booking, 'id'>) })));
        },
        (error) => handleListenerError(error, OperationType.LIST, 'bookings')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('onlineBookings'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OnlineBooking, 'id'>),
          }));
          if (!onlineBookingsBootstrappedRef.current) {
            list.forEach((ob) => {
              if (ob.status === 'pending') seenPendingOnlineIdsRef.current.add(ob.id);
            });
            onlineBookingsBootstrappedRef.current = true;
          } else {
            const newlyPending = list.filter(
              (ob) => ob.status === 'pending' && !seenPendingOnlineIdsRef.current.has(ob.id)
            );
            if (newlyPending.length > 0) {
              newlyPending.forEach((ob) => seenPendingOnlineIdsRef.current.add(ob.id));
              triggerBookingAlertSound('room');
            }
          }
          setOnlineBookings(list);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'onlineBookings')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('onlineMeetingRequests'),
        (snap) => {
          const list = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<OnlineMeetingRequest, 'id'>),
          }));
          if (!onlineMeetingsBootstrappedRef.current) {
            list.forEach((m) => {
              if (m.status === 'pending') seenPendingMeetingIdsRef.current.add(m.id);
            });
            onlineMeetingsBootstrappedRef.current = true;
          } else {
            const newlyPending = list.filter(
              (m) => m.status === 'pending' && !seenPendingMeetingIdsRef.current.has(m.id)
            );
            if (newlyPending.length > 0) {
              newlyPending.forEach((m) => seenPendingMeetingIdsRef.current.add(m.id));
              triggerBookingAlertSound('meeting');
            }
          }
          setOnlineMeetingRequests(list);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'onlineMeetingRequests')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('mealLogs'),
        (snap) => {
          setMealLogs(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<MealLog, 'id'>) })));
        },
        (error) => handleListenerError(error, OperationType.LIST, 'mealLogs')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('notifications'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<HotelNotification, 'id'>) }))
            .sort((a, b) => (b.createdAt?.seconds ?? 0) - (a.createdAt?.seconds ?? 0));

          if (!notifBootstrappedRef.current) {
            list.forEach((n) => seenNotifIdsRef.current.add(n.id));
            notifBootstrappedRef.current = true;
          } else {
            const newlyArrived = list.filter(
              (n) => !seenNotifIdsRef.current.has(n.id) && !n.read
            );
            if (newlyArrived.length > 0) {
              newlyArrived.forEach((n) => seenNotifIdsRef.current.add(n.id));
              setToastAlerts((prev) => [...newlyArrived, ...prev].slice(0, 4));
              const hasOnlineMeeting = newlyArrived.some((n) => n.type === 'online_meeting');
              const hasOnlineBooking = newlyArrived.some((n) => n.type === 'online_booking');
              if (hasOnlineMeeting) {
                triggerBookingAlertSound('meeting');
              } else if (hasOnlineBooking) {
                triggerBookingAlertSound('room');
              }
            }
          }

          setNotifications(list);
        },
        (error) => handleListenerError(error, OperationType.LIST, 'notifications')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('transactions'),
        (snap) => {
          setTransactions(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Transaction, 'id'>) }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'transactions')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('roomTypes'),
        (snap) => {
          setRoomTypes(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RoomTypeConfig, 'id'>) }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'roomTypes')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('meetingHalls'),
        (snap) => {
          setMeetingHalls(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<MeetingHallConfig, 'id'>),
            }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'meetingHalls')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('hotelOperations'),
        (snap) => {
          setHotelOperations(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<HotelOperation, 'id'>) }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'hotelOperations')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('customCategories'),
        (snap) => {
          setCustomCategories(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<CustomTransactionCategory, 'id'>),
            }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'customCategories')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('employees'),
        (snap) => {
          setEmployees(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Employee, 'id'>) }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'employees')
      )
    );

    unsubs.push(
      onSnapshot(
        listQuery('payrollRecords'),
        (snap) => {
          setPayrollRecords(
            snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PayrollRecord, 'id'>) }))
          );
        },
        (error) => handleListenerError(error, OperationType.LIST, 'payrollRecords')
      )
    );

    if (isBootstrapped) {
      setStaffSelfMember(null);
      setSelfAdminRecord(null);
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setUsersList(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))
            );
          },
          (error) => handleListenerError(error, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'staff'),
          (snap) => {
            setStaffList(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
            );
            setStaffLoaded(true);
          },
          (error) => handleListenerError(error, OperationType.LIST, 'staff')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'admins'),
          (snap) => {
            setAdminsList(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AdminRecord, 'id'>) }))
            );
            setAdminsLoaded(true);
          },
          (error) => handleListenerError(error, OperationType.LIST, 'admins')
        )
      );
    } else if (isAdmin) {
      setStaffSelfMember(null);
      unsubs.push(
        onSnapshot(
          collection(db, 'users'),
          (snap) => {
            setUsersList(
              snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<UserProfile, 'id'>) }))
                .filter(
                  (u) => u.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
                )
            );
          },
          (error) => handleListenerError(error, OperationType.LIST, 'users')
        )
      );

      unsubs.push(
        onSnapshot(
          collection(db, 'staff'),
          (snap) => {
            setStaffList(
              snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<StaffMember, 'id'>) }))
                .filter(
                  (s) => s.email.toLowerCase() !== BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase()
                )
            );
            setStaffLoaded(true);
          },
          (error) => handleListenerError(error, OperationType.LIST, 'staff')
        )
      );

      unsubs.push(
        onSnapshot(
          doc(db, 'admins', user.uid),
          (snap) => {
            if (snap.exists()) {
              const rec = { id: snap.id, ...(snap.data() as Omit<AdminRecord, 'id'>) };
              setSelfAdminRecord(rec);
              setAdminsList([rec]);
            } else {
              setSelfAdminRecord(null);
              setAdminsList([]);
            }
            setAdminsLoaded(true);
          },
          (error) => handleListenerError(error, OperationType.GET, `admins/${user.uid}`)
        )
      );
    } else {
      setUsersList([]);
      setStaffList([]);
      setAdminsList([]);
      setSelfAdminRecord(null);
      setStaffLoaded(true);
      setAdminsLoaded(true);
      unsubs.push(
        onSnapshot(
          doc(db, 'staff', user.uid),
          (snap) => {
            if (snap.exists()) {
              setStaffSelfMember({ id: snap.id, ...(snap.data() as Omit<StaffMember, 'id'>) });
            } else {
              setStaffSelfMember(null);
            }
          },
          (error) => handleListenerError(error, OperationType.GET, `staff/${user.uid}`)
        )
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, user, isAuthorized, isAdmin]);

  // Auto-dismiss live toast alerts after 7 seconds
  useEffect(() => {
    if (toastAlerts.length === 0) return;
    const timer = setTimeout(() => {
      setToastAlerts((prev) => prev.slice(0, -1));
    }, 7000);
    return () => clearTimeout(timer);
  }, [toastAlerts]);

  // Auto-initialize 5-floor hotel structure on very first Admin login if empty
  useEffect(() => {
    if (
      isAdmin &&
      user &&
      settingsLoaded &&
      floorsLoaded &&
      !settings &&
      floors.length === 0 &&
      !autoSeedTriggeredRef.current
    ) {
      autoSeedTriggeredRef.current = true;
      void initializeDefaultFiveFloorHotel(user.uid, []);
    }
  }, [isAdmin, user, settingsLoaded, floorsLoaded, settings, floors.length]);

  // Sync existing hotelSettings to publicHotelInfo/main once so public storefront matches settings
  useEffect(() => {
    if (isAdmin && settingsLoaded && settings && !publicInfoSyncRef.current) {
      publicInfoSyncRef.current = true;
      void ensurePublicHotelInfoSynced(settings);
    }
  }, [isAdmin, settingsLoaded, settings]);

  // Auto-heal existing operator staffUids across all collections when Owner loads
  useEffect(() => {
    if (
      !isBootstrappedEmail ||
      !settingsLoaded ||
      !settings ||
      !staffLoaded ||
      !adminsLoaded ||
      autoAccessRepairRef.current
    ) {
      return;
    }
    const expected = Array.from(
      new Set([
        ...staffList.filter((s) => s.active).map((s) => s.uid),
        ...adminsList.map((a) => a.uid),
      ])
    )
      .filter(Boolean)
      .slice(0, 20)
      .sort();
    const current = Array.from(new Set(settings.staffUids ?? []))
      .filter(Boolean)
      .sort();
    const needsSync =
      expected.length !== current.length ||
      expected.some((uidVal, idx) => uidVal !== current[idx]);
    if (needsSync) {
      autoAccessRepairRef.current = true;
      void syncAllOperatorAccess({
        currentStaffList: staffList,
        currentAdminsList: adminsList,
      });
    }
  }, [isBootstrappedEmail, settingsLoaded, settings, staffLoaded, adminsLoaded, staffList, adminsList]);

  const staffUids = useMemo(() => {
    const fromStaff = staffList.filter((s) => s.active).map((s) => s.uid);
    const fromAdmins = adminsList.map((a) => a.uid);
    const fromSettings = settings?.staffUids ?? [];
    const selfUid = user && isAuthorized ? [user.uid] : [];
    return Array.from(
      new Set([...fromStaff, ...fromAdmins, ...fromSettings, ...selfUid].filter(Boolean))
    ).slice(0, 20);
  }, [staffList, adminsList, settings?.staffUids, user, isAuthorized]);

  // Backfill publicRooms for existing rooms (and sync buildingId/floorName) so Online Booking always sees every room accurately
  useEffect(() => {
    if (
      !isAuthorized ||
      !user ||
      !floorsLoaded ||
      !roomsLoaded ||
      !publicRoomsLoaded ||
      rooms.length === 0 ||
      publicSyncRef.current
    ) {
      return;
    }

    const floorMap = new Map(floors.map((f) => [f.id, f]));
    const pubMap = new Map(publicRooms.map((p) => [p.id, p]));
    const needsSync = rooms.some((r) => {
      const pub = pubMap.get(r.id);
      if (!pub) return true;
      const floor = floorMap.get(r.floorId);
      const expectedBuildingId = resolveRecordBuildingId(r.buildingId ?? floor?.buildingId);
      return pub.buildingId !== expectedBuildingId;
    });

    if (needsSync) {
      publicSyncRef.current = true;
      void syncMissingPublicRooms({
        floors,
        rooms,
        publicRooms,
        uid: user.uid,
        staffUids,
      });
    }
  }, [
    isAuthorized,
    user,
    floorsLoaded,
    roomsLoaded,
    publicRoomsLoaded,
    floors,
    rooms,
    publicRooms,
    staffUids,
  ]);

  const evaluatedLicense = useMemo(
    () => evaluateSystemLicense(licenseDoc),
    [licenseDoc, licenseWarningAckTick]
  );

  useEffect(() => {
    if (evaluatedLicense.isExpired && !prevExpiredRef.current) {
      setShowExpiredAlertModal(true);
    } else if (!evaluatedLicense.isExpired && prevExpiredRef.current) {
      setShowExpiredAlertModal(false);
    }
    prevExpiredRef.current = evaluatedLicense.isExpired;
  }, [evaluatedLicense.isExpired]);

  function openSettingsAboutUpgrade() {
    setShowExpiredAlertModal(false);
    setLicenseWarningPreview(false);
    setMobileMenuOpen(false);
    setActiveTab('settings');
    setSettingsSubTabJump({ tab: 'about', nonce: Date.now() });
  }

  const allowedTabs = useMemo<NavTab[]>(() => {
    if (isAdmin) return ALL_NAV_TABS;
    const normalized = normalizeNavPermissions(staffSelfMember?.permissions);
    const base = normalized.length > 0 ? normalized : DEFAULT_STAFF_TABS;
    if (evaluatedLicense.isExpired && !base.includes('settings')) {
      return [...base, 'settings'];
    }
    return base;
  }, [isAdmin, staffSelfMember, evaluatedLicense.isExpired]);

  const visibleNavItems = useMemo(
    () => NAV_ITEMS.filter((item) => allowedTabs.includes(item.key)),
    [allowedTabs]
  );

  useEffect(() => {
    if (!allowedTabs.includes(activeTab)) {
      setActiveTab(allowedTabs[0] ?? 'dashboard');
    }
  }, [allowedTabs, activeTab]);

  // Multi-Building / Multi-Counter Scoping
  const allBuildings = useMemo(() => resolveHotelBuildings(settings), [settings]);
  const activeBuildings = useMemo(
    () => allBuildings.filter((b) => b.active !== false),
    [allBuildings]
  );

  const lockedBuildingId = useMemo<string | null>(() => {
    if (isAdmin) return null;
    const assigned = staffSelfMember?.assignedBuildingId;
    if (assigned && assigned !== 'all') return assigned;
    return null;
  }, [isAdmin, staffSelfMember?.assignedBuildingId]);

  const activeBuildingId = lockedBuildingId ?? selectedBuildingId;
  const activeBuildingObj = useMemo(
    () => allBuildings.find((b) => b.id === activeBuildingId) ?? null,
    [allBuildings, activeBuildingId]
  );

  const floorBuildingMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const f of floors) {
      map.set(f.id, resolveRecordBuildingId(f.buildingId));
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

  const bookingBuildingMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of bookings) {
      map.set(
        b.id,
        resolveRecordBuildingId(
          b.buildingId ?? roomBuildingMap.get(b.roomId) ?? floorBuildingMap.get(b.floorId)
        )
      );
    }
    return map;
  }, [bookings, roomBuildingMap, floorBuildingMap]);

  const scopedFloors = useMemo(() => {
    if (activeBuildingId === 'all') return floors;
    return floors.filter((f) => resolveRecordBuildingId(f.buildingId) === activeBuildingId);
  }, [floors, activeBuildingId]);

  const scopedRooms = useMemo(() => {
    if (activeBuildingId === 'all') return rooms;
    return rooms.filter(
      (r) =>
        resolveRecordBuildingId(r.buildingId ?? floorBuildingMap.get(r.floorId)) ===
        activeBuildingId
    );
  }, [rooms, floorBuildingMap, activeBuildingId]);

  const scopedBookings = useMemo(() => {
    if (activeBuildingId === 'all') return bookings;
    return bookings.filter(
      (b) =>
        resolveRecordBuildingId(
          b.buildingId ?? roomBuildingMap.get(b.roomId) ?? floorBuildingMap.get(b.floorId)
        ) === activeBuildingId
    );
  }, [bookings, roomBuildingMap, floorBuildingMap, activeBuildingId]);

  const scopedTransactions = useMemo(() => {
    if (activeBuildingId === 'all') return transactions;
    const roomNumMap = new Map<string, string>();
    for (const r of rooms) {
      roomNumMap.set(r.roomNumber, roomBuildingMap.get(r.id) ?? DEFAULT_BUILDING_ID);
    }
    const floorNumMap = new Map<number, string>();
    for (const f of floors) {
      floorNumMap.set(f.floorNumber, resolveRecordBuildingId(f.buildingId));
    }
    return transactions.filter((t) => {
      const resolved = resolveRecordBuildingId(
        t.buildingId ??
          (t.bookingId ? bookingBuildingMap.get(t.bookingId) : undefined) ??
          (t.roomNumber ? roomNumMap.get(t.roomNumber) : undefined) ??
          (t.floorNumber > 0 ? floorNumMap.get(t.floorNumber) : undefined)
      );
      return resolved === activeBuildingId;
    });
  }, [transactions, rooms, floors, bookingBuildingMap, roomBuildingMap, activeBuildingId]);

  const scopedMealLogs = useMemo(() => {
    if (activeBuildingId === 'all') return mealLogs;
    return mealLogs.filter((m) => {
      const resolved = resolveRecordBuildingId(
        (m.bookingId ? bookingBuildingMap.get(m.bookingId) : undefined) ??
          (m.roomId ? roomBuildingMap.get(m.roomId) : undefined)
      );
      return resolved === activeBuildingId;
    });
  }, [mealLogs, bookingBuildingMap, roomBuildingMap, activeBuildingId]);

  const scopedOnlineBookings = useMemo(() => {
    if (activeBuildingId === 'all') return onlineBookings;
    return onlineBookings.filter((ob) => {
      const resolved = resolveRecordBuildingId(roomBuildingMap.get(ob.roomId));
      return resolved === activeBuildingId;
    });
  }, [onlineBookings, roomBuildingMap, activeBuildingId]);

  const scopedOperations = useMemo(() => {
    if (activeBuildingId === 'all') return hotelOperations;
    const roomByNumber = new Map<string, string>();
    for (const r of rooms) {
      roomByNumber.set(r.roomNumber, roomBuildingMap.get(r.id) ?? DEFAULT_BUILDING_ID);
    }
    return hotelOperations.filter((op) => {
      const loc = (op.locationOrRoom || '').trim();
      const matchedBuilding = loc ? roomByNumber.get(loc) : undefined;
      return (matchedBuilding ?? DEFAULT_BUILDING_ID) === activeBuildingId;
    });
  }, [hotelOperations, rooms, roomBuildingMap, activeBuildingId]);

  const scopedNotifications = useMemo(() => {
    if (activeBuildingId === 'all') return notifications;
    const roomNumMap = new Map<string, string>();
    for (const r of rooms) {
      roomNumMap.set(r.roomNumber, roomBuildingMap.get(r.id) ?? DEFAULT_BUILDING_ID);
    }
    return notifications.filter((n) => {
      if (n.roomId) {
        return resolveRecordBuildingId(roomBuildingMap.get(n.roomId)) === activeBuildingId;
      }
      if (n.roomNumber) {
        return resolveRecordBuildingId(roomNumMap.get(n.roomNumber)) === activeBuildingId;
      }
      return true;
    });
  }, [notifications, rooms, roomBuildingMap, activeBuildingId]);

  const scopedToastAlerts = useMemo(() => {
    if (activeBuildingId === 'all') return toastAlerts;
    const roomNumMap = new Map<string, string>();
    for (const r of rooms) {
      roomNumMap.set(r.roomNumber, roomBuildingMap.get(r.id) ?? DEFAULT_BUILDING_ID);
    }
    return toastAlerts.filter((n) => {
      if (n.roomId) {
        return resolveRecordBuildingId(roomBuildingMap.get(n.roomId)) === activeBuildingId;
      }
      if (n.roomNumber) {
        return resolveRecordBuildingId(roomNumMap.get(n.roomNumber)) === activeBuildingId;
      }
      return true;
    });
  }, [toastAlerts, rooms, roomBuildingMap, activeBuildingId]);

  const pendingOnlineIdSet = useMemo(
    () => new Set(scopedOnlineBookings.filter((ob) => ob.status === 'pending').map((ob) => ob.id)),
    [scopedOnlineBookings]
  );

  const pendingOnlineMeetingIdSet = useMemo(
    () => new Set(onlineMeetingRequests.filter((m) => m.status === 'pending').map((m) => m.id)),
    [onlineMeetingRequests]
  );

  const pendingOnlineCount = pendingOnlineIdSet.size;
  const pendingOnlineMeetingsCount = pendingOnlineMeetingIdSet.size;

  const activeNotifications = useMemo(
    () =>
      scopedNotifications.filter((n) => {
        if (n.type === 'online_booking' && n.onlineRequestId) {
          if (n.onlineRequestId.startsWith('mtg_')) {
            return pendingOnlineMeetingIdSet.has(n.onlineRequestId);
          }
          return pendingOnlineIdSet.has(n.onlineRequestId);
        }
        if (n.type === 'online_meeting' && n.onlineRequestId) {
          return pendingOnlineMeetingIdSet.has(n.onlineRequestId);
        }
        return true;
      }),
    [scopedNotifications, pendingOnlineIdSet, pendingOnlineMeetingIdSet]
  );

  const unreadNotifCount = useMemo(
    () => activeNotifications.filter((n) => !n.read).length,
    [activeNotifications]
  );

  useEffect(() => {
    setToastAlerts((prev) =>
      prev.filter((t) => {
        if (t.type === 'online_booking' && t.onlineRequestId) {
          return t.onlineRequestId.startsWith('mtg_')
            ? pendingOnlineMeetingIdSet.has(t.onlineRequestId)
            : pendingOnlineIdSet.has(t.onlineRequestId);
        }
        if (t.type === 'online_meeting' && t.onlineRequestId) {
          return pendingOnlineMeetingIdSet.has(t.onlineRequestId);
        }
        return true;
      })
    );
  }, [pendingOnlineIdSet, pendingOnlineMeetingIdSet]);

  const today = getTodayISO();
  const dueCheckoutsToday = useMemo(
    () =>
      scopedBookings.filter((b) => b.status === 'checked_in' && b.checkOutDate <= today),
    [scopedBookings, today]
  );

  const duePaymentBookings = useMemo(
    () =>
      scopedBookings.filter(
        (b) =>
          b.status !== 'cancelled' &&
          b.checkOutDate <= today &&
          Math.max(0, b.totalAmount - b.paidAmount) > 0
      ),
    [scopedBookings, today]
  );

  const duePaymentOps = useMemo(
    () =>
      scopedOperations.filter((op) => {
        if (op.kind === 'maintenance' || op.status === 'cancelled') return false;
        const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
        return endDate <= today && Math.max(0, op.amount - op.paidAmount) > 0;
      }),
    [scopedOperations, today]
  );

  const dueOpsAndMaint = useMemo(
    () =>
      scopedOperations.filter((op) => {
        if (op.status !== 'pending' && op.status !== 'in_progress') return false;
        const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
        return endDate <= today;
      }),
    [scopedOperations, today]
  );

  const duePaymentCount = duePaymentBookings.length + duePaymentOps.length;
  const arrivingTodayBookings = useMemo(
    () =>
      scopedBookings
        .filter((b) => b.status === 'confirmed' && b.checkInDate <= today)
        .sort((a, b) => a.checkInDate.localeCompare(b.checkInDate)),
    [scopedBookings, today]
  );
  const upcomingNextDayBookings = useMemo(
    () =>
      scopedBookings
        .filter((b) => b.status === 'confirmed' && b.checkInDate > today)
        .sort((a, b) => a.checkInDate.localeCompare(b.checkInDate)),
    [scopedBookings, today]
  );
  const totalAlertBadgeCount =
    unreadNotifCount +
    dueCheckoutsToday.length +
    duePaymentCount +
    dueOpsAndMaint.length +
    arrivingTodayBookings.length;

  const currency = settings?.currency ?? 'LAK';
  const hotelName = settings?.hotelName ?? 'Model App Hotel';
  const userName =
    selfAdminRecord?.displayName ||
    staffSelfMember?.displayName ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Admin';

  const pendingOnlineRoomMap = useMemo(() => {
    const map = new Map<string, OnlineBooking>();
    for (const ob of scopedOnlineBookings) {
      if (ob.status === 'pending' && !map.has(ob.roomId)) {
        map.set(ob.roomId, ob);
      }
    }
    return map;
  }, [scopedOnlineBookings]);

  const bookingsByIdMap = useMemo(
    () => new Map(scopedBookings.map((b) => [b.id, b])),
    [scopedBookings]
  );

  const storyRooms = useMemo(() => {
    const getPriority = (room: Room) => {
      const ob = pendingOnlineRoomMap.get(room.id);
      const bk = room.currentBookingId ? bookingsByIdMap.get(room.currentBookingId) : undefined;
      const isDueOut = Boolean(bk && bk.status === 'checked_in' && bk.checkOutDate <= today);
      if (ob) return 0;
      if (isDueOut) return 1;
      if (room.status === 'reserved') return 2;
      if (room.status === 'occupied') return 3;
      if (room.status === 'cleaning') return 4;
      if (room.status === 'maintenance') return 5;
      return 6;
    };
    return [...scopedRooms].sort((a, b) => {
      const pa = getPriority(a);
      const pb = getPriority(b);
      if (pa !== pb) return pa - pb;
      return (
        a.floorNumber - b.floorNumber ||
        a.roomNumber.localeCompare(b.roomNumber, undefined, { numeric: true })
      );
    });
  }, [scopedRooms, pendingOnlineRoomMap, bookingsByIdMap, today]);

  function openRoomFromAnywhere(roomId?: string, roomNumber?: string, floorId?: string) {
    if (!allowedTabs.includes('floors')) {
      setActiveTab('bookings');
      return;
    }
    const matched = scopedRooms.find(
      (r) => (roomId && r.id === roomId) || (roomNumber && r.roomNumber === roomNumber)
    );
    const resolvedFloor = matched?.floorId || floorId;
    if (resolvedFloor) {
      setFloorJumpId(resolvedFloor);
    }
    if (matched || roomId || roomNumber) {
      setRoomJumpTarget({
        roomId: matched?.id ?? roomId,
        roomNumber: matched?.roomNumber ?? roomNumber,
        floorId: resolvedFloor,
        nonce: Date.now(),
      });
    }
    setActiveTab('floors');
  }

  function handleNotificationNavigate(ntf: HotelNotification) {
    if (!ntf.read) void markNotificationRead(ntf.id);
    const isMeetingNotif =
      ntf.type === 'online_meeting' ||
      (ntf.type === 'online_booking' && Boolean(ntf.onlineRequestId?.startsWith('mtg_')));

    if (ntf.type === 'banquet_kitchen') {
      const matchedOp = ntf.operationId
        ? hotelOperations.find((o) => o.id === ntf.operationId)
        : undefined;
      const targetKind: OperationKind = matchedOp?.kind ?? 'dining_breakfast';
      const targetTab = operationKindToNavTab(targetKind);
      if (allowedTabs.includes(targetTab)) {
        setOperationJumpTarget({
          kind: targetKind,
          operationId: ntf.operationId || undefined,
          nonce: Date.now(),
        });
        setActiveTab(targetTab);
      }
    } else if (isMeetingNotif) {
      if (allowedTabs.includes('meetings')) {
        setOperationJumpTarget({
          kind: 'meeting_rental',
          operationId: ntf.operationId || undefined,
          nonce: Date.now(),
        });
        setActiveTab('meetings');
      }
    } else if (
      ntf.type === 'online_booking' ||
      ntf.type === 'checkout' ||
      ntf.type === 'new_booking' ||
      ntf.type === 'online_confirmed' ||
      ntf.type === 'online_cancelled'
    ) {
      openRoomFromAnywhere(ntf.roomId || undefined, ntf.roomNumber || undefined);
    } else {
      setActiveTab('bookings');
    }
  }

  async function handleGoogleSignIn(): Promise<boolean> {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      return true;
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      return false;
    } finally {
      setSigningIn(false);
    }
  }

  async function handleGoogleSignInRedirect(): Promise<void> {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogleRedirect();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
      setSigningIn(false);
    }
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-xs text-slate-600">ກຳລັງເຊື່ອມຕໍ່ລະບົບ Firebase...</p>
        </div>
      </div>
    );
  }

  if (ownerPortalMode) {
    return (
      <OwnerAppPortal
        hotelName={hotelName}
        hotelAddress={settings?.address}
        user={user}
        userRole={userRole}
        isAuthorized={isAuthorized}
        signingIn={signingIn}
        authError={authError}
        onSignIn={handleGoogleSignIn}
        onSignInRedirect={handleGoogleSignInRedirect}
        onEnterManagement={() => {
          setOwnerPortalMode(false);
          setViewMode('admin');
        }}
        onOpenPublicWebsite={() => {
          setOwnerPortalMode(false);
          setViewMode('public');
        }}
      />
    );
  }

  if (!user || !isAuthorized || viewMode === 'public') {
    return (
      <PublicWebsiteView
        user={user}
        userRole={userRole}
        isAuthorized={isAuthorized}
        signingIn={signingIn}
        authError={authError}
        onSignIn={handleGoogleSignIn}
        onSignInRedirect={handleGoogleSignInRedirect}
        onSignOut={async () => {
          setViewMode('public');
          await signOutUser();
        }}
        onEnterManagement={() => setViewMode('admin')}
      />
    );
  }

  const currentNavItem = NAV_ITEMS.find((n) => n.key === activeTab) ?? NAV_ITEMS[0];

  const renderBrandButton = (rigid = false) => (
    <button
      type="button"
      onClick={() => setShowHotelPopup(true)}
      className="group flex items-center gap-3 text-left rounded-xl p-1.5 -m-1.5 hover:bg-white/80 transition-all cursor-pointer shrink-0"
      title="ກົດເພື່ອເບິ່ງຂໍ້ມູນໂຮງແຮມ"
    >
      <div className="w-9 h-9 rounded-xl bg-teal-800 flex items-center justify-center shadow-sm ring-2 ring-white shrink-0 overflow-hidden group-hover:scale-105 transition-transform">
        <img
          src="/pwa-192x192.png?v=2"
          alt={hotelName}
          className="w-full h-full object-cover"
        />
      </div>
      <div className={rigid ? 'shrink-0' : 'min-w-0 flex-1'}>
        <div
          className={`text-[14px] font-bold tracking-tight text-slate-900 whitespace-nowrap group-hover:text-teal-800 transition-colors ${
            rigid ? '' : 'truncate'
          }`}
        >
          {hotelName}
        </div>
        <div className="text-[10px] font-medium text-teal-700 flex items-center gap-1 whitespace-nowrap">
          <Sparkles className="w-2.5 h-2.5 text-amber-500 shrink-0" />
          <span>ກົດເບິ່ງຂໍ້ມູນໂຮງແຮມ</span>
        </div>
      </div>
    </button>
  );

  function handleExpiredCaptureGuard(e: React.SyntheticEvent) {
    if (!evaluatedLicense.isExpired) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-license-allow="true"]')) return;
    if (
      e.type === 'submit' ||
      target?.closest('button, a, input, select, textarea, label, [role="button"]')
    ) {
      e.preventDefault();
      e.stopPropagation();
      setShowExpiredAlertModal(true);
    }
  }

  return (
    <div
      className="min-h-screen bg-slate-50 flex"
      onClickCapture={handleExpiredCaptureGuard}
      onSubmitCapture={handleExpiredCaptureGuard}
    >
      {/* Desktop Sidebar (256px) — Light Airy Gradient */}
      <aside
        className={`${
          sidebarHidden ? 'hidden' : 'hidden lg:flex'
        } lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-gradient-to-b from-teal-50 via-emerald-50/40 to-sky-50/80 text-slate-800 border-r border-slate-200/90`}
      >
        <div className="h-16 pl-5 pr-3 flex items-center justify-between gap-2 border-b border-slate-200/80 bg-white/50 backdrop-blur-xs">
          <div className="shrink-0">{renderBrandButton(true)}</div>
          <button
            type="button"
            data-license-allow="true"
            onClick={() => setSidebarHidden(true)}
            className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg text-slate-600 hover:text-teal-900 hover:bg-white/80 border border-transparent hover:border-teal-200 transition-colors cursor-pointer shrink-0"
            title="ຊ້ອນເມນູດ້ານຂ້າງ"
            aria-label="ຊ້ອນເມນູ"
          >
            <ChevronLeft className="w-3.5 h-3.5 -mr-0.5" />
            <Menu className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1.5 overflow-y-auto no-scrollbar">
          {visibleNavItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            const badgeCount =
              item.key === 'bookings'
                ? pendingOnlineCount
                : item.key === 'meetings'
                ? pendingOnlineMeetingsCount
                : 0;
            const isSettingsTab = item.key === 'settings';
            return (
              <button
                key={item.key}
                type="button"
                data-license-allow={isSettingsTab ? 'true' : undefined}
                onClick={() => {
                  setActiveTab(item.key);
                  if (item.key !== 'floors') setFloorJumpId(undefined);
                  if (isSettingsTab && evaluatedLicense.isExpired) {
                    setSettingsSubTabJump({ tab: 'about', nonce: Date.now() });
                  }
                }}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs rounded-xl border transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-teal-100/95 via-emerald-50 to-sky-100/85 border-teal-400/80 text-teal-950 font-semibold shadow-xs'
                    : isSettingsTab && evaluatedLicense.isExpired
                    ? 'border-rose-300 bg-rose-50 text-rose-800 font-bold hover:bg-rose-100'
                    : 'border-transparent text-slate-700 font-medium hover:bg-white/80 hover:text-teal-900'
                }`}
              >
                <span className="flex items-center gap-3 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active
                        ? item.key === 'online'
                          ? 'text-fuchsia-700'
                          : 'text-teal-700'
                        : isSettingsTab && evaluatedLicense.isExpired
                        ? 'text-rose-600'
                        : 'text-slate-500'
                    }`}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {isSettingsTab && evaluatedLicense.isExpired ? (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-600 text-white">
                    ຕໍ່ອາຍຸ
                  </span>
                ) : (
                  badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full text-white ${
                        item.key === 'meetings' ? 'bg-indigo-600' : 'bg-fuchsia-600'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200/80 bg-white/50 space-y-2">
          <div className="flex items-center gap-2.5 mb-2">
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={userName}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-full object-cover border border-teal-200 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 rounded-full bg-teal-100 text-teal-900 flex items-center justify-center text-xs font-semibold shrink-0">
                {userName.slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-xs font-semibold text-slate-900 truncate">{userName}</div>
              <div className="text-[10px] font-semibold text-teal-800 truncate">
                {isBootstrappedEmail
                  ? 'ຜູ້ພັດທະນາລະບົບ (Developer)'
                  : isAdmin
                  ? selfAdminRecord?.roleLabel ||
                    (selfAdminRecord?.displayAsOwner !== false
                      ? 'ເຈົ້າຂອງໂຮງແຮມ'
                      : 'ຜູ້ບໍລິຫານ (Admin)')
                  : `ພະນັກງານ${staffSelfMember?.position ? ` · ${getPositionLabel(staffSelfMember.position)}` : ''}`}
              </div>
              <div className="text-[10px] text-slate-500 truncate">{user.email}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setViewMode('public')}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-teal-900 bg-teal-50/80 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>ໜ້າເວັບສາທາລະນະ</span>
          </button>
          <button
            type="button"
            data-license-allow="true"
            onClick={() => {
              setViewMode('public');
              void signOutUser();
            }}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white hover:bg-slate-100 border border-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>ອອກຈາກລະບົບ</span>
          </button>
        </div>
      </aside>

      {/* Mobile Drawer — 100% Opaque Solid Background */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden flex">
          <div
            data-license-allow="true"
            className="fixed inset-0 bg-slate-950/65 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[82vw] bg-white text-slate-900 flex flex-col h-full border-r border-slate-200 shadow-2xl">
            <div className="h-16 px-4 flex items-center justify-between border-b border-slate-200 bg-teal-50">
              <div className="min-w-0 flex-1 pr-2">{renderBrandButton(true)}</div>
              <button
                type="button"
                data-license-allow="true"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 rounded-lg bg-white text-slate-700 hover:text-slate-950 border border-slate-200"
                aria-label="ປິດເມນູ"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 px-3 py-4 space-y-1.5 overflow-y-auto no-scrollbar bg-white">
              {visibleNavItems.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.key;
                const badgeCount =
                  item.key === 'bookings'
                    ? pendingOnlineCount
                    : item.key === 'meetings'
                    ? pendingOnlineMeetingsCount
                    : 0;
                const isSettingsTab = item.key === 'settings';
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-license-allow={isSettingsTab ? 'true' : undefined}
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                      if (isSettingsTab && evaluatedLicense.isExpired) {
                        setSettingsSubTabJump({ tab: 'about', nonce: Date.now() });
                      }
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 text-xs rounded-xl border ${
                      active
                        ? 'bg-teal-100 border-teal-400 text-teal-950 font-bold shadow-xs'
                        : isSettingsTab && evaluatedLicense.isExpired
                        ? 'bg-rose-50 border-rose-300 text-rose-800 font-bold'
                        : 'bg-white border-transparent text-slate-800 font-medium hover:bg-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {isSettingsTab && evaluatedLicense.isExpired ? (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold rounded-full bg-rose-600 text-white">
                        ຕໍ່ອາຍຸ
                      </span>
                    ) : (
                      badgeCount > 0 && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-mono font-bold rounded-full text-white ${
                            item.key === 'meetings' ? 'bg-indigo-600' : 'bg-fuchsia-600'
                          }`}
                        >
                          {badgeCount}
                        </span>
                      )
                    )}
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-slate-200 bg-slate-50 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setViewMode('public');
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-teal-900 bg-teal-50 border border-teal-200 rounded-lg"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>ໜ້າເວັບສາທາລະນະ</span>
              </button>
              <button
                type="button"
                data-license-allow="true"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setViewMode('public');
                  void signOutUser();
                }}
                className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>ອອກຈາກລະບົບ</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-200 ${
          sidebarHidden ? 'lg:pl-0' : 'lg:pl-64'
        }`}
      >
        {/* Top Bar */}
        <header className="min-h-16 h-auto py-2 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-3 sm:px-6 flex flex-wrap items-center justify-between gap-2 sm:gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              data-license-allow="true"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 shrink-0"
              aria-label="ເປີດເມນູ"
            >
              <Menu className="w-5 h-5" />
            </button>

            {sidebarHidden && (
              <div className="hidden lg:flex items-center gap-3 pr-3 mr-1 border-r border-slate-200 shrink-0">
                <div className="shrink-0">{renderBrandButton(true)}</div>
                <button
                  type="button"
                  data-license-allow="true"
                  onClick={() => setSidebarHidden(false)}
                  className="inline-flex items-center gap-0.5 px-2 py-1.5 rounded-lg border border-teal-300 bg-teal-50 text-teal-800 hover:bg-teal-100 transition-colors cursor-pointer shrink-0"
                  title="ສະແດງເມນູ"
                  aria-label="ສະແດງເມນູ"
                >
                  <Menu className="w-4 h-4" />
                  <ChevronRight className="w-3.5 h-3.5 -ml-0.5" />
                </button>
              </div>
            )}

            <div className="text-xs sm:text-sm text-slate-500 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowHotelPopup(true)}
                className={`${
                  sidebarHidden ? 'lg:hidden' : ''
                } font-bold text-[14px] text-teal-900 hover:text-teal-700 whitespace-nowrap shrink-0 cursor-pointer`}
              >
                {hotelName}
              </button>
              <span aria-hidden="true" className={`${sidebarHidden ? 'lg:hidden' : ''} shrink-0`}>
                /
              </span>
              <span className="whitespace-nowrap font-medium text-slate-700 shrink-0">
                {currentNavItem.label}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5 shrink-0 relative">
            {/* Multi-Building / Counter Switcher (Owner/Admin) or Locked Building Pill (Counter Staff) */}
            {lockedBuildingId ? (
              <div
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-sky-300 bg-sky-50 text-sky-950 text-xs font-bold shadow-2xs"
                title="ບັນຊີນີ້ຖືກລັອກໃຫ້ໃຊ້ງານສະເພາະອາຄານ / ເຄົາເຕີນີ້"
              >
                <Lock className="w-3.5 h-3.5 text-sky-700 shrink-0" />
                <span className="whitespace-nowrap">
                  {activeBuildingObj
                    ? `${activeBuildingObj.name}${activeBuildingObj.counterLabel ? ` (${activeBuildingObj.counterLabel})` : ''}`
                    : lockedBuildingId}
                </span>
              </div>
            ) : (
              activeBuildings.length > 1 && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-teal-300 bg-teal-50/90 text-teal-950 text-xs font-bold shadow-2xs">
                  <Building2 className="w-3.5 h-3.5 text-teal-700 shrink-0" />
                  <select
                    value={activeBuildingId}
                    onChange={(e) => {
                      setSelectedBuildingId(e.target.value);
                      setFloorJumpId(undefined);
                    }}
                    aria-label="ເລືອກອາຄານ / ເຄົາເຕີ"
                    className="bg-transparent text-xs font-bold text-teal-950 focus:outline-none cursor-pointer pr-1"
                  >
                    <option value="all">ລວມທຸກຫຼັງ ({activeBuildings.length} ຫຼັງ)</option>
                    {activeBuildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name} ({b.counterLabel || b.code})
                      </option>
                    ))}
                  </select>
                </div>
              )
            )}

            {/* Unified Customer Billing Hub Button (Minimart POS + Screen 2 + Screen 3) */}
            <button
              type="button"
              onClick={() => setShowCustomerBillingHub(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-teal-300 bg-gradient-to-r from-amber-50 via-teal-50 to-sky-50 hover:from-amber-100 hover:to-sky-100 text-teal-950 text-xs font-bold transition-colors cursor-pointer shadow-2xs"
              title="ຈໍບິນລູກຄ້າ — ຂາຍມິນິມາກ, ບິນ Check-Out (ຈໍ 2) & ວິດີໂອໂຮງແຮມ (ຈໍ 3)"
            >
              <Monitor className="w-3.5 h-3.5 text-teal-700" />
              <span>ຈໍບິນລູກຄ້າ</span>
            </button>

            {/* Notification Sound Toggle */}
            <button
              type="button"
              onClick={() => {
                const next = !soundEnabled;
                setSoundEnabled(next);
                setBookingSoundEnabled(next);
                if (next) {
                  void playOnlineBookingAlertSound('room', true);
                }
              }}
              title={
                soundEnabled
                  ? 'ເປີດສຽງແຈ້ງເຕືອນການຈອງອອນລາຍຢູ່ (ກົດເພື່ອປິດສຽງ)'
                  : 'ປິດສຽງແຈ້ງເຕືອນຢູ່ (ກົດເພື່ອເປີດ & ທົດສອບສຽງ)'
              }
              aria-label={soundEnabled ? 'ປິດສຽງແຈ້ງເຕືອນ' : 'ເປີດສຽງແຈ້ງເຕືອນ'}
              className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                soundEnabled
                  ? 'border-teal-200 bg-teal-50/80 text-teal-800 hover:bg-teal-100'
                  : 'border-slate-200 bg-slate-100 text-slate-400 hover:bg-slate-200'
              }`}
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            {/* Real-time Notification Bell */}
            <button
              type="button"
              onClick={() => setShowNotifPanel((v) => !v)}
              className={`relative p-2 rounded-xl border transition-colors cursor-pointer ${
                duePaymentCount > 0 || arrivingTodayBookings.length > 0
                  ? 'border-rose-400 bg-rose-50 text-rose-700 hover:bg-rose-100'
                  : totalAlertBadgeCount > 0
                  ? 'border-amber-300 bg-amber-50/70 text-amber-900 hover:bg-amber-100'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
              aria-label="ການແຈ້ງເຕືອນ"
            >
              <Bell
                className={`w-4 h-4 ${
                  duePaymentCount > 0 ||
                  dueCheckoutsToday.length > 0 ||
                  dueOpsAndMaint.length > 0 ||
                  arrivingTodayBookings.length > 0
                    ? 'animate-bell-ring text-rose-600'
                    : ''
                }`}
              />
              {totalAlertBadgeCount > 0 && (
                <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {totalAlertBadgeCount}
                </span>
              )}
            </button>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => setViewMode('public')}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 border border-slate-200 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5 text-teal-700" />
              <span>ໜ້າເວັບສາທາລະນະ</span>
            </button>

            {allowedTabs.includes('ledger') && (
              <button
                type="button"
                onClick={() => {
                  setActiveTab('ledger');
                  setQuickTxModalType('income');
                }}
                className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 bg-gradient-to-r from-teal-700 to-emerald-600 text-white text-xs font-medium rounded-lg hover:from-teal-800 hover:to-emerald-700 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>ບັນທຶກບັນຊີ</span>
              </button>
            )}

            {/* Notifications Popover */}
            {showNotifPanel && (
              <div className="fixed left-2 right-2 top-16 sm:absolute sm:left-auto sm:right-0 sm:top-12 sm:w-96 bg-white border border-slate-200 rounded-2xl shadow-lg z-50 overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-100 bg-gradient-to-r from-teal-50 via-white to-amber-50/60 flex items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-slate-900">
                    ແຈ້ງເຕືອນລະບົບ ({unreadNotifCount} ຍັງບໍ່ອ່ານ)
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void playOnlineBookingAlertSound('room', true)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-teal-200 bg-white text-[11px] font-medium text-teal-800 hover:bg-teal-50 cursor-pointer"
                    >
                      <Volume2 className="w-3 h-3" />
                      <span>ທົດສອບສຽງ</span>
                    </button>
                    {unreadNotifCount > 0 && (
                      <button
                        type="button"
                        onClick={() => void markAllNotificationsRead(activeNotifications)}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700 hover:underline cursor-pointer"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>ອ່ານທັງໝົດ</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setShowNotifPanel(false)}
                      className="p-0.5 text-slate-400 hover:text-slate-700"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
                  {duePaymentCount > 0 && (
                    <div className="p-3 bg-rose-50/90 space-y-1.5">
                      <div className="text-[11px] font-bold text-rose-800 flex items-center gap-1.5">
                        <Bell className="w-3.5 h-3.5 text-rose-600 animate-bell-ring shrink-0" />
                        <span>ແຈ້ງເຕືອນຮອດມື້ຊຳລະ / ຍັງຄ້າງຊຳລະ ({duePaymentCount})</span>
                      </div>
                      {duePaymentBookings.map((bk) => {
                        const bal = Math.max(0, bk.totalAmount - bk.paidAmount);
                        return (
                          <button
                            key={`due_pay_bk_${bk.id}`}
                            type="button"
                            onClick={() => {
                              setShowNotifPanel(false);
                              openRoomFromAnywhere(bk.roomId, bk.roomNumber, bk.floorId);
                            }}
                            className="w-full text-left text-xs bg-white border border-rose-200 rounded-lg px-2.5 py-2 hover:bg-rose-50 cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-mono font-bold text-slate-900">
                                ຫ້ອງ {bk.roomNumber}
                              </span>{' '}
                              · {bk.guestName}{' '}
                              <span className="text-[10px] font-mono text-slate-500">
                                (ຄົບ {bk.checkOutDate})
                              </span>
                            </div>
                            <span className="font-mono font-bold text-rose-700 shrink-0 tabular-nums">
                              ຄ້າງ {formatMoney(bal, currency)}
                            </span>
                          </button>
                        );
                      })}
                      {duePaymentOps.map((op) => {
                        const bal = Math.max(0, op.amount - op.paidAmount);
                        const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
                        return (
                          <button
                            key={`due_pay_op_${op.id}`}
                            type="button"
                            onClick={() => {
                              setShowNotifPanel(false);
                              const targetTab = operationKindToNavTab(op.kind);
                              if (allowedTabs.includes(targetTab)) {
                                setOperationJumpTarget({
                                  kind: op.kind,
                                  operationId: op.id,
                                  nonce: Date.now(),
                                });
                                setActiveTab(targetTab);
                              }
                            }}
                            className="w-full text-left text-xs bg-white border border-rose-200 rounded-lg px-2.5 py-2 hover:bg-rose-50 cursor-pointer flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-semibold text-slate-900">{op.title}</span>{' '}
                              <span className="text-[10px] font-mono text-slate-500">
                                ({op.locationOrRoom || '-'} · ຄົບ {endDate})
                              </span>
                            </div>
                            <span className="font-mono font-bold text-rose-700 shrink-0 tabular-nums">
                              ຄ້າງ {formatMoney(bal, currency)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {dueOpsAndMaint.length > 0 && (
                    <div className="p-3 bg-indigo-50/75 space-y-1.5">
                      <div className="text-[11px] font-semibold text-indigo-900">
                        ຫ້ອງປະຊຸມ / ງານລ້ຽງ / ບູລະນະ ຄົບກຳນົດມື້ສຳເລັດ ({dueOpsAndMaint.length})
                      </div>
                      {dueOpsAndMaint.map((op) => {
                        const endDate = addDaysISO(op.date, Math.max(0, (op.days ?? 1) - 1));
                        return (
                          <button
                            key={`due_op_${op.id}`}
                            type="button"
                            onClick={() => {
                              setShowNotifPanel(false);
                              const targetTab = operationKindToNavTab(op.kind);
                              if (allowedTabs.includes(targetTab)) {
                                setOperationJumpTarget({
                                  kind: op.kind,
                                  operationId: op.id,
                                  nonce: Date.now(),
                                });
                                setActiveTab(targetTab);
                              }
                            }}
                            className="w-full text-left text-xs bg-white border border-indigo-200 rounded-lg px-2.5 py-2 hover:bg-indigo-50 cursor-pointer flex items-center justify-between gap-2"
                          >
                            <span className="font-semibold text-slate-900 truncate">{op.title}</span>
                            <span className="text-[10px] font-mono text-indigo-800 shrink-0">
                              {endDate < today ? `ກາຍມື້ (${endDate})` : `ມື້ນີ້ (${endDate})`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {dueCheckoutsToday.length > 0 && (
                    <div className="p-3 bg-amber-50/80 space-y-1.5">
                      <div className="text-[11px] font-semibold text-amber-900">
                        ຫ້ອງທີ່ຄົບກຳນົດ Check-Out ມື້ນີ້ ({dueCheckoutsToday.length})
                      </div>
                      {dueCheckoutsToday.map((bk) => (
                        <button
                          key={bk.id}
                          type="button"
                          onClick={() => {
                            setShowNotifPanel(false);
                            openRoomFromAnywhere(bk.roomId, bk.roomNumber, bk.floorId);
                          }}
                          className="w-full text-left text-xs bg-white border border-amber-200 rounded-lg px-2.5 py-2 hover:bg-amber-50 cursor-pointer"
                        >
                          <span className="font-mono font-bold text-slate-900">
                            ຫ້ອງ {bk.roomNumber}
                          </span>{' '}
                          · {bk.guestName} (ອອກ: {bk.checkOutDate})
                        </button>
                      ))}
                    </div>
                  )}

                  {arrivingTodayBookings.length > 0 && (
                    <div className="p-3 bg-emerald-50/85 space-y-1.5">
                      <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                        <KeyRound className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                        <span>ແຂກຈະເຂົ້າພັກມື້ນີ້ / ລໍຖ້າ Check-In ({arrivingTodayBookings.length})</span>
                      </div>
                      {arrivingTodayBookings.map((bk) => (
                        <button
                          key={`arr_today_${bk.id}`}
                          type="button"
                          onClick={() => {
                            setShowNotifPanel(false);
                            openRoomFromAnywhere(bk.roomId, bk.roomNumber, bk.floorId);
                          }}
                          className="w-full text-left text-xs bg-white border border-emerald-200 rounded-lg px-2.5 py-2 hover:bg-emerald-50 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-bold text-slate-900">
                              ຫ້ອງ {bk.roomNumber}
                            </span>{' '}
                            · {bk.guestName}
                          </div>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold shrink-0 ${
                              bk.checkInDate < today
                                ? 'bg-rose-600 text-white'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {bk.checkInDate < today ? 'ກາຍມື້ເຂົ້າ' : 'ເຂົ້າມື້ນີ້'}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {upcomingNextDayBookings.length > 0 && (
                    <div className="p-3 bg-amber-50/70 space-y-1.5">
                      <div className="text-[11px] font-semibold text-amber-900 flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                        <span>ການຈອງລ່ວງໜ້າ · ເຂົ້າມື້ຖັດໄປ ({upcomingNextDayBookings.length})</span>
                      </div>
                      {upcomingNextDayBookings.map((bk) => (
                        <button
                          key={`arr_next_${bk.id}`}
                          type="button"
                          onClick={() => {
                            setShowNotifPanel(false);
                            openRoomFromAnywhere(bk.roomId, bk.roomNumber, bk.floorId);
                          }}
                          className="w-full text-left text-xs bg-white border border-amber-200 rounded-lg px-2.5 py-2 hover:bg-amber-50 cursor-pointer flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 truncate">
                            <span className="font-mono font-bold text-slate-900">
                              ຫ້ອງ {bk.roomNumber}
                            </span>{' '}
                            · {bk.guestName}{' '}
                            <span className="text-[10px] font-mono text-slate-500">
                              ({bk.checkInDate})
                            </span>
                          </div>
                          <span className="px-1.5 py-0.5 rounded bg-amber-500 text-white text-[10px] font-bold shrink-0">
                            ເຂົ້າມື້ຖັດໄປ
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {activeNotifications.length === 0 &&
                  duePaymentCount === 0 &&
                  dueOpsAndMaint.length === 0 &&
                  dueCheckoutsToday.length === 0 &&
                  arrivingTodayBookings.length === 0 &&
                  upcomingNextDayBookings.length === 0 ? (
                    <div className="p-8 text-center text-xs text-slate-500">
                      ຍັງບໍ່ມີການແຈ້ງເຕືອນໃໝ່
                    </div>
                  ) : (
                    activeNotifications.slice(0, 20).map((ntf) => (
                      <button
                        key={ntf.id}
                        type="button"
                        onClick={() => {
                          setShowNotifPanel(false);
                          handleNotificationNavigate(ntf);
                        }}
                        className={`w-full text-left px-4 py-3 hover:bg-slate-50 transition-colors cursor-pointer ${
                          ntf.read ? 'bg-white' : 'bg-teal-50/40'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              ntf.type === 'online_booking' || ntf.type === 'online_meeting'
                                ? 'text-fuchsia-800'
                                : ntf.type === 'banquet_kitchen'
                                ? 'text-indigo-800'
                                : ntf.type === 'online_cancelled'
                                ? 'text-rose-700'
                                : ntf.type === 'checkout'
                                ? 'text-amber-800'
                                : 'text-teal-900'
                            }`}
                          >
                            {ntf.title}
                          </span>
                          {!ntf.read && (
                            <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0 mt-1" />
                          )}
                        </div>
                        <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                          {ntf.message}
                        </p>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>
        </header>

        {/* Live Floating Toast Banners when a Booking or Check-Out happens */}
        {scopedToastAlerts.length > 0 && (
          <div className="fixed top-20 right-4 z-50 space-y-2 w-80 sm:w-96 max-w-[calc(100vw-2rem)]">
            {scopedToastAlerts.map((toast) => (
              <div
                key={toast.id}
                className={`rounded-xl border shadow-lg p-3.5 flex items-start justify-between gap-3 ${
                  toast.type === 'online_booking' || toast.type === 'online_meeting'
                    ? 'bg-gradient-to-r from-fuchsia-50 via-white to-purple-50 border-fuchsia-400'
                    : toast.type === 'banquet_kitchen'
                    ? 'bg-gradient-to-r from-indigo-50 via-white to-sky-50 border-indigo-400'
                    : toast.type === 'online_cancelled'
                    ? 'bg-gradient-to-r from-rose-50 via-white to-red-50 border-rose-400'
                    : toast.type === 'checkout'
                    ? 'bg-gradient-to-r from-amber-50 via-white to-orange-50 border-amber-400'
                    : 'bg-gradient-to-r from-teal-50 via-white to-emerald-50 border-teal-400'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    setToastAlerts((prev) => prev.filter((t) => t.id !== toast.id));
                    handleNotificationNavigate(toast);
                  }}
                  className="text-left flex-1 cursor-pointer"
                >
                  <div className="text-xs font-bold text-slate-900">{toast.title}</div>
                  <div className="text-[11px] text-slate-700 mt-0.5">{toast.message}</div>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setToastAlerts((prev) => prev.filter((t) => t.id !== toast.id))
                  }
                  className="p-1 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Floating Messenger-Stories-Style Horizontal Room Status Strip (Touch/Drag/Wheel) */}
        {!dataLoading && storyRooms.length > 0 && allowedTabs.includes('floors') && (
          <div className="sticky top-16 z-20 bg-white/95 backdrop-blur-xs border-b border-slate-200/90 px-3 sm:px-6 py-2">
            <DragScrollContainer className="flex items-center gap-3 py-0.5 max-w-[1440px] mx-auto">
                {storyRooms.map((room) => {
                  const ob = pendingOnlineRoomMap.get(room.id);
                  const bk = room.currentBookingId
                    ? bookingsByIdMap.get(room.currentBookingId)
                    : undefined;
                  const isDueOut = Boolean(
                    bk && bk.status === 'checked_in' && bk.checkOutDate <= today
                  );
                  const isNewCheckIn =
                    room.status === 'occupied' && isBookingNewCheckInToday(bk, today);
                  const checkInHHMM = bk
                    ? formatTimestampHHMM(bk.checkedInAt ?? bk.createdAt)
                    : '';
                  const bookedHHMM = ob
                    ? formatTimestampHHMM(ob.createdAt)
                    : bk
                      ? formatTimestampHHMM(bk.bookedAt ?? bk.createdAt)
                      : '';
                  const onlineBookedHHMM = ob
                    ? bookedHHMM
                    : bk?.source === 'online'
                      ? bookedHHMM
                      : '';

                  let ringClass =
                    'from-emerald-50 to-teal-100 border-emerald-400 text-emerald-950';
                  let statusShort = 'ຫວ່າງ';
                  let guestShort = 'ຫວ່າງ';
                  let StatusBadgeIcon = CheckCircle2;
                  let badgeBg = 'bg-emerald-600';

                  if (ob) {
                    ringClass =
                      'from-fuchsia-100 to-purple-200 border-fuchsia-600 ring-2 ring-fuchsia-300 text-fuchsia-950';
                    statusShort = onlineBookedHHMM ? `ຈອງ ${onlineBookedHHMM}` : 'ລໍຢືນຢັນ';
                    guestShort = ob.guestName;
                    StatusBadgeIcon = Globe;
                    badgeBg = 'bg-fuchsia-600';
                  } else if (isDueOut) {
                    ringClass =
                      'from-rose-100 to-amber-100 border-rose-500 ring-2 ring-rose-300 text-rose-950';
                    statusShort = 'ອອກມື້ນີ້';
                    guestShort = bk?.guestName || 'Check-Out';
                    StatusBadgeIcon = Bell;
                    badgeBg = 'bg-rose-600';
                  } else if (room.status === 'reserved') {
                    const bookedPrefix = bookedHHMM ? `ຈອງ ${bookedHHMM}/` : '';
                    ringClass =
                      bk && bk.checkInDate <= today
                        ? 'from-rose-100 to-amber-100 border-rose-500 ring-2 ring-rose-300 text-rose-950'
                        : 'from-amber-100 to-yellow-100 border-amber-500 text-amber-950';
                    statusShort =
                      bk && bk.checkInDate < today
                        ? `${bookedPrefix}ກາຍມື້ເຂົ້າ`
                        : bk && bk.checkInDate === today
                          ? `${bookedPrefix}ເຂົ້າມື້ນີ້`
                          : bk && bk.checkInDate > today
                            ? `${bookedPrefix}ເຂົ້າມື້ຖັດໄປ`
                            : bookedHHMM
                              ? `ຈອງ ${bookedHHMM}`
                              : 'ຈອງແລ້ວ';
                    guestShort = bk?.guestName || room.currentGuestName || 'ຈອງແລ້ວ';
                    StatusBadgeIcon = KeyRound;
                    badgeBg = bk && bk.checkInDate <= today ? 'bg-rose-600' : 'bg-amber-600';
                  } else if (room.status === 'occupied' && isNewCheckIn) {
                    ringClass =
                      'from-emerald-100 to-teal-100 border-emerald-500 ring-2 ring-emerald-300 text-emerald-950';
                    statusShort = checkInHHMM ? `ເຂົ້າ ${checkInHHMM}` : 'ເຂົ້າພັກໃໝ່';
                    guestShort = bk?.guestName || room.currentGuestName || 'ເຂົ້າພັກ';
                    StatusBadgeIcon = UserCheck;
                    badgeBg = 'bg-emerald-600';
                  } else if (room.status === 'occupied') {
                    ringClass =
                      'from-sky-100 to-cyan-100 border-sky-500 text-sky-950';
                    statusShort = 'ພັກແລ້ວ';
                    guestShort = bk?.guestName || room.currentGuestName || 'ມີແຂກ';
                    StatusBadgeIcon = UserCheck;
                    badgeBg = 'bg-sky-600';
                  } else if (room.status === 'cleaning') {
                    ringClass =
                      'from-violet-100 to-purple-100 border-violet-400 text-violet-950';
                    statusShort = 'ອະນາໄມ';
                    guestShort = 'ອະນາໄມ';
                    StatusBadgeIcon = Sparkles;
                    badgeBg = 'bg-violet-600';
                  } else if (room.status === 'maintenance') {
                    ringClass =
                      'from-rose-100 to-red-100 border-rose-400 text-rose-950';
                    statusShort = 'ສ້ອມແປງ';
                    guestShort = 'ສ້ອມແປງ';
                    StatusBadgeIcon = Wrench;
                    badgeBg = 'bg-rose-600';
                  }

                  return (
                    <button
                      key={room.id}
                      type="button"
                      onClick={() =>
                        openRoomFromAnywhere(room.id, room.roomNumber, room.floorId)
                      }
                      className="flex flex-col items-center gap-1 w-16 shrink-0 group cursor-pointer"
                      title={`ຫ້ອງ ${room.roomNumber} · ${statusShort}${guestShort !== 'ຫວ່າງ' ? ` (${guestShort})` : ''}`}
                    >
                      <div
                        className={`relative w-12 h-12 rounded-full bg-gradient-to-br border-2 flex flex-col items-center justify-center leading-none transition-transform group-hover:scale-105 ${ringClass}`}
                      >
                        <span className="font-mono font-bold text-xs">{room.roomNumber}</span>
                        <span className="text-[9px] opacity-75 font-mono mt-0.5">
                          ຊ{room.floorNumber}
                        </span>
                        <span
                          className={`absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full ${badgeBg} text-white flex items-center justify-center ring-2 ring-white`}
                        >
                          <StatusBadgeIcon className="w-2.5 h-2.5" />
                        </span>
                      </div>
                      <div className="w-full text-center leading-tight">
                        <div className="text-[10px] font-semibold text-slate-800 truncate">
                          {guestShort}
                        </div>
                        <div
                          className={`text-[9px] font-medium truncate ${
                            ob
                              ? 'text-fuchsia-700 font-bold'
                              : isDueOut
                              ? 'text-rose-700 font-bold'
                              : room.status === 'reserved' && bk && bk.checkInDate <= today
                              ? 'text-rose-700 font-bold'
                              : isNewCheckIn
                              ? 'text-emerald-700 font-bold'
                              : room.status === 'occupied'
                              ? 'text-sky-700'
                              : room.status === 'reserved'
                              ? 'text-amber-700 font-bold'
                              : 'text-slate-500'
                          }`}
                        >
                          {statusShort}
                        </div>
                      </div>
                    </button>
                  );
                })}
            </DragScrollContainer>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {evaluatedLicense.isExpired && (
            <div
              data-license-allow="true"
              className="mb-5 bg-gradient-to-r from-rose-600 to-red-700 text-white rounded-2xl p-4 shadow-md flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 text-xs">
                <ShieldAlert className="w-6 h-6 shrink-0 text-amber-200" />
                <div>
                  <div className="font-extrabold text-sm">
                    ERROR: ລະບົບໝົດອາຍຸການໃຊ້ງານແລ້ວ — ບໍ່ສາມາດໃຊ້ການໄດ້ ຈົ່ງຕໍ່ອາຍຸແອັບ
                  </div>
                  <div className="text-rose-100 mt-0.5">
                    ໝົດອາຍຸວັນທີ {evaluatedLicense.expiryDate} · ກົດເຂົ້າ{' '}
                    <strong>ຕັ້ງຄ່າ ➔ ກ່ຽວກັບລະບົບ ➔ ປັບປຸງລະບົບ</strong> ເພື່ອຕໍ່ອາຍຸ
                    {evaluatedLicense.contactInfo ? ` (${evaluatedLicense.contactInfo})` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                data-license-allow="true"
                onClick={openSettingsAboutUpgrade}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-rose-800 hover:bg-rose-50 text-xs font-extrabold shadow-xs cursor-pointer shrink-0"
              >
                <KeyRound className="w-4 h-4" />
                <span>ໄປໜ້າປັບປຸງລະບົບ</span>
              </button>
            </div>
          )}
          {firestoreRulesBlocked && isBootstrappedEmail && (
            <div className="mb-5 bg-amber-50 border border-amber-300 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-amber-950 space-y-0.5">
                <div className="font-semibold">
                  ຖານຂໍ້ມູນ Firebase ໃໝ່ (<span className="font-mono">{firebaseAppletConfig.projectId || 'model-apps-all-hotel'}</span>) ຍັງບໍ່ທັນໄດ້ Deploy <code className="font-mono">firestore.rules</code>
                </div>
                <div className="text-amber-800">
                  ກົດປຸ່ມ "Deploy ອັດຕະໂນມັດ (1 ຄລິກ)" ດ້ານຂວາ ເພື່ອອັບເດດກົດຂຶ້ນ Firebase ທັນທີ ໂດຍບໍ່ຕ້ອງຍ້າຍຟາຍ.
                </div>
                {bannerDeployNotice && (
                  <div className="text-rose-700 font-medium pt-1">{bannerDeployNotice}</div>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={bannerDeployingRules}
                  onClick={async () => {
                    setBannerDeployingRules(true);
                    setBannerDeployNotice(null);
                    try {
                      await deployFirestoreRulesFromBrowser(
                        firebaseAppletConfig.projectId || 'model-apps-all-hotel',
                        firestoreRulesRaw,
                        firebaseAppletConfig.firestoreDatabaseId || '(default)'
                      );
                      setFirestoreRulesBlocked(false);
                      window.location.reload();
                    } catch (err) {
                      setBannerDeployNotice(formatFirebaseAuthError(err));
                    } finally {
                      setBannerDeployingRules(false);
                    }
                  }}
                  className="px-3.5 py-2 bg-emerald-700 text-white text-xs font-semibold rounded-lg hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
                >
                  {bannerDeployingRules ? 'ກຳລັງ Deploy...' : 'Deploy ອັດຕະໂນມັດ (1 ຄລິກ)'}
                </button>
                {activeTab !== 'settings' && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('settings')}
                    className="px-3.5 py-2 bg-amber-900 text-white text-xs font-semibold rounded-lg hover:bg-amber-950 cursor-pointer"
                  >
                    ໄປໜ້າຕັ້ງຄ່າ
                  </button>
                )}
              </div>
            </div>
          )}
          {dataLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ))}
              </div>
              <div className="h-72 bg-white border border-slate-200 rounded-xl animate-pulse" />
            </div>
          ) : (
            <>
              {activeTab === 'dashboard' && (
                <DashboardView
                  floors={scopedFloors}
                  rooms={scopedRooms}
                  bookings={scopedBookings}
                  transactions={scopedTransactions}
                  currency={currency}
                  buildings={activeBuildings}
                  activeBuildingId={activeBuildingId}
                  onSelectBuilding={lockedBuildingId ? undefined : setSelectedBuildingId}
                  onNavigate={(tab, floorId) => {
                    if (!allowedTabs.includes(tab)) return;
                    setFloorJumpId(floorId);
                    setActiveTab(tab);
                  }}
                  onQuickAddTransaction={(type) => {
                    if (!allowedTabs.includes('ledger')) return;
                    setActiveTab('ledger');
                    setQuickTxModalType(type);
                  }}
                  onQuickNewBooking={() => {
                    if (!allowedTabs.includes('bookings')) return;
                    setActiveTab('bookings');
                    setQuickBookingModal(true);
                  }}
                />
              )}

              {activeTab === 'floors' && (
                <FloorsRoomsView
                  floors={scopedFloors}
                  rooms={scopedRooms}
                  roomTypes={roomTypes}
                  bookings={scopedBookings}
                  onlineBookings={scopedOnlineBookings}
                  mealLogs={scopedMealLogs}
                  hotelSettings={settings}
                  currency={currency}
                  isAdmin={isAdmin}
                  uid={user.uid}
                  userName={userName}
                  staffUids={staffUids}
                  initialFloorId={floorJumpId}
                  roomJumpTarget={roomJumpTarget}
                  onConsumeRoomJumpTarget={() => setRoomJumpTarget(undefined)}
                  activeBuildingId={activeBuildingId}
                />
              )}

              {activeTab === 'room_types' && (
                <RoomTypesView
                  roomTypes={roomTypes}
                  meetingHalls={meetingHalls}
                  rooms={scopedRooms}
                  currency={currency}
                  isAdmin={isAdmin}
                  uid={user.uid}
                  staffUids={staffUids}
                />
              )}

              {activeTab === 'bookings' && (
                <BookingsView
                  floors={scopedFloors}
                  rooms={scopedRooms}
                  roomTypes={roomTypes}
                  bookings={scopedBookings}
                  onlineBookings={scopedOnlineBookings}
                  mealLogs={scopedMealLogs}
                  hotelSettings={settings}
                  currency={currency}
                  isAdmin={isAdmin}
                  uid={user.uid}
                  userName={userName}
                  staffUids={staffUids}
                  externalOpenNewModal={quickBookingModal}
                  onCloseExternalNewModal={() => setQuickBookingModal(false)}
                  onOpenOnlinePortal={() => {
                    if (allowedTabs.includes('online')) setActiveTab('online');
                  }}
                />
              )}

              {(activeTab === 'dining' || activeTab === 'meetings' || activeTab === 'maintenance') && (
                <OperationsView
                  operations={scopedOperations}
                  bookings={scopedBookings}
                  rooms={scopedRooms}
                  meetingHalls={meetingHalls}
                  mealLogs={scopedMealLogs}
                  onlineMeetingRequests={onlineMeetingRequests}
                  settings={settings}
                  currency={currency}
                  isAdmin={isAdmin}
                  uid={user.uid}
                  userName={userName}
                  staffUids={staffUids}
                  lockedKind={
                    activeTab === 'dining'
                      ? 'dining_breakfast'
                      : activeTab === 'maintenance'
                      ? 'maintenance'
                      : 'meeting_rental'
                  }
                  jumpTarget={operationJumpTarget}
                  onConsumeJumpTarget={() => setOperationJumpTarget(undefined)}
                />
              )}

              {activeTab === 'online' && (
                <OnlineBookingView
                  user={user}
                  hotelName={hotelName}
                  currency={currency}
                  isStaffMode
                  roomTypes={roomTypes}
                  buildings={allBuildings}
                  floors={floors}
                />
              )}

              {activeTab === 'ledger' && (
                <LedgerView
                  transactions={scopedTransactions}
                  floors={scopedFloors}
                  customCategories={customCategories}
                  currency={currency}
                  isAdmin={isAdmin}
                  uid={user.uid}
                  userName={userName}
                  staffUids={staffUids}
                  buildings={activeBuildings}
                  activeBuildingId={activeBuildingId}
                  onSelectBuilding={lockedBuildingId ? undefined : setSelectedBuildingId}
                  externalModalType={quickTxModalType}
                  onCloseExternalModal={() => setQuickTxModalType(null)}
                />
              )}

              {activeTab === 'analytics' && (
                <AnalyticsView
                  transactions={scopedTransactions}
                  floors={scopedFloors}
                  currency={currency}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsView
                  settings={settings}
                  allFloors={floors}
                  allRooms={rooms}
                  employees={employees}
                  payrollRecords={payrollRecords}
                  usersList={usersList}
                  staffList={staffList}
                  adminsList={adminsList}
                  selfAdminRecord={selfAdminRecord}
                  floorsCount={floors.length}
                  currency={currency}
                  isAdmin={isAdmin}
                  isOwner={isBootstrappedEmail}
                  uid={user.uid}
                  userName={userName}
                  staffUids={staffUids}
                  licenseDoc={licenseDoc}
                  evaluatedLicense={evaluatedLicense}
                  licensePermissionBlocked={licensePermissionBlocked}
                  initialSubTab={settingsSubTabJump.tab}
                  initialSubTabNonce={settingsSubTabJump.nonce}
                  onPreviewLicenseWarning={() => setLicenseWarningPreview(true)}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Draggable Modal: Hotel Profile Pop-up (Logo & Name Popup) */}
      <DraggableModal
        open={showHotelPopup}
        onClose={() => setShowHotelPopup(false)}
        title={hotelName}
        subtitle="ລະບົບບໍລິຫານຈັດການໂຮງແຮມ & ບັນຊີຄົບວົງຈອນ"
        icon={<Building2 className="w-5 h-5 text-teal-700" />}
        maxWidthClass="max-w-lg"
        headerClassName="bg-gradient-to-r from-teal-50 via-emerald-50 to-sky-50"
      >
        <div>
          <div className="relative h-40 bg-gradient-to-br from-teal-700 via-emerald-700 to-sky-700">
            {!heroImgError && (
              <img
                src={HERO_IMAGE}
                alt={hotelName}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgError(true)}
                className="w-full h-full object-cover"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-slate-950/20 to-transparent" />
            <div className="absolute bottom-3 left-5 right-5 flex items-center gap-3 text-white">
              <div className="w-10 h-10 rounded-xl bg-teal-800 flex items-center justify-center shadow-md ring-2 ring-white/80 shrink-0 overflow-hidden">
                <img
                  src="/pwa-192x192.png?v=2"
                  alt={hotelName}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="min-w-0">
                <div className="text-base font-bold tracking-tight truncate">{hotelName}</div>
                <div className="text-[11px] text-teal-100">
                  ຂໍ້ມູນຕິດຕໍ່ &amp; ໂຄງສ້າງຫ້ອງພັກ
                </div>
              </div>
            </div>
          </div>

          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-start gap-2.5 bg-gradient-to-br from-teal-50/70 to-white border border-teal-200 rounded-xl p-3">
                <MapPin className="w-4 h-4 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-slate-500">ທີ່ຕັ້ງໂຮງແຮມ</div>
                  <div className="font-medium text-slate-900 mt-0.5">
                    {settings?.address || 'ທາງຂຶ້ນຫ້ອງວ່າການ, ບ້ານດອນໄຊ, ເມືອງໄຊ, ແຂວງອຸດົມໄຊ'}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 bg-gradient-to-br from-emerald-50/70 to-white border border-emerald-200 rounded-xl p-3">
                <Phone className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-slate-500">ເບີໂທຕິດຕໍ່</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {settings?.phone || '020 22248543'}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 bg-gradient-to-br from-sky-50/70 to-white border border-sky-200 rounded-xl p-3">
                <Clock className="w-4 h-4 text-sky-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-slate-500">ເວລາ Check-In / Check-Out</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    ເຂົ້າ {settings?.checkInTime || '08:00'} · ອອກ {settings?.checkOutTime || '12:00'}
                  </div>
                </div>
              </div>
              <div className="flex items-start gap-2.5 bg-gradient-to-br from-amber-50/70 to-white border border-amber-200 rounded-xl p-3">
                <Layers className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-slate-500">ໂຄງສ້າງຫ້ອງພັກ</div>
                  <div className="font-mono font-medium text-slate-900 mt-0.5">
                    {scopedFloors.length} ຊັ້ນ · {scopedRooms.length} ຫ້ອງ ({scopedRooms.filter((r) => r.status === 'available').length} ວ່າງ)
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowHotelPopup(false)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-slate-300 bg-white text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
              >
                <span>ປິດໜ້າຕ່າງ</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHotelPopup(false);
                  setShowHotelQrModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-emerald-300 bg-emerald-50 text-emerald-900 text-xs font-semibold rounded-lg hover:bg-emerald-100 cursor-pointer"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>QR &amp; ລິ້ງແອບເຈົ້າຂອງ</span>
              </button>
              {allowedTabs.includes('online') && (
                <button
                  type="button"
                  onClick={() => {
                    setShowHotelPopup(false);
                    setActiveTab('online');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 border border-fuchsia-300 bg-fuchsia-50 text-fuchsia-900 text-xs font-semibold rounded-lg hover:bg-fuchsia-100 cursor-pointer"
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>ເປີດໜ້າຈອງອອນລາຍ</span>
                </button>
              )}
              {allowedTabs.includes('settings') && (
                <button
                  type="button"
                  onClick={() => {
                    setShowHotelPopup(false);
                    setActiveTab('settings');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-teal-700 text-white text-xs font-medium rounded-lg hover:bg-teal-800 cursor-pointer"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>ຕັ້ງຄ່າໂຮງແຮມ</span>
                </button>
              )}
            </div>
          </div>
        </div>
      </DraggableModal>
      <HotelQrModal
        open={showHotelQrModal}
        onClose={() => setShowHotelQrModal(false)}
        hotelName={hotelName}
        allowOwnerShare
        initialQrMode="owner"
      />
      <CustomerBillingHubModal
        open={showCustomerBillingHub}
        onClose={() => setShowCustomerBillingHub(false)}
        bookings={scopedBookings}
        mealLogs={scopedMealLogs}
        currency={currency}
        hotelSettings={settings}
        uid={user.uid}
        userName={userName}
        staffUids={staffUids}
        activeBuildingId={activeBuildingId}
        onGoToBookings={() => {
          if (allowedTabs.includes('bookings')) setActiveTab('bookings');
        }}
      />
      <LicenseWarningModal
        open={
          !evaluatedLicense.isExpired &&
          !evaluatedLicense.needsInstallActivation &&
          (evaluatedLicense.shouldShowWarningPopup || licenseWarningPreview)
        }
        evaluated={evaluatedLicense}
        onAcknowledge={() => {
          if (evaluatedLicense.activeWarningDay !== null) {
            dismissWarningMilestone(
              getCurrentProjectId(),
              evaluatedLicense.startDate,
              evaluatedLicense.durationDays,
              evaluatedLicense.activeWarningDay
            );
            setLicenseWarningAckTick((t) => t + 1);
          }
          setLicenseWarningPreview(false);
        }}
        onGoToUpgrade={openSettingsAboutUpgrade}
      />
      <LicenseExpiredAlertModal
        open={
          evaluatedLicense.isExpired &&
          !evaluatedLicense.needsInstallActivation &&
          showExpiredAlertModal
        }
        evaluated={evaluatedLicense}
        onClose={() => setShowExpiredAlertModal(false)}
        onGoToSettingsAbout={openSettingsAboutUpgrade}
      />
      <InstallActivationGateModal
        open={evaluatedLicense.needsInstallActivation}
        licenseDoc={licenseDoc}
        isAdmin={isAdmin}
        uid={user.uid}
        onSignOut={() => {
          setViewMode('public');
          void signOutUser();
        }}
      />
      <OfflineIndicator />
    </div>
  );
}

function resolveDisplayMode(): 'customer' | 'video' | null {
  if (typeof window === 'undefined') return null;
  const searchDisplay = new URLSearchParams(window.location.search).get('display');
  if (searchDisplay === 'customer' || searchDisplay === 'video') return searchDisplay;

  const rawHash = window.location.hash.replace(/^#/, '');
  if (rawHash === 'display=customer' || rawHash === 'customer') return 'customer';
  if (rawHash === 'display=video' || rawHash === 'video') return 'video';
  const hashDisplay = new URLSearchParams(rawHash).get('display');
  if (hashDisplay === 'customer' || hashDisplay === 'video') return hashDisplay;

  const path = window.location.pathname.replace(/\/+$/, '').toLowerCase();
  if (path === '/display/customer') return 'customer';
  if (path === '/display/video') return 'video';
  return null;
}

export default function App() {
  const displayMode = resolveDisplayMode();

  if (displayMode === 'customer') {
    return (
      <ErrorBoundary>
        <CustomerDisplayView />
        <OfflineIndicator />
      </ErrorBoundary>
    );
  }

  if (displayMode === 'video') {
    return (
      <ErrorBoundary>
        <HotelVideoDisplayView />
        <OfflineIndicator />
      </ErrorBoundary>
    );
  }

  return (
    <ErrorBoundary>
      <HotelAppShell />
    </ErrorBoundary>
  );
}
