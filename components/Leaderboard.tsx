"use client";

import Image from 'next/image';
import { useEffect, useState, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../utils/supabase/client';
import { CameraIcon, ChatIcon, GiftIcon, PencilIcon, RefreshIcon, TrophyIcon, XIcon } from './ui-icons';
import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../utils/storageKeys';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;
const SELECTED_LEADERBOARD_TABLE_KEY = 'leaderboard_selected_table_id';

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
}

export default function Leaderboard({ currentTableId, onOpenChange }: LeaderboardProps) {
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
  const [photoVersion, setPhotoVersion] = useState(0);
  const [showCamera, setShowCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [isCameraLoading, setIsCameraLoading] = useState(false);

  const selectedTableIdRef = useRef<number | null>(null);
  const latestMessageIdRef = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const storageUrl = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/party-photos/`;
  const currentTableEntry = data.find((entry) => String(entry.idTable) === String(currentTableId)) ?? null;
  const triggerLabel = currentTableEntry?.username?.trim() || (currentTableId ? `Sto #${currentTableId}` : 'Leaderboard');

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
      setPhotoVersion(Date.now());
      const storedSelectedTable = localStorage.getItem(SELECTED_LEADERBOARD_TABLE_KEY);
      if (storedSelectedTable) selectedTableIdRef.current = Number(storedSelectedTable);
      setMounted(true);
    });
  }, []);

  useEffect(() => {
    if (onOpenChange) onOpenChange(isOpen);
  }, [isOpen, onOpenChange]);

  useEffect(() => {
    return () => stopCamera();
  }, [stopCamera]);

  const pinSelectedTable = useCallback((idTable: number) => {
    selectedTableIdRef.current = idTable;
    localStorage.setItem(SELECTED_LEADERBOARD_TABLE_KEY, String(idTable));
  }, []);

  const fetchLeaderboard = useCallback(async () => {
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) return;

    const { data, error } = await supabase.functions.invoke('leaderboard-data', {
      body: { tableSessionToken },
    });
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
    setMessages(nextMessages);

    setSelectedEntry((prev) => {
      const preferredTableId = selectedTableIdRef.current ?? prev?.idTable ?? Number(currentTableId);
      const updated = finalData.find((entry) => entry.idTable === preferredTableId)
        ?? finalData.find((entry) => String(entry.idTable) === String(currentTableId))
        ?? null;

      if (updated) selectedTableIdRef.current = updated.idTable;
      return updated;
    });
  }, [activeView, currentTableId, isOpen]);

  useEffect(() => {
    if (!currentTableId) return;

    queueMicrotask(() => {
      void fetchLeaderboard();
    });

    const interval = window.setInterval(() => {
      void fetchLeaderboard();
    }, 10000);

    return () => window.clearInterval(interval);
  }, [currentTableId, fetchLeaderboard]);

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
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
    }
  };

  const toggleCamera = () => {
    const nextMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(nextMode);
    void startCamera(nextMode);
  };

  const captureAndUpload = async () => {
    if (!videoRef.current || !canvasRef.current || !currentTableId) return;
    setIsUploading(true);

    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      setIsUploading(false);
      return;
    }

    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }

    ctx.drawImage(video, 0, 0);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        setIsUploading(false);
        return;
      }

      const reader = new FileReader();
      reader.onloadend = async () => {
        const imageBase64 = reader.result as string;
        const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
        if (!tableSessionToken) {
          setIsUploading(false);
          return;
        }

        const { error } = await supabase.functions.invoke('upload-party-photo', {
          body: { tableSessionToken, imageBase64 },
        });

        if (!error) {
          setPhotoVersion(Date.now());
          stopCamera();
          void fetchLeaderboard();
        }

        setIsUploading(false);
      };
      reader.readAsDataURL(blob);
    }, 'image/webp', 0.8);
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
    if (!currentTableId) return;
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) return;

    const { error } = await supabase.functions.invoke('update-profile', {
      body: { tableSessionToken, [field]: value },
    });

    if (!error) {
      setIsEditingUsername(false);
      setIsEditingDesc(false);
      void fetchLeaderboard();
    }
  };

  const modalContent = (
    <div className={`fixed inset-0 z-[10000] ${isOpen ? 'flex' : 'hidden'} flex-col overflow-hidden`}>
      <div className="absolute inset-0 bg-black/70 backdrop-blur-xl" onClick={() => { setIsOpen(false); stopCamera(); }} />

      <div className="relative mx-auto flex h-full w-full max-w-5xl flex-1 flex-row overflow-hidden border-t border-[var(--line)] bg-[var(--surface-glow)] shadow-[var(--soft-shadow)] lg:my-10 lg:rounded-[3rem] lg:border">
        <div className="flex h-full w-[96px] shrink-0 flex-col border-r border-[var(--line)] bg-[var(--panel)] md:w-[220px]">
          <div className="flex flex-col items-center border-b border-[var(--line)] p-4">
            <span className="mb-4 text-sm font-medium text-[var(--blue)]">Meni</span>
            <button
              onClick={() => {
                setActiveView('messages');
                setHasNewMessage(false);
              }}
              className={`relative flex w-full flex-col items-center justify-center gap-2 rounded-[1.6rem] px-3 py-3 transition-all ${activeView === 'messages' ? "bg-pink-600 text-white" : "border border-[var(--line)] bg-[var(--panel-2)] text-[var(--text)]"}`}
            >
              <ChatIcon size={18} />
              <span className="text-sm font-medium">Poruke</span>
              {hasNewMessage && (
                <div className="absolute right-3 top-2 flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-white" />
                </div>
              )}
            </button>
          </div>

          <div className="no-scrollbar flex-1 overflow-y-auto pb-8">
            {data.map((entry) => (
              <button
                key={entry.idTable}
                onClick={() => {
                  pinSelectedTable(entry.idTable);
                  setSelectedEntry(entry);
                  setActiveView('profile');
                  stopCamera();
                }}
                className={`flex w-full flex-col items-center border-l-4 px-3 py-4 text-center transition-all md:items-start md:text-left ${selectedEntry?.idTable === entry.idTable && activeView === 'profile' ? "border-blue-600 bg-blue-600/12" : "border-transparent"}`}
              >
                <span className={`text-base font-semibold ${selectedEntry?.idTable === entry.idTable && activeView === 'profile' ? "text-[var(--blue)]" : "text-[var(--text)]"}`}>
                  {entry.username || `#${entry.idTable}`}
                </span>
                <span className="mt-1 text-sm font-medium text-[var(--text-soft)]">#{entry.rank}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="relative flex h-full flex-1 flex-col overflow-hidden">
          <div className="flex w-full shrink-0 justify-end p-4">
            <button
              onClick={() => { setIsOpen(false); stopCamera(); }}
              className="rounded-full border border-[var(--line)] bg-[var(--panel)] px-5 py-3 text-base font-medium text-[var(--text-soft)] transition-colors hover:text-[var(--text)]"
            >
              Zatvori
            </button>
          </div>

          <div className="no-scrollbar flex flex-1 flex-col items-center overflow-y-auto p-6 pb-32">
            {activeView === 'messages' ? (
              <div className="animate-in fade-in slide-in-from-right-4 w-full max-w-md duration-300">
                <h3 className="mb-8 text-center text-3xl font-semibold italic text-white">
                  Primljeni
                  <br />
                  <span className="text-pink-400">Pokloni</span>
                </h3>
                <div className="space-y-6">
                  {messages.length > 0 ? messages.map((message) => (
                    <div key={message.idOrder} className="relative rounded-[2.2rem] border border-pink-500/20 bg-gradient-to-br from-[#1a0a12] to-[#111c26] p-6 shadow-2xl">
                      <div className="mb-4 flex items-center justify-between border-b border-pink-500/10 pb-3">
                        <div className="flex flex-col">
                          <span className="text-sm font-medium text-pink-400">Salje vam:</span>
                          <span className="text-base font-semibold italic text-white">
                            {message.senderTable?.username || `Sto #${message.senderTable?.idTable}`}
                          </span>
                        </div>
                        <span className="text-sm font-medium italic text-gray-400">
                          {new Date(message.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}h
                        </span>
                      </div>

                      <div className="mb-4 flex flex-wrap gap-2">
                        {message.orderItems?.map((item, idx) => (
                          <div key={idx} className="flex items-center gap-2 rounded-full border border-pink-500/30 bg-pink-500/10 px-3 py-1">
                            <span className="text-sm font-semibold text-pink-300">{item.quantity}x</span>
                            <span className="text-sm font-medium text-white">{item.product?.productName}</span>
                          </div>
                        ))}
                      </div>

                      <p className="rounded-2xl bg-black/20 p-4 text-base font-medium italic leading-relaxed text-pink-100/90">
                        {message.specialRequests?.replace(/🎁 POKLON ZA STO \d+/, '').replace('| Poruka: ', '') || "Uzivajte u picu!"}
                      </p>
                    </div>
                  )) : (
                    <div className="py-20 text-center text-base font-medium text-white opacity-30">
                      Nema primljenih poruka
                    </div>
                  )}
                </div>
              </div>
            ) : showCamera ? (
              <div className="animate-in fade-in absolute inset-0 z-50 flex flex-col bg-black duration-300">
                {isCameraLoading && (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-black">
                    <div className="h-12 w-12 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />
                  </div>
                )}
                <video ref={videoRef} autoPlay playsInline muted className={`h-full w-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`} />
                <div className="absolute inset-x-0 bottom-12 flex items-center justify-around px-10">
                  <button onClick={stopCamera} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
                    <XIcon size={18} />
                  </button>
                  <button
                    onClick={captureAndUpload}
                    disabled={isUploading || isCameraLoading}
                    className={`flex h-20 w-20 items-center justify-center rounded-full border-[6px] border-gray-500/30 bg-white shadow-2xl transition-transform active:scale-90 ${isUploading ? 'opacity-50' : ''}`}
                  >
                    {isUploading && <div className="h-10 w-10 animate-spin rounded-full border-4 border-blue-600 border-t-transparent" />}
                  </button>
                  <button onClick={toggleCamera} className="flex h-12 w-12 items-center justify-center rounded-full border border-white/20 bg-white/10 text-white backdrop-blur-md active:scale-90">
                    <RefreshIcon size={18} />
                  </button>
                </div>
              </div>
            ) : selectedEntry ? (
              <div className="animate-in fade-in flex w-full flex-col items-center duration-300">
                <div className="relative mb-8 h-48 w-48 md:h-64 md:w-64">
                  <div className="relative h-full w-full overflow-hidden rounded-[3rem] border-2 border-gray-800 bg-[#111c26] shadow-2xl">
                    {selectedEntry.party_photo ? (
                      <Image
                        key={selectedEntry.party_photo}
                        fill
                        src={`${storageUrl}${selectedEntry.party_photo}?t=${photoVersion}`}
                        alt=""
                        sizes="(max-width: 768px) 12rem, 16rem"
                        className="object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-[var(--text-soft)] opacity-25">
                        <CameraIcon size={42} />
                      </div>
                    )}
                  </div>
                  {String(selectedEntry.idTable) === String(currentTableId) && (
                    <button onClick={() => void startCamera()} className="absolute -bottom-2 -right-2 rounded-2xl border-4 border-[#0a1219] bg-blue-600 p-4 shadow-xl transition-transform active:scale-90">
                      <CameraIcon size={20} className="text-white" />
                    </button>
                  )}
                </div>

                <div className="mb-4 text-center">
                  {isEditingUsername ? (
                    <div className="flex flex-col items-center gap-4">
                      <input
                        autoFocus
                        className="rounded-2xl border-2 border-blue-600 bg-[#111c26] p-3 text-center text-2xl font-semibold text-white outline-none"
                        value={newUsername}
                        onChange={(e) => setNewUsername(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') void handleUpdateProfile('username', newUsername);
                        }}
                      />
                      <div className="flex gap-2">
                        <button onClick={() => setIsEditingUsername(false)} className="rounded-full bg-white/5 px-4 py-2 text-sm font-medium text-gray-300">
                          Otkazi
                        </button>
                        <button onClick={() => void handleUpdateProfile('username', newUsername)} className="rounded-full bg-blue-600 px-6 py-2 text-sm font-medium text-white">
                          Sacuvaj
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-3">
                      <h3 className="text-3xl font-semibold italic text-[var(--text)] md:text-5xl">
                        {selectedEntry.username || `Sto #${selectedEntry.idTable}`}
                      </h3>
                      {String(selectedEntry.idTable) === String(currentTableId) && (
                        <button onClick={() => { setNewUsername(selectedEntry.username || ""); setIsEditingUsername(true); }} className="text-[var(--text-soft)] opacity-60 transition-colors hover:text-[var(--text)]">
                          <PencilIcon size={16} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <div className="mb-10 flex w-full max-w-sm flex-col items-center gap-4 text-center">
                  {isEditingDesc ? (
                    <>
                      <textarea
                        autoFocus
                        className="h-32 w-full resize-none rounded-[2rem] border-2 border-blue-600 bg-[#111c26] p-6 text-center text-base font-medium italic text-gray-300 outline-none"
                        value={newDesc}
                        onChange={(e) => setNewDesc(e.target.value)}
                      />
                      <div className="flex gap-2">
                        <button onClick={() => setIsEditingDesc(false)} className="rounded-full bg-white/5 px-4 py-2 text-sm font-medium text-gray-300">
                          Otkazi
                        </button>
                        <button onClick={() => void handleUpdateProfile('description', newDesc)} className="rounded-full bg-blue-600 px-6 py-2 text-sm font-medium text-white">
                          Sacuvaj
                        </button>
                      </div>
                    </>
                  ) : (
                    <div
                      onClick={() => {
                        if (String(selectedEntry.idTable) === String(currentTableId)) {
                          setNewDesc(selectedEntry.description || "");
                          setIsEditingDesc(true);
                        }
                      }}
                      className={`relative w-full rounded-[2rem] border p-6 transition-all ${String(selectedEntry.idTable) === String(currentTableId) ? "cursor-pointer border-blue-600/20 bg-blue-600/5" : "border-[var(--line)] bg-[var(--panel)]"}`}
                    >
                      <p className="text-base font-medium italic leading-relaxed text-[var(--text-soft)]">
                        {selectedEntry.description || (String(selectedEntry.idTable) === String(currentTableId) ? "Dodaj svoj status..." : "Nema status.")}
                      </p>
                    </div>
                  )}
                </div>

                {String(selectedEntry.idTable) !== String(currentTableId) ? (
                  <button
                    onClick={handleSendDrink}
                    className="flex w-full max-w-xs items-center justify-center gap-3 rounded-[1.5rem] bg-blue-600 py-5 text-base font-semibold text-white shadow-xl transition-all active:scale-95"
                  >
                    <GiftIcon size={18} />
                    Posalji pice
                  </button>
                ) : (
                  <div className="w-full max-w-xs rounded-[3rem] border border-gray-800 bg-[#111c26] p-8 text-center">
                    <p className="mb-2 text-sm font-medium text-gray-400">Tvoj score</p>
                    <p className="text-4xl font-black text-white">
                      {(selectedEntry.total_spent ?? 0).toLocaleString()} <span className="text-sm text-blue-500">RSD</span>
                    </p>
                    <p className="mt-3 text-sm font-medium text-gray-400">Rang #{selectedEntry.rank}</p>
                  </div>
                )}
              </div>
            ) : null}
          </div>
        </div>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );

  return (
    <>
      <button onClick={() => setIsOpen(true)} className="group relative flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--panel)] p-1 pr-3 shadow-[var(--soft-shadow)] transition-all active:scale-95 hover:border-[var(--line-strong)]">
        {hasNewMessage && (
          <div className="absolute -right-0.5 -top-0.5 z-[100] flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pink-400 opacity-75" />
            <div className="relative inline-flex h-4 w-4 items-center justify-center rounded-full border-2 border-[var(--app-bg)] bg-pink-600 text-white">
              <ChatIcon size={8} />
            </div>
          </div>
        )}
        <div className="relative h-8 w-8 overflow-hidden rounded-full border border-blue-500/20 bg-blue-500/10 text-[var(--blue)] shadow-lg">
          {currentTableEntry?.party_photo ? (
            <Image
              key={currentTableEntry.party_photo}
              fill
              src={`${storageUrl}${currentTableEntry.party_photo}?t=${photoVersion}`}
              alt=""
              sizes="32px"
              className="object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <TrophyIcon size={14} />
            </div>
          )}
        </div>
        <div className="flex flex-col items-start leading-none">
          <span className="mb-0.5 text-[10px] font-medium text-[var(--blue)]">Ranking</span>
          <span className="max-w-[120px] truncate text-xs font-semibold text-[var(--text)] group-hover:text-[var(--blue)]">
            {triggerLabel}
          </span>
        </div>
      </button>

      {mounted && createPortal(modalContent, document.body)}
    </>
  );
}
