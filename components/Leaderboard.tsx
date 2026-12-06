"use client";

import Image from 'next/image';
import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, type PanInfo } from 'motion/react';
import { supabase } from '../utils/supabase/client';
import { CameraIcon, ChatIcon, GiftIcon, PencilIcon, RefreshIcon, XIcon } from './ui-icons';
import { STORAGE_SESSION_TOKEN } from '../utils/storageKeys';
import { notifySessionExpired, readFunctionError } from '../utils/functionError';
import { useSocial, type LeaderboardOpenRequest } from '../context/SocialContext';
import Avatar from './social/Avatar';
import ThemeToggle from './ThemeToggle';
import {
  MOODS,
  REACTIONS,
  TITLES,
  avatarGradient,
  avatarText,
  giftMessageText,
  hasStory,
  moodOf,
  partyPhotoUrl,
  rankLabel,
  rankMedal,
  reactionOf,
  tableName,
  type GiftItem,
  type LeaderboardEntry,
  type MoodKey,
} from '../utils/social';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;
const MAX_USERNAME_LENGTH = 20;
const MAX_DESCRIPTION_LENGTH = 180;
const MAX_PHOTO_SIDE = 720;

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('sr-RS', { hour: '2-digit', minute: '2-digit' });

interface LeaderboardProps {
  onOpenChange?: (isOpen: boolean) => void;
  dragProgress?: number;
}

export default function Leaderboard({ onOpenChange, dragProgress = 0 }: LeaderboardProps) {
  const {
    currentTableId,
    entries,
    ownEntry,
    messages,
    sentGifts,
    unreadGiftCount,
    refresh,
    patchOwn,
    markGiftsRead,
    isUnseen,
    react,
    startGift,
    openStories,
    storyViewerStart,
  } = useSocial();

  const [isOpen, setIsOpen] = useState(false);
  const [activeView, setActiveView] = useState<'profile' | 'messages'>('profile');
  const [messagesTab, setMessagesTab] = useState<'received' | 'sent'>('received');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isEditingUsername, setIsEditingUsername] = useState(false);
  const [isEditingDesc, setIsEditingDesc] = useState(false);
  const [newUsername, setNewUsername] = useState("");
  const [newDesc, setNewDesc] = useState("");
  const [mounted, setMounted] = useState(false);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [showCamera, setShowCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [isCameraLoading, setIsCameraLoading] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const pendingListFocus = useRef(false);

  const ownId = Number(currentTableId) || 0;
  const fallbackOwn: LeaderboardEntry = {
    idTable: ownId, username: null, description: null, party_photo: null, mood: null,
    updatedAt: null, rank: null, titles: [], active: false,
  };
  const selectedEntry = entries.find((entry) => entry.idTable === (selectedId ?? ownId)) ?? (selectedId == null || selectedId === ownId ? ownEntry ?? fallbackOwn : null);
  const viewingOwnTable = Boolean(selectedEntry && selectedEntry.idTable === ownId);
  const activeEntries = entries.filter((entry) => entry.active || entry.idTable === ownId);
  const inactiveEntries = entries.filter((entry) => !entry.active && entry.idTable !== ownId);

  const stopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setShowCamera(false);
    setIsCameraLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  useEffect(() => {
    onOpenChange?.(isOpen);
  }, [isOpen, onOpenChange]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  useEffect(() => {
    document.body.style.overflow = isOpen || dragProgress > 0 ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, dragProgress]);

  const resetEditing = useCallback(() => {
    setIsEditingUsername(false);
    setIsEditingDesc(false);
    setProfileError(null);
    stopCamera();
  }, [stopCamera]);

  const selectEntry = useCallback((idTable: number) => {
    setSelectedId(idTable);
    setActiveView('profile');
    resetEditing();
    scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [resetEditing]);

  const open = useCallback((request: LeaderboardOpenRequest = {}) => {
    setSelectedId(request.tableId ?? null);
    setActiveView(request.view ?? 'profile');
    resetEditing();
    pendingListFocus.current = request.focus === 'list';
    // Start at the top; the panel keeps its scroll position between openings otherwise.
    scrollRef.current?.scrollTo({ top: 0 });
    setIsOpen(true);
    refresh();
  }, [refresh, resetEditing]);

  const closeLeaderboard = useCallback(() => {
    setIsOpen(false);
    stopCamera();
    setActiveView('profile');
  }, [stopCamera]);

  // Jump to the list when the header's "Svi" button opened the panel.
  useEffect(() => {
    if (!isOpen || !pendingListFocus.current) return;
    pendingListFocus.current = false;
    const timer = window.setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 250);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeView === 'messages') markGiftsRead();
  }, [isOpen, activeView, messages, markGiftsRead]);

  useEffect(() => {
    const handleToggle = (e: Event) => {
      if ((e as CustomEvent<boolean>).detail) open();
      else closeLeaderboard();
    };
    const handleOpen = (e: Event) => open((e as CustomEvent<LeaderboardOpenRequest>).detail ?? {});
    window.addEventListener('toggle-leaderboard', handleToggle);
    window.addEventListener('open-leaderboard', handleOpen);
    return () => {
      window.removeEventListener('toggle-leaderboard', handleToggle);
      window.removeEventListener('open-leaderboard', handleOpen);
    };
  }, [open, closeLeaderboard]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      // The status viewer on top handles its own Escape.
      if (event.key === 'Escape' && storyViewerStart == null) closeLeaderboard();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, closeLeaderboard, storyViewerStart]);

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    setProfileError(null);
    setIsCameraLoading(true);
    setShowCamera(true);

    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: mode, width: { ideal: 1280 }, height: { ideal: 1280 } },
        audio: false,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => setIsCameraLoading(false);
      }
    } catch {
      setShowCamera(false);
      setIsCameraLoading(false);
      setProfileError('Kamera nije dostupna. Dozvolite pristup kameri u pregledaču.');
    }
  };

  const toggleCamera = () => {
    const nextMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextMode);
    void startCamera(nextMode);
  };

  const uploadPhoto = async (canvas: HTMLCanvasElement) => {
    // WebP where the browser can encode it (Safari cannot), JPEG otherwise.
    let blob = await canvasToBlob(canvas, 'image/webp', 0.8);
    if (!blob || blob.type !== 'image/webp') {
      blob = await canvasToBlob(canvas, 'image/jpeg', 0.82);
    }
    if (!blob) throw new Error('Slika nije mogla da se obradi.');

    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) {
      notifySessionExpired();
      return false;
    }

    const imageBase64 = await blobToDataUrl(blob);
    const { error } = await supabase.functions.invoke('upload-party-photo', {
      body: { tableSessionToken, imageBase64 },
    });

    if (error) {
      const failure = await readFunctionError(error);
      if (failure.status === 401) {
        notifySessionExpired();
        return false;
      }
      throw new Error(failure.message);
    }

    return true;
  };

  const captureAndUpload = async () => {
    if (!videoRef.current || !canvasRef.current || !currentTableId || isUploading) return;
    setIsUploading(true);
    setProfileError(null);

    const video = videoRef.current;
    const canvas = canvasRef.current;
    // Downscale: a phone camera frame is several MB, the stories show ~450px.
    const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsUploading(false);
      setProfileError('Slika nije mogla da se obradi.');
      return;
    }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    try {
      const uploaded = await uploadPhoto(canvas);
      if (uploaded) {
        stopCamera();
        refresh();
      }
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Slanje slike nije uspelo.');
    } finally {
      setIsUploading(false);
    }
  };

  // The change shows at once and is sent in the background; if the server
  // refuses, it is undone and (for text) the editor opens again.
  const handleUpdateProfile = async (changes: { username?: string; description?: string; mood?: MoodKey | null }) => {
    const isMoodOnly = Object.keys(changes).length === 1 && 'mood' in changes;
    if (!currentTableId || (!isMoodOnly && isSavingProfile)) return false;
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) {
      notifySessionExpired();
      return false;
    }

    const undo = patchOwn({
      ...('username' in changes ? { username: changes.username?.trim() || null } : {}),
      ...('description' in changes ? { description: changes.description?.trim() || null } : {}),
      ...('mood' in changes ? { mood: changes.mood ?? null } : {}),
    });
    setProfileError(null);
    setIsEditingUsername(false);
    setIsEditingDesc(false);
    if (!isMoodOnly) setIsSavingProfile(true);
    if (isMoodOnly) navigator.vibrate?.(8);

    const { error } = await supabase.functions.invoke('update-profile', {
      body: { tableSessionToken, ...changes },
    });
    if (!isMoodOnly) setIsSavingProfile(false);

    if (error) {
      undo();
      const failure = await readFunctionError(error);
      if (failure.status === 401) {
        notifySessionExpired();
        return false;
      }
      if ('username' in changes) setIsEditingUsername(true);
      if ('description' in changes) setIsEditingDesc(true);
      setProfileError(failure.message);
      return false;
    }

    refresh();
    return true;
  };

  // Swipe left closes the panel, but only for a mostly horizontal gesture.
  const handlePan = useCallback((_: PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && info.offset.x < 0) {
      const progress = Math.max(0, 1 + info.offset.x / (window.innerWidth * 0.7));
      window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: progress }));
    }
  }, []);

  const handlePanEnd = useCallback((_: PointerEvent, info: PanInfo) => {
    if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && info.offset.x < 0) {
      if (info.offset.x < -window.innerWidth * 0.25 || info.velocity.x < -300) {
        window.dispatchEvent(new CustomEvent('toggle-leaderboard', { detail: false }));
        window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: 0 }));
      } else {
        window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: 1 }));
      }
    }
  }, []);

  const renderTableRow = (entry: LeaderboardEntry) => {
    const mood = moodOf(entry.mood);
    const isSelected = selectedEntry?.idTable === entry.idTable;
    const isOwn = entry.idTable === ownId;
    const medal = rankMedal(entry.rank);
    const preview = entry.description?.trim();

    return (
      <li key={entry.idTable}>
        <button
          type="button"
          onClick={() => selectEntry(entry.idTable)}
          aria-current={isSelected ? 'true' : undefined}
          className={`flex w-full items-center gap-3 rounded-[1.25rem] border px-3 py-2.5 text-left transition-colors active:scale-[0.99] ${
            isSelected ? 'border-[var(--line-strong)] bg-[var(--panel-strong)]' : 'border-transparent bg-[var(--panel-2)]'
          }`}
        >
          <span className="w-8 shrink-0 text-center text-[17px] font-bold tabular-nums text-[var(--text-soft)]">
            {medal ?? rankLabel(entry.rank)}
          </span>
          <Avatar table={entry} size={46} ring={hasStory(entry) ? (isUnseen(entry) && !isOwn ? 'unseen' : 'seen') : 'blank'} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className="truncate text-[16px] font-semibold text-[var(--text)]">{tableName(entry)}</span>
              {isOwn && <span className="shrink-0 rounded-full bg-blue-500/15 px-2 py-0.5 text-[11px] font-semibold text-[var(--blue)]">Ti</span>}
              {entry.titles.map((title) => (
                <span key={title} title={TITLES[title].label} aria-label={TITLES[title].label} className="shrink-0 text-[15px] leading-none">
                  {TITLES[title].emoji}
                </span>
              ))}
            </span>
            <span className="block truncate text-[14px] text-[var(--text-soft)]">
              {mood && `${mood.emoji} `}
              {preview || (mood ? mood.label : `Sto ${entry.idTable}`)}
            </span>
          </span>
        </button>
      </li>
    );
  };

  const renderGiftItems = (items: GiftItem[], tone: 'pink' | 'neutral') => (
    <div className="mb-3 flex flex-wrap gap-2">
      {items.map((item, idx) => (
        <div key={idx} className={`flex items-center gap-1.5 rounded-full px-3 py-1 ${tone === 'pink' ? 'bg-pink-500/15' : 'bg-[var(--panel-2)]'}`}>
          <span className={`text-sm font-semibold tabular-nums ${tone === 'pink' ? 'text-pink-500' : 'text-[var(--text-soft)]'}`}>{item.quantity}×</span>
          <span className="text-sm font-medium text-[var(--text)]">{item.product?.productName}</span>
        </div>
      ))}
    </div>
  );

  const renderMessages = () => (
    <div ref={scrollRef} className="no-scrollbar flex-1 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-10">
      <h3 id="leaderboard-title" className="mb-5 text-center text-[28px] font-bold leading-tight tracking-tight text-[var(--text)]">
        Pokloni
      </h3>
      <div role="tablist" aria-label="Pokloni" className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-[var(--panel-2)] p-1">
        {([['received', `Primljeni (${messages.length})`], ['sent', `Poslati (${sentGifts.length})`]] as const).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={messagesTab === key}
            onClick={() => setMessagesTab(key)}
            className={`rounded-xl py-2.5 text-[15px] font-semibold transition-colors ${messagesTab === key ? 'bg-[var(--panel-strong)] text-[var(--text)] shadow-sm' : 'text-[var(--text-soft)]'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {messagesTab === 'received' ? (
        <div className="space-y-4">
          {messages.length > 0 ? messages.map((message) => {
            const sender = entries.find((entry) => entry.idTable === message.senderTable?.idTable) ?? message.senderTable;
            return (
              <article key={message.idOrder} className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[var(--soft-shadow)]">
                <div className="mb-3 flex items-center gap-3">
                  {sender && <Avatar table={sender} size={40} />}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-pink-500">Šalje</p>
                    <p className="truncate text-[17px] font-semibold text-[var(--text)]">{tableName(message.senderTable)}</p>
                  </div>
                  <span className="text-[13px] font-medium tabular-nums text-[var(--text-soft)]">{timeOf(message.orderTime)}</span>
                </div>
                {renderGiftItems(message.orderItems ?? [], 'pink')}
                <p className="mb-3 rounded-2xl bg-[var(--panel-2)] p-3.5 text-base leading-relaxed text-[var(--text)]">
                  {giftMessageText(message.specialRequests) || "Uživajte u piću!"}
                </p>
                <p className="mb-2 text-[13px] font-medium text-[var(--text-soft)]">
                  {message.reaction ? 'Tvoj odgovor' : 'Odgovori jednim dodirom'}
                </p>
                <div className="flex gap-2">
                  {REACTIONS.map((reaction) => {
                    const chosen = message.reaction === reaction.key;
                    return (
                      <button
                        key={reaction.key}
                        type="button"
                        onClick={() => void react(message.idOrder, reaction.key)}
                        aria-pressed={chosen}
                        aria-label={reaction.label}
                        className={`flex h-12 flex-1 items-center justify-center rounded-2xl text-[24px] transition-all active:scale-90 ${
                          chosen ? 'bg-pink-500/20 ring-2 ring-pink-500' : message.reaction ? 'bg-[var(--panel-2)] opacity-45' : 'bg-[var(--panel-2)]'
                        }`}
                      >
                        {reaction.emoji}
                      </button>
                    );
                  })}
                </div>
              </article>
            );
          }) : (
            <p className="py-16 text-center text-base font-medium text-[var(--text-soft)]">
              Još nema poklona. Pošalji ti prvi — možda ti vrate! 🍸
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          {sentGifts.length > 0 ? sentGifts.map((gift) => {
            const recipient = entries.find((entry) => entry.idTable === gift.recipientTable?.idTable) ?? gift.recipientTable;
            const reaction = reactionOf(gift.reaction);
            return (
              <article key={gift.idOrder} className="rounded-[1.5rem] border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[var(--soft-shadow)]">
                <div className="mb-3 flex items-center gap-3">
                  {recipient && <Avatar table={recipient} size={40} />}
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-[var(--text-soft)]">Za</p>
                    <p className="truncate text-[17px] font-semibold text-[var(--text)]">{tableName(gift.recipientTable)}</p>
                  </div>
                  <span className="text-[13px] font-medium tabular-nums text-[var(--text-soft)]">{timeOf(gift.orderTime)}</span>
                </div>
                {renderGiftItems(gift.orderItems ?? [], 'neutral')}
                {gift.message && <p className="mb-3 text-[15px] leading-relaxed text-[var(--text-soft)]">“{giftMessageText(gift.message)}”</p>}
                <div className={`flex items-center gap-2 rounded-2xl px-3.5 py-2.5 text-[15px] font-medium ${reaction ? 'bg-pink-500/15 text-[var(--text)]' : 'bg-[var(--panel-2)] text-[var(--text-soft)]'}`}>
                  {reaction ? (
                    <><span className="text-[22px] leading-none">{reaction.emoji}</span> Odgovorili su: {reaction.label}</>
                  ) : (
                    <>Čeka se odgovor…</>
                  )}
                </div>
              </article>
            );
          }) : (
            <p className="py-16 text-center text-base font-medium text-[var(--text-soft)]">
              Još nema poslatih poklona. Drži prst na nečijem krugu gore da pošalješ piće.
            </p>
          )}
        </div>
      )}
    </div>
  );

  const renderCamera = () => (
    <div className="absolute inset-0 z-50 flex flex-col bg-black">
      {isCameraLoading && (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
        </div>
      )}
      {profileError && (
        <p role="alert" className="absolute inset-x-6 top-8 z-20 rounded-[1rem] bg-red-600/90 px-3 py-2 text-center text-sm font-medium text-white">
          {profileError}
        </p>
      )}
      <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`} />
      <div className="absolute inset-x-0 bottom-12 flex items-center justify-around px-10">
        <button type="button" onClick={stopCamera} aria-label="Zatvori kameru" className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
          <XIcon size={18} />
        </button>
        <button
          type="button"
          onClick={captureAndUpload}
          disabled={isUploading || isCameraLoading}
          aria-label="Slikaj"
          className={`flex h-20 w-20 items-center justify-center rounded-full border-[6px] border-gray-500/30 bg-white shadow-2xl transition-transform active:scale-90 ${isUploading ? 'opacity-50' : ''}`}
        >
          {isUploading && <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />}
        </button>
        <button type="button" onClick={toggleCamera} aria-label="Okreni kameru" className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
          <RefreshIcon size={18} />
        </button>
      </div>
    </div>
  );

  const renderProfile = (entry: LeaderboardEntry) => {
    const photo = partyPhotoUrl(entry.party_photo);
    const mood = moodOf(entry.mood);

    return (
      <div ref={scrollRef} className="no-scrollbar flex-1 overflow-y-auto overscroll-y-contain touch-pan-y px-5 pb-10">
        <div className="flex flex-col items-center">
          <div className="relative mb-4 h-36 w-36">
            {/* Someone else's picture opens it full screen, like a status in the header strip. */}
            <PictureFrame
              onOpen={viewingOwnTable ? undefined : () => openStories(entry.idTable)}
              label={`Prikaži status: ${tableName(entry)}`}
            >
            {photo ? (
              <div className="relative h-full w-full overflow-hidden rounded-[2rem] border border-[var(--line)] bg-[var(--panel-2)] shadow-[var(--soft-shadow)]">
                <Image key={entry.party_photo} fill src={photo} alt="" sizes="9rem" className="object-cover" />
              </div>
            ) : (
              <div
                className="flex h-full w-full items-center justify-center rounded-[2rem] text-[52px] font-bold tracking-tight text-white shadow-[var(--soft-shadow)]"
                style={{ background: avatarGradient(entry.idTable) }}
              >
                {mood?.emoji ?? avatarText(entry)}
              </div>
            )}
            </PictureFrame>
            {viewingOwnTable && (
              <button type="button" onClick={() => void startCamera()} aria-label="Slikaj sliku stola" className="absolute -bottom-2 -right-2 flex h-12 w-12 items-center justify-center rounded-full border-4 border-[var(--app-bg)] bg-[var(--blue)] text-white transition-transform active:scale-90">
                <CameraIcon size={18} />
              </button>
            )}
          </div>

          <div className="mb-1 text-center">
            {isEditingUsername ? (
              <div className="flex flex-col items-center gap-3">
                <input
                  autoFocus
                  aria-label="Ime stola"
                  className="rounded-2xl border-2 border-[var(--blue)] bg-[var(--panel-2)] p-3 text-center text-2xl font-bold tracking-tight text-[var(--text)] outline-none"
                  value={newUsername}
                  maxLength={MAX_USERNAME_LENGTH}
                  onChange={(e) => setNewUsername(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleUpdateProfile({ username: newUsername });
                  }}
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setIsEditingUsername(false); setProfileError(null); }} className="rounded-full bg-[var(--panel-2)] px-5 py-2.5 text-[15px] font-semibold text-[var(--text)]">
                    Otkaži
                  </button>
                  <button type="button" disabled={isSavingProfile} onClick={() => void handleUpdateProfile({ username: newUsername })} className="rounded-full bg-[var(--blue)] px-6 py-2.5 text-[15px] font-semibold text-white disabled:opacity-50">
                    Sačuvaj
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-center gap-1">
                <h3 id="leaderboard-title" className="text-[28px] font-bold leading-tight tracking-tight text-[var(--text)]">
                  {tableName(entry)}
                </h3>
                {viewingOwnTable && (
                  <button
                    type="button"
                    onClick={() => { setNewUsername(entry.username || ""); setIsEditingUsername(true); }}
                    aria-label="Promeni ime stola"
                    className="flex h-11 w-11 items-center justify-center rounded-full text-[var(--text-soft)] transition-colors hover:text-[var(--text)]"
                  >
                    <PencilIcon size={18} />
                  </button>
                )}
              </div>
            )}
          </div>

          <p className="mb-3 text-[15px] font-medium text-[var(--text-soft)]">
            Sto {entry.idTable}
            {entry.rank ? ` · ${rankMedal(entry.rank) ? `${rankMedal(entry.rank)} ` : ''}${entry.rank}. mesto večeras` : ' · još bez ranga'}
          </p>

          {entry.titles.length > 0 && (
            <div className="mb-4 flex flex-wrap justify-center gap-1.5">
              {entry.titles.map((title) => (
                <span key={title} className="rounded-full bg-amber-400/15 px-3 py-1 text-[13px] font-semibold text-amber-500">
                  {TITLES[title].emoji} {TITLES[title].label}
                </span>
              ))}
            </div>
          )}

          {profileError && viewingOwnTable && (
            <p role="alert" className="mb-4 w-full max-w-sm rounded-[1rem] bg-red-500/10 px-3 py-2 text-center text-sm font-medium text-[var(--red)]">
              {profileError}
            </p>
          )}

          {viewingOwnTable ? (
            <div className="mb-4 w-full max-w-sm">
              <p className="mb-2 text-[13px] font-semibold uppercase tracking-wide text-[var(--text-soft)]">Raspoloženje</p>
              <div className="grid grid-cols-3 gap-2">
                {MOODS.map((option) => {
                  const chosen = entry.mood === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      aria-pressed={chosen}
                      onClick={() => void handleUpdateProfile({ mood: chosen ? null : option.key })}
                      className={`flex h-[68px] flex-col items-center justify-center gap-1 rounded-2xl border px-1 text-[13px] font-semibold leading-tight transition-[background-color,border-color,color,transform] duration-100 active:scale-95 ${
                        chosen ? 'border-transparent bg-[var(--blue)] text-white' : 'border-[var(--line)] bg-[var(--panel-2)] text-[var(--text)]'
                      }`}
                    >
                      <span aria-hidden className="text-[22px] leading-none">{option.emoji}</span>
                      <span className="w-full truncate text-center">{option.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : mood ? (
            <span className="mb-3 rounded-full bg-[var(--panel-2)] px-4 py-1.5 text-[16px] font-semibold text-[var(--text)]">
              {mood.emoji} {mood.label}
            </span>
          ) : null}

          <div className="mb-4 flex w-full max-w-sm flex-col items-center gap-3 text-center">
            {viewingOwnTable && <p className="self-start text-[13px] font-semibold uppercase tracking-wide text-[var(--text-soft)]">Status</p>}
            {isEditingDesc ? (
              <>
                <textarea
                  autoFocus
                  aria-label="Status"
                  placeholder="Npr. Slavimo rođendan, pridružite se! 🎉"
                  className="h-28 w-full resize-none rounded-[1.25rem] border-2 border-[var(--blue)] bg-[var(--panel-2)] p-4 text-base text-[var(--text)] outline-none"
                  value={newDesc}
                  maxLength={MAX_DESCRIPTION_LENGTH}
                  onChange={(e) => setNewDesc(e.target.value)}
                />
                <div className="flex gap-2">
                  <button type="button" onClick={() => { setIsEditingDesc(false); setProfileError(null); }} className="rounded-full bg-[var(--panel-2)] px-5 py-2.5 text-[15px] font-semibold text-[var(--text)]">
                    Otkaži
                  </button>
                  <button type="button" disabled={isSavingProfile} onClick={() => void handleUpdateProfile({ description: newDesc })} className="rounded-full bg-[var(--blue)] px-6 py-2.5 text-[15px] font-semibold text-white disabled:opacity-50">
                    Sačuvaj
                  </button>
                </div>
              </>
            ) : viewingOwnTable ? (
              <button
                type="button"
                onClick={() => { setNewDesc(entry.description || ""); setIsEditingDesc(true); }}
                className="flex w-full items-center gap-3 rounded-[1.25rem] bg-[var(--panel-2)] p-4 text-left"
              >
                <span className={`flex-1 text-base leading-relaxed ${entry.description ? 'text-[var(--text)]' : 'text-[var(--text-soft)]'}`}>
                  {entry.description || "Dodaj svoj status..."}
                </span>
                <PencilIcon size={16} className="shrink-0 text-[var(--text-soft)]" />
              </button>
            ) : (
              <p className="w-full rounded-[1.25rem] bg-[var(--panel-2)] p-4 text-base leading-relaxed text-[var(--text-soft)]">
                {entry.description || "Nema status."}
              </p>
            )}
          </div>

          {viewingOwnTable ? null : (
            <div className="mb-5 flex w-full max-w-sm gap-2">
              <button
                type="button"
                onClick={() => startGift(entry)}
                className="flex h-14 flex-1 items-center justify-center gap-2.5 rounded-2xl bg-pink-600 text-[17px] font-semibold text-white transition-all active:scale-[0.97]"
              >
                <GiftIcon size={18} />
                Pošalji piće
              </button>
              {hasStory(entry) && (
                <button
                  type="button"
                  onClick={() => openStories(entry.idTable)}
                  className="h-14 rounded-2xl bg-[var(--panel-2)] px-4 text-[15px] font-semibold text-[var(--text)] transition-all active:scale-[0.97]"
                >
                  Status
                </button>
              )}
            </div>
          )}
        </div>

        <div ref={listRef} className="scroll-mt-2">
          <h4 className="mb-3 mt-1 text-[20px] font-bold tracking-tight text-[var(--text)]">Rang lista večeras</h4>
          <ul className="flex flex-col gap-2">
            {activeEntries.map(renderTableRow)}
          </ul>
          {inactiveEntries.length > 0 && (
            <div className="mt-4">
              <button
                type="button"
                aria-expanded={showInactive}
                onClick={() => setShowInactive((value) => !value)}
                className="w-full rounded-2xl py-3 text-[15px] font-semibold text-[var(--blue)]"
              >
                {showInactive ? 'Sakrij ostale stolove' : `Ostali stolovi (${inactiveEntries.length})`}
              </button>
              {showInactive && <ul className="mt-2 flex flex-col gap-2">{inactiveEntries.map(renderTableRow)}</ul>}
            </div>
          )}
        </div>
      </div>
    );
  };

  const currentXPercent = (1 - dragProgress) * -100;
  const currentOpacity = dragProgress;
  const isVisible = dragProgress > 0 || isOpen;

  const modalContent = (
    <motion.div
      onPan={handlePan}
      onPanEnd={handlePanEnd}
      aria-hidden={!isVisible}
      className={`fixed inset-0 z-[10000] flex flex-col overflow-hidden touch-pan-y ${isVisible ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      <motion.div
        animate={{ opacity: currentOpacity }}
        transition={{ type: "tween" }}
        className="absolute inset-0 backdrop-blur-xl"
        onClick={closeLeaderboard}
      />

      <motion.div
        role="dialog"
        aria-modal="true"
        aria-labelledby="leaderboard-title"
        animate={{ opacity: currentOpacity, x: `${currentXPercent}%` }}
        transition={{ type: "tween" }}
        className="relative mx-auto flex h-full w-full max-w-lg flex-1 flex-col overflow-hidden border-t border-[var(--line)] bg-[var(--surface-glow)] shadow-[var(--soft-shadow)] lg:my-10 lg:rounded-[2.4rem] lg:border"
      >
        <div className="flex w-full shrink-0 items-center justify-between gap-2 p-4">
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (activeView === 'messages') {
                  setActiveView('profile');
                  return;
                }
                setActiveView('messages');
                stopCamera();
              }}
              className={`relative flex items-center gap-2 rounded-full px-4 py-3 text-[15px] font-semibold transition-colors active:scale-[0.97] ${
                activeView === 'messages' ? 'bg-pink-600 text-white' : 'bg-[var(--panel-2)] text-[var(--text)]'
              }`}
            >
              <ChatIcon size={16} />
              Pokloni
              {unreadGiftCount > 0 && activeView !== 'messages' && (
                <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-pink-600 px-1.5 text-[11px] font-bold tabular-nums text-white">
                  {unreadGiftCount}
                </span>
              )}
            </button>
            {activeView === 'profile' && !viewingOwnTable && (
              // Own picture, like the circle in the header strip: back to my profile.
              <button
                type="button"
                onClick={() => selectEntry(ownId)}
                aria-label="Moj profil"
                className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-full bg-[var(--panel-2)] active:scale-[0.97]"
              >
                <Avatar table={ownEntry ?? fallbackOwn} size={38} />
              </button>
            )}
          </div>
          <div className="flex shrink-0 gap-2">
            <ThemeToggle variant="plain" />
            <button
              type="button"
              onClick={closeLeaderboard}
              className="rounded-full bg-[var(--panel-2)] px-5 py-3 text-[15px] font-semibold text-[var(--text)] transition-colors active:scale-[0.97]"
            >
              Zatvori
            </button>
          </div>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === 'messages'
            ? renderMessages()
            : showCamera
              ? renderCamera()
              : selectedEntry
                ? renderProfile(selectedEntry)
                : null}
        </div>
      </motion.div>
    </motion.div>
  );

  return (
    <>
      {mounted && createPortal(modalContent, document.body)}
      <canvas ref={canvasRef} className="hidden" />
    </>
  );
}

function PictureFrame({ onOpen, label, children }: { onOpen?: () => void; label: string; children: React.ReactNode }) {
  if (!onOpen) return <>{children}</>;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={label}
      className="block h-full w-full rounded-[2rem] transition-transform active:scale-[0.97]"
    >
      {children}
    </button>
  );
}
