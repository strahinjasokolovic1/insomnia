"use client";

import Image from 'next/image';
import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../utils/supabase/client';
import { CameraIcon, ChatIcon, GiftIcon, PencilIcon, RefreshIcon, TrophyIcon, XIcon } from './ui-icons';
import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../utils/storageKeys';
import { motion, PanInfo } from 'framer-motion';
import { notifySessionExpired, readFunctionError } from '../utils/functionError';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;
const SELECTED_LEADERBOARD_TABLE_KEY = 'leaderboard_selected_table_id';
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

interface LeaderboardEntry {
  idTable: number;
  username: string | null;
  description: string | null;
  party_photo: string | null;
  total_spent?: number;
  rank?: number;
}

interface Message {
  idOrder: number;
  orderKind?: string | null;
  specialRequests: string;
  orderTime: string;
  senderTable: {
    idTable: number;
    username: string | null;
  } | null;
  orderItems: {
    quantity: number;
    product: {
      productName: string;
    } | null;
  }[];
}

interface LeaderboardProps {
  currentTableId: string;
  onOpenChange?: (isOpen: boolean) => void;
  dragProgress?: number;
}

function isSameTable(entryId: number | string | null | undefined, tableId: string | number | null | undefined) {
  if (entryId == null || tableId == null || tableId === '') return false;
  return String(entryId) === String(tableId);
}

function displayRank(rank?: number) {
  return rank == null || rank <= 0 ? '?' : String(rank);
}

export default function Leaderboard({ currentTableId, onOpenChange, dragProgress = 0 }: LeaderboardProps) {
  const [data, setData] = useState<LeaderboardEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeView, setActiveView] = useState<'profile' | 'messages'>('profile');
  const [selectedEntry, setSelectedEntry] = useState<LeaderboardEntry | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasNewMessage, setHasNewMessage] = useState(false);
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

  const selectedTableIdRef = useRef<number | null>(null);
  const latestMessageIdRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const storageUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/party-photos/`;
  const currentTableEntry = data.find((entry) => isSameTable(entry.idTable, currentTableId)) ?? null;
  const triggerLabel = currentTableEntry?.username?.trim() || (currentTableId ? `Sto #${currentTableId}` : 'Leaderboard');
  // Every upload gets a new file name, so the URL itself busts caches.
  const triggerPhoto = currentTableEntry?.party_photo
    ? `${storageUrl}${currentTableEntry.party_photo}`
    : null;
  const viewingOwnTable = Boolean(selectedEntry && isSameTable(selectedEntry.idTable, currentTableId));
  const rankedEntries = data
    .filter((entry) => !selectedEntry || entry.idTable !== selectedEntry.idTable)
    .slice()
    .sort((a, b) => (a.rank ?? Number.POSITIVE_INFINITY) - (b.rank ?? Number.POSITIVE_INFINITY));

  const stopCamera = useCallback(() => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
      videoRef.current.srcObject = null;
    }
    setShowCamera(false);
    setIsCameraLoading(false);
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      setMounted(true);
    });
  }, []);

  useEffect(() => {
    if (onOpenChange) onOpenChange(isOpen);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  useEffect(() => {
    if (isOpen || dragProgress > 0) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }

    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen, dragProgress]);

  const pinSelectedTable = useCallback((idTable: number) => {
    selectedTableIdRef.current = idTable;
    localStorage.setItem(SELECTED_LEADERBOARD_TABLE_KEY, String(idTable));
  }, []);

  const selectEntry = useCallback((entry: LeaderboardEntry) => {
    pinSelectedTable(entry.idTable);
    setSelectedEntry(entry);
    setActiveView('profile');
    setIsEditingUsername(false);
    setIsEditingDesc(false);
    setProfileError(null);
    stopCamera();
  }, [pinSelectedTable, stopCamera]);

  const selectOwnTable = useCallback(() => {
    const own = data.find((entry) => isSameTable(entry.idTable, currentTableId));
    if (own) {
      selectEntry(own);
      return;
    }
    selectedTableIdRef.current = currentTableId ? Number(currentTableId) : null;
    setSelectedEntry(null);
    setActiveView('profile');
    setIsEditingUsername(false);
    setIsEditingDesc(false);
    stopCamera();
  }, [currentTableId, data, selectEntry, stopCamera]);

  const fetchLeaderboard = useCallback(async () => {
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) return;

    const { data, error } = await supabase.functions.invoke('leaderboard-data', {
      body: { tableSessionToken },
    });
    if (error && (await readFunctionError(error)).status === 401) {
      notifySessionExpired();
      return;
    }
    if (error || !data) return;

    const finalData: LeaderboardEntry[] = data.leaderboard ?? [];
    const nextMessages: Message[] = data.messages ?? [];
    const latestMessageId = nextMessages[0]?.idOrder ?? null;

    if (
      latestMessageIdRef.current !== null &&
      latestMessageId !== null &&
      latestMessageId !== latestMessageIdRef.current &&
      (!isOpen || activeView !== 'messages')
    ) {
      setHasNewMessage(true);
    }

    latestMessageIdRef.current = latestMessageId;
    setData(finalData);

    setSelectedEntry((prev) => {
      const preferredTableId = selectedTableIdRef.current ?? prev?.idTable ?? Number(currentTableId);
      const updated = finalData.find((entry) => entry.idTable === preferredTableId)
        ?? finalData.find((entry) => isSameTable(entry.idTable, currentTableId))
        ?? null;

      if (updated) selectedTableIdRef.current = updated.idTable;
      return updated;
    });
  }, [activeView, currentTableId, isOpen]);

  useEffect(() => {
    if (!currentTableId) return;

    void fetchLeaderboard();

    const interval = window.setInterval(() => {
      void fetchLeaderboard();
    }, isOpen ? 10000 : 30000);

    return () => window.clearInterval(interval);
  }, [currentTableId, fetchLeaderboard, isOpen]);

  const openLeaderboard = useCallback(() => {
    selectOwnTable();
    setIsOpen(true);
  }, [selectOwnTable]);

  const closeLeaderboard = useCallback(() => {
    setIsOpen(false);
    stopCamera();
    setActiveView('profile');
  }, [stopCamera]);

  useEffect(() => {
    const handleToggle = (e: Event) => {
      const customEvent = e as CustomEvent<boolean>;
      if (customEvent.detail) {
        openLeaderboard();
      } else {
        closeLeaderboard();
      }
    };
    window.addEventListener('toggle-leaderboard', handleToggle);
    return () => window.removeEventListener('toggle-leaderboard', handleToggle);
  }, [openLeaderboard, closeLeaderboard]);

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    setProfileError(null);
    setIsCameraLoading(true);
    setShowCamera(true);

    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((track) => track.stop());
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: mode,
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        },
        audio: false,
      });

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => setIsCameraLoading(false);
      }
    } catch {
      setShowCamera(false);
      setIsCameraLoading(false);
      setProfileError('Kamera nije dostupna. Dozvolite pristup kameri u pregledacu.');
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
    // Downscale: a phone camera frame is several MB, the leaderboard shows ~250px.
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
        void fetchLeaderboard();
      }
    } catch (error) {
      setProfileError(error instanceof Error ? error.message : 'Slanje slike nije uspelo.');
    } finally {
      setIsUploading(false);
    }
  };

  const handleSendDrink = () => {
    if (!selectedEntry) return;
    localStorage.setItem(STORAGE_GIFTING_TO, String(selectedEntry.idTable));
    localStorage.setItem(STORAGE_GIFTING_NAME, selectedEntry.username || `Sto #${selectedEntry.idTable}`);
    window.dispatchEvent(new CustomEvent('gifting-changed'));
    setIsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateProfile = async (field: 'username' | 'description', value: string) => {
    if (!currentTableId || isSavingProfile) return;
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) {
      notifySessionExpired();
      return;
    }

    setIsSavingProfile(true);
    setProfileError(null);
    const { error } = await supabase.functions.invoke('update-profile', {
      body: { tableSessionToken, [field]: value },
    });
    setIsSavingProfile(false);

    if (error) {
      const failure = await readFunctionError(error);
      if (failure.status === 401) {
        notifySessionExpired();
        return;
      }
      setProfileError(failure.message);
      return;
    }

    setIsEditingUsername(false);
    setIsEditingDesc(false);
    void fetchLeaderboard();
  };

  const photoSrc = (entry: LeaderboardEntry) =>
    entry.party_photo ? `${storageUrl}${entry.party_photo}` : null;

  const renderTableRow = (entry: LeaderboardEntry, options: { pinned?: boolean; onClick?: () => void }) => {
    const src = photoSrc(entry);
    const content = (
      <>
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel-2)]">
          {src ? (
            <Image
              key={entry.party_photo}
              fill
              src={src}
              alt=""
              sizes="48px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-[var(--text-soft)] opacity-40">
              <CameraIcon size={16} />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1 text-left">
          <p className="truncate text-base font-semibold text-[var(--text)]">
            {entry.username || `Sto #${entry.idTable}`}
          </p>
          <p className="truncate text-sm font-medium text-[var(--text-soft)]">
            Sto #{entry.idTable}
          </p>
        </div>
        <span className="shrink-0 text-lg font-semibold tabular-nums text-[var(--blue)]">
          {displayRank(entry.rank)}
        </span>
      </>
    );

    const className = `flex w-full items-center gap-3 rounded-[1.6rem] border px-3 py-2.5 ${
      options.pinned
        ? 'border-[var(--line-strong)] bg-[var(--panel-strong)] shadow-[var(--soft-shadow)]'
        : 'border-[var(--line)] bg-[var(--panel)]'
    }`;

    if (options.onClick) {
      return (
        <button type="button" onClick={options.onClick} className={`${className} text-left transition-colors active:scale-[0.99]`}>
          {content}
        </button>
      );
    }

    return <div className={className}>{content}</div>;
  };

  // Handleri za praćenje prsta sa proverom da li je gest pretežno horizontalan
  const handlePan = useCallback((_: any, info: PanInfo) => {
    if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && info.offset.x < 0) {
      const progress = Math.max(0, 1 + info.offset.x / (window.innerWidth * 0.7));
      window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: progress }));
    }
  }, []);

  const handlePanEnd = useCallback((_: any, info: PanInfo) => {
    if (Math.abs(info.offset.x) > Math.abs(info.offset.y) && info.offset.x < 0) {
      if (info.offset.x < -window.innerWidth * 0.25 || info.velocity.x < -300) {
        window.dispatchEvent(new CustomEvent('toggle-leaderboard', { detail: false }));
        window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: 0 }));
      } else {
        window.dispatchEvent(new CustomEvent('sync-swipe-progress', { detail: 1 }));
      }
    }
  }, []);

  const currentXPercent = (1 - dragProgress) * -100;
  const currentOpacity = dragProgress;
  const isVisible = dragProgress > 0 || isOpen;

  const modalContent = (
    <motion.div 
      onPan={handlePan}
      onPanEnd={handlePanEnd}
      className={`fixed inset-0 z-[10000] flex flex-col overflow-hidden touch-pan-y ${isVisible ? 'pointer-events-auto' : 'pointer-events-none'}`}
    >
      <motion.div
        animate={{ opacity: currentOpacity }}
        transition={{ type: "spring", stiffness: 400, damping: 40 }}
        className="absolute inset-0 bg-black/70 backdrop-blur-xl"
        onClick={closeLeaderboard}
      />

      <motion.div 
        animate={{ 
          opacity: currentOpacity,
          x: `${currentXPercent}%`
        }}
        transition={{ type: "spring", stiffness: 400, damping: 40 }}
        className="relative mx-auto flex h-full w-full max-w-lg flex-1 flex-col overflow-hidden border-t border-[var(--line)] bg-[var(--surface-glow)] shadow-[var(--soft-shadow)] lg:my-10 lg:rounded-[2.4rem] lg:border"
      >
        <div className="flex w-full shrink-0 items-center justify-between gap-3 p-4">
          <button
            type="button"
            onClick={() => {
              if (activeView === 'messages') {
                setActiveView('profile');
                return;
              }
              setActiveView('messages');
              setHasNewMessage(false);
              stopCamera();
            }}
            className={`relative flex items-center gap-2 rounded-full border px-4 py-3 text-sm font-medium transition-colors ${
              activeView === 'messages'
                ? 'border-pink-500/40 bg-pink-600 text-white'
                : 'border-[var(--line)] bg-[var(--panel)] text-[var(--text)]'
            }`}
          >
            <ChatIcon size={16} />
            Poruke
            {hasNewMessage && activeView !== 'messages' && (
              <span className="absolute right-2 top-1.5 flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pink-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-pink-500" />
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={closeLeaderboard}
            className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-5 py-3 text-base font-medium text-[var(--text-soft)] transition-colors hover:text-[var(--text)]"
          >
            Zatvori
          </button>
        </div>

        <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden">
          {activeView === 'messages' ? (
            <div className="no-scrollbar flex-1 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-10">
              <h3 className="mb-8 text-center text-3xl font-semibold italic text-[var(--text)]">
                Primljeni
                <br />
                <span className="text-pink-400">Pokloni</span>
              </h3>
              <div className="space-y-6">
                {messages.length > 0 ? messages.map((message) => (
                  <div key={message.idOrder} className="relative rounded-[2.2rem] border border-pink-500/20 bg-[var(--panel)] p-6 shadow-[var(--soft-shadow)]">
                    <div className="mb-4 flex items-center justify-between border-b border-[var(--line)] pb-3">
                      <div className="flex flex-col">
                        <span className="text-sm font-medium text-pink-400">Salje vam:</span>
                        <span className="text-base font-semibold italic text-[var(--text)]">
                          {message.senderTable?.username || `Sto #${message.senderTable?.idTable}`}
                        </span>
                      </div>
                      <span className="text-sm font-medium italic text-[var(--text-soft)]">
                        {new Date(message.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}h
                      </span>
                    </div>

                    <div className="mb-4 flex flex-wrap gap-2">
                      {message.orderItems?.map((item, idx) => (
                        <div key={idx} className="flex items-center gap-2 rounded-full border border-pink-500/30 bg-pink-500/10 px-3 py-1">
                          <span className="text-sm font-semibold text-pink-300">{item.quantity}x</span>
                          <span className="text-sm font-medium text-[var(--text)]">{item.product?.productName}</span>
                        </div>
                      ))}
                    </div>

                    <p className="rounded-2xl bg-black/20 p-4 text-base font-medium italic leading-relaxed text-[var(--text-soft)]">
                      {message.specialRequests?.replace(/🎁 POKLON ZA STO \d+/, '').replace('| Poruka: ', '') || "Uzivajte u picu!"}
                    </p>
                  </div>
                )) : (
                  <div className="py-20 text-center text-base font-medium text-[var(--text)] opacity-30">
                    Nema primljenih poruka
                  </div>
                )}
              </div>
            </div>
          ) : showCamera ? (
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
                <button type="button" onClick={stopCamera} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
                  <XIcon size={18} />
                </button>
                <button
                  type="button"
                  onClick={captureAndUpload}
                  disabled={isUploading || isCameraLoading}
                  className={`flex h-20 w-20 items-center justify-center rounded-full border-[6px] border-gray-500/30 bg-white shadow-2xl transition-transform active:scale-90 ${isUploading ? 'opacity-50' : ''}`}
                >
                  {isUploading && <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />}
                </button>
                <button type="button" onClick={toggleCamera} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
                  <RefreshIcon size={18} />
                </button>
              </div>
            </div>
          ) : selectedEntry ? (
            <div className="no-scrollbar flex-1 overflow-y-auto overscroll-y-contain touch-pan-y px-5 pb-10">
              <div className="flex flex-col items-center">
                <div className="relative mb-5 h-52 w-52 sm:h-64 sm:w-64">
                  <div className="relative h-full w-full overflow-hidden rounded-[2.4rem] border border-[var(--line)] bg-[var(--panel)] shadow-[var(--soft-shadow)]">
                    {photoSrc(selectedEntry) ? (
                      <Image
                        key={selectedEntry.party_photo}
                        fill
                        src={photoSrc(selectedEntry) as string}
                        alt=""
                        sizes="(max-width: 640px) 13rem, 16rem"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--text-soft)] opacity-25">
                        <CameraIcon size={56} />
                      </div>
                    )}
                  </div>
                  {viewingOwnTable && (
                    <button type="button" onClick={() => void startCamera()} className="absolute -bottom-2 -right-2 rounded-2xl border-4 border-[var(--surface-glow)] bg-[var(--blue)] p-3 text-white shadow-xl transition-transform active:scale-90">
                      <CameraIcon size={18} />
                    </button>
                  )}
                </div>

                <div className="mb-4 text-center">
                  {isEditingUsername ? (
                    <div className="flex flex-col items-center gap-4">
                      <input
                        autoFocus
                        className="rounded-2xl border-2 border-[var(--blue)] bg-[var(--panel)] p-3 text-center text-2xl font-semibold text-[var(--text)] outline-none"
                        value={newUsername}
                        maxLength={MAX_USERNAME_LENGTH}
                        onChange={(e) => setNewUsername(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleUpdateProfile('username', newUsername);
                        }}
                      />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => { setIsEditingUsername(false); setProfileError(null); }} className="rounded-full bg-[var(--panel-2)] px-4 py-2 text-sm font-medium text-[var(--text-soft)]">
                          Otkazi
                        </button>
                        <button type="button" disabled={isSavingProfile} onClick={() => void handleUpdateProfile('username', newUsername)} className="rounded-full bg-[var(--blue)] px-6 py-2 text-sm font-medium text-white disabled:opacity-50">
                          Sacuvaj
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-3">
                      <h3 className="text-2xl font-semibold italic text-[var(--text)] sm:text-3xl">
                        {selectedEntry.username || `Sto #${selectedEntry.idTable}`}
                      </h3>
                      {viewingOwnTable && (
                        <button type="button" onClick={() => { setNewUsername(selectedEntry.username || ""); setIsEditingUsername(true); }} className="text-[var(--text-soft)] opacity-60 transition-colors hover:text-[var(--text)]">
                          <PencilIcon size={16} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {profileError && viewingOwnTable && (
                  <p role="alert" className="mb-4 w-full max-w-sm rounded-[1rem] bg-red-500/10 px-3 py-2 text-center text-sm font-medium text-[var(--red)]">
                    {profileError}
                  </p>
                )}

                <div className="mb-4 flex w-full max-w-sm flex-col items-center gap-4 text-center">
                  {isEditingDesc ? (
                    <>
                      <textarea
                        autoFocus
                        className="h-28 w-full resize-none rounded-[1.6rem] border-2 border-[var(--blue)] bg-[var(--panel)] p-5 text-center text-base font-medium italic text-[var(--text-soft)] outline-none"
                        value={newDesc}
                        maxLength={MAX_DESCRIPTION_LENGTH}
                        onChange={(e) => setNewDesc(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button type="button" onClick={() => { setIsEditingDesc(false); setProfileError(null); }} className="rounded-full bg-[var(--panel-2)] px-4 py-2 text-sm font-medium text-[var(--text-soft)]">
                          Otkazi
                        </button>
                        <button type="button" disabled={isSavingProfile} onClick={() => void handleUpdateProfile('description', newDesc)} className="rounded-full bg-[var(--blue)] px-6 py-2 text-sm font-medium text-white disabled:opacity-50">
                          Sacuvaj
                        </button>
                      </div>
                    </>
                  ) : (
                    <div
                      onClick={() => {
                        if (viewingOwnTable) {
                          setNewDesc(selectedEntry.description || "");
                          setIsEditingDesc(true);
                        }
                      }}
                      className={`relative w-full rounded-[1.6rem] border p-5 transition-all ${viewingOwnTable ? "cursor-pointer border-[var(--line-strong)] bg-[color-mix(in_srgb,var(--blue)_8%,transparent)]" : "border-[var(--line)] bg-[var(--panel)]"}`}
                    >
                      <p className="text-base font-medium italic leading-relaxed text-[var(--text-soft)]">
                        {selectedEntry.description || (viewingOwnTable ? "Dodaj svoj status..." : "Nema status.")}
                      </p>
                    </div>
                  )}
                </div>

                {!viewingOwnTable && (
                  <button
                    type="button"
                    onClick={handleSendDrink}
                    className="mb-5 flex w-full max-w-xs items-center justify-center gap-3 rounded-[1.5rem] bg-[var(--blue)] py-4 text-base font-semibold text-white shadow-xl transition-all active:scale-95"
                  >
                    <GiftIcon size={18} />
                    Pošalji poklon
                  </button>
                )}
              </div>

              <div className="mb-4 mt-1 h-px w-full bg-[var(--line)]" />

              <div className="flex flex-col gap-2">
                <div className="sticky top-0 z-10 bg-[var(--surface-glow)] pb-2 pt-1">
                  {renderTableRow(selectedEntry, { pinned: true })}
                </div>
                {rankedEntries.map((entry) => (
                  <div key={entry.idTable}>
                    {renderTableRow(entry, { onClick: () => selectEntry(entry) })}
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </motion.div>
    </motion.div>
  );

  return (
    <>
      <button type="button" onClick={openLeaderboard} className="group relative flex items-center gap-3 rounded-full border border-[var(--line)] bg-[var(--panel)] p-1.5 pr-5 shadow-[var(--soft-shadow)] backdrop-blur-2xl transition-all active:scale-95 hover:border-[var(--line-strong)]">
        {hasNewMessage && (
          <div className="absolute -right-0.5 -top-0.5 z-[100] flex h-5 w-5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pink-400 opacity-75" />
            <div className="relative inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-pink-600 text-white">
              <ChatIcon size={10} />
            </div>
          </div>
        )}
        <div className="relative h-12 w-12 overflow-hidden rounded-full border border-blue-500/20 bg-blue-500/10 text-[var(--blue)] shadow-lg">
          {triggerPhoto ? (
            <Image
              key={currentTableEntry?.party_photo}
              fill
              src={triggerPhoto}
              alt=""
              sizes="48px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <TrophyIcon size={20} />
            </div>
          )}
        </div>
        <div className="flex flex-col items-start leading-none">
          <span className="mb-1 text-xs font-medium text-[var(--blue)]">Ranking</span>
          <span className="max-w-[140px] truncate text-sm font-semibold text-[var(--text)] group-hover:text-[var(--blue)]">
            {triggerLabel}
          </span>
        </div>
      </button>

      {mounted && createPortal(modalContent, document.body)}
      <canvas ref={canvasRef} className="hidden" />
    </>
  );
}