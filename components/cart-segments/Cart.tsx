"use client";
import { useCart } from '../../context/CartContext';
import { supabase } from '../../utils/supabase/client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { useSwipeable } from 'react-swipeable';
import OrderHistory from './OrderHistory';
import { CartIcon, HandIcon, XIcon } from '../ui-icons';

import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../../utils/storageKeys';
import type { CartItem, OrderHistoryEntry, OrderHistoryItem, Product } from '../../utils/types';
import { notifySessionExpired, readFunctionError } from '../../utils/functionError';
import { isGiftOrder } from '../../utils/orders';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;
const COLLAPSED_HEIGHT = 56;
const WAITER_SIZE = 56;
const DOCK_GAP = 10;

type CartProps = {
  products: Product[];
  tableId: string | null;
  isWaiterCalled: boolean;
  isTogglingWaiter: boolean;
  onToggleWaiter: () => void;
  onOpenChange?: (isOpen: boolean) => void; // DODATO
};

export default function Cart({ products, tableId, isWaiterCalled, isTogglingWaiter, onToggleWaiter, onOpenChange }: CartProps) {
  const { cart, addItemToCart: addToCart, removeItemFromCart: deleteFromCart, clearCart, replaceCart, subtractItemFromCart: removeFromCart } = useCart();
  const [orderHistory, setOrderHistory] = useState<OrderHistoryEntry[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'cart' | 'history'>('cart');
  const [specialRequests, setSpecialRequests] = useState("");
  const [giftMessage, setGiftMessage] = useState("");
  const [giftingTo, setGiftingTo] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tone: 'error' | 'info' } | null>(null);

  // One id per distinct order: a retry after a lost response reuses it, so
  // the server returns the order it already created instead of a duplicate.
  const pendingRequestId = useRef<string | null>(null);
  const orderFingerprint = useMemo(
    () => JSON.stringify([cart.map((item) => [item.idProduct, item.quantity]), specialRequests, giftMessage, giftingTo]),
    [cart, specialRequests, giftMessage, giftingTo],
  );
  useEffect(() => {
    pendingRequestId.current = null;
  }, [orderFingerprint]);

  const isGiftMessageMissing = Boolean(giftingTo) && !giftMessage.trim();

  const ukupnaCena = cart.reduce((sum: number, item) => sum + (item.price * item.quantity), 0);
  const poslednjaStavka = cart.length > 0 ? cart[cart.length - 1] : null;

  // DODATO: Obaveštavanje roditeljske komponente o stanju korpe
  useEffect(() => {
    if (onOpenChange) onOpenChange(isOpen);
  }, [isOpen, onOpenChange]);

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
    if (!error && data?.orders) {
      setOrderHistory(data.orders as OrderHistoryEntry[]);
      return;
    }
    if (error && (await readFunctionError(error)).status === 401) notifySessionExpired();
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

  useEffect(() => {
    if (!isOpen) return;

    const scrollY = window.scrollY;
    const previous = {
      overflow: document.body.style.overflow,
      position: document.body.style.position,
      top: document.body.style.top,
      left: document.body.style.left,
      right: document.body.style.right,
      width: document.body.style.width,
      htmlOverflow: document.documentElement.style.overflow,
      overscroll: document.documentElement.style.overscrollBehavior,
    };

    document.body.style.overflow = "hidden";
    document.body.style.position = "fixed";
    document.body.style.top = `-${scrollY}px`;
    document.body.style.left = "0";
    document.body.style.right = "0";
    document.body.style.width = "100%";
    document.documentElement.style.overflow = "hidden";
    document.documentElement.style.overscrollBehavior = "none";

    return () => {
      document.body.style.overflow = previous.overflow;
      document.body.style.position = previous.position;
      document.body.style.top = previous.top;
      document.body.style.left = previous.left;
      document.body.style.right = previous.right;
      document.body.style.width = previous.width;
      document.documentElement.style.overflow = previous.htmlOverflow;
      document.documentElement.style.overscrollBehavior = previous.overscroll;
      window.scrollTo(0, scrollY);
    };
  }, [isOpen]);

  const handleRepeatOrder = (orderItems: OrderHistoryItem[]) => {
    // Repeat with today's menu: current prices, and only what is still served.
    const productsById = new Map(products.map((product) => [Number(product.idProduct), product]));
    const itemsToRepeat: CartItem[] = [];
    let skipped = 0;

    for (const item of orderItems) {
      const product = productsById.get(Number(item.idProduct));
      if (!product) {
        skipped += 1;
        continue;
      }
      itemsToRepeat.push({
        idProduct: product.idProduct,
        productName: product.productName,
        price: product.price,
        quantity: item.quantity,
      });
    }

    replaceCart(itemsToRepeat);
    setNotice(skipped
      ? { text: itemsToRepeat.length ? 'Neki proizvodi vise nisu dostupni i preskoceni su.' : 'Nijedan proizvod iz te porudzbine vise nije dostupan.', tone: 'info' }
      : null);
    setActiveTab('cart');
    setIsOpen(true);
  };

  const handleCheckout = async () => {
    if (cart.length === 0 || isSubmitting) return;
    if (isGiftMessageMissing) {
      setNotice({ text: 'Napisite poruku uz poklon.', tone: 'error' });
      return;
    }
    setIsSubmitting(true);
    setNotice(null);

    const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (!tableSessionToken) {
      setIsSubmitting(false);
      notifySessionExpired();
      return;
    }

    const items = cart.map((item) => ({
      idProduct: item.idProduct,
      quantity: item.quantity,
    }));
    pendingRequestId.current ??= crypto.randomUUID();
    const clientRequestId = pendingRequestId.current;

    const { data, error } = await supabase.functions.invoke('checkout-order', {
      body: {
        clientRequestId,
        tableSessionToken,
        items,
        specialRequests: specialRequests.trim() || undefined,
        giftMessage: giftingTo ? giftMessage.trim() || undefined : undefined,
        giftingTo: giftingTo || undefined,
      },
    });

    if (error || !data?.order) {
      setIsSubmitting(false);
      const failure = await readFunctionError(error);
      if (failure.status === 401) {
        notifySessionExpired();
        return;
      }
      if (failure.code === 'products_unavailable') {
        const unavailableIds = Array.isArray(failure.data?.unavailableIds)
          ? (failure.data.unavailableIds as unknown[]).map(Number)
          : [];
        unavailableIds.forEach((id) => deleteFromCart(id));
        window.dispatchEvent(new CustomEvent('catalog-stale'));
      }
      setNotice({ text: failure.message, tone: 'error' });
      return;
    }

    localStorage.removeItem(STORAGE_GIFTING_TO);
    localStorage.removeItem(STORAGE_GIFTING_NAME);
    window.dispatchEvent(new CustomEvent('gifting-changed'));
    pendingRequestId.current = null;
    clearCart();
    setSpecialRequests("");
    setGiftMessage("");
    setNotice(null);
    await fetchOrderHistory();
    setActiveTab('history');
    setIsSubmitting(false);
  };

  const onDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: { offset: { y: number } }) => {
    if (isOpen && info.offset.y > 50) {
      setCartOpen(false);
    }
  };

  const podesiVisinuKorpe = () => {
    if (!isOpen) return COLLAPSED_HEIGHT;
    if (typeof window === "undefined") return 520;
    return Math.round(window.innerHeight * 0.68);
  };

  const poslednjaPorudzbina = orderHistory.find((order) => !isGiftOrder(order)) ?? null;
  const accentColor = giftingTo ? "text-pink-500" : "text-[var(--blue)]";
  const accentBg = giftingTo ? "bg-pink-600" : "bg-[var(--blue)]";
  const accentSoft = giftingTo ? "bg-pink-500/10 border-pink-500/20" : "bg-blue-500/10 border-blue-500/20";

  const cartSwipeHandlers = useSwipeable({
    onSwipedLeft: () => {
      if (isOpen && activeTab === 'cart') {
        setActiveTab('history');
      }
    },
    onSwipedRight: () => {
      if (isOpen && activeTab === 'history') {
        setActiveTab('cart');
      }
    },
    delta: 50,
    trackMouse: false,
  });

  return (
    <div className="fixed bottom-[calc(1.5rem+env(safe-area-inset-bottom,0px))] left-3 right-3 z-[100] h-14 lg:left-auto lg:right-4 lg:w-full">
      {isOpen && (
        <div
          className="fixed inset-0 z-0"
          aria-hidden
          onClick={() => setCartOpen(false)}
        />
      )}

      <button
        type="button"
        onClick={onToggleWaiter}
        disabled={isTogglingWaiter || isOpen}
        aria-hidden={isOpen}
        aria-label={isWaiterCalled ? "Konobar je pozvan" : "Pozovi konobara"}
        className={`absolute bottom-0 right-0 z-[1] flex h-14 w-14 flex-col items-center justify-center rounded-[1.5rem] border shadow-[0_18px_50px_rgba(0,0,0,0.28)] backdrop-blur-2xl transition-colors duration-500 active:scale-95 ${
          !isWaiterCalled
            ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-500"
            : "border-[var(--line)] bg-[var(--surface-glow)] text-[var(--text)]"
        } ${isTogglingWaiter || isOpen ? "pointer-events-none" : ""} ${isTogglingWaiter ? "cursor-wait opacity-60" : ""}`}
      >
        <HandIcon size={16} className={`transition-transform ${!isWaiterCalled ? "scale-110" : "scale-100"}`} />
        <span className="mt-0.5 px-1 text-center text-[10px] font-medium">
          {isWaiterCalled ? "Stize" : "Pozovi"}
        </span>
      </button>

    <motion.div
      {...cartSwipeHandlers}
      drag={isOpen ? "y" : false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.2}
      onDragEnd={onDragEnd}
      initial={false}
      animate={{
        height: podesiVisinuKorpe(),
        right: isOpen ? 0 : WAITER_SIZE + DOCK_GAP,
      }}
      style={{
        left: 0,
        bottom: 0,
        maxHeight: 'calc(68vh - env(safe-area-inset-bottom, 0px))',
      }}
      transition={{
        right: {
          type: "tween",
          duration: 0.22,
          ease: [0.32, 0.72, 0, 1],
          delay: isOpen ? 0 : 0.2,
        },
        height: {
          type: "tween",
          duration: 0.26,
          ease: [0.32, 0.72, 0, 1],
          delay: isOpen ? 0.2 : 0,
        },
      }}
      className={`absolute z-10 flex flex-col overflow-hidden rounded-[1.5rem] border border-[var(--line)] bg-[var(--surface-glow)] shadow-[0_18px_50px_rgba(0,0,0,0.28)] backdrop-blur-2xl ${isOpen ? "touch-none" : ""}`}
    >
      <AnimatePresence mode="wait">
        {!isOpen && (
          <motion.div
            key="collapsed-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex h-full cursor-pointer items-center px-2.5"
            onClick={() => setCartOpen(true)}
          >
            {cart.length > 0 && poslednjaStavka ? (
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteFromCart(poslednjaStavka.idProduct);
                    }}
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-500/10 text-[var(--red)]"
                    aria-label="Ukloni stavku"
                  >
                    <XIcon size={14} />
                  </button>
                  <div className="min-w-0">
                    <span className={`block text-[10px] font-medium leading-tight ${accentColor}`}>
                      {giftingTo ? `Poklon za sto ${giftingTo}` : "Poslednje"}
                    </span>
                    <span className="block truncate text-xs font-semibold uppercase leading-tight text-[var(--text)]">
                      {poslednjaStavka.productName}
                    </span>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <div className="flex items-center rounded-xl border border-[var(--line)] bg-[var(--panel)] px-0.5">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        removeFromCart(poslednjaStavka.idProduct);
                      }}
                      className="flex h-6 w-6 items-center justify-center text-base font-semibold text-[var(--red)]"
                      aria-label="Smanji kolicinu"
                    >
                      -
                    </button>
                    <span className="min-w-[14px] text-center text-xs font-semibold text-[var(--text)]">
                      {poslednjaStavka.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        addToCart(poslednjaStavka);
                      }}
                      className={`flex h-6 w-6 items-center justify-center text-base font-semibold ${accentColor}`}
                      aria-label="Povecaj kolicinu"
                    >
                      +
                    </button>
                  </div>

                  <div className={`rounded-xl px-2.5 py-1.5 text-xs font-semibold text-white ${accentBg}`}>
                    {ukupnaCena} <span className="text-[10px] opacity-70">RSD</span>
                  </div>
                </div>
              </div>
            ) : poslednjaPorudzbina ? (
              <div className="flex w-full items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-blue-500/10 text-[var(--blue)]">
                    <CartIcon size={16} />
                  </div>
                  <div className="min-w-0">
                    <span className="block text-[10px] font-medium leading-tight text-[var(--text-soft)]">Poslednja porudzbina</span>
                    <span className="block truncate text-xs font-semibold leading-tight text-[var(--text)]">
                      #{poslednjaPorudzbina.idOrder.toString().slice(-4)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRepeatOrder(poslednjaPorudzbina.Item || []);
                  }}
                  className="shrink-0 rounded-xl bg-[var(--blue)] px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Ponovi
                </button>
              </div>
            ) : (
              <div className="flex w-full items-center justify-center text-[var(--text)]">
                <CartIcon size={22} />
              </div>
            )}
          </motion.div>
        )}

        {isOpen && (
          <motion.div
            key="open-view"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="flex flex-1 flex-col overflow-hidden px-5 pt-3"
          >
            <div className="mb-3 flex justify-center">
              <div className="relative flex w-fit rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-1">
              <button
                type="button"
                onClick={() => setActiveTab('cart')}
                className={`relative z-10 min-w-[6.5rem] rounded-xl px-4 py-1.5 text-sm font-semibold transition-colors ${activeTab === 'cart' ? "text-white" : "text-[var(--text-soft)]"}`}
              >
                {activeTab === 'cart' && (
                  <motion.div
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-xl shadow-lg ${accentBg}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Korpa</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`relative z-10 min-w-[6.5rem] rounded-xl px-4 py-1.5 text-sm font-semibold transition-colors ${activeTab === 'history' ? "text-white" : "text-[var(--text-soft)]"}`}
              >
                {activeTab === 'history' && (
                  <motion.div
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-xl shadow-lg ${accentBg}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Istorija</span>
              </button>
              </div>
            </div>

            <div className="no-scrollbar flex min-h-0 flex-1 flex-col overflow-y-auto pb-4 overscroll-y-contain">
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
                            <span className="block text-sm font-semibold uppercase text-[var(--text)]">{item.productName}</span>
                            <span className="mt-1 block text-sm font-medium text-[var(--text-soft)]">
                              {item.price} rsd komad
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center rounded-[1rem] border border-[var(--line)] bg-[var(--panel-2)] p-1">
                            <button onClick={() => removeFromCart(item.idProduct)} className="flex h-8 w-8 items-center justify-center text-xl font-semibold text-[var(--red)]">
                              -
                            </button>
                            <span className="min-w-[20px] text-center text-xs font-semibold text-[var(--text)]">{item.quantity}</span>
                            <button onClick={() => addToCart(item)} className={`flex h-8 w-8 items-center justify-center text-xl font-semibold ${accentColor}`}>
                              +
                            </button>
                          </div>
                          <span className="min-w-[56px] text-right text-sm font-semibold text-[var(--text)]">{item.price * item.quantity}</span>
                        </div>
                      </motion.div>
                    ))}

                    <motion.div layout className={`mt-6 rounded-[1.7rem] border p-5 ${accentSoft}`}>
                      <textarea
                        value={specialRequests}
                        onChange={(e) => setSpecialRequests(e.target.value)}
                        placeholder="Napomena konobaru..."
                        className={`${giftingTo ? "mb-3" : "mb-4"} h-24 w-full resize-none rounded-[1.2rem] border border-[var(--line)] bg-[var(--panel)] p-4 text-base text-[var(--text)] outline-none transition-colors placeholder:text-[var(--text-soft)] focus:border-blue-500/40`}
                        maxLength={500}
                      />
                      {giftingTo && (
                        <textarea
                          value={giftMessage}
                          onChange={(e) => setGiftMessage(e.target.value)}
                          placeholder="Poruka za primaoca poklona..."
                          className="mb-4 h-24 w-full resize-none rounded-[1.2rem] border border-pink-500/20 bg-[var(--panel)] p-4 text-base text-[var(--text)] outline-none transition-colors placeholder:text-[var(--text-soft)] focus:border-pink-500/50"
                          maxLength={500}
                          aria-required
                        />
                      )}

                      {notice && (
                        <p
                          role={notice.tone === 'error' ? 'alert' : 'status'}
                          className={`mb-4 rounded-[1rem] px-3 py-2 text-sm font-medium ${notice.tone === 'error' ? 'bg-red-500/10 text-[var(--red)]' : 'bg-amber-500/10 text-amber-500'}`}
                        >
                          {notice.text}
                        </p>
                      )}

                      <div className="mb-4 flex items-center justify-between px-2">
                        <span className="text-sm font-medium text-[var(--text-soft)]">Ukupno</span>
                        <span className="text-xl font-semibold text-[var(--text)]">
                          {ukupnaCena} <span className="text-xs text-[var(--text-soft)]">RSD</span>
                        </span>
                      </div>

                      <button
                        onClick={handleCheckout}
                        disabled={isSubmitting || isGiftMessageMissing}
                        className={`w-full rounded-[1.3rem] py-5 text-lg font-semibold uppercase  text-white shadow-lg transition-all active:scale-95 disabled:opacity-50 ${accentBg}`}
                      >
                        {isSubmitting ? "Slanje..." : giftingTo ? "Posalji poklon" : "Poruci"}
                      </button>
                    </motion.div>
                  </div>
                ) : (
                  <div className="flex min-h-full flex-1 flex-col items-center justify-center gap-3 px-4 text-center">
                    <p className="text-base font-medium text-[var(--text)]">Korpa je trenutno prazna.</p>
                    {notice && (
                      <p role="status" className="text-sm font-medium text-amber-500">{notice.text}</p>
                    )}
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
    </div>
  );
}