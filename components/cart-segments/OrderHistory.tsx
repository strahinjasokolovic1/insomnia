"use client";
import type { OrderHistoryEntry, OrderHistoryItem } from '../../utils/types';

interface OrderHistoryProps 
{
    orders: OrderHistoryEntry[];
    handleRepeatOrder: (orderItems: OrderHistoryItem[]) => void;
}

export default function OrderHistory({orders, handleRepeatOrder}: OrderHistoryProps) 
{
    const isGiftOrder = (order: OrderHistoryEntry) => order.orderKind === 'gift' || order.recipientTableId != null || order.status > 1000;

    if (orders.length === 0) 
    {
        return (
            <div className="h-40 flex flex-col items-center justify-center text-gray-600 font-black uppercase text-[10px] tracking-widest italic text-center leading-relaxed">
            Još uvek nemate<br/>istoriju porudžbina
            </div>
        );
    }

    return (
    <div className="space-y-4">
    {
        orders.map((order) => (
        <div key={order.idOrder} className="bg-[#111c26]/50 p-5 rounded-[1.5rem] border border-gray-800/50">
            <div className="flex justify-between items-start mb-3">
                <div>
                    <p className="text-[10px] font-black text-blue-500 uppercase tracking-widest leading-none mb-1">
                        Narudžba #{order.idOrder.toString().slice(-4)}
                    </p>
                    
                    <p className="text-gray-500 text-[9px] italic">
                    {
                        new Date(order.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
                    }</p>
                </div>
                
                <span className={`px-3 py-1 rounded-full text-[8px] font-black uppercase tracking-tighter ${isGiftOrder(order) ? "bg-pink-500/10 text-pink-400" : "bg-blue-500/10 text-blue-400"}`}>
                {
                    isGiftOrder(order) ? "Poklon 💝" : "Standard"
                }</span>
            </div>

            <div className="space-y-1.5 mb-4">
            {
                order.Item?.map((i) => (
                <div key={i.idItem} className="flex justify-between text-[11px] font-bold text-gray-400 italic">
                    <span>{i.quantity}x {i.Product?.productName}</span>
                </div>))
            }</div>

            {
                !isGiftOrder(order) && (
                <button 
                    onClick={() => handleRepeatOrder(order.Item || [])} 
                    className="w-full py-2.5 bg-blue-600/10 hover:bg-blue-600 text-blue-500 hover:text-white border border-blue-600/30 rounded-xl font-black text-[9px] uppercase tracking-widest transition-all"
                >
                Ponovi porudžbinu ↺
                </button>)
            }
        </div>))
    }</div>
  );
}
