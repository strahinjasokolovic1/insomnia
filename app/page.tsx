"use client";
import { useCallback, useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../utils/supabase/client';
import { CartProvider } from '../context/CartContext';
import Menu from '../components/Menu';
import Cart from '../components/cart-segments/Cart';
import Leaderboard from '../components/Leaderboard';
import ThemeToggle from '../components/ThemeToggle';
import QrScanner from '../components/QrScanner';
import { MapPinIcon } from '../components/ui-icons';

import { STORAGE_TABLE_UUID, STORAGE_SESSION_TOKEN } from '../utils/storageKeys';
import type { HottestStat, Product } from '../utils/types';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;

export default function Home() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center p-8 text-center text-base font-semibold italic text-[var(--text)]">Ucitavanje...</div>}>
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

  useEffect(() => {
    const sessionChannel = supabase
      .channel('club-session')
      .on('broadcast', { event: 'status' }, ({ payload }) => {
        if (payload?.is_active !== false) return;

        sessionStorage.removeItem(STORAGE_SESSION_TOKEN);
        sessionStorage.removeItem(STORAGE_TABLE_UUID);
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
    } else if (error) {
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      setIsAuthenticated(false);
    }
  }, []);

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
      void supabase.removeChannel(catalogChannel);
      if (tableChannel) void supabase.removeChannel(tableChannel);
    };
  }, [fetchProductsWithCategories, isAuthenticated]);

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
        setPinError("Pogresan PIN!");
      }
    } finally {
      setIsVerifying(false);
    }
  };

  if (!hasCheckedSession) {
    return <div className="flex h-screen items-center justify-center text-base font-semibold italic text-[var(--text)] animate-pulse">Insomnia...</div>;
  }

  const currentUuid = typeof window !== 'undefined' ? sessionStorage.getItem(STORAGE_TABLE_UUID) : null;
  if (!currentUuid && !searchParams.get('table')) return <NoTableScreen />;

  if (!isAuthenticated) {
    return <LoginScreen tableId={realTableId || "..."} pin={pin} setPin={setPin} handleLogin={handleLogin} isVerifying={isVerifying} pinError={pinError} />;
  }

  return (
    <CartProvider>
      <div className="min-h-screen text-[var(--text)]">
        <header className="sticky top-0 z-40 px-3 py-2 md:px-6">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3">
            <Leaderboard currentTableId={realTableId || ""} />
            <ThemeToggle />
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-32 pt-2 md:px-6 md:pb-12">

          <div className="relative flex flex-col gap-8 lg:flex-row">
            <section className="relative order-2 flex-1 lg:order-1">
              <Menu products={products} hottestStats={hottestStats} />
            </section>

            <aside className="relative z-10 order-1 w-full lg:order-2 lg:w-96">
              <div className="sticky top-28">
                <Cart
                  tableId={realTableId}
                  isWaiterCalled={isWaiterCalled}
                  isTogglingWaiter={isTogglingWaiter}
                  onToggleWaiter={toggleWaiterCall}
                />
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
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanError, setScanError] = useState("");

  const handleScan = useCallback((value: string) => {
    try {
      const scannedUrl = new URL(value);
      const tableUuid = scannedUrl.searchParams.get("table");
      const isAllowedOrigin = scannedUrl.origin === window.location.origin;
      const isUuid = tableUuid !== null &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(tableUuid);

      if (!isAllowedOrigin || !tableUuid || !isUuid) {
        setScanError("Ovaj QR kod nije važeći Insomnia QR kod za sto.");
        return;
      }

      window.location.assign(`${window.location.origin}/?table=${encodeURIComponent(tableUuid)}`);
    } catch {
      setScanError("Ovaj QR kod nije važeći Insomnia QR kod za sto.");
    }
  }, []);

  return (
    <div className="flex h-screen flex-col items-center justify-center gap-6 p-6 text-center text-[var(--text)]">
      <ThemeToggle />
      <div className="flex h-24 w-24 items-center justify-center rounded-[2rem] border border-blue-500/20 bg-[var(--surface-glow)] text-[var(--blue)] shadow-[var(--soft-shadow)]">
        <MapPinIcon size={34} />
      </div>
      <h1 className="text-3xl font-semibold italic tracking-tight">Skenirajte QR kod</h1>
      <p className="text-base font-medium text-[var(--text-soft)]">Pristup meniju je omogucen samo preko stola.</p>
      <button
        type="button"
        onClick={() => {
          setScanError("");
          setIsScannerOpen(true);
        }}
        className="rounded-2xl bg-[var(--blue)] px-6 py-4 text-base font-semibold text-white shadow-lg shadow-blue-600/20"
      >
        Skeniraj QR kod
      </button>
      {scanError && <p className="max-w-sm text-sm font-medium text-red-500">{scanError}</p>}
      {isScannerOpen && (
        <QrScanner
          onClose={() => setIsScannerOpen(false)}
          onDetected={handleScan}
        />
      )}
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
