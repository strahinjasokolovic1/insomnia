"use client";
import Image from 'next/image';
import { useState } from 'react';
import { useCart } from '../context/CartContext';
import type { Product } from '../utils/types';

const STORAGE_BASE_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/products/`;

export default function ProductCard({ product }: { product: Product }) {
  const { cart, addItemToCart, subtractItemFromCart } = useCart();
  const [hasImageError, setHasImageError] = useState(false);
  const imageSrc = product.slika && !hasImageError
    ? `${STORAGE_BASE_URL}${product.slika}`
    : null;

  const cartItem = cart.find((item) => String(item.idProduct) === String(product.idProduct));
  const quantity = cartItem ? cartItem.quantity : 0;

  return (
    <div className="group flex h-full flex-col overflow-hidden rounded-[1.7rem] border border-[var(--line)] bg-[var(--panel)] p-2.5 shadow-[var(--soft-shadow)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:border-blue-500/25">
      <div className="relative mb-3 h-32 w-full overflow-hidden rounded-[1.2rem] border border-[var(--line)] bg-[var(--panel-2)]">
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
          <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_top,#1d4ed822,transparent_60%)] text-center">
            <span className="px-4 text-sm font-semibold text-[var(--blue)] opacity-75">
              Insomnia
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-1 items-start justify-between gap-3">
        <h3 className="line-clamp-2 pr-1 text-[1.15rem] font-semibold leading-snug text-[var(--text)]">
          {product.productName}
        </h3>
        <p className="shrink-0 text-[1.05rem] font-semibold text-[var(--blue)]">
          {product.price} <span className="text-sm text-[var(--text-soft)]">RSD</span>
        </p>
      </div>

      <div className="mt-4 rounded-[1.25rem] border border-[var(--line)] bg-[var(--panel-2)] p-1.5">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => subtractItemFromCart(product.idProduct, 1)}
            disabled={quantity === 0}
            className={`flex h-11 w-11 items-center justify-center rounded-[1rem] text-[1.1rem] font-semibold transition-all active:scale-90 ${
              quantity > 0
                ? "border border-red-500/25 bg-red-500/12 text-[var(--red)]"
                : "cursor-not-allowed bg-black/10 text-[var(--text-soft)]"
            }`}
          >
            -
          </button>

          <div className="flex min-w-[40px] items-center justify-center">
            <span className={`text-xl font-semibold ${quantity > 0 ? "text-[var(--text)]" : "text-[var(--text-soft)]"}`}>
              {quantity}
            </span>
          </div>

          <button
            type="button"
            onClick={() => addItemToCart(product, 1)}
            className="flex h-11 w-11 items-center justify-center rounded-[1rem] bg-[var(--blue)] text-[1.1rem] font-semibold text-white shadow-lg shadow-blue-600/20 transition-all active:scale-90 hover:bg-blue-500"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}
