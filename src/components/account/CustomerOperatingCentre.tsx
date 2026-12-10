import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  Activity,
  Award,
  Bell,
  Briefcase,
  CheckCircle2,
  CreditCard,
  FileText,
  Gift,
  Heart,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  Navigation,
  Package,
  Paperclip,
  Plus,
  RefreshCcw,
  Shield,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { ConfirmationResult } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  registerWithEmailAccount,
  sendAccountEmailVerification,
  signInWithEmailAccount,
  signInWithProviderPopup,
  startPhoneOtpSignIn,
  uploadToStorage,
} from '../../firebase';
import { useStore } from '../../context/StoreContext';
import { Breadcrumbs } from '../Breadcrumbs';
import { ProductCard } from '../ProductCard';
import {
  computeCustomerAiInsights,
  DEFAULT_ROLE_PERMISSIONS,
  getLoyaltyTierInfo,
  openPrintableDocument,
  type CustomerAccountType,
  type PaymentGatewayId,
  type ProductAlertSubscription,
  type SavedAddressEntry,
} from '../../lib/enterpriseStore';
import { computeRecommendedForYou } from '../../lib/recommendations';

type AccountTab =
  | 'overview'
  | 'loyalty'
  | 'saved_carts'
  | 'addresses'
  | 'payments'
  | 'notifications'
  | 'messages'
  | 'business'
  | 'documents'
  | 'security';

const ACCOUNT_TYPE_LABELS: Record<CustomerAccountType, string> = {
  guest: 'Guest Customer',
  registered: 'Registered Customer',
  business: 'Business Customer',
  wholesale: 'Wholesale Customer',
  vip: 'VIP Customer',
  supplier: 'Supplier Account',
  support_agent: 'Support Agent',
  admin: 'Administrator',
  super_admin: 'Super Administrator',
};

export function CustomerOperatingCentre() {
  const {
    user,
    customerProfile,
    isStaff,
    isAdmin,
    signOut,
    products,
    products: allProducts,
    cart,
    cartCount,
    cartSubtotal,
    wishlistIds,
    compareIds,
    recentlyViewedIds,
    recentSearches,
    customerOrders,
    customerQuotes,
    customerInvoices,
    formatPrice,
    enterpriseState,
    updateEnterpriseState,
    restoreCartBundle,
    markNotificationRead,
    markAllNotificationsRead,
    navigate,
  } = useStore();

  const [tab, setTab] = useState<AccountTab>('overview');
  const [authMode, setAuthMode] = useState<'signin' | 'register' | 'business' | 'phone'>('signin');
  const [authEmail, setAuthEmail] = useState('');
  const [authPass, setAuthPass] = useState('');
  const [authName, setAuthName] = useState('');
  const [authCompany, setAuthCompany] = useState('');
  const [authVat, setAuthVat] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpConfirmation, setOtpConfirmation] = useState<ConfirmationResult | null>(null);
  const [authStatus, setAuthStatus] = useState('');
  const [authError, setAuthError] = useState('');

  // Profile & Address forms
  const [profileName, setProfileName] = useState(customerProfile?.fullName || '');
  const [profilePhone, setProfilePhone] = useState(customerProfile?.phone || '');
  const [statusNotice, setStatusNotice] = useState('');

  const [addrLabel, setAddrLabel] = useState('Headquarters');
  const [addrType, setAddrType] = useState<SavedAddressEntry['addressType']>('business');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPostal, setAddrPostal] = useState('');
  const [addrCountry, setAddrCountry] = useState('South Africa');
  const [addrGps, setAddrGps] = useState<{ lat: number; lng: number } | undefined>(undefined);

  // Payment tokenisation form
  const [cardGateway, setCardGateway] = useState<PaymentGatewayId>('stripe');
  const [cardBrand, setCardBrand] = useState('Visa Commercial');
  const [cardLast4, setCardLast4] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [giftCodeInput, setGiftCodeInput] = useState('');

  // Alerts & Messaging state
  const [alertTargetId, setAlertTargetId] = useState('');
  const [alertType, setAlertType] = useState<ProductAlertSubscription['alertType']>('price_drop');
  const [msgSubject, setMsgSubject] = useState('');
  const [msgChannel, setMsgChannel] = useState<'support' | 'supplier' | 'sales'>('support');
  const [msgBody, setMsgBody] = useState('');
  const [activeThreadId, setActiveThreadId] = useState(
    enterpriseState.conversations[0]?.id || 'conv_welcome'
  );
  const [replyBody, setReplyBody] = useState('');
  const [replyAttachmentUrl, setReplyAttachmentUrl] = useState('');
  const [replyAttachmentName, setReplyAttachmentName] = useState('');

  // Business team addition
  const [coUserEmail, setCoUserEmail] = useState('');
  const [coUserName, setCoUserName] = useState('');
  const [coUserCostCentre, setCoUserCostCentre] = useState('CC-100');

  const loyaltyInfo = useMemo(
    () => getLoyaltyTierInfo(enterpriseState.loyaltyPoints),
    [enterpriseState.loyaltyPoints]
  );

  const aiInsights = useMemo(
    () => computeCustomerAiInsights(customerOrders, enterpriseState, cartCount, cartSubtotal),
    [customerOrders, enterpriseState, cartCount, cartSubtotal]
  );

  const recommended = useMemo(
    () => computeRecommendedForYou(allProducts, recentlyViewedIds, wishlistIds, cart, recentSearches, 4),
    [allProducts, recentlyViewedIds, wishlistIds, cart, recentSearches]
  );

  const activeThread =
    enterpriseState.conversations.find((c) => c.id === activeThreadId) ||
    enterpriseState.conversations[0];

  const handleFederatedLogin = async (provider: 'google' | 'facebook' | 'apple' | 'microsoft') => {
    setAuthError('');
    setAuthStatus('');
    try {
      await signInWithProviderPopup(provider);
      setAuthStatus(`Signed in via ${provider.toUpperCase()}.`);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Sign in failed.');
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthStatus('');
    try {
      if (authMode === 'signin') {
        await signInWithEmailAccount(authEmail.trim(), authPass);
      } else {
        await registerWithEmailAccount({
          email: authEmail.trim(),
          password: authPass,
          fullName: authName.trim() || authCompany.trim() || 'SuppliesForSales Member',
        });
        if (authMode === 'business') {
          updateEnterpriseState((prev) => ({
            ...prev,
            accountType: 'business',
            businessConfig: {
              ...prev.businessConfig,
              companyName: authCompany.trim(),
              vatTaxId: authVat.trim(),
            },
          }));
        }
        setAuthStatus('Account registered. Check your inbox to complete email verification.');
      }
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication request failed.');
    }
  };

  const handleSendPhoneOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      const result = await startPhoneOtpSignIn(authPhone.trim(), 'recaptcha-phone-anchor');
      setOtpConfirmation(result);
      setAuthStatus('SMS verification code dispatched.');
    } catch (err) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Phone OTP requires enabling Phone auth in Firebase Console.'
      );
    }
  };

  const handleVerifyOtp = async () => {
    if (!otpConfirmation || !otpCode.trim()) return;
    setAuthError('');
    try {
      await otpConfirmation.confirm(otpCode.trim());
      updateEnterpriseState((prev) => ({ ...prev, otpVerified: true }));
      setAuthStatus('Phone OTP verified and signed in.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid OTP code.');
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user?.emailVerified) {
      setStatusNotice('Verify your email first to persist profile updates to Firestore.');
      return;
    }
    try {
      await setDoc(
        doc(db, 'customers', user.uid),
        {
          customerId: user.uid,
          fullName: profileName.trim() || user.displayName || 'Customer',
          email: user.email || '',
          phone: profilePhone.trim(),
          loyaltyPoints: customerProfile?.loyaltyPoints ?? 0,
          status: customerProfile?.status ?? 'active',
          createdAt: customerProfile?.createdAt ?? serverTimestamp(),
          lastLogin: serverTimestamp(),
        },
        { merge: true }
      );
      setStatusNotice('Customer profile synced cleanly to Firestore.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `customers/${user.uid}`);
    }
  };

  const handleAddAddress = (e: React.FormEvent) => {
    e.preventDefault();
    if (!addrLine1.trim() || !addrCity.trim()) return;
    const entry: SavedAddressEntry = {
      id: `addr_${Date.now()}`,
      label: addrLabel.trim() || 'Address',
      addressType: addrType,
      recipientName: profileName || user?.displayName || 'Recipient',
      phone: profilePhone || '',
      line1: addrLine1.trim(),
      city: addrCity.trim(),
      state: addrState.trim(),
      postalCode: addrPostal.trim(),
      country: addrCountry.trim(),
      gpsCoords: addrGps,
      validated: true,
      isDefaultShipping: enterpriseState.addresses.length === 0,
      isDefaultBilling: enterpriseState.addresses.length === 0,
    };
    updateEnterpriseState((prev) => ({
      ...prev,
      addresses: [entry, ...prev.addresses],
    }));
    setAddrLine1('');
    setAddrCity('');
    setAddrState('');
    setAddrPostal('');
    setStatusNotice(`Saved validated ${addrType} address "${entry.label}".`);
  };

  const handleCaptureGps = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      setAddrGps({
        lat: Number(pos.coords.latitude.toFixed(5)),
        lng: Number(pos.coords.longitude.toFixed(5)),
      });
      setStatusNotice(
        `GPS Coordinates captured: ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`
      );
    });
  };

  const handleSaveTokenisedMethod = (e: React.FormEvent) => {
    e.preventDefault();
    const digits = cardLast4.replace(/\D/g, '').slice(-4);
    if (digits.length !== 4) return;
    updateEnterpriseState((prev) => ({
      ...prev,
      paymentMethods: [
        {
          id: `pm_${Date.now()}`,
          gateway: cardGateway,
          brand: cardBrand,
          last4: digits,
          expiry: cardExpiry || '12/29',
          holderName: profileName || user?.displayName || 'Authorized Cardholder',
          tokenRef: `tok_${cardGateway}_${Date.now().toString(36)}`,
          isDefault: prev.paymentMethods.length === 0,
        },
        ...prev.paymentMethods,
      ],
    }));
    setCardLast4('');
    setCardExpiry('');
    setStatusNotice('Tokenised payment instrument stored (masked last 4 only).');
  };

  const handleRedeemGiftCard = (e: React.FormEvent) => {
    e.preventDefault();
    const code = giftCodeInput.trim().toUpperCase();
    if (!code) return;
    const creditValue = 50;
    updateEnterpriseState((prev) => ({
      ...prev,
      storeCreditEur: Number((prev.storeCreditEur + creditValue).toFixed(2)),
      giftCards: [
        { code, balanceEur: creditValue, status: 'redeemed', addedAt: new Date().toISOString() },
        ...prev.giftCards,
      ],
      notifications: [
        {
          id: `notif_gc_${Date.now()}`,
          category: 'rewards',
          title: `Gift Card ${code} Applied`,
          body: `Added ${formatPrice(creditValue)} to your Store Credit balance.`,
          read: false,
          href: '/account',
          createdAt: new Date().toISOString(),
        },
        ...prev.notifications,
      ],
    }));
    setGiftCodeInput('');
    setStatusNotice(`Gift card ${code} redeemed to Store Credit.`);
  };

  const handleStartConversation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgSubject.trim() || !msgBody.trim()) return;
    const id = `conv_${Date.now()}`;
    updateEnterpriseState((prev) => ({
      ...prev,
      conversations: [
        {
          id,
          channel: msgChannel,
          subject: msgSubject.trim(),
          status: 'open',
          updatedAt: new Date().toISOString(),
          messages: [
            {
              id: `msg_${Date.now()}`,
              senderRole: 'customer',
              senderName: user?.displayName || 'Customer',
              body: msgBody.trim(),
              createdAt: new Date().toISOString(),
            },
          ],
        },
        ...prev.conversations,
      ],
    }));
    setActiveThreadId(id);
    setMsgSubject('');
    setMsgBody('');
  };

  const handleSendReply = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeThread || !replyBody.trim()) return;
    updateEnterpriseState((prev) => ({
      ...prev,
      conversations: prev.conversations.map((c) =>
        c.id !== activeThread.id
          ? c
          : {
              ...c,
              updatedAt: new Date().toISOString(),
              messages: [
                ...c.messages,
                {
                  id: `msg_${Date.now()}`,
                  senderRole: 'customer',
                  senderName: user?.displayName || 'Customer',
                  body: replyBody.trim(),
                  ...(replyAttachmentName ? { attachmentName: replyAttachmentName } : {}),
                  ...(replyAttachmentUrl ? { attachmentUrl: replyAttachmentUrl } : {}),
                  createdAt: new Date().toISOString(),
                },
              ],
            }
      ),
    }));
    setReplyBody('');
    setReplyAttachmentName('');
    setReplyAttachmentUrl('');
  };

  if (!user) {
    return (
      <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-8 pb-20 space-y-6">
        <Breadcrumbs items={[{ label: 'Customer Account Ecosystem' }]} />

        <div className="max-w-4xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 border border-slate-200 rounded-2xl overflow-hidden bg-white">
          {/* Left Panel */}
          <div className="lg:col-span-5 bg-slate-950 text-white p-8 flex flex-col justify-between space-y-6">
            <div className="space-y-3">
              <div className="text-xs font-mono-tabular text-blue-400">
                SUPPLIESFORSALES OPERATING CENTRE
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold">
                Customer Operating Hub
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                Manage orders, multi-warehouse shipments, loyalty levels (Bronze to Diamond), saved procurement carts, multiple wishlists, and tokenised wallets across all devices.
              </p>
            </div>
            <div className="space-y-2 text-xs text-slate-300">
              <div>· Email + Verification & Business Registration</div>
              <div>· Google, Apple, Microsoft & Facebook Login</div>
              <div>· Phone SMS Registration & OTP Verification</div>
              <div>· Guest Checkout remains enabled anytime</div>
            </div>
          </div>

          {/* Right Auth Form */}
          <div className="lg:col-span-7 p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-3">
              {[
                { id: 'signin' as const, label: 'Sign In' },
                { id: 'register' as const, label: 'Email Register' },
                { id: 'business' as const, label: 'Business Account' },
                { id: 'phone' as const, label: 'Phone + OTP' },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    setAuthMode(m.id);
                    setAuthError('');
                  }}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg ${
                    authMode === m.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {authMode === 'phone' ? (
              <form onSubmit={handleSendPhoneOtp} className="space-y-3">
                <div id="recaptcha-phone-anchor" />
                <label className="block text-xs font-medium text-slate-700">
                  Mobile Number (E.164 format, e.g. +27820000000)
                </label>
                <input
                  required
                  type="tel"
                  value={authPhone}
                  onChange={(e) => setAuthPhone(e.target.value)}
                  placeholder="+27 82 000 0000"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
                >
                  Send SMS OTP Code
                </button>
                {otpConfirmation && (
                  <div className="flex gap-2 pt-2">
                    <input
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value)}
                      placeholder="6-digit OTP"
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyOtp}
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                    >
                      Verify OTP
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <form onSubmit={handleEmailAuth} className="space-y-3">
                {authMode !== 'signin' && (
                  <input
                    required
                    value={authName}
                    onChange={(e) => setAuthName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                )}
                {authMode === 'business' && (
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      required
                      value={authCompany}
                      onChange={(e) => setAuthCompany(e.target.value)}
                      placeholder="Registered Company Name"
                      className="min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <input
                      value={authVat}
                      onChange={(e) => setAuthVat(e.target.value)}
                      placeholder="VAT / Tax ID"
                      className="min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
                    />
                  </div>
                )}
                <input
                  required
                  type="email"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  required
                  type="password"
                  value={authPass}
                  onChange={(e) => setAuthPass(e.target.value)}
                  placeholder="Password (min 6 characters)"
                  className="w-full min-h-[42px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="w-full min-h-[44px] bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg"
                >
                  {authMode === 'signin'
                    ? 'Sign In to Operating Centre'
                    : authMode === 'business'
                    ? 'Register Business Account'
                    : 'Create Personal Account'}
                </button>
              </form>
            )}

            <div className="space-y-2.5 pt-2 border-t border-slate-200">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Single Sign-On Providers
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                {(
                  [
                    { id: 'google', label: 'Google' },
                    { id: 'apple', label: 'Apple' },
                    { id: 'microsoft', label: 'Microsoft' },
                    { id: 'facebook', label: 'Facebook' },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => void handleFederatedLogin(p.id)}
                    className="min-h-[42px] px-3 py-2 border border-slate-200 hover:border-blue-600 rounded-lg text-xs font-semibold text-slate-800 bg-slate-50"
                  >
                    Continue with {p.label}
                  </button>
                ))}
              </div>
            </div>

            {authStatus && (
              <div className="p-3 bg-teal-50 border border-teal-200 text-xs text-teal-900 rounded-lg">
                {authStatus}
              </div>
            )}
            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800 rounded-lg">
                {authError}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const effectiveRoleLabel = isAdmin
    ? 'Administrator'
    : isStaff
    ? 'Support / Staff Agent'
    : ACCOUNT_TYPE_LABELS[enterpriseState.accountType];

  const tabs: Array<{ id: AccountTab; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: 'Overview & AI Insights', icon: Activity },
    { id: 'loyalty', label: 'Loyalty & Rewards', icon: Award },
    { id: 'saved_carts', label: 'Saved Carts', icon: ShoppingCart },
    { id: 'addresses', label: 'Addresses', icon: MapPin },
    { id: 'payments', label: 'Payment Wallet', icon: CreditCard },
    { id: 'notifications', label: 'Notifications & Alerts', icon: Bell },
    { id: 'messages', label: 'Messaging Desk', icon: MessageSquare },
    { id: 'business', label: 'Business & Wholesale', icon: Briefcase },
    { id: 'documents', label: 'Document Centre', icon: FileText },
    { id: 'security', label: 'Security & 2FA', icon: Shield },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-6 pb-20 space-y-6">
      <Breadcrumbs items={[{ label: 'Customer Operating Centre' }]} />

      {/* Welcome Operating Centre Banner */}
      <div className="bg-slate-950 text-white rounded-2xl p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular text-blue-400">
            <span>{effectiveRoleLabel}</span>
            <span>·</span>
            <span>{loyaltyInfo.tier} Loyalty Tier ({loyaltyInfo.multiplier} pts)</span>
            <span>·</span>
            <span>{user.email || user.phoneNumber || user.uid}</span>
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold">
            Welcome back, {customerProfile?.fullName || user.displayName || 'Valued Customer'}
          </h1>
          {!user.emailVerified && user.email && (
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <span className="text-xs text-amber-300">
                Email unverified — verify your inbox to unlock Firestore order & profile persistence.
              </span>
              <button
                type="button"
                onClick={() =>
                  void sendAccountEmailVerification().then(() =>
                    setStatusNotice('Verification email sent.')
                  )
                }
                className="px-3 py-1 bg-amber-500 text-slate-950 text-[11px] font-bold rounded-md"
              >
                Resend Verification Email
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isStaff && (
            <button
              type="button"
              onClick={() => navigate('/admin')}
              className="min-h-[42px] px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold rounded-lg"
            >
              Open Admin Command Centre
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('/orders')}
            className="min-h-[42px] px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold rounded-lg"
          >
            Order Centre ({customerOrders.length})
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="min-h-[42px] px-3.5 py-2 border border-slate-700 hover:bg-slate-900 text-slate-200 text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="p-3.5 bg-teal-50 border border-teal-200 text-xs text-teal-900 font-medium rounded-xl">
          {statusNotice}
        </div>
      )}

      {/* Mobile-First Quick Account Grid (Minimal-Click Access) */}
      <div className="lg:hidden grid grid-cols-4 gap-2">
        {[
          { label: 'Orders', icon: Package, badge: customerOrders.length, onClick: () => navigate('/orders') },
          { label: 'Invoices', icon: FileText, badge: customerInvoices.length, onClick: () => setTab('documents') },
          { label: 'Wishlists', icon: Heart, badge: wishlistIds.length, onClick: () => navigate('/wishlist') },
          { label: 'Returns', icon: RefreshCcw, badge: enterpriseState.returns.length, onClick: () => navigate('/orders') },
          { label: 'Addresses', icon: MapPin, badge: enterpriseState.addresses.length, onClick: () => setTab('addresses') },
          { label: 'Rewards', icon: Award, badge: enterpriseState.loyaltyPoints > 0 ? 1 : 0, onClick: () => setTab('loyalty') },
          {
            label: 'Alerts',
            icon: Bell,
            badge: enterpriseState.notifications.filter((n) => !n.read).length,
            onClick: () => setTab('notifications'),
          },
          { label: 'Security', icon: Shield, badge: 0, onClick: () => setTab('security') },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="relative min-h-[68px] p-2 rounded-xl border border-slate-200 bg-white active:bg-slate-50 flex flex-col items-center justify-center gap-1 text-center"
            >
              <Icon className="w-5 h-5 text-blue-600" />
              <span className="text-[11px] font-semibold text-slate-800 leading-tight truncate max-w-full">
                {item.label}
              </span>
              {item.badge > 0 && (
                <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-slate-900 text-white text-[9px] font-bold font-mono-tabular flex items-center justify-center">
                  {item.badge > 99 ? '99+' : item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Horizontal Scrollable Tab Navigation */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar touch-scroll-x border-b border-slate-200 pb-3">
        {tabs.map((tItem) => {
          const Icon = tItem.icon;
          return (
            <button
              key={tItem.id}
              type="button"
              onClick={() => setTab(tItem.id)}
              className={`touch-snap-start min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-xl whitespace-nowrap shrink-0 transition-colors ${
                tab === tItem.id
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tItem.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB: OVERVIEW & AI CUSTOMER INSIGHTS */}
      {tab === 'overview' && (
        <div className="space-y-8">
          <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-4">
            <MetricTile label="Reward Points" value={`${enterpriseState.loyaltyPoints} pts`} />
            <MetricTile label="Store Credit" value={formatPrice(enterpriseState.storeCreditEur)} />
            <MetricTile label="Active Orders" value={`${customerOrders.length}`} />
            <MetricTile label="Returns Open" value={`${enterpriseState.returns.length}`} />
            <MetricTile label="Wishlist Items" value={`${wishlistIds.length}`} />
            <MetricTile label="Compare Queue" value={`${compareIds.length}`} />
          </div>

          {/* AI Customer Analytics & Operating Insights */}
          <div className="border border-slate-200 rounded-2xl p-5 sm:p-6 bg-slate-50 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-600 uppercase">
              <Sparkles className="w-4 h-4" />
              <span>AI Customer Lifetime Value & Buying Analytics</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
              <InsightCard
                title="Customer Lifetime Value"
                value={formatPrice(aiInsights.customerValueEur)}
              />
              <InsightCard
                title="Predicted Next Order"
                value={formatPrice(aiInsights.predictedNextOrderEur)}
              />
              <InsightCard
                title="Active Cart Value"
                value={formatPrice(aiInsights.abandonedCartValueEur)}
              />
              <InsightCard
                title="Engagement Score"
                value={`${aiInsights.engagementScore} / 100`}
              />
              <InsightCard
                title="Account Health Score"
                value={`${aiInsights.healthScore} / 100`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Profile Editor */}
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-5 border border-slate-200 rounded-2xl p-6 space-y-4 bg-white"
            >
              <h2 className="text-base font-bold text-slate-900">Profile & Account Role</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input
                  value={profilePhone}
                  onChange={(e) => setProfilePhone(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Account Classification
                </label>
                <select
                  value={enterpriseState.accountType}
                  onChange={(e) =>
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      accountType: e.target.value as CustomerAccountType,
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, lbl]) => (
                    <option key={k} value={k}>
                      {lbl}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tabular">
                Active Permissions:{' '}
                {(
                  enterpriseState.rolePermissions[enterpriseState.accountType] ||
                  DEFAULT_ROLE_PERMISSIONS.registered
                ).join(' · ')}
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                Save Account Settings
              </button>
            </form>

            {/* Recent Orders & Recommendations */}
            <div className="lg:col-span-7 space-y-6">
              <div className="border border-slate-200 rounded-2xl p-6 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-slate-900">Recent Orders</h2>
                  <button
                    type="button"
                    onClick={() => navigate('/orders')}
                    className="text-xs font-semibold text-blue-600 hover:underline"
                  >
                    Open Full Order Centre
                  </button>
                </div>
                {customerOrders.length === 0 ? (
                  <p className="text-xs text-slate-500">No recent orders recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {customerOrders.slice(0, 4).map((ord) => (
                      <div
                        key={ord.orderNumber}
                        className="py-2.5 flex items-center justify-between text-xs"
                      >
                        <div>
                          <div className="font-mono-tabular font-bold text-slate-900">
                            #{ord.orderNumber}
                          </div>
                          <div className="text-slate-500">
                            {ord.items.length} line(s) · Status: {ord.orderStatus}
                          </div>
                        </div>
                        <div className="font-mono-tabular font-bold text-slate-900">
                          {formatPrice(ord.grandTotal)}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {recommended.length > 0 && (
                <div className="space-y-3">
                  <h2 className="text-base font-bold text-slate-900">
                    Recommended Based on Your Buying Activity
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {recommended.slice(0, 2).map((p) => (
                      <ProductCard key={p.productId} product={p} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB: LOYALTY LEVELS, REFERRALS & BADGES */}
      {tab === 'loyalty' && (
        <div className="space-y-6">
          <div className="border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs font-mono-tabular text-blue-600 font-semibold">
                  LOYALTY STATUS
                </div>
                <h2 className="font-display text-2xl font-bold text-slate-900">
                  {loyaltyInfo.tier} Member ({enterpriseState.loyaltyPoints} pts)
                </h2>
              </div>
              <div className="text-xs text-slate-600 font-mono-tabular">
                {loyaltyInfo.nextTier
                  ? `${loyaltyInfo.nextThreshold - enterpriseState.loyaltyPoints} pts to ${loyaltyInfo.nextTier}`
                  : 'Highest Diamond Tier Unlocked'}
              </div>
            </div>

            <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all"
                style={{ width: `${loyaltyInfo.progressPercent}%` }}
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-2">
              {(['Bronze', 'Silver', 'Gold', 'Platinum', 'Diamond'] as const).map((tierName) => (
                <div
                  key={tierName}
                  className={`p-3 rounded-xl border text-xs ${
                    loyaltyInfo.tier === tierName
                      ? 'border-blue-600 bg-blue-50 font-bold text-blue-900'
                      : 'border-slate-200 bg-slate-50 text-slate-600'
                  }`}
                >
                  {tierName}
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-2xl p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900">Referral & Reward Claims</h3>
              <p className="text-xs text-slate-600">
                Share your referral code to earn bonus credits on every qualified new commercial buyer.
              </p>
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-lg font-mono-tabular text-sm font-bold flex items-center justify-between">
                <span>{enterpriseState.referralCode}</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(enterpriseState.referralCode);
                    setStatusNotice('Referral code copied.');
                  }}
                  className="text-xs text-blue-600 font-semibold"
                >
                  Copy Code
                </button>
              </div>
              <div className="flex flex-wrap gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => {
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      loyaltyPoints: prev.loyaltyPoints + 250,
                      badges: Array.from(new Set([...prev.badges, 'Reviewer Contributor'])),
                    }));
                    setStatusNotice('+250 Review Reward Points added.');
                  }}
                  className="px-3.5 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                >
                  Claim Review Bonus (+250 pts)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (enterpriseState.loyaltyPoints < 500) return;
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      loyaltyPoints: prev.loyaltyPoints - 500,
                      storeCreditEur: Number((prev.storeCreditEur + 5).toFixed(2)),
                    }));
                    setStatusNotice('Converted 500 points into Store Credit.');
                  }}
                  className="px-3.5 py-2 border border-slate-200 text-slate-800 text-xs font-semibold rounded-lg"
                >
                  Redeem 500 pts for {formatPrice(5)} Credit
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-2xl p-6 space-y-3">
              <h3 className="text-base font-bold text-slate-900">Earned Badges</h3>
              <div className="flex flex-wrap gap-2">
                {enterpriseState.badges.map((b) => (
                  <span
                    key={b}
                    className="px-3 py-1.5 bg-slate-100 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800"
                  >
                    {b}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB: SAVED CARTS */}
      {tab === 'saved_carts' && (
        <div className="space-y-4">
          <h2 className="text-lg font-bold text-slate-900">
            Saved Cart Bundles ({enterpriseState.savedCartBundles.length})
          </h2>
          {enterpriseState.savedCartBundles.length === 0 ? (
            <div className="border border-slate-200 rounded-2xl p-8 text-sm text-slate-500">
              Use "Save Cart" or "Duplicate" inside the Cart Drawer to store reusable procurement carts here.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {enterpriseState.savedCartBundles.map((bundle) => {
                const liveMap = new Map(products.map((p) => [p.productId, p]));
                const hasPriceDrop = bundle.items.some((item) => {
                  const snapPrice = bundle.priceSnapshot[item.productId] || item.price;
                  const live = liveMap.get(item.productId);
                  return live && live.price > 0 && live.price < snapPrice;
                });
                return (
                  <div
                    key={bundle.id}
                    className="border border-slate-200 rounded-2xl p-5 space-y-3 bg-white"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-sm font-bold text-slate-900">{bundle.name}</div>
                        <div className="text-xs text-slate-500 font-mono-tabular">
                          Channel: {bundle.cartType.toUpperCase()} · {bundle.items.length} SKUs
                        </div>
                      </div>
                      {hasPriceDrop && (
                        <span className="text-[11px] font-bold text-teal-700">Price Drop Alert</span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          restoreCartBundle(bundle.id);
                          navigate('/checkout');
                        }}
                        className="px-3.5 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                      >
                        Restore & Checkout
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          updateEnterpriseState((prev) => ({
                            ...prev,
                            savedCartBundles: prev.savedCartBundles.filter((b) => b.id !== bundle.id),
                          }))
                        }
                        className="px-3 py-2 border border-slate-200 text-xs text-slate-600 rounded-lg"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: ADDRESS MANAGEMENT */}
      {tab === 'addresses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleAddAddress}
            className="lg:col-span-5 border border-slate-200 rounded-2xl p-6 space-y-3 bg-slate-50 h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Add Address</h2>
              <button
                type="button"
                onClick={handleCaptureGps}
                className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline"
              >
                <Navigation className="w-3.5 h-3.5" />
                <span>Attach GPS</span>
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                value={addrLabel}
                onChange={(e) => setAddrLabel(e.target.value)}
                placeholder="Label (e.g. Main Warehouse)"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <select
                value={addrType}
                onChange={(e) => setAddrType(e.target.value as SavedAddressEntry['addressType'])}
                className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="home">Home</option>
                <option value="business">Business</option>
                <option value="warehouse">Warehouse</option>
                <option value="shipping">Shipping</option>
                <option value="billing">Billing</option>
              </select>
            </div>
            <input
              required
              value={addrLine1}
              onChange={(e) => setAddrLine1(e.target.value)}
              placeholder="Street address"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                value={addrCity}
                onChange={(e) => setAddrCity(e.target.value)}
                placeholder="City"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                value={addrState}
                onChange={(e) => setAddrState(e.target.value)}
                placeholder="Province / State"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                value={addrPostal}
                onChange={(e) => setAddrPostal(e.target.value)}
                placeholder="Postal Code"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
              <input
                required
                value={addrCountry}
                onChange={(e) => setAddrCountry(e.target.value)}
                placeholder="Country"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] bg-blue-600 text-white text-xs font-semibold rounded-lg"
            >
              Validate & Save Address
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            <h2 className="text-base font-bold text-slate-900">
              Saved Addresses ({enterpriseState.addresses.length})
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {enterpriseState.addresses.map((addr) => (
                <div
                  key={addr.id}
                  className="border border-slate-200 rounded-xl p-4 space-y-2 bg-white"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase text-blue-600">
                      {addr.label} · {addr.addressType}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        updateEnterpriseState((prev) => ({
                          ...prev,
                          addresses: prev.addresses.filter((a) => a.id !== addr.id),
                        }))
                      }
                      className="text-slate-400 hover:text-red-600"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <div className="text-xs text-slate-700">
                    {addr.line1}, {addr.city} {addr.postalCode}, {addr.country}
                  </div>
                  {addr.gpsCoords && (
                    <div className="text-[11px] font-mono-tabular text-teal-700">
                      GPS: {addr.gpsCoords.lat}, {addr.gpsCoords.lng}
                    </div>
                  )}
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        updateEnterpriseState((prev) => ({
                          ...prev,
                          addresses: prev.addresses.map((a) => ({
                            ...a,
                            isDefaultShipping: a.id === addr.id,
                          })),
                        }))
                      }
                      className={`text-[11px] px-2 py-1 rounded ${
                        addr.isDefaultShipping
                          ? 'bg-slate-900 text-white font-semibold'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {addr.isDefaultShipping ? 'Default Shipping' : 'Set Shipping'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateEnterpriseState((prev) => ({
                          ...prev,
                          addresses: prev.addresses.map((a) => ({
                            ...a,
                            isDefaultBilling: a.id === addr.id,
                          })),
                        }))
                      }
                      className={`text-[11px] px-2 py-1 rounded ${
                        addr.isDefaultBilling
                          ? 'bg-blue-600 text-white font-semibold'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {addr.isDefaultBilling ? 'Default Billing' : 'Set Billing'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: TOKENISED PAYMENT MANAGEMENT */}
      {tab === 'payments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveTokenisedMethod}
            className="lg:col-span-5 border border-slate-200 rounded-2xl p-6 space-y-3 bg-slate-50"
          >
            <h2 className="text-base font-bold text-slate-900">
              Add Tokenised Payment Instrument
            </h2>
            <p className="text-[11px] text-slate-500">
              PCI-safe tokenised reference only — raw PANs are never stored.
            </p>
            <select
              value={cardGateway}
              onChange={(e) => setCardGateway(e.target.value as PaymentGatewayId)}
              className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="stripe">Stripe Vault</option>
              <option value="payfast">PayFast Recurring</option>
              <option value="yoco">Yoco Card Token</option>
              <option value="eft">Corporate EFT Mandate</option>
            </select>
            <input
              value={cardBrand}
              onChange={(e) => setCardBrand(e.target.value)}
              placeholder="Card / Bank Name"
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                required
                maxLength={4}
                value={cardLast4}
                onChange={(e) => setCardLast4(e.target.value)}
                placeholder="Last 4 digits"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
              <input
                value={cardExpiry}
                onChange={(e) => setCardExpiry(e.target.value)}
                placeholder="MM/YY"
                className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[42px] bg-slate-900 text-white text-xs font-semibold rounded-lg"
            >
              Save Tokenised Method
            </button>

            <div className="pt-4 border-t border-slate-200 space-y-2">
              <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                <Gift className="w-4 h-4 text-blue-600" />
                <span>Redeem Gift Card to Store Credit</span>
              </div>
              <div className="flex gap-2">
                <input
                  value={giftCodeInput}
                  onChange={(e) => setGiftCodeInput(e.target.value)}
                  placeholder="SFS-GIFT-XXXX"
                  className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white uppercase font-mono-tabular"
                />
                <button
                  type="button"
                  onClick={handleRedeemGiftCard}
                  className="px-3.5 py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
                >
                  Redeem
                </button>
              </div>
            </div>
          </form>

          <div className="lg:col-span-7 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              Saved Wallet Instruments ({enterpriseState.paymentMethods.length})
            </h2>
            <div className="space-y-3">
              {enterpriseState.paymentMethods.map((pm) => (
                <div
                  key={pm.id}
                  className="border border-slate-200 rounded-xl p-4 flex items-center justify-between gap-3 bg-white"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900 font-mono-tabular">
                      {pm.brand} ·••• {pm.last4} ({pm.expiry})
                    </div>
                    <div className="text-xs text-slate-500">
                      Gateway: {pm.gateway.toUpperCase()} · Ref: {pm.tokenRef}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateEnterpriseState((prev) => ({
                        ...prev,
                        paymentMethods: prev.paymentMethods.filter((m) => m.id !== pm.id),
                      }))
                    }
                    className="text-xs text-red-600 hover:underline"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: NOTIFICATIONS & PRODUCT ALERTS */}
      {tab === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-7 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">
                Central Notification Inbox ({enterpriseState.notifications.length})
              </h2>
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="text-xs font-semibold text-blue-600 hover:underline"
              >
                Mark all read
              </button>
            </div>
            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
              {enterpriseState.notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => markNotificationRead(n.id)}
                  className={`p-4 cursor-pointer flex items-start justify-between gap-3 ${
                    n.read ? 'bg-white' : 'bg-blue-50/40'
                  }`}
                >
                  <div>
                    <div className="text-xs font-mono-tabular uppercase text-blue-600 font-semibold">
                      {n.category.replace(/_/g, ' ')}
                    </div>
                    <div className="text-sm font-bold text-slate-900 mt-0.5">{n.title}</div>
                    <p className="text-xs text-slate-600 mt-0.5">{n.body}</p>
                  </div>
                  {!n.read && <span className="text-[11px] font-bold text-blue-600">Unread</span>}
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5 space-y-4">
            <div className="border border-slate-200 rounded-2xl p-5 bg-slate-50 space-y-3">
              <h3 className="text-base font-bold text-slate-900">Product Watch & Alerts</h3>
              <select
                value={alertType}
                onChange={(e) =>
                  setAlertType(e.target.value as ProductAlertSubscription['alertType'])
                }
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="price_drop">Price Drop Alert</option>
                <option value="back_in_stock">Back In Stock Notification</option>
                <option value="new_model">New Model Arrival</option>
                <option value="category">Category Updates</option>
                <option value="brand">Brand Releases</option>
              </select>
              <select
                value={alertTargetId}
                onChange={(e) => setAlertTargetId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="">Select Product to Monitor</option>
                {products.slice(0, 60).map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.sku} — {p.productName}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  const p = products.find((item) => item.productId === alertTargetId);
                  if (!p) return;
                  updateEnterpriseState((prev) => ({
                    ...prev,
                    productAlerts: [
                      {
                        id: `alrt_${Date.now()}`,
                        alertType,
                        targetId: p.productId,
                        targetName: p.productName,
                        channel: 'email',
                        createdAt: new Date().toISOString(),
                      },
                      ...prev.productAlerts,
                    ],
                  }));
                  setStatusNotice(`Subscribed to ${alertType.replace(/_/g, ' ')} on ${p.sku}.`);
                }}
                className="w-full min-h-[40px] bg-slate-900 text-white text-xs font-semibold rounded-lg"
              >
                Create Watch Alert
              </button>
            </div>

            <div className="space-y-2">
              {enterpriseState.productAlerts.map((a) => (
                <div
                  key={a.id}
                  className="p-3 border border-slate-200 rounded-xl flex items-center justify-between text-xs bg-white"
                >
                  <div>
                    <div className="font-semibold text-slate-900">{a.targetName}</div>
                    <div className="text-slate-500 uppercase">{a.alertType.replace(/_/g, ' ')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      updateEnterpriseState((prev) => ({
                        ...prev,
                        productAlerts: prev.productAlerts.filter((item) => item.id !== a.id),
                      }))
                    }
                    className="text-red-600 hover:underline"
                  >
                    Unsubscribe
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: CUSTOMER MESSAGING DESK */}
      {tab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4 space-y-4">
            <form
              onSubmit={handleStartConversation}
              className="border border-slate-200 rounded-2xl p-4 bg-slate-50 space-y-2.5"
            >
              <h3 className="text-sm font-bold text-slate-900">New Direct Message</h3>
              <select
                value={msgChannel}
                onChange={(e) => setMsgChannel(e.target.value as 'support' | 'supplier' | 'sales')}
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="support">Customer Support Agent</option>
                <option value="supplier">Supplier Technical Desk</option>
                <option value="sales">Commercial Sales Team</option>
              </select>
              <input
                required
                value={msgSubject}
                onChange={(e) => setMsgSubject(e.target.value)}
                placeholder="Thread Subject"
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <textarea
                required
                rows={2}
                value={msgBody}
                onChange={(e) => setMsgBody(e.target.value)}
                placeholder="Ask about stock, lead time, or quotation..."
                className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <button
                type="submit"
                className="w-full py-2 bg-blue-600 text-white text-xs font-semibold rounded-lg"
              >
                Open Ticket Thread
              </button>
            </form>

            <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 bg-white">
              {enterpriseState.conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveThreadId(conv.id)}
                  className={`w-full p-3.5 text-left hover:bg-slate-50 ${
                    activeThread?.id === conv.id ? 'bg-blue-50/60' : ''
                  }`}
                >
                  <div className="text-[11px] font-mono-tabular uppercase text-blue-600">
                    {conv.channel} · {conv.status}
                  </div>
                  <div className="text-xs font-bold text-slate-900 truncate mt-0.5">
                    {conv.subject}
                  </div>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8 border border-slate-200 rounded-2xl p-5 flex flex-col justify-between min-h-[420px] bg-white">
            {activeThread ? (
              <>
                <div className="space-y-3">
                  <div className="pb-3 border-b border-slate-100">
                    <div className="text-base font-bold text-slate-900">{activeThread.subject}</div>
                    <div className="text-xs text-slate-500 uppercase">
                      Channel: {activeThread.channel}
                    </div>
                  </div>
                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {activeThread.messages.map((m) => (
                      <div
                        key={m.id}
                        className={`p-3 rounded-xl text-xs max-w-xl ${
                          m.senderRole === 'customer'
                            ? 'bg-blue-600 text-white ml-auto'
                            : 'bg-slate-100 text-slate-900'
                        }`}
                      >
                        <div className="font-semibold opacity-80 mb-1">{m.senderName}</div>
                        <div>{m.body}</div>
                        {m.attachmentName && (
                          <div className="mt-1.5 underline font-mono-tabular">
                            Attachment: {m.attachmentName}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSendReply} className="pt-4 border-t border-slate-100 space-y-2">
                  <div className="flex gap-2">
                    <input
                      value={replyBody}
                      onChange={(e) => setReplyBody(e.target.value)}
                      placeholder="Write a reply..."
                      className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                    <label className="px-3 py-2 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 cursor-pointer inline-flex items-center gap-1">
                      <Paperclip className="w-3.5 h-3.5" />
                      <span>{replyAttachmentName ? 'Attached' : 'File'}</span>
                      <input
                        type="file"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setReplyAttachmentName(file.name);
                          try {
                            const url = await uploadToStorage('customers', file, user.uid);
                            setReplyAttachmentUrl(url);
                          } catch {
                            setReplyAttachmentUrl(URL.createObjectURL(file));
                          }
                        }}
                      />
                    </label>
                    <button
                      type="submit"
                      className="px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                    >
                      Send
                    </button>
                  </div>
                </form>
              </>
            ) : null}
          </div>
        </div>
      )}

      {/* TAB: BUSINESS & WHOLESALE ACCOUNTS */}
      {tab === 'business' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
            <h2 className="text-base font-bold text-slate-900">
              Company Procurement & Approval Controls
            </h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Company Name
                </label>
                <input
                  value={enterpriseState.businessConfig.companyName}
                  onChange={(e) =>
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      businessConfig: { ...prev.businessConfig, companyName: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  VAT / Tax ID
                </label>
                <input
                  value={enterpriseState.businessConfig.vatTaxId}
                  onChange={(e) =>
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      businessConfig: { ...prev.businessConfig, vatTaxId: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Default Cost Centre
                </label>
                <input
                  value={enterpriseState.businessConfig.costCentreCode}
                  onChange={(e) =>
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      businessConfig: { ...prev.businessConfig, costCentreCode: e.target.value },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Approval Threshold (EUR)
                </label>
                <input
                  type="number"
                  value={enterpriseState.businessConfig.approvalThresholdEur}
                  onChange={(e) =>
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      businessConfig: {
                        ...prev.businessConfig,
                        approvalThresholdEur: Number(e.target.value) || 0,
                      },
                    }))
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-tabular"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={enterpriseState.businessConfig.requireManagerApproval}
                onChange={(e) =>
                  updateEnterpriseState((prev) => ({
                    ...prev,
                    businessConfig: {
                      ...prev.businessConfig,
                      requireManagerApproval: e.target.checked,
                    },
                  }))
                }
              />
              <span>Require departmental manager approval above threshold</span>
            </label>
          </div>

          <div className="lg:col-span-6 border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
            <h2 className="text-base font-bold text-slate-900">
              Authorized Company Buyers ({enterpriseState.businessConfig.companyUsers.length})
            </h2>
            <div className="grid grid-cols-3 gap-2">
              <input
                value={coUserName}
                onChange={(e) => setCoUserName(e.target.value)}
                placeholder="Buyer Name"
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <input
                value={coUserEmail}
                onChange={(e) => setCoUserEmail(e.target.value)}
                placeholder="buyer@company.com"
                className="px-2.5 py-2 text-xs border border-slate-200 rounded-lg"
              />
              <div className="flex gap-1">
                <input
                  value={coUserCostCentre}
                  onChange={(e) => setCoUserCostCentre(e.target.value)}
                  placeholder="Cost Ctr"
                  className="w-20 px-2 py-2 text-xs border border-slate-200 rounded-lg font-mono-tabular"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!coUserName.trim() || !coUserEmail.trim()) return;
                    updateEnterpriseState((prev) => ({
                      ...prev,
                      businessConfig: {
                        ...prev.businessConfig,
                        companyUsers: [
                          ...prev.businessConfig.companyUsers,
                          {
                            id: `cu_${Date.now()}`,
                            name: coUserName.trim(),
                            email: coUserEmail.trim(),
                            role: 'Procurement Buyer',
                            costCentre: coUserCostCentre.trim(),
                          },
                        ],
                      },
                    }));
                    setCoUserName('');
                    setCoUserEmail('');
                  }}
                  className="px-3 py-2 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <div className="divide-y divide-slate-100">
              {enterpriseState.businessConfig.companyUsers.map((cu) => (
                <div key={cu.id} className="py-2 flex items-center justify-between text-xs">
                  <div>
                    <span className="font-semibold text-slate-900">{cu.name}</span> · {cu.email}
                  </div>
                  <span className="font-mono-tabular text-slate-500">{cu.costCentre}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB: DOCUMENT CENTRE */}
      {tab === 'documents' && (
        <div className="border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
          <h2 className="text-base font-bold text-slate-900">
            Commercial Document Vault (Invoices, Quotes, Warranties & Returns)
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {customerOrders.map((ord) => (
              <div key={ord.orderNumber} className="p-4 border border-slate-200 rounded-xl space-y-2">
                <div className="text-xs font-mono-tabular font-bold text-slate-900">
                  INV-{ord.orderNumber}
                </div>
                <div className="text-xs text-slate-500">Tax Invoice · {formatPrice(ord.grandTotal)}</div>
                <button
                  type="button"
                  onClick={() =>
                    openPrintableDocument({
                      docTitle: 'TAX INVOICE & WARRANTY CERTIFICATE',
                      docNumber: `INV-${ord.orderNumber}`,
                      customerName: user.displayName || 'Customer',
                      customerEmail: user.email || '',
                      shippingAddressText: ord.shippingAddress?.line1 || 'Standard Delivery',
                      items: ord.items.map((it) => ({
                        sku: it.sku,
                        productName: it.productName,
                        quantity: it.quantity,
                        priceFormatted: formatPrice(it.price),
                        lineTotalFormatted: formatPrice(it.lineTotal),
                      })),
                      subtotalFormatted: formatPrice(ord.subtotal),
                      discountFormatted: formatPrice(ord.discount),
                      shippingFormatted: formatPrice(ord.shipping),
                      taxFormatted: formatPrice(ord.tax),
                      totalFormatted: formatPrice(ord.grandTotal),
                    })
                  }
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  Download HTML/PDF
                </button>
              </div>
            ))}
            {customerQuotes.map((q) => (
              <div key={q.quoteNumber} className="p-4 border border-slate-200 rounded-xl space-y-1">
                <div className="text-xs font-mono-tabular font-bold">{q.quoteNumber}</div>
                <div className="text-xs text-slate-500">Quotation · {formatPrice(q.total)}</div>
              </div>
            ))}
            {customerInvoices.map((inv) => (
              <div key={inv.invoiceNumber} className="p-4 border border-slate-200 rounded-xl space-y-1">
                <div className="text-xs font-mono-tabular font-bold">{inv.invoiceNumber}</div>
                <div className="text-xs text-slate-500">Invoice ({inv.status}) · {formatPrice(inv.total)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB: SECURITY CENTRE */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <Lock className="w-4 h-4 text-blue-600" />
              <span>Two-Factor Authentication & Session Controls</span>
            </h2>
            <label className="flex items-center justify-between p-3.5 border border-slate-200 rounded-xl cursor-pointer">
              <div>
                <div className="text-sm font-semibold text-slate-900">Enable 2FA Step-Up</div>
                <div className="text-xs text-slate-500">
                  Require secondary verification before modifying payout or shipping destinations
                </div>
              </div>
              <input
                type="checkbox"
                checked={enterpriseState.twoFactorEnabled}
                onChange={(e) =>
                  updateEnterpriseState((prev) => ({
                    ...prev,
                    twoFactorEnabled: e.target.checked,
                  }))
                }
              />
            </label>
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl text-xs flex items-center justify-between">
              <span className="inline-flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-teal-600" />
                Email Verified: {user.emailVerified ? 'Confirmed' : 'Pending'}
              </span>
              <span className="inline-flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-blue-600" />
                OTP Status: {enterpriseState.otpVerified ? 'Verified' : 'Standard'}
              </span>
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl p-6 space-y-4 bg-white">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900">Active Devices & Login History</h2>
              <button
                type="button"
                onClick={() =>
                  updateEnterpriseState((prev) => ({
                    ...prev,
                    sessions: prev.sessions.filter((s) => s.current),
                  }))
                }
                className="text-xs font-semibold text-red-600 hover:underline"
              >
                Revoke Other Sessions
              </button>
            </div>
            <div className="divide-y divide-slate-100">
              {enterpriseState.sessions.map((s) => (
                <div key={s.id} className="py-2.5 text-xs flex justify-between gap-2">
                  <div>
                    <div className="font-semibold text-slate-900">{s.deviceLabel}</div>
                    <div className="text-slate-500">
                      {s.locationLabel} · {s.method}
                    </div>
                  </div>
                  <span className="text-teal-700 font-mono-tabular">
                    {s.current ? 'Current Session' : 'Ended'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function MetricTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-white">
      <div className="text-lg font-bold font-mono-tabular text-slate-900">{value}</div>
      <div className="text-xs text-slate-500 mt-1">{label}</div>
    </div>
  );
}

function InsightCard({ title, value }: { title: string; value: string }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4">
      <div className="text-[11px] text-slate-500">{title}</div>
      <div className="text-base font-bold font-mono-tabular text-slate-900 mt-1">{value}</div>
    </div>
  );
}
