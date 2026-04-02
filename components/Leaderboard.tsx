"use client";
import { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { supabase } from '../utils/supabase/client';

// --- INTERFEJSI ---
interface LeaderboardEntry {
  idTable: number;
  username: string | null;
  description: string | null;
  party_photo: string | null;
  total_spent: number;
  rank?: number;
}

interface Message {
  idOrder: number;
  specialRequests: string;
  orderTime: string;
  status: number;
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
  // --- STATE ---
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
  
  // --- NOVI CAMERA STATE ---
  const [showCamera, setShowCamera] = useState(false);
  const [facingMode, setFacingMode] = useState<"user" | "environment">("environment");
  const [isCameraLoading, setIsCameraLoading] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const STORAGE_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/party-photos/`;

  // --- LOGIKA ---
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => { if (onOpenChange) onOpenChange(isOpen); }, [isOpen, onOpenChange]);

  useEffect(() => {
    if (isOpen && activeView === 'messages') {
      setHasNewMessage(false);
    }
  }, [isOpen, activeView]);

  const fetchMessages = async () => {
    if (!currentTableId) return;
    const { data: msgs, error } = await supabase
      .from('Orders')
      .select(`
        idOrder, 
        specialRequests, 
        orderTime, 
        status,
        senderTable:Table!idTable (idTable, username),
        orderItems:Item!idOrder (
          quantity,
          product:Product!idProduct (productName)
        )
      `)
      .gt('status', 1000)
      .order('orderTime', { ascending: false });

    if (!error && msgs) {
      const filtered = (msgs as any[]).filter(m => (m.status % 100) === Number(currentTableId));
      setMessages(filtered);
    }
  };

  const fetchLeaderboard = async () => {
    const { data: orders, error: ordersError } = await supabase
      .from('Orders')
      .select(`
        idTable,
        Item (
          quantity,
          Product (price)
        )
      `);

    if (ordersError) return;

    const { data: tableDetails } = await supabase
      .from('Table')
      .select('idTable, username, description, party_photo');

    const spendingMap = (orders || []).reduce((acc: any, order: any) => {
      const orderTotal = order.Item?.reduce((sum: number, item: any) => {
        return sum + (Number(item.Product?.price || 0) * Number(item.quantity || 0));
      }, 0) || 0;
      acc[order.idTable] = (acc[order.idTable] || 0) + orderTotal;
      return acc;
    }, {});

    const finalData: LeaderboardEntry[] = (tableDetails || []).map(table => ({
      idTable: table.idTable,
      username: table.username,
      description: table.description,
      party_photo: table.party_photo,
      total_spent: spendingMap[table.idTable] || 0
    }))
    .sort((a, b) => b.total_spent - a.total_spent)
    .map((entry, index) => ({ ...entry, rank: index + 1 }));

    setData(finalData);

    if (selectedEntry) {
      const updated = finalData.find(e => e.idTable === selectedEntry.idTable);
      if (updated) setSelectedEntry(updated);
    } else if (currentTableId) {
      const me = finalData.find(e => String(e.idTable) === String(currentTableId));
      if (me) setSelectedEntry(me);
    }
  };

  useEffect(() => {
    if (!currentTableId) return;
    fetchLeaderboard();
    fetchMessages();

    const channel = supabase
      .channel('leaderboard-v2')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'Item' }, () => fetchLeaderboard())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'Table' }, () => fetchLeaderboard())
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'Orders' }, (payload) => {
        const newOrder = payload.new as any;
        if (newOrder.status > 1000 && (newOrder.status % 100) === Number(currentTableId)) {
          setHasNewMessage(true);
          fetchMessages();
        }
        fetchLeaderboard();
      })
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [currentTableId]);

  // --- NOVI CAMERA HANDLERI ---
  const stopCamera = () => {
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(track => track.stop());
      videoRef.current.srcObject = null;
    }
    setShowCamera(false);
    setIsCameraLoading(false);
  };

  const startCamera = async (mode: "user" | "environment" = facingMode) => {
    setIsCameraLoading(true);
    setShowCamera(true);
    
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach(t => t.stop());
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        video: { 
          facingMode: mode,
          width: { ideal: 1280 },
          height: { ideal: 1280 }
        }, 
        audio: false 
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.onloadedmetadata = () => {
          setIsCameraLoading(false);
        };
      }
    } catch (err) { 
      console.error(err);
      setShowCamera(false);
      setIsCameraLoading(false);
    }
  };

  const toggleCamera = () => {
    const newMode = facingMode === "user" ? "environment" : "user";
    setFacingMode(newMode);
    startCamera(newMode);
  };

  const captureAndUpload = async () => {
    if (!videoRef.current || !canvasRef.current || !currentTableId) return;
    setIsUploading(true);
    
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth; 
    canvas.height = video.videoHeight;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === "user") {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    
    ctx.drawImage(video, 0, 0);
    
    canvas.toBlob(async (blob) => {
      if (!blob) { setIsUploading(false); return; }
      const fileName = `table${currentTableId}.webp`;
      
      const { error: storageError } = await supabase.storage
        .from('party-photos')
        .upload(fileName, blob, { 
          upsert: true, 
          contentType: 'image/webp',
          cacheControl: '0' 
        });

      if (!storageError) {
        await supabase.from('Table').update({ party_photo: fileName }).eq('idTable', currentTableId);
        stopCamera();
        fetchLeaderboard();
      }
      setIsUploading(false);
    }, 'image/webp', 0.8);
  };

  const handleSendDrink = () => {
    if (!selectedEntry) return;
    localStorage.setItem('gifting_to', String(selectedEntry.idTable));
    localStorage.setItem('gifting_name', selectedEntry.username || `Sto #${selectedEntry.idTable}`);
    window.dispatchEvent(new Event('storage'));
    setIsOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateProfile = async (field: 'username' | 'description', value: string) => {
    if (!currentTableId) return;
    const updateData = field === 'username' ? { username: value } : { description: value };
    const { error } = await supabase.from('Table').update(updateData).eq('idTable', Number(currentTableId));
    if (!error) { 
      setIsEditingUsername(false); 
      setIsEditingDesc(false);
      fetchLeaderboard(); 
    }
  };

  const currentUserEntry = data.find(e => String(e.idTable) === String(currentTableId));

  // --- MODALNI SADRŽAJ ---
  const ModalContent = (
    <div className={`fixed inset-0 z-[10000] ${isOpen ? 'flex' : 'hidden'} flex-col overflow-hidden`}>
      <div className="absolute inset-0 bg-black/95 backdrop-blur-md" onClick={() => { setIsOpen(false); stopCamera(); }} />
      
      <div className="relative flex-1 w-full max-w-5xl mx-auto bg-[#0a1219] flex flex-row overflow-hidden lg:my-10 lg:rounded-[3rem] border-t border-gray-800 lg:border">
        
        {/* LEVA LISTA */}
        <div className="w-[85px] md:w-1/3 bg-[#111c26] border-r border-gray-800 flex flex-col h-full shrink-0">
          <div className="p-4 border-b border-gray-800 flex flex-col items-center">
             <span className="font-black text-[9px] uppercase text-blue-500 tracking-widest mb-4 italic text-center">Meni</span>
             <button 
                onClick={() => setActiveView('messages')}
                className={`w-full py-4 rounded-2xl flex flex-col items-center gap-1 transition-all relative ${activeView === 'messages' ? "bg-pink-600 text-white" : "bg-white/5 text-gray-400"}`}
             >
                <span className="text-xl">💝</span>
                <span className="text-[7px] font-black uppercase tracking-tighter">Poruke</span>
                {hasNewMessage && (
                  <div className="absolute top-2 right-4 flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-white opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-white"></span>
                  </div>
                )}
             </button>
          </div>
          <div className="flex-1 overflow-y-auto no-scrollbar pb-10">
            {data.map((entry) => (
              <button key={entry.idTable} onClick={() => { setSelectedEntry(entry); setActiveView('profile'); stopCamera(); }}
                className={`w-full p-5 flex flex-col items-center md:items-start border-l-4 transition-all ${selectedEntry?.idTable === entry.idTable && activeView === 'profile' ? "bg-blue-600/20 border-blue-600" : "border-transparent"}`}>
                <span className={`font-black text-[10px] md:text-lg uppercase italic text-center md:text-left ${selectedEntry?.idTable === entry.idTable && activeView === 'profile' ? "text-blue-500" : "text-white"}`}>
                    {entry.username || `#${entry.idTable}`}
                </span>
                <span className="text-[8px] text-gray-500 font-bold uppercase tracking-tighter">#{entry.rank} MESTO</span>
              </button>
            ))}
          </div>
        </div>

        {/* DESNI PANEL */}
        <div className="flex-1 relative flex flex-col h-full overflow-hidden">
          <div className="w-full flex justify-end p-4 shrink-0">
            <button onClick={() => { setIsOpen(false); stopCamera(); }} className="bg-white/5 px-5 py-2 rounded-full text-gray-400 text-[9px] font-black uppercase tracking-widest hover:text-white transition-colors">Zatvori</button>
          </div>
          
          <div className="flex-1 overflow-y-auto no-scrollbar p-6 flex flex-col items-center pb-32">
            {activeView === 'messages' ? (
                <div className="w-full max-w-md animate-in fade-in slide-in-from-right-4 duration-300">
                    <h3 className="text-white text-3xl font-black uppercase italic mb-8 tracking-tighter text-center leading-tight">Primljeni<br/><span className="text-pink-500">Pokloni 💝</span></h3>
                    <div className="space-y-6">
                        {messages.length > 0 ? messages.map((m) => (
                            <div key={m.idOrder} className="bg-gradient-to-br from-[#1a0a12] to-[#111c26] border border-pink-500/20 p-6 rounded-[2.5rem] relative shadow-2xl">
                                <div className="flex justify-between items-center mb-4 border-b border-pink-500/10 pb-3">
                                    <div className="flex flex-col">
                                        <span className="text-[8px] font-black text-pink-500 uppercase tracking-widest">Šalje vam:</span>
                                        <span className="text-white font-black text-xs uppercase italic">{m.senderTable?.username || `Sto #${m.senderTable?.idTable}`}</span>
                                    </div>
                                    <span className="text-[10px] text-gray-500 font-bold italic">{new Date(m.orderTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}h</span>
                                </div>
                                <div className="flex flex-wrap gap-2 mb-4">
                                  {m.orderItems?.map((item, idx) => (
                                    <div key={idx} className="bg-pink-500/10 border border-pink-500/30 px-3 py-1 rounded-full flex items-center gap-2">
                                      <span className="text-[10px] font-black text-pink-400">{item.quantity}x</span>
                                      <span className="text-[10px] font-bold text-white uppercase tracking-tight">{item.product?.productName}</span>
                                    </div>
                                  ))}
                                </div>
                                <p className="text-pink-100/90 text-[13px] font-medium italic leading-relaxed bg-black/20 p-4 rounded-2xl">
                                    {m.specialRequests?.replace(/🎁 POKLON ZA STO \d+/, '').replace('| Poruka: ', '') || "Uživajte u piću! 🥂"}
                                </p>
                            </div>
                        )) : (
                            <div className="text-center py-20 opacity-20 font-black uppercase text-[10px] tracking-widest text-white">Nema primljenih poruka</div>
                        )}
                    </div>
                </div>
            ) : (
                showCamera ? (
                    <div className="absolute inset-0 z-50 bg-black flex flex-col animate-in fade-in duration-300">
                        {isCameraLoading && (
                          <div className="absolute inset-0 flex items-center justify-center z-10 bg-black">
                            <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>
                          </div>
                        )}
                        <video ref={videoRef} autoPlay playsInline muted className={`w-full h-full object-cover ${facingMode === 'user' ? 'scale-x-[-1]' : ''}`} />
                        <div className="absolute bottom-12 inset-x-0 flex items-center justify-around px-10">
                            <button onClick={stopCamera} className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20 active:scale-90">✕</button>
                            <button 
                                onClick={captureAndUpload} 
                                disabled={isUploading || isCameraLoading}
                                className={`w-20 h-20 bg-white rounded-full border-[6px] border-gray-500/30 shadow-2xl active:scale-90 transition-transform flex items-center justify-center ${isUploading ? 'opacity-50' : ''}`}
                            >
                                {isUploading && <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin"></div>}
                            </button>
                            <button onClick={toggleCamera} className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-full flex items-center justify-center text-white border border-white/20 active:scale-90">🔄</button>
                        </div>
                    </div>
                ) : (
                    selectedEntry && (
                        <div className="w-full flex flex-col items-center animate-in fade-in duration-300">
                             <div className="relative w-48 h-48 md:w-64 md:h-64 mb-8">
                                <div className="w-full h-full rounded-[3rem] overflow-hidden border-2 border-gray-800 bg-[#111c26] shadow-2xl">
                                {selectedEntry.party_photo ? (
                                    <img key={selectedEntry.party_photo} src={`${STORAGE_URL}${selectedEntry.party_photo}?t=${Date.now()}`} className="w-full h-full object-cover" />
                                ) : (
                                    <div className="w-full h-full flex items-center justify-center text-5xl opacity-20">📸</div>
                                )}
                                </div>
                                {String(selectedEntry.idTable) === String(currentTableId) && (
                                <button onClick={() => startCamera()} className="absolute -bottom-2 -right-2 bg-blue-600 p-4 rounded-2xl shadow-xl border-4 border-[#0a1219] active:scale-90 transition-transform">
                                    <span className="text-white text-xl">📷</span>
                                </button>
                                )}
                            </div>

                            <div className="mb-4 text-center">
                                {isEditingUsername ? (
                                  <div className="flex flex-col items-center gap-4">
                                    <input 
                                        autoFocus className="bg-[#111c26] border-2 border-blue-600 text-white text-2xl font-black uppercase p-3 rounded-2xl text-center outline-none"
                                        value={newUsername} onChange={(e) => setNewUsername(e.target.value)}
                                        onKeyDown={(e) => { if (e.key === 'Enter') handleUpdateProfile('username', newUsername); }}
                                    />
                                    <div className="flex gap-2">
                                        <button onClick={() => setIsEditingUsername(false)} className="px-4 py-2 bg-white/5 text-gray-400 text-[10px] font-black uppercase rounded-full">Otkaži</button>
                                        <button onClick={() => handleUpdateProfile('username', newUsername)} className="px-6 py-2 bg-blue-600 text-white text-[10px] font-black uppercase rounded-full">Sačuvaj</button>
                                    </div>
                                  </div>
                                ) : (
                                <div className="flex items-center justify-center gap-3">
                                    <h3 className="text-3xl md:text-5xl font-black text-white uppercase italic tracking-tighter">
                                    {selectedEntry.username || `Sto #${selectedEntry.idTable}`}
                                    </h3>
                                    {String(selectedEntry.idTable) === String(currentTableId) && (
                                    <button onClick={() => { setNewUsername(selectedEntry.username || ""); setIsEditingUsername(true); }} className="opacity-30">✏️</button>
                                    )}
                                </div>
                                )}
                            </div>

                            <div className="w-full max-w-sm mb-10 text-center flex flex-col items-center gap-4">
                                {isEditingDesc ? (
                                    <>
                                        <textarea
                                            autoFocus
                                            className="w-full bg-[#111c26] border-2 border-blue-600 text-gray-300 text-sm md:text-base font-medium italic p-6 rounded-[2rem] text-center outline-none resize-none h-32"
                                            value={newDesc}
                                            onChange={(e) => setNewDesc(e.target.value)}
                                        />
                                        <div className="flex gap-2">
                                            <button onClick={() => setIsEditingDesc(false)} className="px-4 py-2 bg-white/5 text-gray-400 text-[10px] font-black uppercase rounded-full">Otkaži</button>
                                            <button onClick={() => handleUpdateProfile('description', newDesc)} className="px-6 py-2 bg-blue-600 text-white text-[10px] font-black uppercase rounded-full">Sačuvaj</button>
                                        </div>
                                    </>
                                ) : (
                                    <div onClick={() => { if (String(selectedEntry.idTable) === String(currentTableId)) { setNewDesc(selectedEntry.description || ""); setIsEditingDesc(true); } }}
                                        className={`relative w-full p-6 rounded-[2rem] border transition-all ${String(selectedEntry.idTable) === String(currentTableId) ? "bg-blue-600/5 border-blue-600/20 cursor-pointer" : "bg-white/5 border-white/5"}`}>
                                        <p className={`text-sm md:text-base font-medium italic leading-relaxed ${selectedEntry.description ? "text-gray-300" : "text-gray-600"}`}>
                                        {selectedEntry.description || (String(selectedEntry.idTable) === String(currentTableId) ? "Dodaj svoj status..." : "Nema status.")}
                                        </p>
                                    </div>
                                )}
                            </div>

                            {String(selectedEntry.idTable) !== String(currentTableId) ? (
                                <button 
                                    onClick={handleSendDrink} 
                                    className="w-full max-w-xs bg-blue-600 text-white py-5 rounded-[1.5rem] font-black text-xs uppercase tracking-[0.2em] shadow-xl active:scale-95 transition-all flex items-center justify-center gap-3"
                                >
                                    <span>🎁</span> POŠALJI PIĆE
                                </button>
                            ) : (
                                <div className="bg-[#111c26] border border-gray-800 p-8 rounded-[3rem] text-center w-full max-w-xs">
                                    <p className="text-gray-500 text-[10px] uppercase font-black mb-2 tracking-widest">TRENUTNI SCORE</p>
                                    <p className="text-white text-4xl font-black">{selectedEntry.total_spent?.toLocaleString()} <span className="text-blue-500 text-sm">RSD</span></p>
                                </div>
                            )}
                        </div>
                    )
                )
            )}
          </div>
        </div>
      </div>
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );

  return (
    <>
      <button onClick={() => setIsOpen(true)} className="relative flex items-center gap-3 bg-[#0a1219] border border-gray-800 p-1.5 rounded-full pr-5 active:scale-95 transition-all">
        {hasNewMessage && (
            <div className="absolute -top-1 -right-1 flex h-6 w-6 z-[100]">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-pink-400 opacity-75"></span>
                <div className="relative inline-flex rounded-full h-6 w-6 bg-pink-600 border-2 border-[#0a1219] items-center justify-center text-[10px]">💬</div>
            </div>
        )}
        <div className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center font-black text-white text-sm overflow-hidden border-2 border-white/10 shadow-lg">
          {currentUserEntry?.party_photo ? (
            <img src={`${STORAGE_URL}${currentUserEntry.party_photo}?t=${Date.now()}`} className="w-full h-full object-cover" />
          ) : <span>🏆</span>}
        </div>
        <div className="flex flex-col items-start leading-none">
          <span className="text-[8px] font-black text-blue-500 uppercase tracking-widest mb-1">RANKING</span>
          <span className="text-white font-black text-[10px] uppercase italic tracking-tighter">{currentUserEntry?.username || `Sto #${currentTableId}`}</span>
        </div>
      </button>

      {mounted && createPortal(ModalContent, document.body)}
    </>
  );
}