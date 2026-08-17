"use client";
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../utils/supabase/client'; 
import { CartProvider } from '../context/CartContext';
import Menu from '../components/Menu';
import Cart from '../components/cart-segments/Cart';
import Leaderboard from '../components/Leaderboard';

import { STORAGE_TABLE_UUID, STORAGE_SESSION_TOKEN } from '../utils/storageKeys';
import type { HottestStat, Product } from '../utils/types';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;

export default function Home() {
  return (
    <Suspense fallback={<div className="p-8 text-center bg-[#0a1219] h-screen text-white flex items-center justify-center font-black uppercase italic">Učitavanje...</div>}>
      <RestaurantContent />
    </Suspense>
  );
}

function RestaurantContent() {
  const [products, setProducts] = useState<Product[]>([]);
  const [hottestStats, setHottestStats] = useState<HottestStat[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [realTableId, setRealTableId] = useState<string | null>(null);
  const [hasCheckedSession, setHasCheckedSession] = useState(false);
  const [isWaiterCalled, setIsWaiterCalled] = useState(false);
  const [isTogglingWaiter, setIsTogglingWaiter] = useState(false);
  const searchParams = useSearchParams();

  const fetchProductsWithCategories = async () => {
    const { data, error } = await supabase.functions.invoke('get-catalog');
    if (!error && data?.products) {
      setProducts(data.products);
      setHottestStats(data.hottestStats ?? []);
    }
  };

  const toggleWaiterCall = async () => {
    const currentUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!currentUuid || !tableSessionToken || isTogglingWaiter) return;

    const prevStatus = isWaiterCalled;
    setIsTogglingWaiter(true);
    setIsWaiterCalled(!prevStatus);

    try {
      const { data, error } = await supabase.functions.invoke('toggle-waiter', {
        body: { tableSessionToken },
      });

      if (error || !data) {
        setIsWaiterCalled(prevStatus);
      } else if (typeof data.waiterCall === 'boolean') {
        setIsWaiterCalled(data.waiterCall);
      }
    } finally {
      setIsTogglingWaiter(false);
    }
  };

  useEffect(() => {
    const urlUuid = searchParams.get('table');
    const storedUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);

    const initSession = async () => {
      if (urlUuid && storedUuid && urlUuid !== storedUuid) {
        sessionStorage.removeItem(SESSION_TOKEN_KEY);
        setIsAuthenticated(false);
        setRealTableId(null);
      }

      const currentUuid = urlUuid || storedUuid;

      if (!currentUuid) { 
        setHasCheckedSession(true); 
        return; 
      }

      if (urlUuid) {
        sessionStorage.setItem(STORAGE_TABLE_UUID, urlUuid);
        window.history.replaceState({}, '', window.location.pathname);
      }

      // Read token AFTER any potential removeItem above
      const existingToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
      const { data: contextData, error: contextError } = await supabase.functions.invoke('table-context', {
        body: { tableSessionToken: existingToken, tableUuid: currentUuid },
      });

      if (!contextError && contextData?.table) {
        setRealTableId(contextData.table.idTable.toString());
        setIsWaiterCalled(contextData.table.waiterCall);

        if (existingToken && contextData.sessionValid && (!urlUuid || urlUuid === storedUuid)) {
          setIsAuthenticated(true);
          await fetchProductsWithCategories();
        } else {
          sessionStorage.removeItem(SESSION_TOKEN_KEY);
          setIsAuthenticated(false);
        }
      }
      setHasCheckedSession(true);
    };

    initSession();
  }, [searchParams]);

  useEffect(() => {
    if (!realTableId) return;

    const channel = supabase
      .channel(`table-status-${realTableId}`)
      .on('postgres_changes', 
        { 
          event: 'UPDATE', 
          schema: 'public', 
          table: 'Table', 
          filter: `idTable=eq.${realTableId}` 
        }, 
        (payload) => {
          if (payload.new && typeof payload.new.waiterCall !== 'undefined') {
            setIsWaiterCalled(payload.new.waiterCall);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [realTableId]);

  const handleLogin = async () => {
    const currentUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);
    if (!pin || isVerifying || !currentUuid) return;
    setIsVerifying(true);
    setPinError("");

    const { data, error } = await supabase.functions.invoke('table-login', {
      body: { tableUuid: currentUuid, pin },
    });

    setPin(""); // Clear PIN immediately — never retain it in state

    try {
      if (!error && data?.tableSessionToken && data?.table) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.tableSessionToken);
        setRealTableId(data.table.idTable.toString());
        setIsWaiterCalled(data.table.waiterCall);
        setIsAuthenticated(true);
        await fetchProductsWithCategories();
      } else {
        setPinError("Pogrešan PIN!");
      }
    } finally {
      setIsVerifying(false);
    }
  };

  if (!hasCheckedSession) return <div className="h-screen bg-[#0a1219] flex items-center justify-center text-white font-black italic uppercase tracking-widest animate-pulse">Insomnia...</div>;

  const currentUuid = typeof window !== 'undefined' ? sessionStorage.getItem(STORAGE_TABLE_UUID) : null;
  if (!currentUuid && !searchParams.get('table')) return <NoTableScreen />;

  if (!isAuthenticated) return <LoginScreen tableId={realTableId || "..."} pin={pin} setPin={setPin} handleLogin={handleLogin} isVerifying={isVerifying} pinError={pinError} />;

  return (
    <CartProvider> 
      <div className="min-h-screen bg-[#0a1219] text-white">
        
        {/* HEADER */}
        <header className="bg-[#111c26]/80 backdrop-blur-2xl border-b border-gray-800/50 sticky top-0 z-40 px-4 py-3">
          <div className="max-w-7xl mx-auto flex items-center justify-between">
            
            {/* LEVO: LEADERBOARD */}
            <Leaderboard currentTableId={realTableId || ""} />

            {/* DESNO: STO INFO & WAITER CALL BUTTON */}
            <div className="flex items-center gap-4">
              
              <div className="flex flex-col items-end">
                <span className="text-[9px] font-black text-gray-500 uppercase tracking-widest mb-0.5 self-center">
                  Aktivni
                </span>
                <div className="bg-blue-600/10 border border-blue-500/30 px-4 py-1.5 rounded-xl">
                  <span className="text-xs md:text-sm font-black uppercase italic tracking-tighter text-blue-500">
                    Sto #{realTableId}
                  </span>
                </div>
              </div>

              <button 
                onClick={toggleWaiterCall}
                disabled={isTogglingWaiter}
                className={`flex flex-col items-center justify-center w-14 h-14 rounded-full border transition-all duration-500 shadow-2xl active:scale-90 ${
                  !isWaiterCalled 
                  ? "bg-green-500/20 border-green-500/50 shadow-[0_0_20px_rgba(34,197,94,0.3)] animate-pulse" 
                  : "bg-white/5 border-white/10 opacity-30 grayscale"
                } ${isTogglingWaiter ? "cursor-wait opacity-60" : ""}`}
              >
                <span className={`text-xl transition-transform ${!isWaiterCalled ? "scale-110" : "scale-100"}`}>✋</span>
                <span className="text-[6px] font-black uppercase tracking-tighter text-white mt-1 text-center leading-[0.8] px-1">
                  {isWaiterCalled ? "STIŽE..." : "POZOVI"}
                </span>
              </button>

            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto p-4 md:p-8">
          <div className="flex flex-col lg:flex-row gap-8 relative">
            <section className="flex-1 order-2 lg:order-1 relative z-0">
              <Menu products={products} hottestStats={hottestStats} />
            </section>

            <aside className="w-full lg:w-96 order-1 lg:order-2 relative z-10">
              <div className="sticky top-28">
                <Cart tableId={realTableId} />
              </div>
            </aside>
          </div>
        </main>
        
        <div className="h-20 lg:hidden"></div>
      </div>
    </CartProvider>
  );
}

function NoTableScreen() { 
  return (
    <div className="h-screen bg-[#0a1219] flex flex-col items-center justify-center p-6 text-white text-center gap-6">
      <div className="w-24 h-24 bg-blue-600 rounded-full flex items-center justify-center text-4xl animate-bounce shadow-[0_0_50px_rgba(37,99,235,0.4)]">📍</div>
      <h1 className="text-3xl font-black uppercase italic tracking-tighter">Skenirajte QR kod</h1>
      <p className="text-gray-500 text-xs font-black uppercase tracking-[0.2em]">Pristup meniju je omogućen samo u lokalu.</p>
    </div>
  ); 
}

type LoginScreenProps = {
  handleLogin: () => void;
  isVerifying: boolean;
  pin: string;
  pinError: string;
  setPin: (value: string) => void;
  tableId: string;
};

function LoginScreen({ tableId, pin, setPin, handleLogin, isVerifying, pinError }: LoginScreenProps) { 
  return (
    <div className="h-screen bg-[#0a1219] flex items-center justify-center p-4 overflow-hidden">
       <div className="w-full max-w-sm bg-[#111c26] border border-gray-800 p-10 rounded-[3rem] shadow-2xl relative">
          <div className="absolute top-0 left-1/2 -translate-x-1/2 w-1/2 h-1 bg-blue-600 rounded-full" />
          <h2 className="text-white text-3xl font-black uppercase italic tracking-tighter mb-2 text-center">Unesite PIN</h2>
          <p className="text-blue-500 font-black mb-10 uppercase tracking-widest text-[10px] text-center opacity-70">Sto #{tableId}</p>
          
          <input 
            type="tel" 
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
            className={`w-full bg-[#0a1219] border-2 rounded-3xl p-5 text-center text-3xl font-black text-white outline-none transition-all mb-3 shadow-inner ${pinError ? 'border-red-500 focus:border-red-500' : 'border-gray-800 focus:border-blue-500'}`}
            placeholder="0000"
            maxLength={4}
          />

          {pinError && (
            <p className="text-red-500 text-[11px] font-black uppercase tracking-widest text-center mb-5 animate-in fade-in">
              {pinError}
            </p>
          )}
          {!pinError && <div className="mb-5" />}
          
          <button 
            onClick={handleLogin}
            disabled={isVerifying}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-black py-5 rounded-3xl uppercase tracking-widest transition-all active:scale-95 disabled:opacity-50 shadow-lg shadow-blue-600/20"
          >
            {isVerifying ? "Verifikacija..." : "Pristupi Sistemu"}
          </button>
       </div>
    </div>
  ); 
}
