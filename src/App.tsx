import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ArrowRightLeft,
  Bell,
  CheckCircle2,
  CloudOff,
  Copy,
  Edit3,
  Home,
  LayoutDashboard,
  Lock,
  LogOut,
  PieChart,
  Plane,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
  Wifi,
} from 'lucide-react';
import {
  CurrencyCode,
  DecryptedExpense,
  DecryptedSettlement,
  EncryptedExpenseData,
  ExpenseCategory,
  ExpenseGroup,
  GroupExpense,
  GroupKind,
  GroupMember,
  GroupSettlement,
  SettlementMethod,
  SimplifiedDebt,
  SplitType,
  UserAlert,
  UserProfile,
} from './types';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from './lib/firebase';
import {
  decryptPayload,
  encryptPayload,
  generateGroupKey,
  getGroupKeyLocally,
  importGroupKeyFromBase64,
  saveGroupKeyLocally,
} from './lib/crypto';
import {
  CATEGORY_LABELS,
  CURRENCY_LIST,
  convertCurrency,
  formatMoney,
} from './lib/currency';
import {
  aggregateCategorySpending,
  aggregateMonthlySpending,
  computeGroupBalances,
  simplifyDebts,
} from './lib/balances';
import { dispatchBrowserNotification } from './lib/notifications';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useTheme } from './hooks/useTheme';
import { AuthGate } from './components/AuthGate';
import { BiometricLockScreen } from './components/BiometricLockScreen';
import { AddExpenseSheet } from './components/AddExpenseSheet';
import { SettleUpModal } from './components/SettleUpModal';
import { CreateJoinGroupModal } from './components/CreateJoinGroupModal';
import { AlertsDrawer } from './components/AlertsDrawer';
import { AnalyticsReportsView } from './components/AnalyticsReportsView';
import { SecurityVaultView } from './components/SecurityVaultView';
import { DebtDistributionChart, MonthlySpendingChart } from './components/Charts';
import { PWAInstallButton } from './components/PWAInstallButton';

type WorkspaceTab = 'overview' | 'expenses' | 'analytics' | 'security';

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function makeInviteCode(name: string): string {
  const clean = name
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 4) || 'GRP';
  const rand = Math.random().toString(36).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return `${clean}-${rand}`;
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [vaultUnlocked, setVaultUnlocked] = useState(false);

  const { theme, setTheme } = useTheme();
  const isOnline = useOnlineStatus();

  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [groups, setGroups] = useState<ExpenseGroup[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [rawExpenses, setRawExpenses] = useState<GroupExpense[]>([]);
  const [decryptedExpenses, setDecryptedExpenses] = useState<DecryptedExpense[]>([]);
  const [rawSettlements, setRawSettlements] = useState<GroupSettlement[]>([]);
  const [decryptedSettlements, setDecryptedSettlements] = useState<DecryptedSettlement[]>([]);
  const [alerts, setAlerts] = useState<UserAlert[]>([]);
  const [hasPendingSync, setHasPendingSync] = useState(false);
  const [keyRefreshTick, setKeyRefreshTick] = useState(0);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ExpenseCategory>('all');
  const [showExpenseSheet, setShowExpenseSheet] = useState(false);
  const [editingExpense, setEditingExpense] = useState<DecryptedExpense | null>(null);
  const [settlingDebt, setSettlingDebt] = useState<SimplifiedDebt | null>(null);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [showAlertsDrawer, setShowAlertsDrawer] = useState(false);
  const [newCompanionName, setNewCompanionName] = useState('');
  const [newCompanionUpi, setNewCompanionUpi] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const searchInputRef = useRef<HTMLInputElement>(null);
  const firedBudgetAlertRef = useRef<Set<string>>(new Set());

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  useEffect(() => {
    testFirestoreConnection();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setVaultUnlocked(false);
        setGroups([]);
        setActiveGroupId(null);
        return;
      }

      const userRef = doc(db, 'users', user.uid);
      try {
        const snap = await getDoc(userRef);
        if (snap.exists()) {
          const data = snap.data() as UserProfile;
          setProfile(data);
          if (data.themePreference) setTheme(data.themePreference);
          if (!data.biometricEnabled || (!data.webauthnCredentialId && !data.pinHash)) {
            setVaultUnlocked(true);
          }
        } else {
          const fresh: UserProfile = {
            uid: user.uid,
            displayName: user.displayName || user.email?.split('@')[0] || 'Traveler',
            email: user.email || 'user@splitledger.app',
            defaultCurrency: 'INR',
            themePreference: 'system',
            biometricEnabled: false,
            notificationsEnabled: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, fresh);
          setProfile(fresh);
          setVaultUnlocked(true);
        }
      } catch (err) {
        if (err instanceof Error && err.message.toLowerCase().includes('permission')) {
          handleFirestoreError(err, OperationType.GET, `users/${user.uid}`);
        }
      }
    });
    return () => unsub();
  }, [setTheme]);

  // Real-time groups listener
  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(
      collection(db, 'groups'),
      where('memberUids', 'array-contains', firebaseUser.uid)
    );
    const unsub = onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snapshot) => {
        const list = snapshot.docs.map((d) => d.data() as ExpenseGroup);
        list.sort((a, b) => a.name.localeCompare(b.name));
        setGroups(list);
        setHasPendingSync(snapshot.metadata.hasPendingWrites);
        setActiveGroupId((prev) => {
          if (prev && list.some((g) => g.id === prev)) return prev;
          return list[0]?.id ?? null;
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'groups')
    );
    return () => unsub();
  }, [firebaseUser]);

  // Real-time alerts listener
  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(
      collection(db, 'users', firebaseUser.uid, 'alerts'),
      orderBy('createdAt', 'desc')
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setAlerts(snap.docs.map((d) => d.data() as UserAlert));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `users/${firebaseUser.uid}/alerts`)
    );
    return () => unsub();
  }, [firebaseUser]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  // Real-time active group subcollections
  useEffect(() => {
    if (!firebaseUser || !activeGroupId) {
      setMembers([]);
      setRawExpenses([]);
      setRawSettlements([]);
      return;
    }

    const membersQ = query(
      collection(db, 'groups', activeGroupId, 'members'),
      where('groupMemberUids', 'array-contains', firebaseUser.uid)
    );
    const expensesQ = query(
      collection(db, 'groups', activeGroupId, 'expenses'),
      where('groupMemberUids', 'array-contains', firebaseUser.uid)
    );
    const settlementsQ = query(
      collection(db, 'groups', activeGroupId, 'settlements'),
      where('groupMemberUids', 'array-contains', firebaseUser.uid)
    );

    const unsubM = onSnapshot(
      membersQ,
      (snap) => setMembers(snap.docs.map((d) => d.data() as GroupMember)),
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/members`)
    );

    const unsubE = onSnapshot(
      expensesQ,
      { includeMetadataChanges: true },
      (snap) => {
        setHasPendingSync(snap.metadata.hasPendingWrites);
        const items = snap.docs.map((d) => ({
          ...(d.data() as GroupExpense),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        items.sort((a, b) => b.expenseDate.localeCompare(a.expenseDate));
        setRawExpenses(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/expenses`)
    );

    const unsubS = onSnapshot(
      settlementsQ,
      { includeMetadataChanges: true },
      (snap) => {
        const items = snap.docs.map((d) => ({
          ...(d.data() as GroupSettlement),
          hasPendingWrites: d.metadata.hasPendingWrites,
        }));
        setRawSettlements(items);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `groups/${activeGroupId}/settlements`)
    );

    return () => {
      unsubM();
      unsubE();
      unsubS();
    };
  }, [firebaseUser, activeGroupId]);

  // Sync groupMemberUids if owner sees a new member joined via invite
  useEffect(() => {
    if (!firebaseUser || !activeGroup || activeGroup.ownerId !== firebaseUser.uid) return;
    const targetLen = activeGroup.memberUids.length;
    const staleMembers = members.filter((m) => m.groupMemberUids.length !== targetLen);
    const staleExpenses = rawExpenses.filter((e) => e.groupMemberUids.length !== targetLen);
    const staleSettlements = rawSettlements.filter((s) => s.groupMemberUids.length !== targetLen);

    if (staleMembers.length + staleExpenses.length + staleSettlements.length === 0) return;

    const batch = writeBatch(db);
    staleMembers.forEach((m) => {
      batch.update(doc(db, 'groups', activeGroup.id, 'members', m.id), {
        groupMemberUids: activeGroup.memberUids,
        updatedAt: serverTimestamp(),
      });
    });
    staleExpenses.forEach((e) => {
      batch.update(doc(db, 'groups', activeGroup.id, 'expenses', e.id), {
        groupMemberUids: activeGroup.memberUids,
        updatedAt: serverTimestamp(),
      });
    });
    staleSettlements.forEach((s) => {
      batch.update(doc(db, 'groups', activeGroup.id, 'settlements', s.id), {
        groupMemberUids: activeGroup.memberUids,
      });
    });
    batch.commit().catch(() => {});
  }, [firebaseUser, activeGroup, members, rawExpenses, rawSettlements]);

  // Decrypt expenses & settlements client-side with AES-256-GCM
  useEffect(() => {
    let active = true;
    async function runDecryption() {
      if (!activeGroupId) {
        if (active) {
          setDecryptedExpenses([]);
          setDecryptedSettlements([]);
        }
        return;
      }

      const rawKey = await getGroupKeyLocally(activeGroupId);
      let cryptoKey: CryptoKey | null = null;
      if (rawKey) {
        try {
          cryptoKey = (await importGroupKeyFromBase64(rawKey)).key;
        } catch {
          cryptoKey = null;
        }
      }

      const decExps: DecryptedExpense[] = await Promise.all(
        rawExpenses.map(async (exp) => {
          if (cryptoKey) {
            try {
              const plain = await decryptPayload<EncryptedExpenseData>(
                cryptoKey,
                exp.encryptedPayload,
                exp.encryptedIv
              );
              return {
                ...exp,
                title: plain.title || exp.fallbackTitle,
                notes: plain.notes,
                merchant: plain.merchant,
                isDecrypted: true,
              };
            } catch {
              // Key mismatch fallback
            }
          }
          return {
            ...exp,
            title: exp.fallbackTitle,
            isDecrypted: false,
          };
        })
      );

      const decSetts: DecryptedSettlement[] = await Promise.all(
        rawSettlements.map(async (st) => {
          if (cryptoKey && st.encryptedMemo && st.encryptedMemoIv) {
            try {
              const plain = await decryptPayload<{ memo: string }>(
                cryptoKey,
                st.encryptedMemo,
                st.encryptedMemoIv
              );
              return { ...st, memo: plain.memo };
            } catch {
              return st;
            }
          }
          return st;
        })
      );

      if (active) {
        setDecryptedExpenses(decExps);
        setDecryptedSettlements(decSetts);
      }
    }
    runDecryption();
    return () => {
      active = false;
    };
  }, [activeGroupId, rawExpenses, rawSettlements, keyRefreshTick]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT');

      if (e.key === 'Escape') {
        setShowExpenseSheet(false);
        setSettlingDebt(null);
        setShowGroupModal(false);
        setShowAlertsDrawer(false);
        return;
      }
      if (isTyping) return;
      if (e.key.toLowerCase() === 'n' && activeGroup) {
        e.preventDefault();
        setEditingExpense(null);
        setShowExpenseSheet(true);
      } else if (e.key === '/' && activeGroup) {
        e.preventDefault();
        setActiveTab('expenses');
        setTimeout(() => searchInputRef.current?.focus(), 60);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeGroup]);

  const accountCurrency: CurrencyCode = profile?.defaultCurrency || 'INR';

  const currentUserMember = useMemo(
    () => members.find((m) => m.uid === firebaseUser?.uid) || members[0],
    [members, firebaseUser]
  );

  const balances = useMemo(
    () => computeGroupBalances(members, decryptedExpenses, rawSettlements),
    [members, decryptedExpenses, rawSettlements]
  );

  const simplifiedDebts = useMemo(
    () => simplifyDebts(balances, members),
    [balances, members]
  );

  const totalGroupSpendBase = useMemo(
    () => decryptedExpenses.reduce((sum, e) => sum + e.baseAmount, 0),
    [decryptedExpenses]
  );

  // Automatic 80% / 100% Budget Threshold Alert Engine
  useEffect(() => {
    if (!firebaseUser || !activeGroup || activeGroup.budgetLimit <= 0) return;
    const ratio = totalGroupSpendBase / activeGroup.budgetLimit;
    const checkThreshold = async (threshold: 80 | 100, alertType: 'budget_80' | 'budget_100') => {
      const key = `${activeGroup.id}_${alertType}`;
      if (firedBudgetAlertRef.current.has(key)) return;
      const alreadyExists = alerts.some(
        (a) => a.groupId === activeGroup.id && a.alertType === alertType
      );
      if (alreadyExists) {
        firedBudgetAlertRef.current.add(key);
        return;
      }
      firedBudgetAlertRef.current.add(key);

      const alertId = makeId('alrt');
      const title =
        threshold === 100
          ? `${activeGroup.name} exceeded 100% of budget`
          : `${activeGroup.name} reached 80% of budget`;
      const message = `Total spend is ${formatMoney(
        totalGroupSpendBase,
        activeGroup.baseCurrency
      )} against your ${formatMoney(activeGroup.budgetLimit, activeGroup.baseCurrency)} cap.`;

      try {
        await setDoc(doc(db, 'users', firebaseUser.uid, 'alerts', alertId), {
          id: alertId,
          userId: firebaseUser.uid,
          groupId: activeGroup.id,
          alertType,
          title,
          message,
          read: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (profile?.notificationsEnabled) {
          dispatchBrowserNotification(title, message);
        }
      } catch {
        // Ignore offline/dup write
      }
    };

    if (ratio >= 1) {
      checkThreshold(100, 'budget_100');
    } else if (ratio >= 0.8) {
      checkThreshold(80, 'budget_80');
    }
  }, [firebaseUser, activeGroup, totalGroupSpendBase, alerts, profile?.notificationsEnabled]);

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  const handleUpdateProfile = async (patch: Partial<UserProfile>) => {
    if (!firebaseUser) return;
    const ref = doc(db, 'users', firebaseUser.uid);
    try {
      await updateDoc(ref, {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) => (prev ? { ...prev, ...patch } : prev));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
    }
  };

  const handleCreateGroup = async (payload: {
    name: string;
    kind: GroupKind;
    baseCurrency: CurrencyCode;
    budgetLimit: number;
    companions: string[];
  }) => {
    if (!firebaseUser || !profile) return;
    const groupId = makeId('grp');
    const inviteCode = makeInviteCode(payload.name);
    const { rawBase64, fingerprint } = await generateGroupKey();
    await saveGroupKeyLocally(groupId, rawBase64);

    const groupDoc: ExpenseGroup = {
      id: groupId,
      ownerId: firebaseUser.uid,
      memberUids: [firebaseUser.uid],
      kind: payload.kind,
      name: payload.name,
      baseCurrency: payload.baseCurrency,
      budgetLimit: payload.budgetLimit,
      inviteCode,
      keyFingerprint: fingerprint,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId), groupDoc);
    batch.set(doc(db, 'invites', inviteCode), {
      code: inviteCode,
      groupId,
      groupName: payload.name,
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
    });

    const ownerMemberId = makeId('mem');
    batch.set(doc(db, 'groups', groupId, 'members', ownerMemberId), {
      id: ownerMemberId,
      groupId,
      groupMemberUids: [firebaseUser.uid],
      uid: firebaseUser.uid,
      role: 'owner',
      displayName: profile.displayName,
      upiId: profile.upiId || '',
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    payload.companions.forEach((compName) => {
      const mId = makeId('mem');
      batch.set(doc(db, 'groups', groupId, 'members', mId), {
        id: mId,
        groupId,
        groupMemberUids: [firebaseUser.uid],
        uid: '',
        role: 'companion',
        displayName: compName,
        upiId: '',
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    try {
      await batch.commit();
      setActiveGroupId(groupId);
      setKeyRefreshTick((t) => t + 1);
      showToast(`Created encrypted group "${payload.name}"`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}`);
    }
  };

  const handleLoadGoaDemo = async () => {
    if (!firebaseUser || !profile) return;
    const groupId = makeId('grp');
    const inviteCode = makeInviteCode('GOA');
    const { key, rawBase64, fingerprint } = await generateGroupKey();
    await saveGroupKeyLocally(groupId, rawBase64);

    const ownerId = makeId('mem');
    const aaravId = makeId('mem');
    const meeraId = makeId('mem');
    const kabirId = makeId('mem');

    const batch = writeBatch(db);
    batch.set(doc(db, 'groups', groupId), {
      id: groupId,
      ownerId: firebaseUser.uid,
      memberUids: [firebaseUser.uid],
      kind: 'trip',
      name: 'Goa Coast Escape',
      baseCurrency: 'INR',
      budgetLimit: 45000,
      inviteCode,
      keyFingerprint: fingerprint,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'invites', inviteCode), {
      code: inviteCode,
      groupId,
      groupName: 'Goa Coast Escape',
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
    });

    const seedMembers = [
      { id: ownerId, uid: firebaseUser.uid, role: 'owner', name: profile.displayName, upi: profile.upiId || 'you@okaxis' },
      { id: aaravId, uid: '', role: 'companion', name: 'Aarav', upi: 'aarav@okicici' },
      { id: meeraId, uid: '', role: 'companion', name: 'Meera', upi: 'meera@ybl' },
      { id: kabirId, uid: '', role: 'companion', name: 'Kabir', upi: 'kabir@okhdfcbank' },
    ];
    for (const m of seedMembers) {
      batch.set(doc(db, 'groups', groupId, 'members', m.id), {
        id: m.id,
        groupId,
        groupMemberUids: [firebaseUser.uid],
        uid: m.uid,
        role: m.role,
        displayName: m.name,
        upiId: m.upi,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    const demoExpenses: {
      title: string;
      amount: number;
      currency: CurrencyCode;
      fx: number;
      paidBy: string;
      cat: ExpenseCategory;
      date: string;
      notes: string;
    }[] = [
      {
        title: 'Anjuna Beachfront Villa (3 Nights)',
        amount: 24000,
        currency: 'INR',
        fx: 1,
        paidBy: ownerId,
        cat: 'stay',
        date: '2026-10-18',
        notes: 'Split equally across all 4 guests',
      },
      {
        title: 'Thalassa Sunset Dinner',
        amount: 7600,
        currency: 'INR',
        fx: 1,
        paidBy: aaravId,
        cat: 'food',
        date: '2026-10-19',
        notes: 'Seafood platter and drinks',
      },
      {
        title: 'Duty-Free Lounge & Sim Cards',
        amount: 60,
        currency: 'USD',
        fx: 84.5,
        paidBy: ownerId,
        cat: 'shopping',
        date: '2026-11-02',
        notes: 'Logged in USD, converted to INR',
      },
      {
        title: 'Scooters & Fuel (4 Days)',
        amount: 4800,
        currency: 'INR',
        fx: 1,
        paidBy: meeraId,
        cat: 'transport',
        date: '2026-11-10',
        notes: '4 Activas from Vagator rental',
      },
    ];

    for (const item of demoExpenses) {
      const expId = makeId('exp');
      const each = Number((item.amount / 4).toFixed(2));
      const enc = await encryptPayload<EncryptedExpenseData>(key, {
        title: item.title,
        notes: item.notes,
      });
      batch.set(doc(db, 'groups', groupId, 'expenses', expId), {
        id: expId,
        groupId,
        groupMemberUids: [firebaseUser.uid],
        amount: item.amount,
        currency: item.currency,
        fxRateToBase: item.fx,
        baseAmount: Number((item.amount * item.fx).toFixed(2)),
        paidByMemberId: item.paidBy,
        splitType: 'equal',
        splits: {
          [ownerId]: each,
          [aaravId]: each,
          [meeraId]: each,
          [kabirId]: each,
        },
        category: item.cat,
        expenseDate: item.date,
        encryptedPayload: enc.ciphertext,
        encryptedIv: enc.iv,
        fallbackTitle: item.title,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
      setActiveGroupId(groupId);
      setKeyRefreshTick((t) => t + 1);
      showToast('Loaded encrypted Goa Coast Escape trip');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `groups/${groupId}`);
    }
  };

  const handleJoinGroup = async (inviteCode: string, optionalKey?: string) => {
    if (!firebaseUser || !profile) return;
    const invRef = doc(db, 'invites', inviteCode);
    const invSnap = await getDoc(invRef);
    if (!invSnap.exists()) {
      throw new Error('Invite code not found. Double-check the code with the group creator.');
    }
    const { groupId, groupName } = invSnap.data() as { groupId: string; groupName: string };

    if (optionalKey) {
      await importGroupKeyFromBase64(optionalKey);
      await saveGroupKeyLocally(groupId, optionalKey);
    }

    await updateDoc(doc(db, 'groups', groupId), {
      memberUids: arrayUnion(firebaseUser.uid),
      updatedAt: serverTimestamp(),
    });

    const memberId = makeId('mem');
    await setDoc(doc(db, 'groups', groupId, 'members', memberId), {
      id: memberId,
      groupId,
      groupMemberUids: [firebaseUser.uid],
      uid: firebaseUser.uid,
      role: 'member',
      displayName: profile.displayName,
      upiId: profile.upiId || '',
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    setActiveGroupId(groupId);
    setKeyRefreshTick((t) => t + 1);
    showToast(`Joined "${groupName}"`);
  };

  const handleAddCompanion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeGroup || !newCompanionName.trim()) return;
    const mId = makeId('mem');
    try {
      await setDoc(doc(db, 'groups', activeGroup.id, 'members', mId), {
        id: mId,
        groupId: activeGroup.id,
        groupMemberUids: activeGroup.memberUids,
        uid: '',
        role: 'companion',
        displayName: newCompanionName.trim(),
        upiId: newCompanionUpi.trim(),
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNewCompanionName('');
      setNewCompanionUpi('');
      showToast('Added group companion');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `groups/${activeGroup.id}/members/${mId}`);
    }
  };

  const handleSaveExpense = async (payload: {
    id?: string;
    title: string;
    amount: number;
    currency: CurrencyCode;
    fxRateToBase: number;
    baseAmount: number;
    paidByMemberId: string;
    splitType: SplitType;
    splits: Record<string, number>;
    category: ExpenseCategory;
    expenseDate: string;
    notes: string;
  }) => {
    if (!firebaseUser || !activeGroup) return;
    let rawKey = await getGroupKeyLocally(activeGroup.id);
    if (!rawKey) {
      const gen = await generateGroupKey();
      rawKey = gen.rawBase64;
      await saveGroupKeyLocally(activeGroup.id, rawKey);
    }
    const { key } = await importGroupKeyFromBase64(rawKey);
    const enc = await encryptPayload<EncryptedExpenseData>(key, {
      title: payload.title,
      notes: payload.notes,
    });

    const expId = payload.id || makeId('exp');
    const expRef = doc(db, 'groups', activeGroup.id, 'expenses', expId);

    try {
      if (payload.id) {
        await updateDoc(expRef, {
          amount: payload.amount,
          currency: payload.currency,
          fxRateToBase: payload.fxRateToBase,
          baseAmount: payload.baseAmount,
          paidByMemberId: payload.paidByMemberId,
          splitType: payload.splitType,
          splits: payload.splits,
          category: payload.category,
          expenseDate: payload.expenseDate,
          encryptedPayload: enc.ciphertext,
          encryptedIv: enc.iv,
          fallbackTitle: payload.title.slice(0, 120),
          groupMemberUids: activeGroup.memberUids,
          updatedAt: serverTimestamp(),
        });
        showToast('Updated encrypted expense');
      } else {
        await setDoc(expRef, {
          id: expId,
          groupId: activeGroup.id,
          groupMemberUids: activeGroup.memberUids,
          amount: payload.amount,
          currency: payload.currency,
          fxRateToBase: payload.fxRateToBase,
          baseAmount: payload.baseAmount,
          paidByMemberId: payload.paidByMemberId,
          splitType: payload.splitType,
          splits: payload.splits,
          category: payload.category,
          expenseDate: payload.expenseDate,
          encryptedPayload: enc.ciphertext,
          encryptedIv: enc.iv,
          fallbackTitle: payload.title.slice(0, 120),
          createdBy: firebaseUser.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        showToast(isOnline ? 'Saved & synced encrypted expense' : 'Saved offline — queued for sync');
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `groups/${activeGroup.id}/expenses/${expId}`);
    }
  };

  const handleDeleteExpense = async (expenseId: string) => {
    if (!activeGroup) return;
    try {
      await deleteDoc(doc(db, 'groups', activeGroup.id, 'expenses', expenseId));
      showToast('Expense removed');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `groups/${activeGroup.id}/expenses/${expenseId}`);
    }
  };

  const handleConfirmSettlement = async (payload: {
    fromMemberId: string;
    toMemberId: string;
    amount: number;
    currency: CurrencyCode;
    fxRateToBase: number;
    baseAmount: number;
    method: SettlementMethod;
    transactionRef: string;
    memo: string;
  }) => {
    if (!firebaseUser || !activeGroup) return;
    const rawKey = await getGroupKeyLocally(activeGroup.id);
    let encryptedMemo = '';
    let encryptedMemoIv = '';
    if (rawKey) {
      const { key } = await importGroupKeyFromBase64(rawKey);
      const enc = await encryptPayload(key, { memo: payload.memo });
      encryptedMemo = enc.ciphertext;
      encryptedMemoIv = enc.iv;
    }

    const stId = makeId('stl');
    try {
      await setDoc(doc(db, 'groups', activeGroup.id, 'settlements', stId), {
        id: stId,
        groupId: activeGroup.id,
        groupMemberUids: activeGroup.memberUids,
        fromMemberId: payload.fromMemberId,
        toMemberId: payload.toMemberId,
        amount: payload.amount,
        currency: payload.currency,
        fxRateToBase: payload.fxRateToBase,
        baseAmount: payload.baseAmount,
        method: payload.method,
        status: 'completed',
        transactionRef: payload.transactionRef,
        ...(encryptedMemo ? { encryptedMemo, encryptedMemoIv } : {}),
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
      });
      showToast('Settlement recorded');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `groups/${activeGroup.id}/settlements/${stId}`);
    }
  };

  const handleMarkAlertRead = async (alertId: string) => {
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid, 'alerts', alertId), {
        read: true,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}/alerts/${alertId}`);
    }
  };

  const handleSendDebtReminder = async () => {
    if (!firebaseUser || !activeGroup) return;
    const firstDebt = simplifiedDebts[0];
    const alertId = makeId('alrt');
    const title = firstDebt
      ? `Pending debt in ${activeGroup.name}`
      : `${activeGroup.name} balances are settled`;
    const message = firstDebt
      ? `${firstDebt.fromName} owes ${firstDebt.toName} ${formatMoney(
          convertCurrency(firstDebt.amountBase, activeGroup.baseCurrency, accountCurrency),
          accountCurrency
        )}.`
      : 'All group members are currently squared up.';

    try {
      await setDoc(doc(db, 'users', firebaseUser.uid, 'alerts', alertId), {
        id: alertId,
        userId: firebaseUser.uid,
        groupId: activeGroup.id,
        alertType: 'pending_debt',
        title,
        message,
        read: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const pushed = await dispatchBrowserNotification(title, message);
      showToast(pushed ? 'Push notification sent' : 'Added reminder to Alerts Drawer');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${firebaseUser.uid}/alerts/${alertId}`);
    }
  };

  const filteredExpenses = useMemo(() => {
    return decryptedExpenses.filter((exp) => {
      if (categoryFilter !== 'all' && exp.category !== categoryFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchTitle = exp.title.toLowerCase().includes(q);
        const matchNote = (exp.notes || '').toLowerCase().includes(q);
        const matchCat = CATEGORY_LABELS[exp.category].toLowerCase().includes(q);
        return matchTitle || matchNote || matchCat;
      }
      return true;
    });
  }, [decryptedExpenses, categoryFilter, searchQuery]);

  const unreadAlertCount = useMemo(() => alerts.filter((a) => !a.read).length, [alerts]);
  const memberLookup = useMemo(() => new Map(members.map((m) => [m.id, m.displayName])), [members]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-[#090D16]">
        <div className="w-8 h-8 rounded-full border-2 border-emerald-600 border-t-transparent animate-spin" />
      </div>
    );
  }

  if (!firebaseUser || !profile) {
    return (
      <AuthGate
        onSignIn={handleGoogleSignIn}
        theme={theme}
        onThemeChange={setTheme}
        error={authError}
      />
    );
  }

  if (!vaultUnlocked && profile.biometricEnabled && (profile.webauthnCredentialId || profile.pinHash)) {
    return (
      <BiometricLockScreen
        uid={firebaseUser.uid}
        userName={profile.displayName}
        webauthnCredentialId={profile.webauthnCredentialId}
        pinHash={profile.pinHash}
        onUnlock={() => setVaultUnlocked(true)}
        onSignOut={() => signOut(auth)}
      />
    );
  }

  const myBalance = balances.find((b) => b.memberId === currentUserMember?.id);
  const myNetDisplay = activeGroup && myBalance
    ? convertCurrency(myBalance.netBalanceBase, activeGroup.baseCurrency, accountCurrency)
    : 0;
  const totalSpendDisplay = activeGroup
    ? convertCurrency(totalGroupSpendBase, activeGroup.baseCurrency, accountCurrency)
    : 0;
  const budgetDisplay = activeGroup
    ? convertCurrency(activeGroup.budgetLimit, activeGroup.baseCurrency, accountCurrency)
    : 0;

  const navItems: { id: WorkspaceTab; label: string; Icon: React.FC<{ className?: string }> }[] = [
    { id: 'overview', label: 'Overview', Icon: LayoutDashboard },
    { id: 'expenses', label: 'Expenses', Icon: Receipt },
    { id: 'analytics', label: 'Analytics', Icon: PieChart },
    { id: 'security', label: 'Security', Icon: Shield },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {/* Desktop Top Bar (Strict 3-Zone Contract) */}
      <header className="hidden lg:flex items-center justify-between gap-8 px-6 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md sticky top-0 z-30 no-print">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('overview');
          }}
          className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
        >
          SplitLedger
        </a>

        <nav className="flex items-center gap-6" aria-label="Primary workspace navigation">
          {navItems.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`text-sm font-medium whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                activeTab === id
                  ? 'border-emerald-600 text-slate-900 dark:text-white'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            disabled={!activeGroup}
            onClick={() => {
              setEditingExpense(null);
              setShowExpenseSheet(true);
            }}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Expense</span>
          </button>
        </div>
      </header>

      {/* Mobile Compact Header (< 1024px) */}
      <header className="lg:hidden sticky top-0 z-30 h-13 px-4 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/90 backdrop-blur-md no-print">
        <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
          SplitLedger
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowAlertsDrawer(true)}
            className="relative min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 cursor-pointer"
            aria-label="Open notifications"
          >
            <Bell className="w-5 h-5" />
            {unreadAlertCount > 0 && (
              <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-600" />
            )}
          </button>
          {activeGroup && (
            <button
              type="button"
              onClick={() => {
                setEditingExpense(null);
                setShowExpenseSheet(true);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Expense</span>
            </button>
          )}
        </div>
      </header>

      <div className="flex-1 max-w-7xl w-full mx-auto flex flex-col lg:flex-row">
        {/* Desktop Sidebar */}
        <aside className="hidden lg:flex lg:w-64 lg:shrink-0 flex-col justify-between border-r border-slate-200 dark:border-slate-800 bg-white/50 dark:bg-slate-950/40 p-5 space-y-6 no-print">
          <div className="space-y-6">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                  Trips &amp; Households
                </span>
                <button
                  type="button"
                  onClick={() => setShowGroupModal(true)}
                  className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>New</span>
                </button>
              </div>

              <div className="space-y-1">
                {groups.map((grp) => {
                  const isActive = grp.id === activeGroupId;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => setActiveGroupId(grp.id)}
                      className={`w-full px-3 py-2.5 rounded-xl text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-900'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-900 border border-transparent'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        {grp.kind === 'trip' ? (
                          <Plane className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Home className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                        )}
                        <span className="text-xs font-medium truncate">{grp.name}</span>
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {grp.baseCurrency}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {activeGroup && (
              <div className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                    Invite Code
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(activeGroup.inviteCode);
                      setCopiedInvite(true);
                      setTimeout(() => setCopiedInvite(false), 1800);
                    }}
                    className="text-xs font-mono font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1 cursor-pointer"
                  >
                    <span>{activeGroup.inviteCode}</span>
                    {copiedInvite ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {members.length} members · Share code &amp; group key in Security to sync encrypted notes.
                </p>
              </div>
            )}
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <PWAInstallButton compact />

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
              <span className="flex items-center gap-1.5">
                {!isOnline ? (
                  <>
                    <CloudOff className="w-3.5 h-3.5 text-amber-500" />
                    <span>Offline Queue</span>
                  </>
                ) : hasPendingSync ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 text-emerald-500 animate-spin" />
                    <span>Syncing...</span>
                  </>
                ) : (
                  <>
                    <Wifi className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>Synced Live</span>
                  </>
                )}
              </span>

              <button
                type="button"
                onClick={() => signOut(auth)}
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center gap-1 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        </aside>

        {/* Main Workspace Canvas */}
        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 pb-24 lg:pb-10 space-y-6">
          {/* Workspace Context Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800 no-print">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="lg:hidden flex items-center gap-2">
                <select
                  aria-label="Select group or trip"
                  value={activeGroupId || ''}
                  onChange={(e) => setActiveGroupId(e.target.value)}
                  className="min-h-[40px] max-w-[180px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium truncate"
                >
                  {groups.length === 0 ? (
                    <option value="">No Groups</option>
                  ) : (
                    groups.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={() => setShowGroupModal(true)}
                  className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs font-medium cursor-pointer"
                >
                  + Group
                </button>
              </div>

              <div className="hidden lg:block">
                <h1 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {activeGroup ? activeGroup.name : 'Welcome to SplitLedger'}
                </h1>
                {activeGroup && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeGroup.kind === 'trip' ? 'Trip Ledger' : 'Household Ledger'} · Base{' '}
                    {activeGroup.baseCurrency} · AES-256-GCM Protected
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="global-currency" className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                Display Currency
              </label>
              <select
                id="global-currency"
                value={accountCurrency}
                onChange={(e) =>
                  handleUpdateProfile({ defaultCurrency: e.target.value as CurrencyCode })
                }
                className="min-h-[40px] px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 font-mono text-xs font-medium cursor-pointer"
              >
                {CURRENCY_LIST.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} ({c.symbol})
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowAlertsDrawer(true)}
                className="hidden lg:flex relative min-h-[40px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Bell className="w-3.5 h-3.5" />
                <span>Alerts</span>
                {unreadAlertCount > 0 && (
                  <span className="font-mono text-[11px] font-bold text-red-600 dark:text-red-400">
                    ({unreadAlertCount})
                  </span>
                )}
              </button>
            </div>
          </div>

          {/* Empty State if user has no groups */}
          {!activeGroup && activeTab !== 'security' && (
            <div className="p-8 sm:p-12 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center max-w-xl mx-auto space-y-5">
              <div className="w-12 h-12 mx-auto rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-900 flex items-center justify-center text-emerald-600 dark:text-emerald-400">
                <Users className="w-6 h-6" />
              </div>
              <div className="space-y-1.5">
                <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Create your first trip or household ledger
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Start tracking shared INR and multi-currency expenses with AES-256-GCM encryption and real-time debt simplification.
                </p>
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowGroupModal(true)}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create or Join Group</span>
                </button>
                <button
                  type="button"
                  onClick={handleLoadGoaDemo}
                  className="w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm font-medium flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  <span>Load Sample Goa Trip (INR + USD)</span>
                </button>
              </div>
            </div>
          )}

          {/* OVERVIEW TAB */}
          {activeGroup && activeTab === 'overview' && (
            <div className="space-y-6">
              {/* Top KPI Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Your Net Position
                  </p>
                  <p
                    className={`font-mono text-2xl font-bold mt-1.5 ${
                      myNetDisplay > 0.01
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : myNetDisplay < -0.01
                        ? 'text-red-600 dark:text-red-400'
                        : 'text-slate-900 dark:text-white'
                    }`}
                  >
                    {myNetDisplay >= 0 ? '+' : '-'}
                    {formatMoney(Math.abs(myNetDisplay), accountCurrency)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {myNetDisplay > 0.01
                      ? 'You are owed by the group'
                      : myNetDisplay < -0.01
                      ? 'You owe toward group balances'
                      : 'All squared up'}
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Total Group Spend
                  </p>
                  <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                    {formatMoney(totalSpendDisplay, accountCurrency)}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {decryptedExpenses.length} expenses · {rawSettlements.length} settlements
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Group Budget Cap
                  </p>
                  <p className="font-mono text-2xl font-bold text-slate-900 dark:text-white mt-1.5">
                    {budgetDisplay > 0 ? formatMoney(budgetDisplay, accountCurrency) : 'No Cap'}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    {budgetDisplay > 0
                      ? `${Math.round((totalSpendDisplay / budgetDisplay) * 100)}% utilized`
                      : 'Set a budget limit in group settings'}
                  </p>
                </div>
              </div>

              {/* Simplified Debts + Payment Gateway Settle Up */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-7 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                        Simplified Trip Settlements
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Minimum transfers calculated in real time across {members.length} members
                      </p>
                    </div>
                    <ArrowRightLeft className="w-4 h-4 text-slate-400" />
                  </div>

                  {simplifiedDebts.length === 0 ? (
                    <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                      Everyone is settled up. Log a new expense to update balances.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {simplifiedDebts.map((debt) => {
                        const amtDisplay = convertCurrency(
                          debt.amountBase,
                          activeGroup.baseCurrency,
                          accountCurrency
                        );
                        return (
                          <div
                            key={`${debt.fromMemberId}-${debt.toMemberId}`}
                            className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-slate-900 dark:text-white">
                                <span className="font-semibold">{debt.fromName}</span> owes{' '}
                                <span className="font-semibold">{debt.toName}</span>
                              </p>
                              <p className="font-mono text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {formatMoney(amtDisplay, accountCurrency)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSettlingDebt(debt)}
                              className="min-h-[40px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-emerald-600 hover:bg-slate-800 dark:hover:bg-emerald-700 text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                            >
                              Settle via UPI / Gateway
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Group Companions & Debt Distribution */}
                <section className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-5">
                  <div>
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Member Balance Distribution
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Net surplus or deficit per participant
                    </p>
                  </div>

                  <DebtDistributionChart
                    balances={balances}
                    groupCurrency={activeGroup.baseCurrency}
                    displayCurrency={accountCurrency}
                  />

                  <form
                    onSubmit={handleAddCompanion}
                    className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
                  >
                    <p className="text-xs font-medium text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Add Trip Companion</span>
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newCompanionName}
                        onChange={(e) => setNewCompanionName(e.target.value)}
                        placeholder="Friend name"
                        className="flex-1 min-w-0 min-h-[40px] px-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs"
                      />
                      <input
                        type="text"
                        value={newCompanionUpi}
                        onChange={(e) => setNewCompanionUpi(e.target.value)}
                        placeholder="UPI ID (opt)"
                        className="w-28 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-xs"
                      />
                      <button
                        type="submit"
                        className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium cursor-pointer shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </form>
                </section>
              </div>

              {/* Monthly Trend Preview + Recent Transactions */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Monthly Spending Pattern
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('analytics')}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Full Report
                    </button>
                  </div>
                  <MonthlySpendingChart
                    data={aggregateMonthlySpending(
                      decryptedExpenses,
                      activeGroup.baseCurrency,
                      accountCurrency
                    )}
                    currency={accountCurrency}
                  />
                </section>

                <section className="lg:col-span-6 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                      Recent Activity
                    </h2>
                    <button
                      type="button"
                      onClick={() => setActiveTab('expenses')}
                      className="text-xs font-medium text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>

                  {decryptedExpenses.length === 0 ? (
                    <div className="py-8 text-center space-y-3">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        No expenses logged in {activeGroup.name} yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingExpense(null);
                          setShowExpenseSheet(true);
                        }}
                        className="min-h-[40px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium cursor-pointer"
                      >
                        Log First Expense
                      </button>
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {decryptedExpenses.slice(0, 5).map((exp) => (
                        <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                              {exp.isDecrypted && (
                                <Lock className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                              )}
                              <span className="truncate">{exp.title}</span>
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                              {memberLookup.get(exp.paidByMemberId) || 'Member'} paid ·{' '}
                              {CATEGORY_LABELS[exp.category]} · {exp.expenseDate}
                            </p>
                          </div>
                          <div className="text-right shrink-0">
                            <p className="font-mono text-sm font-semibold text-slate-900 dark:text-white">
                              {formatMoney(
                                convertCurrency(
                                  exp.baseAmount,
                                  activeGroup.baseCurrency,
                                  accountCurrency
                                ),
                                accountCurrency
                              )}
                            </p>
                            {exp.currency !== accountCurrency && (
                              <p className="font-mono text-[11px] text-slate-400">
                                {formatMoney(exp.amount, exp.currency)}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* EXPENSES TAB */}
          {activeGroup && activeTab === 'expenses' && (
            <div className="space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-md">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search encrypted expenses... (press /)"
                    className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <select
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value as 'all' | ExpenseCategory)}
                  aria-label="Filter by expense category"
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs font-medium"
                >
                  <option value="all">All Categories</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
                {filteredExpenses.length === 0 ? (
                  <div className="p-10 text-center space-y-3">
                    <p className="text-sm text-slate-500 dark:text-slate-400">
                      No expenses found matching your filter.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingExpense(null);
                        setShowExpenseSheet(true);
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-medium cursor-pointer"
                    >
                      Log Expense
                    </button>
                  </div>
                ) : (
                  filteredExpenses.map((exp) => (
                    <div
                      key={exp.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <Lock
                            className={`w-3.5 h-3.5 shrink-0 ${
                              exp.isDecrypted
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-500'
                            }`}
                          />
                          <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                            {exp.title}
                          </p>
                          {exp.hasPendingWrites && (
                            <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                              · Queued
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {exp.expenseDate} · {CATEGORY_LABELS[exp.category]} · Paid by{' '}
                          {memberLookup.get(exp.paidByMemberId) || 'Member'} · Split {exp.splitType}
                        </p>
                        {exp.notes && (
                          <p className="text-xs text-slate-600 dark:text-slate-400 italic">
                            {exp.notes}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0">
                        <div className="sm:text-right">
                          <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                            {formatMoney(
                              convertCurrency(
                                exp.baseAmount,
                                activeGroup.baseCurrency,
                                accountCurrency
                              ),
                              accountCurrency
                            )}
                          </p>
                          {exp.currency !== accountCurrency && (
                            <p className="font-mono text-[11px] text-slate-400">
                              Orig: {formatMoney(exp.amount, exp.currency)}
                            </p>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingExpense(exp);
                              setShowExpenseSheet(true);
                            }}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            aria-label="Edit expense"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteExpense(exp.id)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-600 cursor-pointer"
                            aria-label="Delete expense"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>

              {decryptedSettlements.length > 0 && (
                <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
                  <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                    Recorded Gateway &amp; UPI Settlements
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {decryptedSettlements.map((st) => (
                      <div key={st.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-medium text-slate-800 dark:text-slate-200">
                            {memberLookup.get(st.fromMemberId) || 'Member'} paid{' '}
                            {memberLookup.get(st.toMemberId) || 'Member'}
                          </p>
                          <p className="font-mono text-[11px] text-slate-500 mt-0.5">
                            {st.method} · Ref: {st.transactionRef}
                            {st.memo ? ` · ${st.memo}` : ''}
                          </p>
                        </div>
                        <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                          {formatMoney(
                            convertCurrency(st.baseAmount, activeGroup.baseCurrency, accountCurrency),
                            accountCurrency
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ANALYTICS TAB */}
          {activeGroup && activeTab === 'analytics' && (
            <AnalyticsReportsView
              group={activeGroup}
              members={members}
              expenses={decryptedExpenses}
              balances={balances}
              reportCurrency={accountCurrency}
            />
          )}

          {/* SECURITY & SETTINGS TAB */}
          {activeTab === 'security' && (
            <SecurityVaultView
              profile={profile}
              activeGroup={activeGroup}
              theme={theme}
              onThemeChange={setTheme}
              onUpdateProfile={handleUpdateProfile}
              onLockNow={() => setVaultUnlocked(false)}
              onKeyImported={() => setKeyRefreshTick((t) => t + 1)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Thumb-Zone Navigation (< 1024px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe bg-white/95 dark:bg-slate-950/95 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 grid grid-cols-4 items-center no-print"
      >
        {navItems.map(({ id, label, Icon }) => {
          const isActive = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`h-full flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                isActive
                  ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px] tracking-tight">{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Modals & Sheets */}
      {activeGroup && (
        <AddExpenseSheet
          open={showExpenseSheet}
          onClose={() => {
            setShowExpenseSheet(false);
            setEditingExpense(null);
          }}
          groupCurrency={activeGroup.baseCurrency}
          members={members}
          currentUserMemberId={currentUserMember?.id || ''}
          editingExpense={editingExpense}
          onSubmit={handleSaveExpense}
        />
      )}

      {activeGroup && (
        <SettleUpModal
          open={!!settlingDebt}
          onClose={() => setSettlingDebt(null)}
          debt={settlingDebt}
          groupName={activeGroup.name}
          groupCurrency={activeGroup.baseCurrency}
          onConfirmSettlement={handleConfirmSettlement}
        />
      )}

      <CreateJoinGroupModal
        open={showGroupModal}
        onClose={() => setShowGroupModal(false)}
        defaultCurrency={accountCurrency}
        onCreateGroup={handleCreateGroup}
        onJoinGroup={handleJoinGroup}
      />

      <AlertsDrawer
        open={showAlertsDrawer}
        onClose={() => setShowAlertsDrawer(false)}
        alerts={alerts}
        onMarkRead={handleMarkAlertRead}
        onSendDebtReminder={handleSendDebtReminder}
      />

      {/* Offline / Toast Feedback */}
      {!isOnline && (
        <div className="fixed bottom-16 lg:bottom-4 left-4 z-40 px-3.5 py-2 rounded-xl bg-amber-600 text-white text-xs font-medium shadow-lg flex items-center gap-2 no-print">
          <CloudOff className="w-4 h-4 shrink-0" />
          <span>Offline Traveler Mode — Changes queue locally &amp; sync on reconnect</span>
        </div>
      )}

      {toastMsg && (
        <div className="fixed bottom-16 lg:bottom-4 right-4 z-50 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-xs font-medium shadow-lg border border-slate-700 no-print">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
