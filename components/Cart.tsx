"use client";
import { useCart } from '../context/CartContext';
import { supabase } from '../utils/supabase/client';
import { useEffect, useState } from 'react';
import { motion, AnimatePresence, useDragControls } from 'framer-motion';

export default function Cart({ tableId }: { tableId: string | null }) {
  const { cart, addToCart, deleteFromCart, clearCart, replaceCart, removeFromCart } = useCart();
  const [orderHistory, setOrderHistory] = useState<any[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<'cart' | 'history'>('cart');
  const [specialRequests, setSpecialRequests] = useState("");
  const [giftingTo, setGiftingTo] = useState<string | null>(null);

  const totalPrice = cart.reduce((sum: number, item: any) => sum + (item.price * item.quantity), 0);
  const latestItem = cart.length > 0 ? cart[cart.length - 1] : null;

  useEffect(() => {
    const checkGifting = () => setGiftingTo(localStorage.getItem('gifting_to'));
    checkGifting();
    window.addEventListener('storage', checkGifting);
    if (tableId) fetchOrderHistory();
    return () => window.removeEventListener('storage', checkGifting);
  }, [tableId]);

  const fetchOrderHistory = async () => {
    const { data, error } = await supabase
      .from('Orders')
      .select(`*, Item (*, Product (*))`)
      .eq('idTable', tableId)
      .order('orderTime', { ascending: false });
    if (!error && data) setOrderHistory(data);
  };

  const handleRepeatOrder = (orderItems: any[]) => {
    const itemsToRepeat = orderItems.map(i => ({
      idProduct: i.idProduct,
      productName: i.Product?.productName,
      price: i.Product?.price,
      quantity: i.quantity
    }));
    
    replaceCart(itemsToRepeat);
    setActiveTab('cart');
  };

  const handleCheckout = async () => {
    if (cart.length === 0) return;

    let finalStatus = 0;
    let note = specialRequests.trim();

    if (giftingTo) {
      const targetTable = Number(giftingTo);
      finalStatus = 1000 + targetTable;
      note = `🎁 POKLON ZA STO ${giftingTo}${note ? ' | Poruka: ' + note : ''}`;
    }

    const { data: order, error: orderErr } = await supabase
      .from('Orders')
      .insert([{ 
        idTable: tableId, 
        status: finalStatus, 
        specialRequests: note 
      }])
      .select().single();

    if (orderErr) return alert("Greška pri slanju.");

    const itemsToInsert = cart.map((item: any) => ({
      idOrder: order.idOrder,
      idProduct: item.idProduct,
      quantity: item.quantity
    }));

    const { error: itemsErr } = await supabase.from('Item').insert(itemsToInsert);

    if (!itemsErr) {
      localStorage.removeItem('gifting_to');
      localStorage.removeItem('gifting_name');
      window.dispatchEvent(new Event('storage'));
      clearCart();
      setSpecialRequests("");
      await fetchOrderHistory();
      setActiveTab('history');
    }
  };

  // Logika za detekciju kraja prevlačenja (Swipe)
  const onDragEnd = (event: any, info: any) => {
    // Ako korisnik povuče nadole više od 50px dok je otvoreno -> zatvori
    if (isOpen && info.offset.y > 50) {
      setIsOpen(false);
    } 
    // Ako korisnik povuče nagore više od 50px dok je zatvoreno -> otvori
    else if (!isOpen && info.offset.y < -50) {
      setIsOpen(true);
    }
  };

  return (
    <motion.div 
      drag="y"
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={0.2}
      onDragEnd={onDragEnd}
      initial={false}
      animate={{ 
        // Smanjena visina sa 85vh na 78vh da ne bi prekrivala header
        height: isOpen ? '78vh' : cart.length > 0 ? '120px' : '65px' 
      }}
      transition={{ 
        type: "spring",
        stiffness: 350,
        damping: 30,
        mass: 0.8
      }}
      className={`fixed bottom-0 left-0 right-0 border-t rounded-t-[2.5rem] z-[100] shadow-[0_-20px_60px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden touch-none ${giftingTo ? "bg-[#1a0a12] border-pink-900/50" : "bg-[#0a1219] border-gray-800"}`}
    >
      {/* Handle za prevlačenje i klik */}
      <div 
        className="w-full py-4 flex flex-col items-center cursor-grab active:cursor-grabbing shrink-0" 
        onClick={() => setIsOpen(!isOpen)}
      >
        <div className={`w-12 h-1.5 rounded-full transition-colors ${giftingTo ? "bg-pink-600" : "bg-gray-700"}`} />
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
                  <button onClick={(e) => { e.stopPropagation(); deleteFromCart(latestItem.idProduct); }} className="w-6 h-6 bg-red-950/30 text-red-500 rounded-full flex items-center justify-center text-[10px]">✕</button>
                  <div className="flex flex-col">
                    <span className={`text-[7px] font-black uppercase tracking-widest ${giftingTo ? "text-pink-400" : "text-blue-500"}`}>{giftingTo ? "Poklon za sto " + giftingTo : "Poslednje:"}</span>
                    <span className="text-white font-bold text-xs truncate w-24">{latestItem?.productName}</span>
                  </div>
                  <div className="flex items-center bg-black/40 rounded-xl border border-white/5 p-0.5 ml-1">
                    <button onClick={(e) => { e.stopPropagation(); removeFromCart(latestItem.idProduct); }} className="w-7 h-7 flex items-center justify-center text-red-500 font-black text-lg">−</button>
                    <span className="text-white font-black text-[10px] min-w-[14px] text-center">{latestItem?.quantity}</span>
                    <button onClick={(e) => { e.stopPropagation(); addToCart(latestItem); }} className={`w-7 h-7 flex items-center justify-center ${giftingTo ? "text-pink-500" : "text-blue-500"} font-black text-lg`}>+</button>
                  </div>
               </div>
               <div className={`${giftingTo ? "bg-pink-600" : "bg-blue-600"} text-white px-4 py-2.5 rounded-xl font-black text-xs`}>
                  {totalPrice} <span className="text-[8px] opacity-70">RSD</span>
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
            className="flex-1 flex flex-col px-6 pb-10 overflow-hidden"
          >
            <div className="flex justify-between items-end mb-6">
              <h2 className="text-white text-2xl font-black uppercase tracking-tighter leading-tight">
                {activeTab === 'cart' ? (giftingTo ? <>Slanje<br/>Poklona 💝</> : <>Moja<br/>Korpa</>) : <>Istorija<br/>Narudžbi</>}
              </h2>
              <div className="flex gap-2 bg-black/20 p-1 rounded-xl">
                 <button onClick={() => setActiveTab('cart')} className={`px-4 py-2 rounded-lg text-[9px] font-black uppercase transition-all ${activeTab === 'cart' ? (giftingTo ? "bg-pink-600 text-white" : "bg-blue-600 text-white") : "text-gray-500"}`}>Korpa</button>
                 <button onClick={() => setActiveTab('history')} className={`px-4 py-2 rounded-lg text-[9px] font-black uppercase transition-all ${activeTab === 'history' ? (giftingTo ? "bg-pink-600 text-white" : "bg-blue-600 text-white") : "text-gray-500"}`}>Istorija</button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto no-scrollbar pb-32">
              {activeTab === 'cart' ? (
                cart.length > 0 ? (
                  <div className="space-y-4">
                    {cart.map((item: any) => (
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
                    
                    <motion.div layout className={`p-5 rounded-[1.5rem] border mt-6 ${giftingTo ? "bg-pink-900/10 border-pink-500/20" : "bg-[#111c26] border-gray-800"}`}>
                      <textarea 
                        value={specialRequests}
                        onChange={(e) => setSpecialRequests(e.target.value)}
                        placeholder={giftingTo ? "Dodaj poruku uz poklon..." : "Napomena konobaru..."}
                        className="w-full bg-[#0a1219] border border-gray-800 rounded-xl p-4 text-white text-xs mb-4 outline-none h-20 resize-none focus:border-blue-500/50 transition-colors"
                      />
                      
                      <div className="flex justify-between items-center mb-4 px-2">
                        <span className="text-gray-500 font-black uppercase text-[10px] tracking-widest">Ukupno:</span>
                        <span className="text-white font-black text-xl">{totalPrice} <span className="text-xs text-gray-500">RSD</span></span>
                      </div>

                      <button onClick={handleCheckout} className={`w-full py-5 rounded-[1.2rem] font-black text-lg shadow-lg uppercase italic transition-all active:scale-95 ${giftingTo ? "bg-pink-600 shadow-pink-600/30" : "bg-blue-600 shadow-blue-600/20"}`}>
                        {giftingTo ? "Pošalji Poklon 💝" : "Poruči 🚀"}
                      </button>
                    </motion.div>
                  </div>
                ) : (
                  <div className="h-40 flex flex-col items-center justify-center text-gray-600 font-black uppercase text-[10px] tracking-widest italic text-center">Prazna korpa</div>
                )
              ) : (
                <div className="space-y-4">
                  {orderHistory.length > 0 ? (
                    orderHistory.map((order: any) => (
                      <div key={order.idOrder} className="bg-[#111c26]/50 p-5 rounded-[1.5rem] border border-gray-800/50">
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest leading-none mb-1">Narudžba #{order.idOrder.toString().slice(-4)}</p>
                            <p className="text-gray-500 text-[9px] italic">{new Date(order.orderTime).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}h</p>
                          </div>
                          <span className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-tighter ${order.status >= 1000 ? "bg-pink-500/10 text-pink-400" : "bg-blue-500/10 text-blue-400"}`}>
                            {order.status >= 1000 ? "Poklon 💝" : "Standard"}
                          </span>
                        </div>
                        <div className="space-y-1.5 mb-4">
                          {order.Item?.map((i: any) => (
                            <div key={i.idItem} className="flex justify-between text-[11px] font-bold text-gray-400 italic">
                              <span>{i.quantity}x {i.Product?.productName}</span>
                            </div>
                          ))}
                        </div>
                        {order.status < 1000 && (
                          <button onClick={() => handleRepeatOrder(order.Item || [])} className="w-full py-2.5 bg-blue-600/10 hover:bg-blue-600 text-blue-500 hover:text-white border border-blue-600/30 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all">
                            Ponovi porudžbinu ↺
                          </button>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="h-40 flex flex-col items-center justify-center text-gray-600 font-black uppercase text-[10px] tracking-widest italic text-center leading-relaxed">Još uvek nemate<br/>istoriju porudžbina</div>
                  )}
                </div>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}