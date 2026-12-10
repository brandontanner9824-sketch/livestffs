import React, { useMemo, useState } from 'react';
import { Bell, Mail, Plus, Send, Users } from 'lucide-react';
import { useStore } from '../../../context/StoreContext';
import type { SupportedLanguage } from '../../../lib/i18n';
import type {
  EmailTemplateEntity,
  EmailTemplateType,
  MarketingSegmentEntity,
  NotificationBroadcastEntity,
  SegmentCohortType,
} from '../../../types/cms';
import type { Category } from '../../../types/ecommerce';

interface EmailSegmentsNotifyTabProps {
  activeLang: SupportedLanguage;
  allCategories: Category[];
  onNotice: (msg: string) => void;
}

export function EmailSegmentsNotifyTab({
  activeLang,
  allCategories,
  onNotice,
}: EmailSegmentsNotifyTabProps) {
  const {
    cmsState,
    saveEmailTemplate,
    saveMarketingSegment,
    dispatchNotificationBroadcast,
  } = useStore();

  const [panel, setPanel] = useState<'templates' | 'segments' | 'subscribers' | 'notifications'>(
    'templates'
  );

  // Email Template State
  const [tplName, setTplName] = useState('');
  const [tplType, setTplType] = useState<EmailTemplateType>('newsletter');
  const [tplSubject, setTplSubject] = useState('');
  const [tplPreview, setTplPreview] = useState('');
  const [tplBody, setTplBody] = useState('');
  const [tplCtaLabel, setTplCtaLabel] = useState('View Catalog');
  const [tplCtaUrl, setTplCtaUrl] = useState(`/${activeLang}/search`);

  // Segment State
  const [segName, setSegName] = useState('');
  const [segType, setSegType] = useState<SegmentCohortType>('vip_customers');
  const [segMinSpend, setSegMinSpend] = useState('1000');
  const [segCatId, setSegCatId] = useState('');

  // Notification Broadcast State
  const [notifChannel, setNotifChannel] =
    useState<NotificationBroadcastEntity['channel']>('email');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifMessage, setNotifMessage] = useState('');
  const [notifSegmentId, setNotifSegmentId] = useState('');

  const langTemplates = useMemo(
    () => cmsState.emailTemplates.filter((t) => t.language === activeLang),
    [cmsState.emailTemplates, activeLang]
  );

  const langSegments = useMemo(
    () => cmsState.marketingSegments.filter((s) => s.language === activeLang),
    [cmsState.marketingSegments, activeLang]
  );

  const langSubscribers = useMemo(
    () => cmsState.newsletters.filter((n) => n.language === activeLang),
    [cmsState.newsletters, activeLang]
  );

  const langNotifications = useMemo(
    () => cmsState.notificationsLog.filter((n) => n.language === activeLang),
    [cmsState.notificationsLog, activeLang]
  );

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplSubject.trim() || !tplBody.trim()) return;
    const tpl: EmailTemplateEntity = {
      templateId: `tpl_${activeLang}_${Date.now()}`,
      language: activeLang,
      name: tplName.trim(),
      templateType: tplType,
      subject: tplSubject.trim(),
      previewText: tplPreview.trim(),
      bodyHtml: tplBody.trim(),
      ctaLabel: tplCtaLabel.trim() || 'Browse Store',
      ctaUrl: tplCtaUrl.trim() || `/${activeLang}/search`,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
    const res = await saveEmailTemplate(tpl);
    setTplName('');
    setTplSubject('');
    setTplPreview('');
    setTplBody('');
    onNotice(
      `Saved email template "${tpl.name}" (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  const handleCreateSegment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!segName.trim()) return;
    const seg: MarketingSegmentEntity = {
      segmentId: `seg_${activeLang}_${Date.now()}`,
      language: activeLang,
      name: segName.trim(),
      segmentType: segType,
      minSpendEur: Number(segMinSpend) > 0 ? Number(segMinSpend) : undefined,
      targetCategoryId: segCatId || undefined,
      estimatedSize: langSubscribers.length + 25,
      status: 'active',
      updatedAt: new Date().toISOString(),
    };
    const res = await saveMarketingSegment(seg);
    setSegName('');
    onNotice(
      `Created segment "${seg.name}" (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  const handleDispatchNotification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!notifTitle.trim() || !notifMessage.trim()) return;
    const seg = langSegments.find((s) => s.segmentId === notifSegmentId);
    const notif: NotificationBroadcastEntity = {
      notifId: `notif_${activeLang}_${Date.now()}`,
      language: activeLang,
      channel: notifChannel,
      title: notifTitle.trim(),
      message: notifMessage.trim(),
      segmentId: notifSegmentId || undefined,
      status: 'sent',
      recipientCount: seg?.estimatedSize || langSubscribers.length || 1,
      createdAt: new Date().toISOString(),
    };
    const res = await dispatchNotificationBroadcast(notif);
    setNotifTitle('');
    setNotifMessage('');
    onNotice(
      `Logged ${notifChannel.toUpperCase()} broadcast "${notif.title}" (${
        res.persistedToFirestore ? 'Firestore synced' : 'saved locally'
      }).`
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['templates', `Email Templates (${langTemplates.length})`, Mail],
            ['segments', `Customer Segments (${langSegments.length})`, Users],
            ['subscribers', `Newsletter Subscribers (${langSubscribers.length})`, Mail],
            ['notifications', `Notification Engine (${langNotifications.length})`, Bell],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPanel(id)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ${
              panel === id
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-700'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {panel === 'templates' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSaveTemplate}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Create Email Template ({activeLang.toUpperCase()})
            </h3>
            <input
              required
              placeholder="Template Name *"
              value={tplName}
              onChange={(e) => setTplName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <select
              value={tplType}
              onChange={(e) => setTplType(e.target.value as EmailTemplateType)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="newsletter">Newsletter</option>
              <option value="product_launch">Product Launch</option>
              <option value="special_offer">Special Offer</option>
              <option value="abandoned_cart">Abandoned Cart Recovery</option>
              <option value="back_in_stock">Back in Stock Alert</option>
              <option value="price_drop">Price Drop Alert</option>
              <option value="category_update">Category Update</option>
              <option value="order_followup">Order Follow-Up</option>
            </select>
            <input
              required
              placeholder="Email Subject Line *"
              value={tplSubject}
              onChange={(e) => setTplSubject(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <input
              placeholder="Inbox Preview Text"
              value={tplPreview}
              onChange={(e) => setTplPreview(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <textarea
              required
              rows={4}
              placeholder="Email Body (HTML or Structured Text) *"
              value={tplBody}
              onChange={(e) => setTplBody(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                placeholder="CTA Label"
                value={tplCtaLabel}
                onChange={(e) => setTplCtaLabel(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white"
              />
              <input
                placeholder="CTA URL"
                value={tplCtaUrl}
                onChange={(e) => setTplCtaUrl(e.target.value)}
                className="px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Save {activeLang.toUpperCase()} Email Template</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {activeLang.toUpperCase()} Email Templates ({langTemplates.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {langTemplates.map((t) => (
                <div key={t.templateId} className="py-3 flex items-start justify-between gap-3 text-xs">
                  <div>
                    <div className="text-[10px] font-mono-tabular uppercase font-semibold text-blue-700">
                      {t.templateType.replace(/_/g, ' ')} · {t.status}
                    </div>
                    <div className="font-bold text-slate-900">{t.name}</div>
                    <div className="text-slate-600">{t.subject}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void saveEmailTemplate({
                        ...t,
                        status: t.status === 'active' ? 'archived' : 'active',
                        updatedAt: new Date().toISOString(),
                      })
                    }
                    className="px-2.5 py-1 border border-slate-200 rounded text-[11px] font-semibold"
                  >
                    {t.status === 'active' ? 'Archive' : 'Activate'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {panel === 'segments' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateSegment}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Create Customer Segment ({activeLang.toUpperCase()})
            </h3>
            <input
              required
              placeholder="Segment Name *"
              value={segName}
              onChange={(e) => setSegName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <select
              value={segType}
              onChange={(e) => setSegType(e.target.value as SegmentCohortType)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="new_customers">New Customers</option>
              <option value="active_customers">Active Customers</option>
              <option value="vip_customers">VIP Customers</option>
              <option value="wholesale_customers">Wholesale Customers</option>
              <option value="high_value_buyers">High-Value Buyers</option>
              <option value="inactive_customers">Inactive Customers</option>
              <option value="category_interest">Category Interest Groups</option>
            </select>
            <input
              type="number"
              placeholder="Minimum Lifetime Spend EUR (Optional)"
              value={segMinSpend}
              onChange={(e) => setSegMinSpend(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white font-mono-tabular"
            />
            <select
              value={segCatId}
              onChange={(e) => setSegCatId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="">All Categories</option>
              {allCategories.slice(0, 50).map((c) => (
                <option key={c.categoryId} value={c.categoryId}>
                  {c.categoryName}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="w-full py-2.5 bg-blue-600 text-white font-semibold rounded-lg"
            >
              Save Segment
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              Active {activeLang.toUpperCase()} Audience Segments ({langSegments.length})
            </h3>
            <div className="divide-y divide-slate-100">
              {langSegments.map((s) => (
                <div key={s.segmentId} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-bold text-slate-900">{s.name}</div>
                    <div className="text-slate-500 font-mono-tabular text-[11px]">
                      {s.segmentType.replace(/_/g, ' ')} · Est. Reach: {s.estimatedSize}
                      {s.minSpendEur ? ` · Min €${s.minSpendEur}` : ''}
                    </div>
                  </div>
                  <span className="text-[11px] font-mono-tabular uppercase font-semibold text-teal-700">
                    {s.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {panel === 'subscribers' && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">
            {activeLang.toUpperCase()} Newsletter Subscribers ({langSubscribers.length})
          </h3>
          {langSubscribers.length === 0 ? (
            <p className="text-xs text-slate-500">
              Newsletter signups from /{activeLang}/ forms automatically sync into Firestore `newsletters` here.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4">Subscriber</th>
                    <th className="py-2 pr-4">Email</th>
                    <th className="py-2 pr-4">Interests</th>
                    <th className="py-2">Subscribed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 font-mono-tabular">
                  {langSubscribers.map((sub) => (
                    <tr key={sub.newsletterId}>
                      <td className="py-2.5 pr-4 font-sans font-semibold text-slate-900">
                        {sub.name}
                      </td>
                      <td className="py-2.5 pr-4">{sub.email}</td>
                      <td className="py-2.5 pr-4 font-sans text-slate-600">
                        {sub.interests.join(', ') || 'General'}
                      </td>
                      <td className="py-2.5 text-slate-500">{sub.subscribedAt.slice(0, 10)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {panel === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleDispatchNotification}
            className="lg:col-span-5 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-3 text-xs"
          >
            <h3 className="text-sm font-bold text-slate-900">
              Dispatch Notification ({activeLang.toUpperCase()})
            </h3>
            <select
              value={notifChannel}
              onChange={(e) =>
                setNotifChannel(e.target.value as NotificationBroadcastEntity['channel'])
              }
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="email">Email Notifications</option>
              <option value="push">Push Notifications</option>
              <option value="sms">SMS Notifications</option>
              <option value="account">Account Notifications</option>
              <option value="promotional">Promotional Alerts</option>
              <option value="system">System Alerts</option>
            </select>
            <select
              value={notifSegmentId}
              onChange={(e) => setNotifSegmentId(e.target.value)}
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg bg-white"
            >
              <option value="">All {activeLang.toUpperCase()} Opted-In Recipients</option>
              {langSegments.map((s) => (
                <option key={s.segmentId} value={s.segmentId}>
                  {s.name} ({s.estimatedSize})
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Notification Headline *"
              value={notifTitle}
              onChange={(e) => setNotifTitle(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <textarea
              required
              rows={3}
              placeholder="Alert Message *"
              value={notifMessage}
              onChange={(e) => setNotifMessage(e.target.value)}
              className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-slate-900 text-white font-semibold rounded-lg inline-flex items-center justify-center gap-1.5"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send & Log Notification</span>
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-bold text-slate-900">
              {activeLang.toUpperCase()} Notification Dispatch Log ({langNotifications.length})
            </h3>
            {langNotifications.length === 0 ? (
              <p className="text-xs text-slate-500">No broadcasts logged yet for {activeLang.toUpperCase()}.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {langNotifications.map((n) => (
                  <div key={n.notifId} className="py-3 text-xs space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900">{n.title}</span>
                      <span className="font-mono-tabular text-[11px] uppercase text-teal-700 font-semibold">
                        {n.channel} · {n.recipientCount} recipients
                      </span>
                    </div>
                    <p className="text-slate-600">{n.message}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
