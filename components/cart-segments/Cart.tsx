"use client";
import { useCart } from '../../context/CartContext';
import { supabase } from '../../utils/supabase/client';
import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import OrderHistory from './OrderHistory';
import { XIcon } from '../ui-icons';

import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../../utils/storageKeys';
import type { CartItem, OrderHistoryEntry, OrderHistoryItem } from '../../utils/types';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;

export default function Cart({ tableId }: { tableId: string | null }) {
  const { cart, addToCart, deleteFromCart, clearCart, replaceCart, removeFromCart } = useCart();
  const [orderHistory, setOrderHistory] = useState<OrderHistoryEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'cart' | 'history'>('cart');
  const [specialRequests, setSpecialRequests] = useState("");
  const [giftingTo, setGiftingTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const ukupnaCena = cart.reduce((sum: number, item) => sum + (item.price * item.quantity), 0);
  const poslednjaStavka = cart.length > 0 ? cart[cart.length - 1] : null;

  const setCartOpen = useCallback((nextOpen: boolean) => {
    setIsOpen(nextOpen);
    if (!nextOpen) {
      setActiveTab('cart');
    }
  }, []);

  const fetchOrderHistory = useCallback(async () => {
    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) return;

    const { data, error } = await supabase.functions.invoke('order-history', {
      body: { tableSessionToken },
    });
    if (!error && data?.orders) setOrderHistory(data.orders as OrderHistoryEntry[]);
  }, []);

  useEffect(() => {
    const checkGifting = () => setGiftingTo(localStorage.getItem(STORAGE_GIFTING_TO));
    checkGifting();
    window.addEventListener('gifting-changed', checkGifting);
    if (tableId) {
      queueMicrotask(() => {
        void fetchOrderHistory();
      });
    }
    return () => window.removeEventListener('gifting-changed', checkGifting);
  }, [fetchOrderHistory, tableId]);

  const handleRepeatOrder = (orderItems: OrderHistoryItem[]) => {
    const itemsToRepeat = orderItems
      .filter((item) => item.Product != null)
      .map((item) => ({
        idProduct: item.idProduct,
        productName: item.Product!.productName,
        price: item.Product!.price,
        quantity: item.quantity,
      }));

    replaceCart(itemsToRepeat);
    setActiveTab('cart');
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isSubmitting) return;
    setIsSubmitting(true);

    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) {
      setIsSubmitting(false);
      return;
    }

    const items = cart.map((item) => ({
      idProduct: item.idProduct,
      quantity: item.quantity,
    }));

    const { data, error } = await supabase.functions.invoke('checkout-order', {
      body: {
        tableSessionToken,
        items,
        specialRequests: specialRequests.trim() || undefined,
        giftingTo: giftingTo || undefined,
      },
    });

    if (error || !data?.order) {
      setIsSubmitting(false);
      return alert("Greska pri slanju.");
    }

    localStorage.removeItem(STORAGE_GIFTING_TO);
    localStorage.removeItem(STORAGE_GIFTING_NAME);
    window.dispatchEvent(new CustomEvent('gifting-changed'));
    clearCart();
    setSpecialRequests("");
    await fetchOrderHistory();
    setActiveTab('history');
    setIsSubmitting(false);
  };

  const onDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: { offset: { y: number } }) => {
    if (isOpen && info.offset.y > 50) {
      setCartOpen(false);
    } else if (!isOpen && info.offset.y < -50) {
      setCartOpen(true);
    }
  };

  const podesiVisinuKorpe = () => {
    if (!isOpen) return cart.length > 0 ? '108px' : '36px';
    return '68vh';
  };

  const accentColor = giftingTo ? "text-pink-500" : "text-[var(--blue)]";
  const accentBg = giftingTo ? "bg-pink-600" : "bg-[var(--blue)]";
  const accentSoft = giftingTo ? "bg-pink-500/10 border-pink-500/20" : "bg-blue-500/10 border-blue-500/20";

  return (
    <motion.div
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.2}
      onDragEnd={onDragEnd}
      initial={false}
      animate={{ height: podesiVisinuKorpe() }}
      style={{ maxHeight: 'calc(68vh - env(safe-area-inset-bottom, 0px))' }}
      transition={{ type: "spring", stiffness: 320, damping: 28, mass: 0.8 }}
      className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-[100] flex flex-col overflow-hidden rounded-[2rem] border border-[var(--line)] bg-[var(--surface-glow)] shadow-[0_18px_50px_rgba(0,0,0,0.28)] backdrop-blur-2xl touch-none lg:left-auto lg:right-4 lg:w-full"
    >
      <div
        className="flex w-full shrink-0 cursor-grab flex-col items-center py-3 active:cursor-grabbing"
        onClick={() => setCartOpen(!isOpen)}
      >
        <div className={`h-1.5 w-24 rounded-full transition-colors ${giftingTo ? "bg-pink-500" : "bg-white/85 dark:bg-white"}`} />
      </div>

      <AnimatePresence mode="wait">
        {!isOpen && cart.length > 0 && (
          <motion.div
            key="latest-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="flex h-full items-center px-5 pb-5"
          >
            <div className={`flex w-full items-center justify-between rounded-[1.7rem] border p-3 shadow-[var(--soft-shadow)] ${accentSoft}`}>
              <div className="ml-1 flex items-center gap-3">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!poslednjaStavka) return;
                    deleteFromCart(poslednjaStavka.idProduct);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full bg-red-500/10 text-[var(--red)]"
                >
                  <XIcon size={14} />
                </button>
                <div className="flex flex-col">
                  <span className={`text-sm font-medium ${accentColor}`}>
                    {giftingTo ? `Poklon za sto ${giftingTo}` : "Poslednje"}
                  </span>
                  <span className="mt-1 max-w-[140px] truncate text-xs font-black uppercase text-[var(--text)]">
                    {poslednjaStavka?.productName}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center rounded-[1rem] border border-[var(--line)] bg-[var(--panel)] p-1">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!poslednjaStavka) return;
                      removeFromCart(poslednjaStavka.idProduct);
                    }}
                    className="flex h-7 w-7 items-center justify-center text-lg font-black text-[var(--red)]"
                  >
                    -
                  </button>
                  <span className="min-w-[18px] text-center text-base font-semibold text-[var(--text)]">
                    {poslednjaStavka?.quantity}
                  </span>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!poslednjaStavka) return;
                      addToCart(poslednjaStavka);
                    }}
                    className={`flex h-7 w-7 items-center justify-center text-lg font-black ${accentColor}`}
                  >
                    +
                  </button>
                </div>

                <div className={`rounded-[1rem] px-4 py-3 text-base font-semibold text-white ${accentBg}`}>
                  {ukupnaCena} <span className="text-sm opacity-70">RSD</span>
                </div>
              </div>
            </div>
          </motion.div>
        )}

        {isOpen && (
          <motion.div
            key="open-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-1 flex-col overflow-hidden px-5"
          >
            <div className="relative mb-3 flex w-full rounded-[1.5rem] border border-[var(--line)] bg-[var(--panel)] p-1.5">
              <button
                onClick={() => setActiveTab('cart')}
                className={`relative z-10 flex-1 rounded-[1.1rem] py-3 text-base font-semibold transition-colors ${activeTab === 'cart' ? "text-white" : "text-[var(--text-soft)]"}`}
              >
                {activeTab === 'cart' && (
                  <motion.div
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-[1.1rem] shadow-lg ${accentBg}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Korpa</span>
              </button>

              <button
                onClick={() => setActiveTab('history')}
                className={`relative z-10 flex-1 rounded-[1.1rem] py-3 text-base font-semibold transition-colors ${activeTab === 'history' ? "text-white" : "text-[var(--text-soft)]"}`}
              >
                {activeTab === 'history' && (
                  <motion.div
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-[1.1rem] shadow-lg ${accentBg}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Istorija</span>
              </button>
            </div>

            <div className="no-scrollbar flex-1 overflow-y-auto pb-4">
              {activeTab === 'cart' ? (
                cart.length > 0 ? (
                  <div className="space-y-4">
                    {[...cart].reverse().map((item: CartItem) => (
                      <motion.div layout key={item.idProduct} className="flex items-center justify-between rounded-[1.5rem] border border-[var(--line)] bg-[var(--panel)] p-4 shadow-[var(--soft-shadow)]">
                        <div className="flex items-center gap-4">
                          <button onClick={() => deleteFromCart(item.idProduct)} className="flex h-7 w-7 items-center justify-center rounded-full bg-red-500/10 text-[var(--red)]">
                            <XIcon size={14} />
                          </button>
                          <div>
                            <span className="block text-sm font-black uppercase text-[var(--text)]">{item.productName}</span>
                            <span className="mt-1 block text-sm font-medium text-[var(--text-soft)]">
                              {item.price} rsd komad
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center rounded-[1rem] border border-[var(--line)] bg-[var(--panel-2)] p-1">
                            <button onClick={() => removeFromCart(item.idProduct)} className="flex h-8 w-8 items-center justify-center text-xl font-black text-[var(--red)]">
                              -
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-black text-[var(--text)]">{item.quantity}</span>
                            <button onClick={() => addToCart(item)} className={`flex h-8 w-8 items-center justify-center text-xl font-black ${accentColor}`}>
                              +
                            </button>
                          </div>
                          <span className="min-w-[56px] text-right text-sm font-black text-[var(--text)]">{item.price * item.quantity}</span>
                        </div>
                      </motion.div>
                    ))}

                    <motion.div layout className={`mt-6 rounded-[1.7rem] border p-5 ${accentSoft}`}>
                      <textarea
                        value={specialRequests}
                        onChange={(e) => setSpecialRequests(e.target.value)}
                        placeholder={giftingTo ? "Dodaj poruku uz poklon..." : "Napomena konobaru..."}
                        className="mb-4 h-24 w-full resize-none rounded-[1.2rem] border border-[var(--line)] bg-[var(--panel)] p-4 text-base text-[var(--text)] outline-none transition-colors placeholder:text-[var(--text-soft)] focus:border-blue-500/40"
                      />

                      <div className="mb-4 flex items-center justify-between px-2">
                        <span className="text-sm font-medium text-[var(--text-soft)]">Ukupno</span>
                        <span className="text-xl font-black text-[var(--text)]">
                          {ukupnaCena} <span className="text-xs text-[var(--text-soft)]">RSD</span>
                        </span>
                      </div>

                      <button
                        onClick={handleCheckout}
                        disabled={isSubmitting}
                        className={`w-full rounded-[1.3rem] py-5 text-lg font-black uppercase italic text-white shadow-lg transition-all active:scale-95 disabled:opacity-50 ${accentBg}`}
                      >
                        {isSubmitting ? "Slanje..." : giftingTo ? "Posalji poklon" : "Poruci"}
                      </button>
                    </motion.div>
                  </div>
                ) : (
                  <div className="flex h-44 flex-col items-center justify-center text-center">
                    <p className="text-base font-medium text-[var(--text-soft)]">Korpa</p>
                    <p className="mt-3 text-base font-medium text-[var(--text)]">Korpa je trenutno prazna.</p>
                  </div>
                )
              ) : (
                <OrderHistory orders={orderHistory} handleRepeatOrder={handleRepeatOrder} />
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
