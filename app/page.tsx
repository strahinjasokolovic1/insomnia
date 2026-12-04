"use client";
import { useCallback, useEffect, useState, useRef, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../utils/supabase/client';
import { CartProvider, useCart } from '../context/CartContext';
import Menu from '../components/Menu';
import New_Cart from '../components/cart-segments/New_Cart';
import Leaderboard from '../components/Leaderboard';
import ThemeToggle from '../components/ThemeToggle';
import { MapPinIcon } from '../components/ui-icons';
import { useRouter } from 'next/navigation';
import { motion, type PanInfo } from 'motion/react';

import { STORAGE_TABLE_UUID, STORAGE_SESSION_TOKEN } from '../utils/storageKeys';
import { readFunctionError, SESSION_EXPIRED_EVENT } from '../utils/functionError';
import type { HottestStat, Product } from '../utils/types';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;

export default function Home() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center p-8 text-center text-base font-semibold italic text-[var(--text)]">Ucitavanje...</div>}>
      {/* Above the login gate, so the cart survives an expired session and a new login. */}
      <CartProvider>
        <RestaurantContent />
      </CartProvider>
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
  const [sessionEnded, setSessionEnded] = useState(false);
  const [isWaiterCalled, setIsWaiterCalled] = useState(false);
  const [isTogglingWaiter, setIsTogglingWaiter] = useState(false);
  
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [isCartOpen, setIsCartOpen] = useState(false);
  const [swipeProgress, setSwipeProgress] = useState(0);

  const gestureStartedInCart = useRef(false);

  const searchParams = useSearchParams();
  const { syncWithCatalog } = useCart();

  useEffect(() => {
    if (products.length) syncWithCatalog(products);
  }, [products, syncWithCatalog]);

  const expireSession = useCallback(() => {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    setIsAuthenticated(false);
    setPinError("Sesija je istekla. Prijavite se ponovo.");
  }, []);

  useEffect(() => {
    window.addEventListener(SESSION_EXPIRED_EVENT, expireSession);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, expireSession);
  }, [expireSession]);

  useEffect(() => {
    setSwipeProgress(isLeaderboardOpen ? 1 : 0);
  }, [isLeaderboardOpen]);

  useEffect(() => {
    const sessionChannel = supabase
      .channel('club-session')
      .on('broadcast', { event: 'status' }, ({ payload }) => {
        if (payload?.is_active !== false) return;

        sessionStorage.removeItem(STORAGE_SESSION_TOKEN);
        sessionStorage.removeItem(STORAGE_TABLE_UUID);
        sessionStorage.setItem("insomnia_session_ended", "1");
        window.location.replace(window.location.pathname);
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(sessionChannel);
    };
  }, []);

  const fetchProductsWithCategories = useCallback(async () => {
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const { data, error } = await supabase.functions.invoke('get-catalog', {
      body: { tableSessionToken },
    });
    if (!error && data?.products) {
      setProducts(data.products);
      setHottestStats(data.hottestStats ?? []);
      return;
    }
    if (!error) return;

    // Only an invalid session logs the table out. Rate limits and network
    // errors keep the menu that is already on screen.
    const { status } = await readFunctionError(error);
    if (status === 401) expireSession();
  }, [expireSession]);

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
        if (error && (await readFunctionError(error)).status === 401) expireSession();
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
    const endedSession = sessionStorage.getItem("insomnia_session_ended") === "1";
    if (endedSession) {
      sessionStorage.removeItem("insomnia_session_ended");
      setSessionEnded(true);
    }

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

    void initSession();
  }, [searchParams]);

  useEffect(() => {
    if (!isAuthenticated) return;

    const tableUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);
    let catalogRefreshTimer = 0;

    const scheduleCatalogRefresh = () => {
      window.clearTimeout(catalogRefreshTimer);
      catalogRefreshTimer = window.setTimeout(() => {
        void fetchProductsWithCategories();
      }, 250);
    };

    window.addEventListener('catalog-stale', scheduleCatalogRefresh);

    const catalogChannel = supabase
      .channel('catalog', { config: { private: false } })
      .on('broadcast', { event: 'refresh' }, () => {
        scheduleCatalogRefresh();
      })
      .subscribe();

    const tableChannel = tableUuid
      ? supabase
        .channel(`table:${tableUuid}`, { config: { private: false } })
        .on('broadcast', { event: 'refresh' }, (payload) => {
          const waiterCall = payload?.payload?.waiterCall ?? payload?.waiterCall;
          if (typeof waiterCall === 'boolean') {
            setIsWaiterCalled(waiterCall);
          }
        })
        .subscribe()
      : null;

    return () => {
      window.clearTimeout(catalogRefreshTimer);
      window.removeEventListener('catalog-stale', scheduleCatalogRefresh);
      void supabase.removeChannel(catalogChannel);
      if (tableChannel) void supabase.removeChannel(tableChannel);
    };
  }, [fetchProductsWithCategories, isAuthenticated]);

  useEffect(() => {
    const handleSyncProgress = (e: Event) => {
      setSwipeProgress((e as CustomEvent).detail);
    };
    window.addEventListener('sync-swipe-progress', handleSyncProgress);
    return () => window.removeEventListener('sync-swipe-progress', handleSyncProgress);
  }, []);

  const handleLogin = async () => {
    const currentUuid = sessionStorage.getItem(STORAGE_TABLE_UUID);
    if (!pin || isVerifying || !currentUuid) return;
    setIsVerifying(true);
    setPinError("");

    const { data, error } = await supabase.functions.invoke('table-login', {
      body: { tableUuid: currentUuid, pin },
    });

    setPin("");

    try {
      if (!error && data?.tableSessionToken && data?.table) {
        sessionStorage.setItem(SESSION_TOKEN_KEY, data.tableSessionToken);
        setRealTableId(data.table.idTable.toString());
        setIsWaiterCalled(data.table.waiterCall);
        setIsAuthenticated(true);
        await fetchProductsWithCategories();
      } else {
        const { status, message } = await readFunctionError(error);
        if (status === 401) setPinError("Pogresan PIN!");
        else if (status === 400) setPinError("PIN mora imati tacno 4 cifre.");
        else if (status === 429) setPinError("Previse pogresnih pokusaja. Pokusajte ponovo za 5 minuta.");
        else setPinError(message);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  if (!hasCheckedSession) {
    return <div className="flex h-screen items-center justify-center text-base font-semibold italic text-[var(--text)] animate-pulse">Insomnia...</div>;
  }

  const currentUuid = typeof window !== 'undefined' ? sessionStorage.getItem(STORAGE_TABLE_UUID) : null;
  if (!currentUuid && !searchParams.get('table')) return <NoTableScreen sessionEnded={sessionEnded} />;

  if (!isAuthenticated) {
    return <LoginScreen tableId={realTableId || "..."} pin={pin} setPin={setPin} handleLogin={handleLogin} isVerifying={isVerifying} pinError={pinError} />;
  }

  return (
      <motion.div
        onPointerDownCapture={(e) => {
          gestureStartedInCart.current = !!(e.target as HTMLElement).closest('#cart-container');
        }}
        onPan={(e: any, info: PanInfo) => {
          if (gestureStartedInCart.current || isCartOpen) return;
        
          // Ako swipe kreće sa leve strane nadesno kad je zatvoren
          if (!isLeaderboardOpen && info.offset.x > 0) {
            const progress = Math.min(1, Math.max(0, info.offset.x / (window.innerWidth * 0.7)));
            setSwipeProgress(progress);
          } 
          // Ako swipe kreće sa desne strane nalevo kad je otvoren
          else if (isLeaderboardOpen && info.offset.x < 0) {
            const progress = Math.min(1, Math.max(0, 1 + info.offset.x / (window.innerWidth * 0.7)));
            setSwipeProgress(progress);
          }
        }}
        onPanEnd={(e: any, info: PanInfo) => {
          if (gestureStartedInCart.current || isCartOpen) return;
        
          if (!isLeaderboardOpen) {
            if (info.offset.x > window.innerWidth * 0.25 || info.velocity.x > 300) {
              window.dispatchEvent(new CustomEvent('toggle-leaderboard', { detail: true }));
            } else {
              setSwipeProgress(0);
            }
          } else {
            if (info.offset.x < -window.innerWidth * 0.25 || info.velocity.x < -300) {
              window.dispatchEvent(new CustomEvent('toggle-leaderboard', { detail: false }));
            } else {
              setSwipeProgress(1);
            }
          }
        }}
        className="relative text-[var(--text)] overflow-x-hidden touch-pan-y"
      >
        <header className="px-3 py-4">
          <div className="flex h-16 items-center justify-between">
            <Leaderboard 
              currentTableId={realTableId || ""} 
              onOpenChange={setIsLeaderboardOpen} 
              dragProgress={swipeProgress}
            />
            <ThemeToggle />
          </div>
        </header>

        <motion.main className="flex flex-col mb-13 px-4 pb-3 space-y-5"
          transition={{ type: "spring", stiffness: 400, damping: 40 }}
        >
            <Menu products={products} hottestStats={hottestStats} />

            <div className="fixed bottom-3.5 left-0 right-0 flex justify-center">
              <New_Cart
                products={products}
                tableId={realTableId}
                isWaiterCalled={isWaiterCalled}
                isTogglingWaiter={isTogglingWaiter}
                onToggleWaiter={toggleWaiterCall}
                cartState={setIsCartOpen}
              />
            </div>
        </motion.main>
      </motion.div>
  );
}

function NoTableScreen({ sessionEnded }: { sessionEnded: boolean }) {
  return (
    <div className="flex h-screen flex-col items-center justify-center gap-6 p-6 text-center text-[var(--text)]">
      <ThemeToggle />
      <div className="flex h-24 w-24 items-center justify-center rounded-[2rem] border border-blue-500/20 bg-[var(--surface-glow)] text-[var(--blue)] shadow-[var(--soft-shadow)]">
        <MapPinIcon size={34} />
      </div>
      <h1 className="text-3xl font-semibold italic tracking-tight">Skenirajte QR kod</h1>
      <p className="text-base font-medium text-[var(--text-soft)]">Pristup meniju je omogucen samo preko stola.</p>
      {sessionEnded && <p className="max-w-sm text-sm font-semibold text-amber-500">Sesija nije aktivna.</p>}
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
    <div className="relative flex h-screen items-center justify-center overflow-hidden p-4">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-[2.4rem] border border-[var(--line)] bg-[var(--surface-glow)] p-8 shadow-[var(--soft-shadow)] md:p-10">
        <div className="mb-8 flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[var(--text-soft)]">Insomnia Access</p>
            <h2 className="mt-3 text-3xl font-semibold italic tracking-tight text-[var(--text)]">Unesite PIN</h2>
          </div>
          <div className="rounded-[1.3rem] border border-blue-500/20 bg-blue-500/10 px-4 py-3 text-right">
            <span className="block text-sm font-medium text-[var(--text-soft)]">Sto</span>
            <span className="mt-1 block text-base font-semibold italic text-[var(--blue)]">#{tableId}</span>
          </div>
        </div>

        <input
          type="tel"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleLogin()}
          className={`mb-3 w-full rounded-[1.8rem] border bg-[var(--panel-2)] p-5 text-center text-3xl font-black text-[var(--text)] outline-none shadow-inner transition-all ${pinError ? 'border-red-500 focus:border-red-500' : 'border-[var(--line)] focus:border-blue-500'}`}
          placeholder="0000"
          maxLength={4}
        />

        {pinError && (
          <p className="mb-5 animate-in fade-in text-center text-base font-medium text-red-500">
            {pinError}
          </p>
        )}
        {!pinError && <div className="mb-5" />}

        <button
          onClick={handleLogin}
          disabled={isVerifying}
          className="w-full rounded-[1.8rem] bg-[var(--blue)] py-5 text-base font-semibold text-white shadow-lg shadow-blue-600/20 transition-all active:scale-95 disabled:opacity-50 hover:bg-blue-700"
        >
          {isVerifying ? "Verifikacija..." : "Pristupi sistemu"}
        </button>

        <div className="mt-6 rounded-[1.4rem] border border-[var(--line)] bg-[var(--panel)] px-4 py-4">
          <p className="text-sm font-medium text-[var(--text-soft)]">Minimal mode</p>
          <p className="mt-2 text-base font-medium text-[var(--text)]">Jedan PIN. Jedan sto. Brz ulaz u meni, poruke i porucivanje.</p>
        </div>
      </div>
    </div>
  );
}