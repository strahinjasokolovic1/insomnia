"use client";
import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { supabase } from '../utils/supabase/client'; 
import { CartProvider } from '../context/CartContext';
import Menu from '../components/Menu';
import Cart from '../components/cart-segments/Cart';
import Leaderboard from '../components/Leaderboard';

export default function Home() {
  return (
    <Suspense fallback={<div className="p-8 text-center bg-[#0a1219] h-screen text-white flex items-center justify-center font-black uppercase italic">Učitavanje...</div>}>
      <RestaurantContent />
    </Suspense>
  );
}

function RestaurantContent() {
  const [products, setProducts] = useState<any[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [pin, setPin] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const [realTableId, setRealTableId] = useState<string | null>(null);
  const [hasCheckedSession, setHasCheckedSession] = useState(false);
  const [isWaiterCalled, setIsWaiterCalled] = useState(false);
  const searchParams = useSearchParams();

  const fetchProductsWithCategories = async () => {
    const { data, error } = await supabase
      .from('Product')
      .select(`*, ProductCategory:idProductCategoryFK (categoryName)`);

    if (!error && data) {
      const formatted = data.map((p: any) => ({
        ...p,
        category: p.ProductCategory?.categoryName || "Ostalo"
      }));
      setProducts(formatted);
    }
  };

  const toggleWaiterCall = async () => {
    if (!realTableId) return;
    
    // Ako je već pozvan (true), možda ne želimo da klijent sam isključi (zavisi od logike)
    // Ali ovde radimo toggle kako si tražio
    const nextStatus = !isWaiterCalled;
    
    setIsWaiterCalled(nextStatus);

    const { error } = await supabase
      .from('Table')
      .update({ waiterCall: nextStatus })
      .eq('idTable', realTableId);

    if (error) {
      setIsWaiterCalled(!nextStatus);
    }
  };

  useEffect(() => {
    const urlUuid = searchParams.get('table');
    const storedUuid = sessionStorage.getItem('active_table_uuid');

    const initSession = async () => {
      // 1. LOGIKA ZA PROMENU STOLA
      // Ako imamo URL parametar i on se razlikuje od onoga što je u memoriji
      if (urlUuid && storedUuid && urlUuid !== storedUuid) {
        console.log("Detektovan novi sto. Resetujem sesiju...");
        await supabase.auth.signOut(); // Izloguj ga sa starog stola
        setIsAuthenticated(false);
        setRealTableId(null);
        // Ne radimo return ovde, pustićemo ga da nastavi dole sa novim urlUuid-om
      }

      // Definisanje koji UUID zapravo koristimo
      const currentUuid = urlUuid || storedUuid;

      if (!currentUuid) { 
        setHasCheckedSession(true); 
        return; 
      }

      // Ako je došao preko novog linka, ažuriraj memoriju i očisti URL
      if (urlUuid) {
        sessionStorage.setItem('active_table_uuid', urlUuid);
        window.history.replaceState({}, '', window.location.pathname);
      }

      // Provera sesije i podataka o stolu
      const { data: { session } } = await supabase.auth.getSession();
      const { data: tableData } = await supabase
        .from('Table')
        .select('idTable, waiterCall')
        .eq('uuid', currentUuid)
        .single();
      
      if (tableData) {
        setRealTableId(tableData.idTable.toString());
        setIsWaiterCalled(tableData.waiterCall);
        
        // Puštamo ga unutra samo ako ima sesiju I ako nismo upravo radili switch stola
        if (session && (!urlUuid || urlUuid === storedUuid)) { 
          setIsAuthenticated(true); 
          await fetchProductsWithCategories(); 
        } else if (urlUuid && urlUuid !== storedUuid) {
          // Ako je skenirao novi sto, čak i ako postoji stara sesija u auth-u, 
          // signOut() iznad će se pobrinuti da session ovde bude null u sledećem renderu,
          // ali za svaki slučaj forsiramo login ekran:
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
    const currentUuid = sessionStorage.getItem('active_table_uuid');
    if (!pin || isVerifying || !currentUuid) return;
    setIsVerifying(true);
    const { data: tableData } = await supabase.from('Table').select('pin, idTable').eq('uuid', currentUuid).single();
    if (tableData && String(tableData.pin).trim() === String(pin).trim()) {
      await supabase.auth.signInAnonymously();
      setRealTableId(tableData.idTable.toString());
      setIsAuthenticated(true);
      await fetchProductsWithCategories();
    } else { alert("Pogrešan PIN!"); }
    setIsVerifying(false);
  };

  if (!hasCheckedSession) return <div className="h-screen bg-[#0a1219] flex items-center justify-center text-white font-black italic uppercase tracking-widest animate-pulse">Insomnia...</div>;

  const currentUuid = typeof window !== 'undefined' ? sessionStorage.getItem('active_table_uuid') : null;
  if (!currentUuid && !searchParams.get('table')) return <NoTableScreen />;

  if (!isAuthenticated) return <LoginScreen tableId={realTableId || "..."} pin={pin} setPin={setPin} handleLogin={handleLogin} isVerifying={isVerifying} />;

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
                className={`flex flex-col items-center justify-center w-14 h-14 rounded-full border transition-all duration-500 shadow-2xl active:scale-90 ${
                  !isWaiterCalled 
                  ? "bg-green-500/20 border-green-500/50 shadow-[0_0_20px_rgba(34,197,94,0.3)] animate-pulse" 
                  : "bg-white/5 border-white/10 opacity-30 grayscale"
                }`}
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
              <Menu products={products} />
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

function LoginScreen({ tableId, pin, setPin, handleLogin, isVerifying }: any) { 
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
            className="w-full bg-[#0a1219] border-2 border-gray-800 rounded-3xl p-5 text-center text-3xl font-black text-white focus:border-blue-500 outline-none transition-all mb-8 shadow-inner"
            placeholder="0000"
            maxLength={4}
          />
          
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