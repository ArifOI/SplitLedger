import React, { useEffect, useState } from 'react';
import { Calendar, Check, Copy, Home, Link2, Plane, Share2, User as UserIcon, X } from 'lucide-react';
import { GroupKind } from '../types';
import {
  buildInviteHeadline,
  buildInvitePreviewImageUrl,
  buildInviteShareMessage,
  buildInviteUrl,
} from '../lib/inviteLinks';
import { BrandLogo } from './BrandLogo';

interface ShareInviteModalProps {
  open: boolean;
  onClose: () => void;
  inviteCode: string;
  groupName: string;
  inviterName: string;
  kind: GroupKind;
  tripDate?: string;
}

export const ShareInviteModal: React.FC<ShareInviteModalProps> = ({
  open,
  onClose,
  inviteCode,
  groupName,
  inviterName,
  kind,
  tripDate,
}) => {
  const [copiedMode, setCopiedMode] = useState<'none' | 'all' | 'link' | 'code'>('none');
  const [imgFailed, setImgFailed] = useState(false);

  const payload = {
    code: inviteCode,
    groupName,
    inviterName,
    kind,
    tripDate,
  };

  const inviteUrl = buildInviteUrl(payload);
  const previewImageUrl = buildInvitePreviewImageUrl(payload);
  const headline = buildInviteHeadline(payload);
  const shareMessage = buildInviteShareMessage(payload);

  useEffect(() => {
    setImgFailed(false);
    setCopiedMode('none');
  }, [open, inviteCode, groupName, tripDate]);

  if (!open) return null;

  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const markCopied = (mode: 'all' | 'link' | 'code') => {
    setCopiedMode(mode);
    setTimeout(() => {
      setCopiedMode((prev) => (prev === mode ? 'none' : prev));
    }, 2000);
  };

  const handleCopy = async (text: string, mode: 'all' | 'link' | 'code') => {
    try {
      await navigator.clipboard.writeText(text);
      markCopied(mode);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleNativeShare = async () => {
    if (canNativeShare) {
      try {
        await navigator.share({
          title: tripDate ? `${groupName} (${tripDate}) — PaySplitr` : `${groupName} — PaySplitr`,
          text: `${headline}\nInvite Code: ${inviteCode}`,
          url: inviteUrl,
        });
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    await handleCopy(shareMessage, 'all');
  };

  const KindIcon = kind === 'trip' ? Plane : kind === 'direct' ? UserIcon : Home;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/55 backdrop-blur-sm p-0 sm:p-4 no-print"
      role="dialog"
      aria-modal="true"
      aria-labelledby="share-invite-title"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden text-slate-900 dark:text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 pt-3 pb-4 border-b border-slate-200 dark:border-slate-800">
          <div className="w-10 h-1 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-3 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <h2
              id="share-invite-title"
              className="font-display text-lg font-semibold text-slate-900 dark:text-white flex items-center gap-2"
            >
              <Share2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
              <span>Share Invite Link</span>
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              aria-label="Close share dialog"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4 max-h-[82dvh] seamless-scroll">
          {/* Rich Link Preview Card (as shown in text & social media) */}
          <div className="rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
            {!imgFailed ? (
              <img
                src={previewImageUrl}
                alt={`${groupName} invite preview`}
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="w-full aspect-[1200/630] object-cover block bg-[#090D16]"
              />
            ) : (
              <div className="w-full aspect-[1200/630] bg-[#0B1220] p-6 flex flex-col justify-between text-white">
                <div className="flex items-center justify-between text-xs">
                  <BrandLogo className="h-5" forceMode="dark" />
                  <span className="text-slate-400">
                    {kind === 'trip'
                      ? 'Trip Invite'
                      : kind === 'direct'
                      ? '1-to-1 Invite'
                      : 'Household Invite'}
                  </span>
                </div>
                <div className="flex items-center gap-4">
                  <div className="w-12 h-12 rounded-xl bg-emerald-950 border border-emerald-700/60 flex items-center justify-center text-emerald-400 shrink-0">
                    <KindIcon className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-lg font-bold truncate">{groupName}</p>
                    {tripDate && (
                      <p className="text-xs text-emerald-300 flex items-center gap-1.5 mt-0.5">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>{tripDate}</span>
                      </p>
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-300 line-clamp-2">{headline}</p>
              </div>
            )}

            <div className="px-3.5 py-3 border-t border-slate-200 dark:border-slate-800 space-y-0.5">
              <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                {tripDate ? `${groupName} (${tripDate}) — PaySplitr` : `${groupName} — Join on PaySplitr`}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                {headline}
              </p>
            </div>
          </div>

          {/* Exact Invite Message Preview */}
          <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                Invite Message
              </span>
              <button
                type="button"
                onClick={() => handleCopy(inviteCode, 'code')}
                className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 hover:underline cursor-pointer"
              >
                <span>{inviteCode}</span>
                {copiedMode === 'code' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              </button>
            </div>
            <pre className="text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-all font-sans leading-relaxed">
              {shareMessage}
            </pre>
          </div>

          {/* Share & Copy Actions */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="button"
              onClick={handleNativeShare}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 dark:bg-emerald-400 dark:hover:bg-emerald-300 text-white dark:text-slate-950 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedMode === 'all' ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Copied Invite Message</span>
                </>
              ) : (
                <>
                  <Share2 className="w-4 h-4" />
                  <span>{canNativeShare ? 'Share via Apps' : 'Copy Message & Link'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => handleCopy(inviteUrl, 'link')}
              className="min-h-[44px] px-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedMode === 'link' ? (
                <>
                  <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="w-4 h-4 text-emerald-700 dark:text-emerald-400" />
                  <span>Copy Link</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
