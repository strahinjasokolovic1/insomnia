"use client";
import React, { useState, useMemo, useEffect } from 'react';
import ProductCard from '@/components/ProductCard';
import { useCart } from '../context/CartContext';
import { FireIcon, GiftIcon, SearchIcon } from './ui-icons';
import { STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../utils/storageKeys';
import type { HottestStat, Product } from '../utils/types';

type GiftTarget = {
  id: string;
  name: string;
};

export default function Menu({ products, hottestStats }: { products: Product[]; hottestStats: HottestStat[] }) {
  const [activeTab, setActiveTab] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [isHottestMode, setIsHottestMode] = useState(false);
  const [giftingTo, setGiftingTo] = useState<GiftTarget | null>(null);
  const { giftMessage, setGiftMessage } = useCart();

  const isGifting = !!giftingTo;
  const isOnlyHottest = isHottestMode && !isGifting;

  useEffect(() => {
    const checkGifting = () => {
      const id = localStorage.getItem(STORAGE_GIFTING_TO);
      const name = localStorage.getItem(STORAGE_GIFTING_NAME);
      if (id && name) setGiftingTo({ id, name });
      else setGiftingTo(null);
    };

    checkGifting();
    window.addEventListener('gifting-changed', checkGifting);

    return () => window.removeEventListener('gifting-changed', checkGifting);
  }, []);

  const displayProducts = useMemo(() => {
    let filtered = [...products];

    if (activeTab !== "") {
      filtered = filtered.filter((product) => product.category === activeTab);
    }

    if (searchTerm.trim()) {
      filtered = filtered.filter((product) =>
        product.productName.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    if (isHottestMode) {
      return filtered
        .map((product) => {
          const stats = hottestStats.find((entry) => Number(entry.idProduct) === Number(product.idProduct));
          return { ...product, hottestRank: stats ? stats.rank : Number.POSITIVE_INFINITY };
        })
        .filter((product) => Number.isFinite(product.hottestRank))
        .sort((left, right) => left.hottestRank - right.hottestRank)
        .slice(0, 8);
    }

    return filtered;
  }, [products, searchTerm, activeTab, isHottestMode, hottestStats]);

  const groupedProducts = useMemo(() => {
    return displayProducts.reduce((acc: Record<string, Product[]>, product) => {
      let sectionName = product.category || "Ostalo";
      if (isHottestMode) {
        sectionName = activeTab === "" ? "Najpopularnije" : `Hottest: ${activeTab}`;
      }

      if (!acc[sectionName]) acc[sectionName] = [];
      acc[sectionName].push(product);
      return acc;
    }, {});
  }, [displayProducts, isHottestMode, activeTab]);

  const allCategories = useMemo(() => Array.from(new Set(products.map((product) => product.category || "Ostalo"))), [products]);

  const accentStyles = isGifting
    ? {
      border: "border-pink-500/28",
      glow: "shadow-pink-500/10",
      tint: "text-pink-400",
      solid: "bg-pink-600 text-white border-pink-500",
    }
    : isOnlyHottest
      ? {
        border: "border-red-500/28",
        glow: "shadow-red-500/10",
        tint: "text-red-400",
        solid: "bg-red-600 text-white border-red-500",
      }
      : {
        border: "border-[var(--line)]",
        glow: "shadow-[var(--soft-shadow)]",
        tint: "text-[var(--blue)]",
        solid: "bg-[var(--blue)] text-white border-blue-500",
      };

  return (
    <div className="flex flex-col">
      {giftingTo && (
        <div className="mb-4 rounded-[1.5rem] border border-pink-500/20 bg-gradient-to-r from-pink-600 to-rose-600 p-4 text-white shadow-lg">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <GiftIcon size={20} />
              <div>
                <p className="text-sm font-semibold opacity-85">Slanje pica za</p>
                <p className="mt-1 text-base font-semibold">{giftingTo.name}</p>
              </div>
            </div>
            <button
              onClick={() => {
                localStorage.removeItem(STORAGE_GIFTING_TO);
                localStorage.removeItem(STORAGE_GIFTING_NAME);
                setGiftingTo(null);
                setGiftMessage("");
                window.dispatchEvent(new CustomEvent('gifting-changed'));
              }}
              className="rounded-xl border border-white/15 bg-black/20 px-4 py-2 text-sm font-semibold transition-colors hover:bg-black/40"
            >
              Otkazi
            </button>
          </div>

          <textarea
            value={giftMessage}
            onChange={(e) => setGiftMessage(e.target.value)}
            placeholder="Poruka za primaoca poklona..."
            maxLength={500}
            rows={2}
            aria-label="Poruka uz poklon"
            aria-required
            className="mt-3 w-full resize-none rounded-[1rem] border border-white/15 bg-black/20 px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-white/60 focus:border-white/40"
          />
        </div>
      )}

      <div className="mb-4 flex items-center gap-3">
        <div className="min-w-0 flex-1 rounded-[1.7rem] border border-[var(--line)]">
          <div className="flex h-[60px] items-center gap-2.5 rounded-[1.7rem] px-4">
            <SearchIcon size={18} className="text-[var(--text-soft)]" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pretrazi meni..."
              className="w-full border border-transparent text-base text-[var(--text)] outline-none placeholder:text-[var(--text-soft)]"
            />
          </div>
        </div>

        <button
          onClick={() => setIsHottestMode(!isHottestMode)}
          className={`inline-flex h-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-[1.4rem] border px-4 text-sm font-semibold transition-all ${isHottestMode ? accentStyles.solid : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-soft)] shadow-[var(--soft-shadow)] backdrop-blur-xl"}`}
        >
          <FireIcon size={16} />
          Hottest
        </button>
      </div>

      <div className="mb-6 overflow-x-auto no-scrollbar">
        <div className="flex gap-3">
          <button
            onClick={() => setActiveTab("")}
            className={`rounded-full border px-5 py-3 text-sm font-semibold transition-all ${
              activeTab === "" ? accentStyles.solid : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-soft)] backdrop-blur-xl"
            }`}
          >
            Sve
          </button>
          {allCategories.map((category) => (
            <button
              key={category}
              onClick={() => setActiveTab(category)}
              className={`whitespace-nowrap rounded-full border px-5 py-3 text-sm font-semibold transition-all ${
                activeTab === category ? accentStyles.solid : "border-[var(--line)] bg-[var(--panel)] text-[var(--text-soft)] backdrop-blur-xl"
              }`}
            >
              {category}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[50vh]">
        {Object.keys(groupedProducts).length > 0 ? (
          <div className="space-y-3">
            {Object.keys(groupedProducts).map((category) => (
              <div key={category} className="animate-in fade-in duration-700">
                <div className="mb-4 flex items-center gap-3 px-1">
                  <h3 className={`text-base font-semibold ${accentStyles.tint}`}>
                    {category}
                  </h3>
                  <div className="h-px flex-1 rounded-full bg-[var(--line)]" />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {groupedProducts[category].map((product) => (
                    <ProductCard key={product.idProduct} product={product} />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-72 flex-col items-center justify-center gap-4 text-center">
            <div>
              <p className="text-base font-semibold text-[var(--text-soft)]">Nema rezultata</p>
              <p className="mt-2 text-base text-[var(--text)]">Promeni pretragu ili kategoriju.</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
