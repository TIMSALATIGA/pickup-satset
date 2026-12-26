import React, { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  BarChart3,
  BookUser,
  ClipboardList,
  Eye,
  EyeOff,
  ListChecks,
  LogOut,
  Menu,
  MessageSquareWarning,
  PackageCheck,
  PackageMinus,
  PanelLeftClose,
  PanelLeftOpen,
  RotateCcw,
  Shield,
  Smartphone,
  Users,
  X,
} from 'lucide-react';
import { NotificationCenter } from './components/NotificationCenter';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SWUpdateToast } from './components/SWUpdateToast';
import { ModalSkeleton, WorkspaceSkeleton } from './components/WorkspaceSkeleton';
import { useMediaQuery } from './hooks/useMediaQuery';
import { usePageVisibility } from './hooks/usePageVisibility';
import { OperationType, auth, db, googleProvider, handleFirestoreError } from './firebase';

const AdminMonitorWorkspace = lazy(() =>
  import('./components/AdminMonitorWorkspace').then((m) => ({ default: m.AdminMonitorWorkspace }))
);
const AtasanDashboard = lazy(() =>
  import('./components/AtasanDashboard').then((m) => ({ default: m.AtasanDashboard }))
);
const CSWorkspace = lazy(() =>
  import('./components/CSWorkspace').then((m) => ({ default: m.CSWorkspace }))
);
const ComplaintsWorkspace = lazy(() =>
  import('./components/ComplaintsWorkspace').then((m) => ({ default: m.ComplaintsWorkspace }))
);
const CourierMobilePWA = lazy(() =>
  import('./components/CourierMobilePWA').then((m) => ({ default: m.CourierMobilePWA }))
);
const CustomerDirectoryWorkspace = lazy(() =>
  import('./components/CustomerDirectoryWorkspace').then((m) => ({
    default: m.CustomerDirectoryWorkspace,
  }))
);
const EditPickupModal = lazy(() =>
  import('./components/EditPickupModal').then((m) => ({ default: m.EditPickupModal }))
);
const PickupDetailModal = lazy(() =>
  import('./components/PickupDetailModal').then((m) => ({ default: m.PickupDetailModal }))
);
const PickupListWorkspace = lazy(() =>
  import('./components/PickupListWorkspace').then((m) => ({ default: m.PickupListWorkspace }))
);
const ReturWorkspace = lazy(() =>
  import('./components/ReturWorkspace').then((m) => ({ default: m.ReturWorkspace }))
);
const SuperadminWorkspace = lazy(() =>
  import('./components/SuperadminWorkspace').then((m) => ({ default: m.SuperadminWorkspace }))
);
import {
  mapCourierLocation,
  mapNotification,
  mapPickup,
  mapReturMasterOption,
  mapSavedCustomer,
  mapStaffAccount,
  mapUndeliveryItem,
  mapUserProfile,
  reopenFailedPickup,
  resolveOrCreateUserProfile,
} from './services/firestoreService';
import {
  CourierLocation,
  NotificationItem,
  PickupRequest,
  ROLE_LABELS,
  ReturMasterOption,
  SavedCustomer,
  StaffAccount,
  UndeliveryItem,
  UserProfile,
  UserRole,
  canAccessReturFeature,
  canManageCustomerDirectory,
  canReopenFailedPickups,
  formatAccountIdentifier,
  isFieldAgentRole,
  usernameToDispatcherEmail,
} from './types';

type WorkspaceView =
  | 'cs'
  | 'pickup_list'
  | 'complaints'
  | 'retur'
  | 'customers'
  | 'kurir'
  | 'admin'
  | 'atasan'
  | 'superadmin';

const WORKSPACE_NAV: { id: WorkspaceView; label: string; icon: typeof ClipboardList }[] = [
  { id: 'cs', label: 'Input Pickup', icon: ClipboardList },
  { id: 'pickup_list', label: 'Pickup List', icon: ListChecks },
  { id: 'complaints', label: 'Complain & Undelivery', icon: MessageSquareWarning },
  { id: 'retur', label: 'Serah Terima Return', icon: PackageMinus },
  { id: 'customers', label: 'Buku Pelanggan', icon: BookUser },
  { id: 'kurir', label: 'Task Ready', icon: Smartphone },
  { id: 'admin', label: 'Monitoring Kurir', icon: PackageCheck },
  { id: 'atasan', label: 'Dashboard', icon: BarChart3 },
  { id: 'superadmin', label: 'Manajemen Akun', icon: Users },
];

const SIDEBAR_MINIMIZED_KEY = 'jne_salatiga_sidebar_minimized';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authStatus, setAuthStatus] = useState<
    'signed_out' | 'loading' | 'ready' | 'uninvited' | 'inactive'
  >('loading');
  const [blockedEmail, setBlockedEmail] = useState('');
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loginError, setLoginError] = useState('');

  const [loginTab, setLoginTab] = useState<'google' | 'dispatcher'>('google');
  const [dispatcherUsername, setDispatcherUsername] = useState('');
  const [dispatcherPassword, setDispatcherPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [signingInPassword, setSigningInPassword] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>('cs');
  const [sidebarMinimized, setSidebarMinimized] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SIDEBAR_MINIMIZED_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Sliding active sidebar indicator metrics (transform-only, zero CLS)
  const desktopNavBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const mobileNavBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [desktopIndicator, setDesktopIndicator] = useState<{
    top: number;
    height: number;
    visible: boolean;
  }>({ top: 0, height: 40, visible: false });
  const [mobileIndicator, setMobileIndicator] = useState<{
    top: number;
    height: number;
    visible: boolean;
  }>({ top: 0, height: 40, visible: false });

  const isPageVisible = usePageVisibility();
  const isDesktopLg = useMediaQuery('(min-width: 1024px)');

  const [staffAccounts, setStaffAccounts] = useState<StaffAccount[]>([]);
  const [pickups, setPickups] = useState<PickupRequest[]>([]);
  const [pickupsLoaded, setPickupsLoaded] = useState(false);
  const [optimisticPickups, setOptimisticPickups] = useState<
    Record<string, Partial<PickupRequest>>
  >({});
  const [adminViewMode, setAdminViewMode] = useState<'performance' | 'history' | 'proofs'>(
    'performance'
  );
  const [pickupsLimit, setPickupsLimit] = useState(100);
  const [hasMorePickups, setHasMorePickups] = useState(false);

  const [savedCustomers, setSavedCustomers] = useState<SavedCustomer[]>([]);
  const [customersLimit, setCustomersLimit] = useState(200);
  const [hasMoreCustomers, setHasMoreCustomers] = useState(false);

  const [undeliveryItems, setUndeliveryItems] = useState<UndeliveryItem[]>([]);
  const [undeliveryLimit, setUndeliveryLimit] = useState(300);
  const [hasMoreUndelivery, setHasMoreUndelivery] = useState(false);

  const [returSellers, setReturSellers] = useState<ReturMasterOption[]>([]);
  const [returReasons, setReturReasons] = useState<ReturMasterOption[]>([]);
  const [courierLocations, setCourierLocations] = useState<CourierLocation[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  const handleLoadMorePickups = useCallback(() => {
    setPickupsLimit((prev) => prev + 50);
  }, []);

  const handleLoadMoreCustomers = useCallback(() => {
    setCustomersLimit((prev) => prev + 100);
  }, []);

  const handleLoadMoreUndelivery = useCallback(() => {
    setUndeliveryLimit((prev) => prev + 100);
  }, []);

  const [selectedPickup, setSelectedPickup] = useState<PickupRequest | null>(null);
  const [editTarget, setEditTarget] = useState<PickupRequest | null>(null);
  const [reopenTarget, setReopenTarget] = useState<PickupRequest | null>(null);
  const [reopening, setReopening] = useState(false);
  const [reopenError, setReopenError] = useState('');
  const [legacyStaffIds, setLegacyStaffIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState('');
  const [toastExiting, setToastExiting] = useState(false);
  const toastTimersRef = useRef<{ fade?: number; clear?: number }>({});

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setProfile(null);
        setAuthStatus('signed_out');
        setAuthReady(true);
        return;
      }

      setAuthStatus('loading');
      try {
        const res = await resolveOrCreateUserProfile(fbUser);
        if (res.status === 'ready') {
          setProfile(res.profile);
          const defaultView: WorkspaceView = isFieldAgentRole(res.profile.role)
            ? 'kurir'
            : (res.profile.role as WorkspaceView);
          let nextView: WorkspaceView = defaultView;
          const params = new URLSearchParams(window.location.search);
          const requestedTab = params.get('tab');
          if (requestedTab === 'pickup_list' || requestedTab === 'cs') {
            const roleAllowed =
              res.profile.role === 'superadmin' ||
              res.profile.role === 'atasan' ||
              res.profile.role === 'admin' ||
              res.profile.role === 'cs';
            nextView = roleAllowed ? requestedTab : defaultView;
            params.delete('tab');
            const qs = params.toString();
            const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
            window.history.replaceState({}, '', cleanUrl);
          }
          setActiveView(nextView);
          setAuthStatus('ready');
        } else if (res.status === 'uninvited') {
          setBlockedEmail(res.email);
          setProfile(null);
          setAuthStatus('uninvited');
        } else {
          setBlockedEmail(res.email);
          setProfile(null);
          setAuthStatus('inactive');
        }
      } catch (err) {
        setLoginError(err instanceof Error ? err.message : 'Gagal memuat profil akun.');
        setAuthStatus('signed_out');
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  // Core real-time Firestore listeners (paused when tab is in background)
  useEffect(() => {
    if (!authReady || authStatus !== 'ready' || !profile || !isPageVisible) return;

    const uid = profile.uid;
    const role = profile.role;
    const isFieldAgent = isFieldAgentRole(role);
    const unsubs: (() => void)[] = [];

    // 0. Live user profile listener so role/status edits sync immediately into long-lived PWA sessions
    unsubs.push(
      onSnapshot(
        doc(db, 'users', uid),
        (snap) => {
          if (!snap.exists()) return;
          const nextProfile = mapUserProfile(snap.id, snap.data());
          if (!nextProfile.isActive) {
            setBlockedEmail(nextProfile.email);
            setProfile(null);
            setAuthStatus('inactive');
            return;
          }
          setProfile((prev) => {
            if (
              prev &&
              prev.uid === nextProfile.uid &&
              prev.role === nextProfile.role &&
              prev.isActive === nextProfile.isActive &&
              prev.displayName === nextProfile.displayName &&
              prev.phone === nextProfile.phone &&
              prev.inviteId === nextProfile.inviteId &&
              prev.vehicleInfo === nextProfile.vehicleInfo
            ) {
              return prev;
            }
            if (prev && prev.role !== nextProfile.role) {
              setActiveView(
                isFieldAgentRole(nextProfile.role)
                  ? 'kurir'
                  : (nextProfile.role as WorkspaceView)
              );
            }
            return nextProfile;
          });
        },
        () => undefined
      )
    );

    // 1. Pickups listener (bounded + server pagination via pickupsLimit)
    if (isFieldAgent) {
      const courierKeys = Array.from(
        new Set(
          [
            uid,
            ...(profile.inviteId ? [profile.inviteId] : []),
            ...legacyStaffIds,
          ].filter(Boolean)
        )
      ).slice(0, 10);
      const qPickups = query(
        collection(db, 'pickups'),
        where('assignedCourierId', 'in', courierKeys),
        limit(50)
      );
      unsubs.push(
        onSnapshot(
          qPickups,
          (snap) => {
            const list = snap.docs
              .map((d) => mapPickup(d.id, d.data()))
              .sort(
                (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
              );
            setPickups(list);
            setPickupsLoaded(true);
            setOptimisticPickups((prev) => {
              if (Object.keys(prev).length === 0) return prev;
              const next = { ...prev };
              for (const item of list) {
                if (next[item.id] && next[item.id].status === item.status) {
                  delete next[item.id];
                }
              }
              return next;
            });
            setHasMorePickups(false);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'pickups')
        )
      );
    } else {
      const qPickups = query(
        collection(db, 'pickups'),
        orderBy('createdAt', 'desc'),
        limit(pickupsLimit)
      );
      unsubs.push(
        onSnapshot(
          qPickups,
          (snap) => {
            const list = snap.docs.map((d) => mapPickup(d.id, d.data()));
            setPickups(list);
            setPickupsLoaded(true);
            setOptimisticPickups((prev) => {
              if (Object.keys(prev).length === 0) return prev;
              const next = { ...prev };
              for (const item of list) {
                if (next[item.id] && next[item.id].status === item.status) {
                  delete next[item.id];
                }
              }
              return next;
            });
            setHasMorePickups(snap.size >= pickupsLimit);
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'pickups')
        )
      );
    }

    // 2. Legacy field agent own invite lookup
    if (isFieldAgent && profile.email) {
      const qOwnStaff = query(
        collection(db, 'staff_accounts'),
        where('email', '==', profile.email.toLowerCase()),
        limit(5)
      );
      unsubs.push(
        onSnapshot(
          qOwnStaff,
          (snap) => {
            const matchedIds: string[] = [];
            snap.docs.forEach((d) => {
              const data = d.data();
              const linkedUid = data?.linkedUid;
              if (linkedUid === uid || (!linkedUid && data?.isActive === true)) {
                matchedIds.push(d.id);
                if (!linkedUid && data?.isActive === true) {
                  void updateDoc(doc(db, 'staff_accounts', d.id), {
                    linkedUid: uid,
                    updatedAt: serverTimestamp(),
                  }).catch(() => undefined);
                }
              }
            });
            setLegacyStaffIds((prev) =>
              prev.length === matchedIds.length && prev.every((v, i) => v === matchedIds[i])
                ? prev
                : matchedIds
            );
          },
          () => undefined
        )
      );
    }

    // 3. Real-time Notifications
    const targetIds = Array.from(
      new Set([
        uid,
        ...(profile.inviteId ? [profile.inviteId] : []),
        ...legacyStaffIds,
        ...(!isFieldAgent ? ['role:cs_admin'] : []),
      ])
    ).slice(0, 10);

    const qNotif = query(
      collection(db, 'notifications'),
      where('targetUserId', 'in', targetIds),
      limit(40)
    );
    unsubs.push(
      onSnapshot(
        qNotif,
        (snap) => {
          const list = snap.docs
            .map((d) => mapNotification(d.id, d.data()))
            .sort(
              (a, b) => (b.createdAt?.getTime() || 0) - (a.createdAt?.getTime() || 0)
            );
          setNotifications(list);
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
      )
    );

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, authStatus, profile, legacyStaffIds, isPageVisible, pickupsLimit]);

  // 4. Staff Accounts (office roles only, when viewing tabs that consume staff list)
  useEffect(() => {
    if (!authReady || authStatus !== 'ready' || !profile || !isPageVisible) return;
    if (isFieldAgentRole(profile.role)) return;
    const needsStaff =
      activeView === 'cs' ||
      activeView === 'pickup_list' ||
      activeView === 'admin' ||
      activeView === 'atasan' ||
      activeView === 'superadmin';
    if (!needsStaff) return;

    const qStaff = query(collection(db, 'staff_accounts'), limit(100));
    return onSnapshot(
      qStaff,
      (snap) => {
        const list = snap.docs
          .map((d) => mapStaffAccount(d.id, d.data()))
          .sort((a, b) => a.displayName.localeCompare(b.displayName));
        setStaffAccounts(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'staff_accounts')
    );
  }, [authReady, authStatus, profile, activeView, isPageVisible]);

  // 5. Courier Live Locations (gated to views that display/track GPS)
  useEffect(() => {
    if (!authReady || authStatus !== 'ready' || !profile || !isPageVisible) return;
    const isFieldAgent = isFieldAgentRole(profile.role);

    if (isFieldAgent || activeView === 'kurir') {
      const qLoc = query(
        collection(db, 'courier_locations'),
        where('courierId', '==', profile.uid),
        limit(1)
      );
      return onSnapshot(
        qLoc,
        (snap) => {
          setCourierLocations(snap.docs.map((d) => mapCourierLocation(d.id, d.data())));
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'courier_locations')
      );
    }

    if (activeView !== 'admin' && activeView !== 'atasan') return;

    const qLoc = query(collection(db, 'courier_locations'), limit(50));
    return onSnapshot(
      qLoc,
      (snap) => {
        setCourierLocations(snap.docs.map((d) => mapCourierLocation(d.id, d.data())));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'courier_locations')
    );
  }, [authReady, authStatus, profile, activeView, isPageVisible]);

  // 6. Saved Customers Directory (office roles only, lazy-subscribed on cs/customers tabs)
  useEffect(() => {
    if (!authReady || authStatus !== 'ready' || !profile) return;
    if (isFieldAgentRole(profile.role)) {
      setSavedCustomers([]);
      setHasMoreCustomers(false);
      return;
    }
    if (!isPageVisible || (activeView !== 'cs' && activeView !== 'customers')) return;

    const qCustomers = query(collection(db, 'saved_customers'), limit(customersLimit));
    return onSnapshot(
      qCustomers,
      (snap) => {
        const list = snap.docs
          .map((d) => mapSavedCustomer(d.id, d.data()))
          .sort((a, b) => {
            if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
            const bTime = b.updatedAt?.getTime() || b.lastPickupAt?.getTime() || 0;
            const aTime = a.updatedAt?.getTime() || a.lastPickupAt?.getTime() || 0;
            return bTime - aTime;
          });
        setSavedCustomers(list);
        setHasMoreCustomers(snap.size >= customersLimit);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'saved_customers')
    );
  }, [authReady, authStatus, profile, activeView, isPageVisible, customersLimit]);

  // 7. Undelivery & Exception Control (office roles only, lazy-subscribed when Complaints tab is open)
  useEffect(() => {
    if (!authReady || authStatus !== 'ready' || !profile) return;
    if (isFieldAgentRole(profile.role)) {
      setUndeliveryItems([]);
      setHasMoreUndelivery(false);
      return;
    }
    if (!isPageVisible || activeView !== 'complaints') return;

    const qUndelivery = query(
      collection(db, 'undelivery_items'),
      orderBy('updatedAt', 'desc'),
      limit(undeliveryLimit)
    );
    return onSnapshot(
      qUndelivery,
      (snap) => {
        setUndeliveryItems(snap.docs.map((d) => mapUndeliveryItem(d.id, d.data())));
        setHasMoreUndelivery(snap.size >= undeliveryLimit);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'undelivery_items')
    );
  }, [authReady, authStatus, profile, activeView, isPageVisible, undeliveryLimit]);

  // 8. Serah Terima Paket Retur master lists (lazy-subscribed only when Retur tab is open & visible)
  useEffect(() => {
    if (
      !authReady ||
      authStatus !== 'ready' ||
      !profile ||
      !isPageVisible ||
      activeView !== 'retur' ||
      !canAccessReturFeature(profile.role)
    ) {
      return;
    }

    const qReturSellers = query(collection(db, 'retur_sellers'), limit(250));
    const unsubSellers = onSnapshot(
      qReturSellers,
      (snap) => {
        const list = snap.docs
          .map((d) => mapReturMasterOption(d.id, d.data()))
          .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
        setReturSellers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'retur_sellers')
    );

    const qReturReasons = query(collection(db, 'retur_reasons'), limit(100));
    const unsubReasons = onSnapshot(
      qReturReasons,
      (snap) => {
        const list = snap.docs
          .map((d) => mapReturMasterOption(d.id, d.data()))
          .sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
        setReturReasons(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'retur_reasons')
    );

    return () => {
      unsubSellers();
      unsubReasons();
    };
  }, [authReady, authStatus, profile, activeView, isPageVisible]);

  const courierIdentityKeys = useMemo(() => {
    if (!profile) return [];
    const normalizedEmail = profile.email.trim().toLowerCase();
    const matchedFromStaff = staffAccounts
      .filter(
        (s) =>
          s.linkedUid === profile.uid ||
          (!s.linkedUid &&
            s.isActive &&
            normalizedEmail &&
            s.email.trim().toLowerCase() === normalizedEmail)
      )
      .map((s) => s.id);
    return Array.from(
      new Set([
        profile.uid,
        ...(profile.inviteId ? [profile.inviteId] : []),
        ...matchedFromStaff,
        ...legacyStaffIds,
      ])
    );
  }, [profile, staffAccounts, legacyStaffIds]);

  const effectivePickups = useMemo(() => {
    const keys = Object.keys(optimisticPickups);
    if (keys.length === 0) return pickups;
    return pickups.map((p) => {
      const patch = optimisticPickups[p.id];
      return patch ? { ...p, ...patch } : p;
    });
  }, [pickups, optimisticPickups]);

  const applyOptimisticPickupStatus = useCallback(
    (pickupId: string, patch: Partial<PickupRequest>) => {
      setOptimisticPickups((prev) => ({ ...prev, [pickupId]: patch }));
    },
    []
  );

  const rollbackOptimisticPickupStatus = useCallback((pickupId: string) => {
    setOptimisticPickups((prev) => {
      if (!(pickupId in prev)) return prev;
      const next = { ...prev };
      delete next[pickupId];
      return next;
    });
  }, []);

  const activeSelectedPickup = useMemo(() => {
    if (!selectedPickup) return null;
    return effectivePickups.find((p) => p.id === selectedPickup.id) ?? selectedPickup;
  }, [selectedPickup, effectivePickups]);

  const isCourierShiftStarted = useMemo(() => {
    if (!profile) return false;
    return Boolean(courierLocations.find((l) => l.courierId === profile.uid)?.isSharing);
  }, [courierLocations, profile]);

  const activeTaskCountByCourier = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of pickups) {
      if (
        p.assignedCourierId &&
        (p.status === 'assigned' ||
          p.status === 'on_the_way' ||
          p.status === 'arrived' ||
          p.status === 'pending')
      ) {
        counts[p.assignedCourierId] = (counts[p.assignedCourierId] || 0) + 1;
      }
    }
    return counts;
  }, [pickups]);

  const allowedNavItems = useMemo(() => {
    if (!profile) return [];
    const role: UserRole = profile.role;
    if (role === 'superadmin') return WORKSPACE_NAV;
    if (role === 'admin') {
      return WORKSPACE_NAV.filter(
        (v) =>
          v.id === 'admin' ||
          v.id === 'cs' ||
          v.id === 'pickup_list' ||
          v.id === 'complaints' ||
          v.id === 'retur' ||
          v.id === 'kurir'
      );
    }
    if (role === 'atasan') {
      return WORKSPACE_NAV.filter(
        (v) =>
          v.id === 'atasan' ||
          v.id === 'cs' ||
          v.id === 'pickup_list' ||
          v.id === 'complaints' ||
          v.id === 'retur' ||
          v.id === 'customers'
      );
    }
    if (role === 'cs') {
      return WORKSPACE_NAV.filter(
        (v) =>
          v.id === 'cs' ||
          v.id === 'pickup_list' ||
          v.id === 'complaints' ||
          v.id === 'retur'
      );
    }
    return WORKSPACE_NAV.filter((v) => v.id === 'kurir');
  }, [profile]);

  const canManagePickups = useMemo(() => {
    if (!profile) return false;
    return (
      profile.role === 'cs' ||
      profile.role === 'atasan' ||
      profile.role === 'admin' ||
      profile.role === 'superadmin'
    );
  }, [profile]);

  const canOpenInputPickup = useMemo(
    () => allowedNavItems.some((item) => item.id === 'cs'),
    [allowedNavItems]
  );

  useEffect(() => {
    if (authStatus !== 'ready' || !profile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (reopenTarget) {
          setReopenTarget(null);
          setReopenError('');
          return;
        }
        if (editTarget) {
          setEditTarget(null);
          return;
        }
        if (selectedPickup) {
          setSelectedPickup(null);
        }
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase() || '';
      const isTyping =
        tag === 'input' ||
        tag === 'textarea' ||
        tag === 'select' ||
        Boolean(target?.isContentEditable);
      if (isTyping) return;

      if (e.key === '/') {
        const searchEl = document.querySelector<HTMLInputElement>('[data-shortcut-search="true"]');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
          searchEl.select();
        }
      } else if ((e.key === 'n' || e.key === 'N') && canOpenInputPickup) {
        e.preventDefault();
        setActiveView('cs');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [authStatus, profile, canOpenInputPickup, selectedPickup, editTarget, reopenTarget]);

  const useDesktopSplitPanel = Boolean(
    isDesktopLg &&
      activeSelectedPickup &&
      (activeView === 'pickup_list' || (activeView === 'admin' && adminViewMode === 'history'))
  );

  const handleGoogleLogin = async () => {
    setLoginError('');
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login Google dibatalkan.');
    }
  };

  const handleDispatcherLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    const cleanUser = dispatcherUsername.trim().toLowerCase().replace(/^@+/, '');
    if (!cleanUser) {
      setLoginError('Masukkan email atau username Pickup Dispatcher.');
      return;
    }
    if (!dispatcherPassword) {
      setLoginError('Masukkan password login.');
      return;
    }

    setSigningInPassword(true);
    try {
      await signInWithEmailAndPassword(
        auth,
        usernameToDispatcherEmail(cleanUser),
        dispatcherPassword
      );
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/invalid-credential' ||
        code === 'auth/wrong-password' ||
        code === 'auth/user-not-found'
      ) {
        setLoginError('Email/username atau password Pickup Dispatcher tidak sesuai.');
      } else if (code === 'auth/too-many-requests') {
        setLoginError('Terlalu banyak percobaan login. Tunggu beberapa menit lalu coba lagi.');
      } else {
        setLoginError(err instanceof Error ? err.message : 'Gagal masuk dengan email atau username.');
      }
    } finally {
      setSigningInPassword(false);
    }
  };

  const toggleSidebarMinimized = () => {
    setSidebarMinimized((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_MINIMIZED_KEY, String(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const handleLogout = async () => {
    setMobileDrawerOpen(false);
    await signOut(auth);
  };

  useLayoutEffect(() => {
    const activeBtn = desktopNavBtnRefs.current[activeView];
    if (activeBtn) {
      setDesktopIndicator({
        top: activeBtn.offsetTop,
        height: activeBtn.offsetHeight,
        visible: true,
      });
    } else {
      setDesktopIndicator((prev) => ({ ...prev, visible: false }));
    }
  }, [activeView, sidebarMinimized, profile, authStatus]);

  useLayoutEffect(() => {
    if (!mobileDrawerOpen) return;
    const activeBtn = mobileNavBtnRefs.current[activeView];
    if (activeBtn) {
      setMobileIndicator({
        top: activeBtn.offsetTop,
        height: activeBtn.offsetHeight,
        visible: true,
      });
    } else {
      setMobileIndicator((prev) => ({ ...prev, visible: false }));
    }
  }, [activeView, mobileDrawerOpen, profile]);

  useEffect(() => {
    return () => {
      if (toastTimersRef.current.fade) window.clearTimeout(toastTimersRef.current.fade);
      if (toastTimersRef.current.clear) window.clearTimeout(toastTimersRef.current.clear);
    };
  }, []);

  const showToast = (msg: string) => {
    if (toastTimersRef.current.fade) window.clearTimeout(toastTimersRef.current.fade);
    if (toastTimersRef.current.clear) window.clearTimeout(toastTimersRef.current.clear);
    setToastExiting(false);
    setToastMessage(msg);
    toastTimersRef.current.fade = window.setTimeout(() => {
      setToastExiting(true);
    }, 3720);
    toastTimersRef.current.clear = window.setTimeout(() => {
      setToastMessage('');
      setToastExiting(false);
    }, 4000);
  };

  const handleConfirmReopen = async () => {
    if (!profile || !reopenTarget || reopening) return;
    setReopening(true);
    setReopenError('');
    try {
      await reopenFailedPickup(profile, reopenTarget);
      showToast(
        `Order ${reopenTarget.ticketCode} di-reopen ke Menunggu Penugasan dan muncul kembali di Pickup List.`
      );
      setReopenTarget(null);
    } catch (err) {
      setReopenError(err instanceof Error ? err.message : 'Gagal melakukan Re-open order.');
    } finally {
      setReopening(false);
    }
  };

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#E5ECF1]">
        <div className="text-center space-y-3">
          <img
            src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
            alt="JNE Express Salatiga"
            className="h-24 sm:h-28 w-auto object-contain mx-auto"
          />
          <p className="text-xs font-semibold text-[#0F3D4C]">
            Menyiapkan Sistem Monitoring JNE Salatiga...
          </p>
          <div className="space-y-2 pt-1 w-48 mx-auto" aria-hidden="true">
            <div className="ui-skeleton h-2.5 w-full rounded-full" />
            <div className="ui-skeleton h-2.5 w-3/4 rounded-full mx-auto" />
          </div>
        </div>
      </div>
    );
  }

  if (authStatus === 'signed_out') {
    return (
      <div className="min-h-screen bg-[#F4F7F9] flex flex-col justify-center items-center p-6">
        <div className="ui-page-enter w-full max-w-md rounded-2xl border border-slate-200 bg-white overflow-hidden">
          <div className="bg-gradient-to-b from-[#E5ECF1] to-[#D8E3EB] px-8 pt-7 pb-5 flex justify-center">
            <img
              src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
              alt="JNE Express Salatiga"
              className="h-28 sm:h-32 w-auto object-contain"
            />
          </div>
          <div className="bg-[#0F3D4C] px-7 py-3.5 text-white text-center border-t-2 border-[#C83232]">
            <div className="text-sm font-extrabold tracking-tight">
              JNE Salatiga Command Center
            </div>
            <p className="mt-1 text-[11px] text-slate-200 leading-relaxed">
              Setiap paket yang kita antar adalah kebahagiaan yang kita sambungkan. Connecting Happiness.
            </p>
          </div>

          <div className="p-7 space-y-5">
            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setLoginTab('google');
                  setLoginError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                  loginTab === 'google'
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Akun Google
              </button>
              <button
                type="button"
                onClick={() => {
                  setLoginTab('dispatcher');
                  setLoginError('');
                }}
                className={`py-2 px-3 rounded-lg text-xs font-bold transition-colors ${
                  loginTab === 'dispatcher'
                    ? 'bg-white text-[#0F3D4C] shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Login Dispatcher
              </button>
            </div>

            {loginTab === 'google' ? (
              <div className="space-y-4">
                <div className="space-y-2 text-xs text-slate-600 leading-relaxed">
                  <p>
                    Masuk menggunakan akun Google yang telah didaftarkan oleh{' '}
                    <strong className="text-slate-900">Control Tower Lead JNE Salatiga</strong>.
                  </p>
                  <div className="flex flex-wrap gap-x-2 gap-y-1 text-[11px] text-slate-500 pt-1">
                    <span>Express Pickup Rider</span>
                    <span aria-hidden="true">·</span>
                    <span>Express Pickup Driver</span>
                    <span aria-hidden="true">·</span>
                    <span>Hub & Traffic Admin</span>
                    <span aria-hidden="true">·</span>
                    <span>Branch Head</span>
                  </div>
                </div>

                {loginError && (
                  <p className="text-xs text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {loginError}
                  </p>
                )}

                <button
                  type="button"
                  onClick={handleGoogleLogin}
                  className="w-full min-h-[48px] rounded-xl bg-[#C83232] px-4 py-3 text-sm font-bold text-white hover:bg-[#A82424] transition-colors"
                >
                  Masuk dengan Akun Google
                </button>
              </div>
            ) : (
              <form onSubmit={handleDispatcherLogin} className="space-y-4">
                <p className="text-xs text-slate-600 leading-relaxed">
                  Masuk khusus meja <strong>Pickup Dispatcher (CS)</strong> menggunakan email (mis.{' '}
                  <span className="font-mono text-slate-800">srg.salatiga@jne.co.id</span>) atau
                  username dan password yang diberikan Control Tower Lead.
                </p>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Email atau Username
                  </label>
                  <input
                    type="text"
                    required
                    value={dispatcherUsername}
                    onChange={(e) => setDispatcherUsername(e.target.value)}
                    placeholder="srg.salatiga@jne.co.id"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2.5 text-sm font-mono text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      type={showLoginPassword ? 'text' : 'password'}
                      required
                      value={dispatcherPassword}
                      onChange={(e) => setDispatcherPassword(e.target.value)}
                      placeholder="Masukkan password"
                      className="w-full rounded-lg border border-slate-300 pl-3 pr-10 py-2.5 text-sm text-slate-900 focus:border-[#0F3D4C] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showLoginPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {loginError && (
                  <p className="text-xs text-[#C83232] bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                    {loginError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={signingInPassword}
                  className="w-full min-h-[48px] rounded-xl bg-[#0F3D4C] px-4 py-3 text-sm font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60 transition-colors"
                >
                  {signingInPassword ? 'Memeriksa Akses...' : 'Masuk Pickup Dispatcher'}
                </button>
              </form>
            )}

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400">Siap dipasang di Android</span>
              <PWAInstallButton compact />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (authStatus === 'uninvited' || authStatus === 'inactive') {
    return (
      <div className="min-h-screen bg-[#F4F7F9] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-slate-200 bg-white p-7 space-y-4">
          <div className="flex items-center gap-3 text-[#C83232]">
            <Shield className="w-6 h-6 shrink-0" />
            <h2 className="text-lg font-bold text-slate-900">
              {authStatus === 'inactive' ? 'Akun Dinonaktifkan' : 'Akun Belum Terdaftar'}
            </h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Akun <strong className="text-slate-900">{formatAccountIdentifier(blockedEmail)}</strong>{' '}
            {authStatus === 'inactive'
              ? 'sedang dinonaktifkan oleh Control Tower Lead JNE Salatiga.'
              : 'belum didaftarkan di daftar tim internal JNE Salatiga. Hubungi Control Tower Lead untuk mendaftarkan akses Anda.'}
          </p>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full rounded-xl bg-[#0F3D4C] py-2.5 text-sm font-semibold text-white hover:bg-[#0A2C37]"
          >
            Keluar & Gunakan Akun Lain
          </button>
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const currentNavMeta =
    WORKSPACE_NAV.find((n) => n.id === activeView) || WORKSPACE_NAV[0];

  return (
    <div className="min-h-screen bg-[#F4F7F9] text-slate-900 flex flex-col">
      <div className="flex-1 flex">
        {/* Desktop Sticky & Minimizable Sidebar */}
        <aside
          className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen bg-gradient-to-b from-[#E5ECF1] to-[#D4E0E8] text-slate-900 border-r border-[#C3D1DB] shrink-0 transition-all duration-200 print:hidden ${
            sidebarMinimized ? 'lg:w-20' : 'lg:w-72'
          }`}
        >
          <div
            className={`border-b border-[#C3D1DB]/80 shrink-0 ${
              sidebarMinimized ? 'px-2.5 py-4 flex flex-col items-center gap-2.5' : 'px-5 pt-5 pb-4'
            }`}
          >
            {sidebarMinimized ? (
              <>
                <img
                  src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
                  alt="JNE Express Salatiga"
                  className="h-9 w-auto object-contain mx-auto"
                />
                <button
                  type="button"
                  onClick={toggleSidebarMinimized}
                  title="Perluas panel samping"
                  aria-label="Perluas panel samping"
                  className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#B8C7D2] bg-white/80 text-[#0F3D4C] hover:bg-white transition-colors"
                >
                  <PanelLeftOpen className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                <div className="flex items-start justify-between gap-2">
                  <img
                    src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
                    alt="JNE Express Salatiga"
                    className="h-24 w-auto object-contain mx-auto"
                  />
                  <button
                    type="button"
                    onClick={toggleSidebarMinimized}
                    title="Perkecil panel samping"
                    aria-label="Perkecil panel samping"
                    className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-[#B8C7D2] bg-white/80 text-[#0F3D4C] hover:bg-white transition-colors shrink-0"
                  >
                    <PanelLeftClose className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-2.5 pt-2 border-t border-[#C3D1DB]/70 text-[11px] font-bold text-[#0F3D4C] tracking-wider text-center">
                  Command Center
                </div>
              </>
            )}
          </div>

          <nav className="relative flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
            {desktopIndicator.visible && (
              <div
                aria-hidden="true"
                style={{
                  height: `${desktopIndicator.height}px`,
                  transform: `translateY(${desktopIndicator.top}px)`,
                }}
                className="pointer-events-none absolute left-3 right-3 top-0 rounded-xl bg-[#0F3D4C] shadow-xs transition-[transform,opacity] duration-200 ease-out will-change-transform"
              />
            )}
            {allowedNavItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeView === item.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    desktopNavBtnRefs.current[item.id] = el;
                  }}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  title={sidebarMinimized ? item.label : undefined}
                  aria-label={item.label}
                  className={`relative z-10 w-full flex items-center rounded-xl text-sm transition-colors duration-150 whitespace-nowrap ${
                    sidebarMinimized ? 'justify-center px-2 py-2.5' : 'gap-3 px-3.5 py-2.5'
                  } ${
                    isActive
                      ? desktopIndicator.visible
                        ? 'text-white font-semibold'
                        : 'bg-[#0F3D4C] text-white font-semibold shadow-xs'
                      : 'text-[#1E3440] font-medium hover:bg-white/70 hover:text-[#0F3D4C]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!sidebarMinimized && <span className="truncate">{item.label}</span>}
                </button>
              );
            })}
          </nav>

          <div
            className={`border-t border-[#C3D1DB]/80 shrink-0 ${
              sidebarMinimized ? 'p-3 flex flex-col items-center gap-2.5' : 'p-4 space-y-3'
            }`}
          >
            {sidebarMinimized ? (
              <>
                <div
                  title={`${profile.displayName} (${ROLE_LABELS[profile.role]})`}
                  className="w-9 h-9 rounded-full bg-[#0F3D4C] text-white text-xs font-bold flex items-center justify-center"
                >
                  {profile.displayName.slice(0, 2).toUpperCase()}
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  title="Keluar"
                  aria-label="Keluar"
                  className="w-10 h-9 inline-flex items-center justify-center rounded-lg border border-[#B8C7D2] bg-white/75 text-[#0F2936] hover:bg-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                <div className="text-xs">
                  <div className="font-bold text-[#0F2936] truncate">{profile.displayName}</div>
                  <div className="text-[11px] font-medium text-[#42606E] truncate">
                    {ROLE_LABELS[profile.role]}
                  </div>
                </div>
                <div className="pt-0.5">
                  <PWAInstallButton />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#B8C7D2] bg-white/75 px-3 py-2 text-xs font-semibold text-[#0F2936] hover:bg-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              </>
            )}
          </div>
        </aside>

        {/* Mobile Slide-Over Navigation Drawer */}
        {mobileDrawerOpen && (
          <div className="lg:hidden fixed inset-0 z-50 flex print:hidden">
            <div
              onClick={() => setMobileDrawerOpen(false)}
              className="fixed inset-0 bg-slate-950/50 transition-opacity"
              aria-hidden="true"
            />
            <aside className="relative z-10 w-72 max-w-[85vw] h-full flex flex-col bg-gradient-to-b from-[#E5ECF1] to-[#D4E0E8] text-slate-900 border-r border-[#C3D1DB] shadow-2xl">
              <div className="px-5 pt-5 pb-4 border-b border-[#C3D1DB]/80 shrink-0">
                <div className="flex items-start justify-between gap-2">
                  <img
                    src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
                    alt="JNE Express Salatiga"
                    className="h-20 w-auto object-contain"
                  />
                  <button
                    type="button"
                    onClick={() => setMobileDrawerOpen(false)}
                    aria-label="Tutup menu navigasi"
                    className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-[#B8C7D2] bg-white/80 text-[#0F3D4C] hover:bg-white"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="mt-2 pt-2 border-t border-[#C3D1DB]/70 text-[11px] font-bold text-[#0F3D4C] tracking-wider">
                  Command Center
                </div>
              </div>

              <nav className="relative flex-1 overflow-y-auto px-3 py-4 space-y-1.5">
                {mobileIndicator.visible && (
                  <div
                    aria-hidden="true"
                    style={{
                      height: `${mobileIndicator.height}px`,
                      transform: `translateY(${mobileIndicator.top}px)`,
                    }}
                    className="pointer-events-none absolute left-3 right-3 top-0 rounded-xl bg-[#0F3D4C] shadow-xs transition-[transform,opacity] duration-200 ease-out will-change-transform"
                  />
                )}
                {allowedNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeView === item.id;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        mobileNavBtnRefs.current[item.id] = el;
                      }}
                      type="button"
                      onClick={() => {
                        setActiveView(item.id);
                        setMobileDrawerOpen(false);
                      }}
                      className={`relative z-10 w-full flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm transition-colors duration-150 whitespace-nowrap ${
                        isActive
                          ? mobileIndicator.visible
                            ? 'text-white font-semibold'
                            : 'bg-[#0F3D4C] text-white font-semibold shadow-xs'
                          : 'text-[#1E3440] font-medium hover:bg-white/70 hover:text-[#0F3D4C]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-4 border-t border-[#C3D1DB]/80 space-y-3 shrink-0">
                <div className="text-xs">
                  <div className="font-bold text-[#0F2936] truncate">{profile.displayName}</div>
                  <div className="text-[11px] font-medium text-[#42606E] truncate">
                    {ROLE_LABELS[profile.role]}
                  </div>
                </div>
                <div>
                  <PWAInstallButton />
                </div>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#B8C7D2] bg-white/75 px-3 py-2 text-xs font-semibold text-[#0F2936] hover:bg-white transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Keluar
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Compact Top Header */}
          <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-4 lg:px-8 h-14 flex items-center justify-between gap-4 print:hidden">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(true)}
                aria-label="Buka menu navigasi"
                className="lg:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-[#0F3D4C] hover:bg-slate-50 shrink-0"
              >
                <Menu className="w-5 h-5" />
              </button>
              <img
                src="/assets/aistudio/jne-salatiga-transparent_af4b1533.png"
                alt="JNE Express Salatiga"
                className="lg:hidden h-10 w-auto object-contain shrink-0"
              />
              <span className="hidden lg:inline text-sm font-bold text-[#0F3D4C] whitespace-nowrap">
                {currentNavMeta.label}
              </span>
              <span className="hidden sm:inline text-xs text-slate-400" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline text-xs text-slate-500 truncate">
                {profile.displayName} ({ROLE_LABELS[profile.role]})
              </span>
            </div>

            <div className="flex items-center gap-2.5 shrink-0">
              <div className="hidden xl:flex items-center gap-1.5 text-[11px] text-slate-400 mr-1">
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  /
                </kbd>
                <span>Cari</span>
                {canOpenInputPickup && (
                  <>
                    <span aria-hidden="true">·</span>
                    <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                      N
                    </kbd>
                    <span>Input</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                  Esc
                </kbd>
                <span>Tutup</span>
              </div>
              <div className="hidden sm:block">
                <PWAInstallButton compact />
              </div>
              <NotificationCenter
                notifications={notifications}
                onSelectPickup={(pickupId) => {
                  const found = pickups.find((p) => p.id === pickupId);
                  if (!found) return;
                  const isActiveTask =
                    found.status === 'assigned' ||
                    found.status === 'on_the_way' ||
                    found.status === 'arrived' ||
                    found.status === 'pending';
                  if (
                    isActiveTask &&
                    (isFieldAgentRole(profile.role) || activeView === 'kurir') &&
                    !isCourierShiftStarted
                  ) {
                    showToast(
                      'Tugas masih terkunci. Tekan tombol Start terlebih dahulu di menu Task Ready.'
                    );
                    return;
                  }
                  setSelectedPickup(found);
                }}
              />
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar"
                className="lg:hidden inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </header>

          {toastMessage && (
            <div
              role="status"
              className={`fixed top-16 right-4 z-40 max-w-sm rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 shadow-lg print:hidden ${
                toastExiting ? 'ui-toast-exit' : 'ui-toast-enter'
              }`}
            >
              {toastMessage}
            </div>
          )}

          <main className="ui-page-enter flex-1 p-4 lg:p-8 max-w-[1440px] w-full mx-auto print:p-0 print:max-w-none">
            <div
              className={
                useDesktopSplitPanel ? 'flex items-start gap-5' : 'block'
              }
            >
              <div key={activeView} className="ui-tab-enter min-w-0 flex-1">
                <Suspense fallback={<WorkspaceSkeleton />}>
                {activeView === 'cs' && (
                  <CSWorkspace
                    currentUser={profile}
                    pickups={pickups}
                    couriers={staffAccounts}
                    savedCustomers={savedCustomers}
                    activeTaskCountByCourier={activeTaskCountByCourier}
                    hasMorePickups={hasMorePickups}
                    onLoadMorePickups={handleLoadMorePickups}
                    onSelectPickup={setSelectedPickup}
                    onRequestEdit={setEditTarget}
                    onOpenCustomerDirectory={
                      canManageCustomerDirectory(profile.role)
                        ? () => setActiveView('customers')
                        : undefined
                    }
                  />
                )}

                {activeView === 'pickup_list' &&
                  (profile.role === 'superadmin' ||
                    profile.role === 'atasan' ||
                    profile.role === 'admin' ||
                    profile.role === 'cs') && (
                    <PickupListWorkspace
                      currentUser={profile}
                      pickups={effectivePickups}
                      couriers={staffAccounts}
                      hasMorePickups={hasMorePickups}
                      onLoadMorePickups={handleLoadMorePickups}
                      onSelectPickup={setSelectedPickup}
                      onOpenCreateOrder={() => setActiveView('cs')}
                    />
                  )}

                {activeView === 'complaints' && canManagePickups && (
                  <ComplaintsWorkspace
                    currentUser={profile}
                    items={undeliveryItems}
                    hasMoreItems={hasMoreUndelivery}
                    onLoadMoreItems={handleLoadMoreUndelivery}
                    onNotify={showToast}
                  />
                )}

                {activeView === 'retur' && canAccessReturFeature(profile.role) && (
                  <ReturWorkspace
                    currentUser={profile}
                    returSellers={returSellers}
                    returReasons={returReasons}
                    onNotify={showToast}
                  />
                )}

                {activeView === 'customers' && canManageCustomerDirectory(profile.role) && (
                  <CustomerDirectoryWorkspace
                    currentUser={profile}
                    savedCustomers={savedCustomers}
                    hasMoreCustomers={hasMoreCustomers}
                    onLoadMoreCustomers={handleLoadMoreCustomers}
                    onNotify={showToast}
                  />
                )}

                {activeView === 'kurir' && (
                  <CourierMobilePWA
                    currentUser={profile}
                    courierIdentityKeys={courierIdentityKeys}
                    pickups={effectivePickups}
                    courierLocations={courierLocations}
                    loading={!pickupsLoaded}
                    onSelectPickup={setSelectedPickup}
                  />
                )}

                {activeView === 'admin' && (
                  <AdminMonitorWorkspace
                    pickups={effectivePickups}
                    couriers={staffAccounts}
                    courierLocations={courierLocations}
                    hasMorePickups={hasMorePickups}
                    onLoadMorePickups={handleLoadMorePickups}
                    onSelectPickup={setSelectedPickup}
                    onRequestEdit={setEditTarget}
                    onViewModeChange={setAdminViewMode}
                    onRequestReopen={
                      canReopenFailedPickups(profile.role)
                        ? (p) => {
                            setReopenError('');
                            setReopenTarget(p);
                          }
                        : undefined
                    }
                  />
                )}

                {activeView === 'atasan' && (
                  <AtasanDashboard
                    pickups={effectivePickups}
                    couriers={staffAccounts}
                    courierLocations={courierLocations}
                    hasMorePickups={hasMorePickups}
                    onLoadMorePickups={handleLoadMorePickups}
                    onSelectPickup={setSelectedPickup}
                    onRequestEdit={canManagePickups ? setEditTarget : undefined}
                    onRequestReopen={
                      canReopenFailedPickups(profile.role)
                        ? (p) => {
                            setReopenError('');
                            setReopenTarget(p);
                          }
                        : undefined
                    }
                    onOpenCreateOrder={
                      canManagePickups ? () => setActiveView('cs') : undefined
                    }
                  />
                )}

                {activeView === 'superadmin' && (
                  <SuperadminWorkspace
                    currentUser={profile}
                    staffAccounts={staffAccounts}
                  />
                )}
              </Suspense>
              </div>

              {useDesktopSplitPanel && activeSelectedPickup && (
                <aside className="hidden lg:block w-[420px] xl:w-[460px] shrink-0 sticky top-[4.5rem]">
                  <Suspense fallback={<ModalSkeleton />}>
                    <PickupDetailModal
                      variant="panel"
                      pickup={activeSelectedPickup}
                      currentUser={profile}
                      courierIdentityKeys={courierIdentityKeys}
                      requireShiftStartLocked={Boolean(
                        (isFieldAgentRole(profile.role) || activeView === 'kurir') &&
                          !isCourierShiftStarted
                      )}
                      onClose={() => setSelectedPickup(null)}
                      onOptimisticStatus={applyOptimisticPickupStatus}
                      onRollbackStatus={rollbackOptimisticPickupStatus}
                      onReopen={
                        canReopenFailedPickups(profile.role)
                          ? (p) => {
                              setReopenError('');
                              setReopenTarget(p);
                            }
                          : undefined
                      }
                      onSuccess={(msg) => {
                        showToast(msg);
                        setSelectedPickup(null);
                      }}
                      onEdit={
                        canManagePickups &&
                        (profile.role === 'atasan' ||
                          profile.role === 'admin' ||
                          profile.role === 'superadmin' ||
                          (activeSelectedPickup.status !== 'picked_up' &&
                            activeSelectedPickup.status !== 'failed'))
                          ? () => {
                              setEditTarget(activeSelectedPickup);
                              setSelectedPickup(null);
                            }
                          : undefined
                      }
                    />
                  </Suspense>
                </aside>
              )}
            </div>
          </main>
        </div>
      </div>

      <OfflineIndicator />
      <SWUpdateToast />

      {!useDesktopSplitPanel && activeSelectedPickup && (
        <Suspense fallback={<ModalSkeleton />}>
          <PickupDetailModal
            variant="modal"
            pickup={activeSelectedPickup}
            currentUser={profile}
            courierIdentityKeys={courierIdentityKeys}
            requireShiftStartLocked={Boolean(
              (isFieldAgentRole(profile.role) || activeView === 'kurir') && !isCourierShiftStarted
            )}
            onClose={() => setSelectedPickup(null)}
            onOptimisticStatus={applyOptimisticPickupStatus}
            onRollbackStatus={rollbackOptimisticPickupStatus}
            onReopen={
              canReopenFailedPickups(profile.role)
                ? (p) => {
                    setReopenError('');
                    setReopenTarget(p);
                  }
                : undefined
            }
            onSuccess={(msg) => {
              showToast(msg);
              setSelectedPickup(null);
            }}
            onEdit={
              canManagePickups &&
              (profile.role === 'atasan' ||
                profile.role === 'admin' ||
                profile.role === 'superadmin' ||
                (activeSelectedPickup.status !== 'picked_up' &&
                  activeSelectedPickup.status !== 'failed'))
                ? () => {
                    setEditTarget(activeSelectedPickup);
                    setSelectedPickup(null);
                  }
                : undefined
            }
          />
        </Suspense>
      )}

      {editTarget && (
        <Suspense fallback={<ModalSkeleton />}>
          <EditPickupModal
            pickup={editTarget}
            actor={profile}
            onClose={() => setEditTarget(null)}
            onSuccess={showToast}
          />
        </Suspense>
      )}

      {reopenTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 bg-amber-50/70 flex items-center gap-2.5">
              <RotateCcw className="w-4 h-4 text-amber-800 shrink-0" />
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Re-open Order Gagal Pickup
                </h3>
                <p className="text-[11px] font-mono text-slate-600">
                  {reopenTarget.ticketCode} · {reopenTarget.customerName}
                </p>
              </div>
            </div>
            <div className="p-5 space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Order ini akan dikembalikan ke status{' '}
                <strong className="text-slate-900">Menunggu Penugasan</strong> dan muncul kembali di{' '}
                <strong className="text-slate-900">Pickup List</strong> untuk ditugaskan ulang.
              </p>
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-red-900">
                <strong>Alasan Gagal Sebelumnya:</strong>{' '}
                {reopenTarget.failureReason || 'Gagal pickup sebelumnya'}
                <div className="text-[11px] text-red-700 mt-1">
                  Alasan ini tetap tersimpan permanen pada entri riwayat (audit log).
                </div>
              </div>
              {reopenError && (
                <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-[#C83232]">
                  {reopenError}
                </p>
              )}
            </div>
            <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end gap-2">
              <button
                type="button"
                disabled={reopening}
                onClick={() => {
                  setReopenTarget(null);
                  setReopenError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={reopening}
                onClick={handleConfirmReopen}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#0F3D4C] px-4 py-2 text-xs font-bold text-white hover:bg-[#0A2C37] disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {reopening ? 'Memproses...' : 'Ya, Re-open ke Pending'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
