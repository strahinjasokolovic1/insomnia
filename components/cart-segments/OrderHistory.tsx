"use client";
import type { OrderHistoryEntry, OrderHistoryItem } from '../../utils/types';
import { isGiftOrder } from '../../utils/orders';
import { reactionOf } from '../../utils/social';

interface OrderHistoryProps {
  orders: OrderHistoryEntry[];
  handleRepeatOrder: (orderItems: OrderHistoryItem[]) => void;
}

export default function OrderHistory({ orders, handleRepeatOrder }: OrderHistoryProps) {
  if (orders.length === 0) {
    return (
      <div className="flex h-44 flex-col items-center justify-center text-center">
        <p className="text-base font-medium text-[var(--text-soft)]">Još nema porudžbina</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {orders.map((order) => (
        <div key={order.idOrder} className="rounded-[1.5rem] border border-[var(--line)] bg-black/10 p-4">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold tabular-nums text-[var(--text)]">
                #{order.idOrder.toString().slice(-4)}
              </p>
              <p className="mt-0.5 text-[13px] font-medium tabular-nums text-[var(--text-soft)]">
                {new Date(order.orderTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </p>
            </div>

            <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${isGiftOrder(order) ? "bg-pink-500/15 text-pink-500" : "bg-[var(--panel-2)] text-[var(--text-soft)]"}`}>
              {isGiftOrder(order) ? "Poklon" : "Porudžbina"}
            </span>
          </div>

          <div className="mb-4 space-y-2">
            {order.Item?.map((item) => (
              <div key={item.idItem} className="flex items-center justify-between rounded-xl bg-[var(--panel-2)] px-3 py-2 text-[15px] text-[var(--text)]">
                <span><span className="font-semibold tabular-nums text-[var(--text-soft)]">{item.quantity}×</span> {item.Product?.productName}</span>
              </div>
            ))}
          </div>

          {isGiftOrder(order) && (
            <p className={`rounded-[12px] px-3 py-2.5 text-[14px] font-medium ${order.giftReaction ? 'bg-pink-500/15 text-[var(--text)]' : 'bg-[var(--panel-2)] text-[var(--text-soft)]'}`}>
              {order.giftReaction
                ? `${reactionOf(order.giftReaction)?.emoji ?? ''} Odgovorili su: ${reactionOf(order.giftReaction)?.label ?? ''}`
                : 'Čeka se odgovor na poklon…'}
            </p>
          )}

          {!isGiftOrder(order) && (
            <button
              onClick={() => handleRepeatOrder(order.Item || [])}
              className="w-full rounded-[12px] bg-blue-500/15 py-3 text-[15px] font-semibold text-[var(--blue)] transition-all active:scale-[0.97] hover:bg-blue-500/25"
            >
              Ponovi porudžbinu
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
