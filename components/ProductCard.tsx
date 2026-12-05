"use client";
import Image from 'next/image';
import { useState } from 'react';
import { useCart } from '../context/CartContext';
import type { Product } from '../utils/types';

const STORAGE_BASE_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/products/`;

type ProductCardProps = {
  product: Product;
  /** Place among the most ordered products (top 8 only). */
  hotRank?: number;
  /** How many were ordered tonight across the club. */
  tonightCount?: number;
};

export default function ProductCard({ product, hotRank, tonightCount }: ProductCardProps) {
  const { cart, addItemToCart, subtractItemFromCart } = useCart();
  const [hasImageError, setHasImageError] = useState(false);
  const imageSrc = product.slika && !hasImageError
    ? `${STORAGE_BASE_URL}${product.slika}`
    : null;

  const cartItem = cart.find((item) => String(item.idProduct) === String(product.idProduct));
  const quantity = cartItem ? cartItem.quantity : 0;

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-[1.5rem] border border-[var(--line)] bg-[var(--panel)] p-2.5 shadow-[var(--soft-shadow)] backdrop-blur-xl transition-colors">
      <div className="relative mb-3 h-32 w-full overflow-hidden rounded-[1.1rem] bg-[var(--panel-2)]">
        {imageSrc ? (
          <Image
            fill
            src={imageSrc}
            alt={product.productName}
            sizes="(max-width: 640px) 50vw, 25vw"
            className="object-contain p-2 transition-transform duration-500 group-hover:scale-105"
            onError={() => setHasImageError(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-center">
            <span className="px-4 text-sm font-semibold text-[var(--text-soft)] opacity-60">
              Insomnia
            </span>
          </div>
        )}
        {hotRank != null && (
          <span className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[12px] font-bold tabular-nums shadow-sm ${
            hotRank === 1 ? 'bg-red-600 text-white' : 'bg-black/65 text-white backdrop-blur-md'
          }`}>
            🔥 #{hotRank}{hotRank === 1 ? ' hit' : ''}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-1 px-1">
        <h3 className="line-clamp-2 break-words text-[17px] font-semibold leading-snug tracking-tight text-[var(--text)]">
          {product.productName}
        </h3>
        <p className="text-[15px] font-semibold tabular-nums text-[var(--text)]">
          {product.price} <span className="text-[13px] font-medium text-[var(--text-soft)]">RSD</span>
        </p>
        {tonightCount != null && tonightCount >= 2 && (
          <p className="text-[13px] font-medium text-orange-400">
            Poručeno {tonightCount}× večeras
          </p>
        )}
      </div>

      <div className="mt-4 rounded-[1.1rem] bg-[var(--panel-2)] p-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => subtractItemFromCart(product.idProduct, 1)}
            disabled={quantity === 0}
            aria-label={`Ukloni jedan: ${product.productName}`}
            className={`flex h-11 w-11 items-center justify-center rounded-[1rem] text-[1.1rem] font-semibold transition-all active:scale-90 ${
              quantity > 0
                ? "bg-red-500/15 text-[var(--red)]"
                : "cursor-not-allowed text-[var(--text-soft)] opacity-50"
            }`}
          >
            -
          </button>

          <div className="flex min-w-[40px] items-center justify-center">
            <span aria-live="polite" aria-label={`U korpi: ${quantity}`} className={`text-xl font-semibold tabular-nums ${quantity > 0 ? "text-[var(--text)]" : "text-[var(--text-soft)]"}`}>
              {quantity}
            </span>
          </div>

          <button
            type="button"
            onClick={() => addItemToCart(product, 1)}
            aria-label={`Dodaj: ${product.productName}`}
            className="flex h-11 w-11 items-center justify-center rounded-[1rem] bg-[var(--blue)] text-[1.1rem] font-semibold text-white transition-all active:scale-90 hover:bg-blue-700"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
