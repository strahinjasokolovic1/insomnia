"use client";
import React, { useState, useMemo, useEffect } from 'react';
import ProductCard from '@/components/ProductCard';
import { useCart } from '../context/CartContext';
import { GiftIcon, SearchIcon } from './ui-icons';
import { STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../utils/storageKeys';
import type { HottestStat, Product, TonightStat } from '../utils/types';
import Avatar from './social/Avatar';
import { useSocial } from '../context/SocialContext';

type GiftTarget = {
  id: string;
  name: string;
};

type MenuProps = {
  products: Product[];
  hottestStats: HottestStat[];
  tonightStats: TonightStat[];
};

export default function Menu({ products, hottestStats, tonightStats }: MenuProps) {
  const [activeTab, setActiveTab] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState<string>("");
  const [isHottestMode, setIsHottestMode] = useState(false);
  const [giftingTo, setGiftingTo] = useState<GiftTarget | null>(null);
  const { giftMessage, setGiftMessage } = useCart();
  const { entries } = useSocial();
  const giftTarget = giftingTo ? entries.find((entry) => String(entry.idTable) === giftingTo.id) ?? null : null;

  const hotRankById = useMemo(
    () => new Map(hottestStats.map((entry) => [Number(entry.idProduct), entry.rank])),
    [hottestStats],
  );
  const tonightCountById = useMemo(
    () => new Map(tonightStats.map((entry) => [Number(entry.idProduct), entry.count])),
    [tonightStats],
  );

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
        tint: "text-[var(--text)]",
        solid: "bg-[var(--blue)] text-white border-blue-500",
      };

  return (
    // Own compositor layer: when the status strip above grows or shrinks, the
    // menu is moved, not repainted. Nothing inside is position: fixed.
    <div className="flex flex-col [will-change:transform]">
      {giftingTo && (
        <div className="mb-4 rounded-[1.5rem] bg-pink-600 p-4 text-white shadow-[var(--soft-shadow)]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              {giftTarget ? <Avatar table={giftTarget} size={40} /> : <GiftIcon size={20} />}
              <div className="min-w-0">
                <p className="text-xs font-medium opacity-80">Slanje pića za</p>
                <p className="truncate text-[17px] font-semibold leading-tight">{giftingTo.name}</p>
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
              className="rounded-full bg-white/20 px-4 py-2 text-sm font-semibold transition-colors hover:bg-white/30 active:scale-[0.97]"
            >
              Otkaži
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
            className="mt-3 w-full resize-none rounded-2xl border border-transparent bg-white/15 px-4 py-3 text-base text-white outline-none transition-colors placeholder:text-white/70 focus:border-white/50"
          />
        </div>
      )}

      <div className="mb-4 flex items-center gap-3">
        <div className="min-w-0 flex-1 rounded-[1.25rem] bg-[var(--panel-2)]">
          <div className="flex h-[60px] items-center gap-2.5 rounded-[1.25rem] px-4">
            <SearchIcon size={18} className="text-[var(--text-soft)]" />
            <input
              type="search"
              aria-label="Pretraži meni"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Pretraži meni"
              className="w-full border border-transparent bg-transparent text-[17px] text-[var(--text)] outline-none placeholder:text-[var(--text-soft)]"
            />
          </div>
        </div>

        <button
          type="button"
          aria-pressed={isHottestMode}
          onClick={() => setIsHottestMode(!isHottestMode)}
          className={`inline-flex h-[60px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-[1.25rem] border px-4 text-xs font-semibold transition-all active:scale-[0.97] ${isHottestMode ? accentStyles.solid : "border-transparent bg-[var(--panel-2)] text-[var(--text)]"}`}
        >
          <span aria-hidden className="text-[18px] leading-none">🔥</span>
          Hottest
        </button>
      </div>

      <div className="mb-6 overflow-x-auto no-scrollbar">
        <div className="flex gap-3">
          <button
            onClick={() => setActiveTab("")}
            className={`rounded-full border px-5 py-3 text-[15px] font-medium transition-all active:scale-[0.97] ${
              activeTab === "" ? accentStyles.solid : "border-transparent bg-[var(--panel-2)] text-[var(--text)]"
            }`}
          >
            Sve
          </button>
          {allCategories.map((category) => (
            <button
              key={category}
              onClick={() => setActiveTab(category)}
              className={`whitespace-nowrap rounded-full border px-5 py-3 text-[15px] font-medium transition-all active:scale-[0.97] ${
                activeTab === category ? accentStyles.solid : "border-transparent bg-[var(--panel-2)] text-[var(--text)]"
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
                  <h3 className={`text-xl font-bold tracking-tight ${accentStyles.tint}`}>
                    {category}
                  </h3>
                  <div className="h-px flex-1 rounded-full bg-[var(--line)]" />
                </div>

                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {groupedProducts[category].map((product) => (
                    <ProductCard
                      key={product.idProduct}
                      product={product}
                      hotRank={hotRankById.get(Number(product.idProduct))}
                      tonightCount={tonightCountById.get(Number(product.idProduct))}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="flex h-72 flex-col items-center justify-center gap-4 text-center">
            <div>
              <p className="text-base font-medium text-[var(--text-soft)]">Nema rezultata</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
