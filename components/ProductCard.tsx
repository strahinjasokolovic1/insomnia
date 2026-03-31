"use client";
import { useCart } from '../context/CartContext';

export default function ProductCard({ product }: { product: any }) {
  const { cart, addToCart, removeFromCart } = useCart();

  // 1. Definiši bazu za tvoj "products" bucket
  const STORAGE_BASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL + "/storage/v1/object/public/products/";

  // 2. Kreiraj finalni link. Ako u bazi nema slike, postavi fallback (rezervni link)
  const imageUrl = product.slika 
    ? `${STORAGE_BASE_URL}${product.slika}` 
    : "https://placehold.co/400x400/111c26/blue?text=INSOMNIA"; // Stavi neku default sliku u public folderu

  const cartItem = cart.find((item: any) => String(item.idProduct) === String(product.idProduct));
  const quantity = cartItem ? cartItem.quantity : 0;

  return (
    <div className="relative border p-4 rounded-3xl shadow-sm flex flex-col justify-between h-full bg-[#111c26] border-gray-800 hover:border-blue-500/50 transition-all group">
      
      {/* 3. PRIKAZ SLIKE */}
      <div className="relative w-full h-40 mb-4 overflow-hidden rounded-2xl bg-[#0a1219]">
        <img 
          src={imageUrl} 
          alt={product.productName}
          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110"
          onError={(e) => {
            // Ako link ne radi, postavi placeholder
            (e.target as HTMLImageElement).src = "https://placehold.co/400x400/111c26/blue?text=INSOMNIA";
          }}
        />
      </div>

      <div className="flex-1">
        <h3 className="font-bold text-lg text-white pr-2 leading-tight uppercase tracking-tight">
          {product.productName}
        </h3>
        <p className="text-blue-500 font-black mt-1 text-xl">{product.price} <span className="text-xs uppercase">rsd</span></p>
      </div>

      <div className="mt-6">
        <div className="flex items-center justify-between bg-[#0a1219] border border-gray-800 rounded-2xl p-1.5 shadow-inner">
          <button
            onClick={() => removeFromCart(product.idProduct)}
            disabled={quantity === 0}
            className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xl transition-all active:scale-90 ${
              quantity > 0 
                ? "bg-red-500/20 text-red-500 border border-red-500/30" 
                : "bg-gray-800 text-gray-600 cursor-not-allowed"
            }`}
          >
            −
          </button>
          
          <span className={`font-black text-xl w-8 text-center ${
            quantity > 0 ? "text-white" : "text-gray-600"
          }`}>
            {quantity}
          </span>

          <button
            onClick={() => addToCart(product)}
            className="bg-blue-600 hover:bg-blue-500 text-white w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xl shadow-lg shadow-blue-600/20 transition-all active:scale-90"
          >
            +
          </button>
        </div>
      </div>
    </div>
  );
}