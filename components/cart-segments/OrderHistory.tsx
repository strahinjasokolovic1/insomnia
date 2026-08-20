"use client";
import type { OrderHistoryEntry, OrderHistoryItem } from '../../utils/types';

interface OrderHistoryProps {
  orders: OrderHistoryEntry[];
  handleRepeatOrder: (orderItems: OrderHistoryItem[]) => void;
}

export default function OrderHistory({ orders, handleRepeatOrder }: OrderHistoryProps) {
  const isGiftOrder = (order: OrderHistoryEntry) => order.orderKind === 'gift' || order.recipientTableId != null || order.status > 1000;

  if (orders.length === 0) {
    return (
      <div className="flex h-44 flex-col items-center justify-center text-center leading-relaxed">
        <p className="text-base font-medium text-[var(--text-soft)]">Istorija</p>
        <p className="mt-3 text-base font-medium text-[var(--text)]">Jos uvek nemate istoriju porudzbina.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {orders.map((order) => (
        <div key={order.idOrder} className="rounded-[1.6rem] border border-[var(--line)] bg-[var(--panel)] p-5 shadow-[var(--soft-shadow)]">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[var(--blue)]">
                Narudzba #{order.idOrder.toString().slice(-4)}
              </p>
              <p className="mt-1 text-sm font-medium text-[var(--text-soft)]">
                {new Date(order.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            <span className={`rounded-full px-3 py-1 text-sm font-medium ${isGiftOrder(order) ? "bg-pink-500/12 text-pink-500" : "bg-blue-500/10 text-[var(--blue)]"}`}>
              {isGiftOrder(order) ? "Poklon" : "Standard"}
            </span>
          </div>

          <div className="mb-4 space-y-2">
            {order.Item?.map((item) => (
              <div key={item.idItem} className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--panel-2)] px-3 py-2 text-base font-medium text-[var(--text)]">
                <span>{item.quantity}x {item.Product?.productName}</span>
              </div>
            ))}
          </div>

          {!isGiftOrder(order) && (
            <button
              onClick={() => handleRepeatOrder(order.Item || [])}
              className="w-full rounded-[1.1rem] border border-blue-500/20 bg-blue-500/10 py-3 text-base font-semibold text-[var(--blue)] transition-all hover:bg-[var(--blue)] hover:text-white"
            >
              Ponovi porudzbinu
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
