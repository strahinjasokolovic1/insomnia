"use client";
import { useCart } from '../../context/CartContext';
import { supabase } from '../../utils/supabase/client';
import { useCallback, useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import OrderHistory from './OrderHistory';

import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../../utils/storageKeys';
import type { CartItem, OrderHistoryEntry, OrderHistoryItem } from '../../utils/types';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;

export default function Cart({ tableId }: { tableId: string | null }) {
  const {cart, addToCart, deleteFromCart, clearCart, replaceCart, removeFromCart } = useCart();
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
      .filter(i => i.Product != null)
      .map(i => ({
        idProduct: i.idProduct,
        productName: i.Product!.productName,
        price: i.Product!.price,
        quantity: i.quantity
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
      return alert("Greška pri slanju.");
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

  // Logika za detekciju kraja prevlačenja (Swipe)
  const onDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: { offset: { y: number } }) => {
    // Ako korisnik povuče nadole više od 50px dok je otvoreno -> zatvori
    if (isOpen && info.offset.y > 50) {
      setCartOpen(false);
    } 
    // Ako korisnik povuče nagore više od 50px dok je zatvoreno -> otvori
    else if (!isOpen && info.offset.y < -50) {
      setCartOpen(true);
    }
  };

  const podesiVisinuKorpe = () => {
    if (!isOpen) return cart.length > 0 ? '98px' : '32px';
    return '60vh';
  };

  return (
    <motion.div 
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.2}
      onDragEnd={onDragEnd}
      initial={false}
      animate={{ //Visina i ponasanje korpe
        height: podesiVisinuKorpe()
      }}
      style={{ 
        maxHeight: '60vh'
      }}
      transition={{ 
        type: "spring",
        stiffness: 350,
        damping: 30,
        mass: 0.8
      }}
      className={`fixed bottom-0 left-0 right-0 border-t rounded-t-[1.5rem] z-[100] shadow-[0_-20px_60px_rgba(0,0,0,0.9)] flex flex-col touch-none ${giftingTo ? "bg-[#1a0a12] border-pink-900/50" : "bg-[#0a1219] border-gray-800"}`}
    >
      {/* Handle za prevlačenje i klik */}
      <div 
        className="w-full py-3 flex flex-col items-center cursor-grab active:cursor-grabbing shrink-0" 
        onClick={() => setCartOpen(!isOpen)}
      >
      <div className={`w-24 h-1.5 rounded-full transition-colors ${giftingTo ? "bg-pink-600" : "bg-gray-700"}`} />
      </div>

      <AnimatePresence mode="wait">
        {!isOpen && cart.length > 0 && (
          <motion.div 
            key="latest-view"
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 10 }}
            className="px-6 pb-6 h-full flex items-center"
          >
            <div className={`flex items-center justify-between w-full p-2 rounded-[1.5rem] border shadow-xl ${giftingTo ? "bg-pink-950/20 border-pink-500/30" : "bg-[#111c26] border-gray-800"}`}>
               <div className="flex items-center gap-3 ml-2">
                  <button onClick={(e) => { e.stopPropagation(); if (!poslednjaStavka) return; deleteFromCart(poslednjaStavka.idProduct); }} className="w-6 h-6 bg-red-950/30 text-red-500 rounded-full flex items-center justify-center text-[10px]">✕</button>
                  <div className="flex flex-col">
                    <span className={`text-[7px] font-black uppercase tracking-widest ${giftingTo ? "text-pink-400" : "text-blue-500"}`}>{giftingTo ? "Poklon za sto " + giftingTo : "Poslednje:"}</span>
                    <span className="text-white font-bold text-xs truncate w-24">{poslednjaStavka?.productName}</span>
                  </div>
                  <div className="flex items-center bg-black/40 rounded-xl border border-white/5 p-0.5 ml-1">
                    <button onClick={(e) => { e.stopPropagation(); if (!poslednjaStavka) return; removeFromCart(poslednjaStavka.idProduct); }} className="w-7 h-7 flex items-center justify-center text-red-500 font-black text-lg">−</button>
                    <span className="text-white font-black text-[10px] min-w-[14px] text-center">{poslednjaStavka?.quantity}</span>
                    <button onClick={(e) => { e.stopPropagation(); if (!poslednjaStavka) return; addToCart(poslednjaStavka); }} className={`w-7 h-7 flex items-center justify-center ${giftingTo ? "text-pink-500" : "text-blue-500"} font-black text-lg`}>+</button>
                  </div>
               </div>
               <div className={`${giftingTo ? "bg-pink-600" : "bg-blue-600"} text-white px-4 py-2.5 rounded-xl font-black text-xs`}>
                  {ukupnaCena} <span className="text-[8px] opacity-70">RSD</span>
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
            className="flex-1 flex flex-col px-6 overflow-hidden"
          > 
            {/* Segmentirani Tabovi (Safari/GNOME Style) */}
            <div className="w-full bg-black/40 p-1.5 rounded-[1.4rem] mb-3 flex relative">
              <button 
                onClick={() => setActiveTab('cart')} 
                className={`relative flex-1 py-3 rounded-[1.1rem] text-[10px] font-black uppercase transition-colors z-10 ${activeTab === 'cart' ? "text-white" : "text-gray-500"}`}
              >
                {activeTab === 'cart' && (
                  <motion.div 
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-[1.1rem] shadow-lg ${giftingTo ? "bg-pink-600" : "bg-blue-600"}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Korpa</span>
              </button>
              
              <button 
                onClick={() => setActiveTab('history')} 
                className={`relative flex-1 py-3 rounded-[1.1rem] text-[10px] font-black uppercase transition-colors z-10 ${activeTab === 'history' ? "text-white" : "text-gray-500"}`}
              >
                {activeTab === 'history' && (
                  <motion.div 
                    layoutId="activeTabBackground"
                    className={`absolute inset-0 rounded-[1.1rem] shadow-lg ${giftingTo ? "bg-pink-600" : "bg-blue-600"}`}
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <span className="relative z-20">Istorija</span>
              </button>
            </div>

            <div className="flex-1 pb-4 overflow-y-auto no-scrollbar">
            {
              activeTab === 'cart' ? 
              (cart.length > 0 ? 
                (
                  /* proizvodi koje korisnik zeli da naruci */
                  <div className="space-y-4">
                    {[...cart].reverse().map((item: CartItem) => (
                      <motion.div layout key={item.idProduct} className="bg-[#111c26] p-4 rounded-[1.5rem] border border-gray-800 flex justify-between items-center">
                        <div className="flex items-center gap-4">
                          <button onClick={() => deleteFromCart(item.idProduct)} className="w-6 h-6 bg-red-950/30 text-red-500 rounded-full flex items-center justify-center text-[10px]">✕</button>
                          <span className="text-white font-black text-sm uppercase">{item.productName}</span>
                        </div>
                        <div className="flex items-center gap-4">
                          <div className="flex items-center bg-black/40 rounded-xl border border-gray-800 p-1">
                            <button onClick={() => removeFromCart(item.idProduct)} className="w-8 h-8 flex items-center justify-center text-red-600 font-black text-xl">−</button>
                            <span className="text-white font-black text-xs min-w-[20px] text-center">{item.quantity}</span>
                            <button onClick={() => addToCart(item)} className={`w-8 h-8 flex items-center justify-center ${giftingTo ? "text-pink-500" : "text-blue-500"} font-black text-xl`}>+</button>
                          </div>
                          <span className="text-white font-bold text-sm min-w-[50px] text-right">{item.price * item.quantity}</span>
                        </div>
                      </motion.div>
                    ))}
                    
                    {/* napomena konobaru i poruka */}
                    <motion.div layout className={`p-5 rounded-[1.5rem] border mt-6 ${giftingTo ? "bg-pink-900/10 border-pink-500/20" : "bg-[#111c26] border-gray-800"}`}>
                      <textarea 
                        value={specialRequests}
                        onChange={(e) => setSpecialRequests(e.target.value)}
                        placeholder={giftingTo ? "Dodaj poruku uz poklon..." : "Napomena konobaru..."}
                        className="w-full bg-[#0a1219] border border-gray-800 rounded-xl p-4 text-white text-xs mb-4 outline-none h-20 resize-none focus:border-blue-500/50 transition-colors"
                      />
                      
                      {/* ukupno cena */}
                      <div className="flex justify-between items-center mb-4 px-2">
                        <span className="text-gray-500 font-black uppercase text-[10px] tracking-widest">Ukupno:</span>
                        <span className="text-white font-black text-xl">{ukupnaCena} <span className="text-xs text-gray-500">RSD</span></span>
                      </div>
                      
                      {/* poruci dugme */}
                      <button onClick={handleCheckout} disabled={isSubmitting} className={`w-full py-5 rounded-[1.2rem] font-black text-lg shadow-lg uppercase italic transition-all active:scale-95 disabled:opacity-50 ${giftingTo ? "bg-pink-600 shadow-pink-600/30" : "bg-blue-600 shadow-blue-600/20"}`}>
                        {isSubmitting ? "Slanje..." : giftingTo ? "Pošalji Poklon 💝" : "Poruči 🚀"}
                      </button>
                    </motion.div>
                  </div>
                ) : (
                  <div className="h-40 flex flex-col items-center justify-center text-gray-600 font-black uppercase text-[10px] tracking-widest italic text-center">Prazna korpa</div>
                )
              ) : (
                <OrderHistory 
                orders={orderHistory} 
                handleRepeatOrder={handleRepeatOrder} 
                />
              )
            }</div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
