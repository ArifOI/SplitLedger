export type CurrencyCode = 'INR' | 'USD' | 'EUR' | 'GBP' | 'JPY' | 'AED' | 'THB' | 'SGD';

export type ExpenseCategory =
  | 'stay'
  | 'food'
  | 'transport'
  | 'utilities'
  | 'groceries'
  | 'activities'
  | 'shopping'
  | 'other';

export type SplitType = 'equal' | 'exact' | 'percent' | 'shares';

export type SettlementMethod = 'upi_qr' | 'razorpay_sim' | 'stripe_sim' | 'cash';

export type ThemePreference = 'system' | 'light' | 'dark';

export type GroupKind = 'trip' | 'household' | 'direct';

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoUrl?: string;
  defaultCurrency: CurrencyCode;
  groupCurrencies?: Record<string, CurrencyCode>;
  pinnedGroupIds?: string[];
  themePreference: ThemePreference;
  biometricEnabled: boolean;
  expenseBiometricEnabled?: boolean;
  pinHash?: string;
  webauthnCredentialId?: string;
  keyringBackup?: string;
  notificationsEnabled: boolean;
  upiId?: string;
  phoneNumber?: string;
  phoneHash?: string;
  country?: string;
  onboardingCompleted?: boolean;
  tutorialSeen?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PhoneRegistryEntry {
  phoneHash: string;
  uid: string;
  maskedEmail: string;
  encryptedEmail: string;
  encryptedEmailIv: string;
  authMethod: 'google' | 'password';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FriendCard {
  uid: string;
  displayName: string;
  photoUrl?: string;
  upiId?: string;
  defaultCurrency: CurrencyCode;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ExpenseGroup {
  id: string;
  ownerId: string;
  ownerDisplayName?: string;
  peerDisplayName?: string;
  memberUids: string[];
  kind: GroupKind;
  name: string;
  tripDate?: string;
  archived?: boolean;
  encryptedMeta?: string;
  encryptedMetaIv?: string;
  baseCurrency: CurrencyCode;
  budgetLimit: number;
  inviteCode: string;
  keyFingerprint?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GroupMember {
  id: string;
  groupId: string;
  groupMemberUids: string[];
  uid: string;
  role: 'owner' | 'member' | 'companion';
  displayName: string;
  encryptedProfile?: string;
  encryptedProfileIv?: string;
  upiId?: string;
  photoUrl?: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface EncryptedExpenseData {
  title: string;
  notes?: string;
  merchant?: string;
}

export interface GroupExpense {
  id: string;
  groupId: string;
  groupMemberUids: string[];
  amount: number;
  currency: CurrencyCode;
  fxRateToBase: number;
  baseAmount: number;
  paidByMemberId: string;
  splitType: SplitType;
  splits: Record<string, number>;
  category: ExpenseCategory;
  expenseDate: string;
  title?: string;
  notes?: string;
  merchant?: string;
  encryptedPayload?: string;
  encryptedIv?: string;
  fallbackTitle: string;
  createdBy: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  hasPendingWrites?: boolean;
}

export interface DecryptedExpense extends GroupExpense {
  title: string;
  notes?: string;
  merchant?: string;
  isDecrypted: boolean;
}

export interface GroupSettlement {
  id: string;
  groupId: string;
  groupMemberUids: string[];
  fromMemberId: string;
  toMemberId: string;
  amount: number;
  currency: CurrencyCode;
  fxRateToBase: number;
  baseAmount: number;
  method: SettlementMethod;
  status: 'completed';
  transactionRef: string;
  memo?: string;
  encryptedMemo?: string;
  encryptedMemoIv?: string;
  createdBy: string;
  createdAt?: unknown;
  hasPendingWrites?: boolean;
}

export interface DecryptedSettlement extends GroupSettlement {
  memo?: string;
}

export interface UserAlert {
  id: string;
  userId: string;
  groupId: string;
  alertType:
    | 'budget_80'
    | 'budget_100'
    | 'pending_debt'
    | 'settlement_received'
    | 'new_expense'
    | 'friend_joined'
    | 'new_message';
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MemberBalance {
  memberId: string;
  displayName: string;
  paidBase: number;
  owedBase: number;
  settledPaidBase: number;
  settledReceivedBase: number;
  netBalanceBase: number;
}

export interface SimplifiedDebt {
  fromMemberId: string;
  fromName: string;
  toMemberId: string;
  toName: string;
  toUpiId?: string;
  amountBase: number;
}

export interface GroupMessage {
  id: string;
  groupId: string;
  groupMemberUids: string[];
  senderUid: string;
  senderName: string;
  text: string;
  sentAtMs: number;
  createdAt?: unknown;
  hasPendingWrites?: boolean;
}
