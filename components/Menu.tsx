"use client";
import React, { useState, useMemo, useEffect } from 'react';
import ProductCard from './ProductCard';
import { supabase } from '../utils/supabase/client';

export default function Menu({ products }: { products: any[] }) {
  const [activeTab, setActiveTab] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [isHottestMode, setIsHottestMode] = useState(false);
  const [hottestStats, setHottestStats] = useState<any[]>([]);
  const [giftingTo, setGiftingTo] = useState<any>(null);

  const isGifting = !!giftingTo;
  const isOnlyHottest = isHottestMode && !isGifting;

  useEffect(() => {
    const checkGifting = () => {
      const id = localStorage.getItem('gifting_to');
      const name = localStorage.getItem('gifting_name');
      if (id && name) setGiftingTo({ id, name });
      else setGiftingTo(null);
    };

    checkGifting();
    window.addEventListener('storage', checkGifting);
    
    const fetchHottestData = async () => {
      const now = new Date();
      const currentDay = now.getDate();
      const currentMonth = now.getMonth() + 1;
      const currentYear = now.getFullYear();

      let query = supabase.from('ProductHistory').select('idProduct, numOfOrders, month, year');

      if (currentDay < 12) {
        const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
        const prevYear = currentMonth === 1 ? currentYear - 1 : currentYear;
        query = query.or(`and(month.eq.${currentMonth},year.eq.${currentYear}),and(month.eq.${prevMonth},year.eq.${prevYear})`);
      } else {
        query = query.eq('month', currentMonth).eq('year', currentYear);
      }

      const { data, error } = await query;
      
      if (!error && data) {
        const combinedStats = data.reduce((acc: any[], curr: any) => {
          const existing = acc.find(item => Number(item.idProduct) === Number(curr.idProduct));
          if (existing) {
            existing.numOfOrders += curr.numOfOrders;
          } else {
            acc.push({ idProduct: curr.idProduct, numOfOrders: curr.numOfOrders });
          }
          return acc;
        }, []);
        setHottestStats(combinedStats);
      }
    };
    
    fetchHottestData();
    return () => window.removeEventListener('storage', checkGifting);
  }, []);

  const displayProducts = useMemo(() => {
    let filtered = [...products];

    // 1. Prvo filtriramo po kategoriji (ako je izabrana)
    if (activeTab !== "") {
      filtered = filtered.filter(p => p.category === activeTab);
    }

    // 2. Pretraga (ako se kuca)
    if (searchTerm.trim()) {
      filtered = filtered.filter(p => 
        (p.productName || p.name || "").toString().toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    // 3. HOTTEST LOGIKA (Sada radi unutar već filtrirane liste)
    if (isHottestMode) {
      return filtered
        .map(p => {
          const stats = hottestStats.find(s => Number(s.idProduct) === Number(p.idProduct));
          return { ...p, hottestCount: stats ? stats.numOfOrders : 0 };
        })
        .filter(p => p.hottestCount > 0) 
        .sort((a, b) => b.hottestCount - a.hottestCount)
        .slice(0, 8); // Top 8 unutar izabrane kategorije
    }

    return filtered;
  }, [products, searchTerm, activeTab, isHottestMode, hottestStats]);

  const groupedProducts = useMemo(() => {
    return displayProducts.reduce((acc: { [key: string]: any[] }, product) => {
      // Dinamički naziv sekcije
      let sectionName = product.category || "Ostalo";
      if (isHottestMode) {
        sectionName = activeTab === "" ? "Najpopularnije 🔥" : `Hottest: ${activeTab} 🔥`;
      }

      if (!acc[sectionName]) acc[sectionName] = [];
      acc[sectionName].push(product);
      return acc;
    }, {});
  }, [displayProducts, isHottestMode, activeTab]);

  const allCategories = useMemo(() => Array.from(new Set(products.map(p => p.category || "Ostalo"))), [products]);

  const containerBorderClass = isGifting 
    ? "border-pink-500/50 shadow-pink-500/10" 
    : isOnlyHottest 
      ? "border-red-600/50 shadow-red-600/10" 
      : "border-gray-800/50";

  return (
    <div className={`flex flex-col w-full bg-[#111c26]/30 rounded-[2.5rem] border shadow-2xl overflow-hidden mb-24 transition-all duration-500 ${containerBorderClass}`}>
      
      {giftingTo && (
        <div className="mx-4 mt-4 p-4 bg-gradient-to-r from-pink-600 to-rose-600 rounded-2xl flex justify-between items-center animate-in slide-in-from-top duration-500 shadow-lg">
          <div className="flex items-center gap-3">
            <span className="text-2xl">💝</span>
            <div>
              <p className="text-white font-black text-[10px] uppercase tracking-tighter leading-none opacity-80">Slanje pića za:</p>
              <p className="text-white font-bold text-sm tracking-tight">{giftingTo.name}</p>
            </div>
          </div>
          <button 
            onClick={() => {
              localStorage.removeItem('gifting_to');
              localStorage.removeItem('gifting_name');
              setGiftingTo(null);
              window.dispatchEvent(new Event('storage'));
            }}
            className="bg-black/20 hover:bg-black/40 text-white px-3 py-2 rounded-xl text-[9px] font-black uppercase border border-white/10 transition-colors"
          >
            Otkaži
          </button>
        </div>
      )}

      <div className="p-4 bg-[#111c26]/95 backdrop-blur-2xl border-b border-gray-800/30 z-20">
        <div className="flex items-center gap-2 w-full">
          <div className="flex-1 min-w-0">
            <input 
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pretraži meni..."
              className={`w-full bg-[#0a1219] border rounded-2xl px-4 py-4 text-white text-base outline-none transition-all placeholder:text-gray-600 
                ${isGifting ? "focus:border-pink-500 border-pink-900/30" : isOnlyHottest ? "focus:border-red-500 border-red-900/30" : "focus:border-blue-500 border-gray-700"}`}
            />
          </div>
          <button 
            onClick={() => setIsHottestMode(!isHottestMode)}
            className={`flex-none min-w-[70px] h-[58px] rounded-2xl transition-all flex flex-col items-center justify-center border-2 ${
              isHottestMode 
                ? "bg-red-600 border-red-500 text-white shadow-[0_0_20px_rgba(220,38,38,0.5)]" 
                : "bg-[#0a1219] border-gray-700 text-gray-400"
            }`}
          >
            <span className="text-2xl leading-none">🔥</span>
            <span className="text-[9px] font-black uppercase mt-0.5 tracking-tighter">Hottest</span>
          </button>
        </div>
      </div>

      <div className="px-3 py-4 bg-[#111c26]/80 backdrop-blur-xl border-b border-gray-800/50 overflow-x-auto no-scrollbar z-10">
        <div className="flex gap-2">
          <button
            onClick={() => setActiveTab("")}
            className={`px-6 py-4 rounded-2xl text-[14px] font-black uppercase tracking-widest transition-all border-2 ${
              activeTab === "" 
                ? (isGifting ? "bg-pink-600 border-pink-500 text-white shadow-lg" : isOnlyHottest ? "bg-red-600 border-red-500 text-white shadow-lg" : "bg-blue-600 border-blue-500 text-white shadow-lg") 
                : "bg-[#0a1219] border-gray-700 text-gray-500"
            }`}
          >
            Sve
          </button>
          {allCategories.map((cat) => (
            <button
              key={cat}
              onClick={() => setActiveTab(cat)}
              className={`px-6 py-4 rounded-2xl text-[14px] font-black uppercase tracking-widest transition-all border-2 whitespace-nowrap ${
                activeTab === cat 
                  ? (isGifting ? "bg-pink-600 border-pink-500 text-white" : isOnlyHottest ? "bg-red-600 border-red-500 text-white shadow-lg" : "bg-blue-600 border-blue-500 text-white") 
                  : "bg-[#0a1219] border-gray-700 text-gray-500"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[50vh] overflow-y-auto no-scrollbar p-4 md:p-8 bg-gradient-to-b from-transparent to-[#0a1219]/70">
        {Object.keys(groupedProducts).length > 0 ? (
          <div className="space-y-12">
            {Object.keys(groupedProducts).map((category) => (
              <div key={category} className="animate-in fade-in duration-700">
                <div className="flex items-center gap-4 mb-6 px-1">
                  <h3 className={`text-[15px] font-black uppercase tracking-[0.25em] 
                    ${isGifting ? "text-pink-400" : isOnlyHottest ? "text-red-500" : "text-white"}`}>
                    {category}
                  </h3>
                  <div className={`h-[2px] flex-1 rounded-full 
                    ${isGifting ? "bg-gradient-to-r from-pink-600/30 to-transparent" : isOnlyHottest ? "bg-gradient-to-r from-red-600/30 to-transparent" : "bg-gradient-to-r from-blue-600/30 to-transparent"}`} 
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:gap-6">
                  {groupedProducts[category].map((p: any) => (
                    <ProductCard key={p.idProduct} product={p} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="h-60 flex flex-col items-center justify-center text-gray-700 font-black uppercase text-xs tracking-[0.4em] gap-4">
            <span className="text-4xl opacity-20">🔎</span>
            Nema rezultata
          </div>
        )}
      </div>
    </div>
  );
}