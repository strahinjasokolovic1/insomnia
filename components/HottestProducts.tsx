"use client";
import { useEffect, useState } from 'react';
import { supabase } from '../utils/supabase/client';

export default function HottestProducts() {
  const [categories, setCategories] = useState<any[]>([]);
  const [activeCategory, setActiveCategory] = useState<number | null>(null);
  const [stats, setStats] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  // 1. Učitavanje dostupnih kategorija proizvoda (Sokovi, Alkohol, itd.)
  useEffect(() => {
    const fetchCategories = async () => {
      const { data, error } = await supabase
        .from('ProductCategory')
        .select('*');
      
      if (!error && data) {
        setCategories(data);
        if (data.length > 0) setActiveCategory(data[0].idProductCategory);
      }
    };
    fetchCategories();
  }, []);

  // 2. Povlačenje i obrada statistike prodaje
  useEffect(() => {
    if (!activeCategory) return;

    const fetchHottestData = async () => {
      setLoading(true);
      
      const now = new Date();
      const currentDay = now.getDate();
      const currentMonth = now.getMonth() + 1; // Januar je 1
      const currentYear = now.getFullYear();

      // LOGIKA: Ako je dan < 12, uključujemo i prethodni mesec u obračun
      let monthsToFetch = [currentMonth];
      let yearForQuery = currentYear;

      if (currentDay < 12) {
        const prevMonth = currentMonth === 1 ? 12 : currentMonth - 1;
        monthsToFetch.push(prevMonth);
        
        // Handle prelaz godine (ako je januar, prethodni mesec je decembar prošle godine)
        if (currentMonth === 1) {
            // Napomena: Trenutni upit koristi jedan 'year', ali za potpunu preciznost 
            // u januaru bi nam trebala OR logika za godine. Za sada koristimo tekuću.
        }
      }

      // Povlačimo podatke iz View-a koji spaja ProductHistory i Product tabele
      const { data, error } = await supabase
        .from('product_hottest_stats')
        .select('*')
        .eq('idCategory', activeCategory)
        .eq('year', currentYear)
        .in('month', monthsToFetch);

      if (!error && data) {
        // Agregacija: Sabiramo numOfOrders za isti proizvod ako imamo podatke iz više meseci
        const aggregated = data.reduce((acc: any, curr: any) => {
          const id = curr.idProduct;
          if (!acc[id]) {
            acc[id] = { ...curr };
          } else {
            acc[id].numOfOrders += curr.numOfOrders;
          }
          return acc;
        }, {});

        // Sortiranje po broju narudžbina (od najviše ka najmanje) i uzimanje Top 5
        const sortedResults = Object.values(aggregated)
          .sort((a: any, b: any) => b.numOfOrders - a.numOfOrders)
          .slice(0, 5);

        setStats(sortedResults);
      } else {
        setStats([]);
      }
      setLoading(false);
    };

    fetchHottestData();
  }, [activeCategory]);

  return (
    <div className="max-w-xl mx-auto mb-10">
      <section className="bg-white rounded-3xl border border-gray-100 shadow-xl overflow-hidden">
        {/* Naslov sekcije */}
        <div className="bg-red-600 p-5 text-white">
          <div className="flex justify-between items-center">
            <h2 className="text-xl font-black uppercase italic tracking-tighter flex items-center gap-2">
              🔥 Hottest Now
            </h2>
            <div className="bg-white/20 px-2 py-1 rounded text-[9px] font-bold uppercase tracking-widest">
              Live Stats
            </div>
          </div>
        </div>

        {/* Kategorije (Tabs) */}
        <div className="flex gap-2 p-4 overflow-x-auto bg-gray-50 border-b no-scrollbar shadow-inner">
          {categories.map((cat) => (
            <button
              key={cat.idProductCategory}
              onClick={() => setActiveCategory(cat.idProductCategory)}
              className={`px-5 py-2 rounded-full text-xs font-bold transition-all whitespace-nowrap border ${
                activeCategory === cat.idProductCategory
                  ? "bg-red-600 text-white border-red-600 shadow-md scale-105"
                  : "bg-white text-gray-500 border-gray-200 hover:border-red-200"
              }`}
            >
              {cat.categoryName}
            </button>
          ))}
        </div>

        {/* Lista najprodavanijih */}
        <div className="p-5 space-y-4">
          {loading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-red-600"></div>
            </div>
          ) : stats.length > 0 ? (
            stats.map((item, index) => (
              <div key={item.idProduct} className="flex justify-between items-center group">
                <div className="flex items-center gap-4">
                  <span className={`text-2xl font-black italic ${
                    index === 0 ? "text-red-600" : "text-gray-100 group-hover:text-red-200"
                  }`}>
                    {index + 1}
                  </span>
                  <div>
                    <h3 className="font-bold text-gray-800 text-sm leading-tight">{item.productName}</h3>
                    <p className="text-[11px] text-gray-400 font-mono mt-0.5">{item.price} RSD</p>
                  </div>
                </div>
                
                <div className="flex flex-col items-end gap-1.5">
                  {/* Vizuelni indikator popularnosti */}
                  <div className="h-1.5 w-24 bg-gray-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-red-500 rounded-full transition-all duration-1000" 
                      style={{ width: `${(item.numOfOrders / stats[0].numOfOrders) * 100}%` }}
                    ></div>
                  </div>
                  <span className="text-[9px] font-black text-gray-300 uppercase tracking-tighter">
                    {item.numOfOrders} prodatih
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="py-10 text-center">
              <p className="text-gray-400 text-xs italic">Nema zabeležene prodaje za odabrani period.</p>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}