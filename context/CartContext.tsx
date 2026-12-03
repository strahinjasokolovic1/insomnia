"use client";
import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import type { CartItem, Product } from '../utils/types';

type CartContextValue = {
  addToCart: (product: Omit<CartItem, 'quantity'> | CartItem) => void;
  cart: CartItem[];
  clearCart: () => void;
  deleteFromCart: (idProduct: number) => void;
  removeFromCart: (idProduct: number) => void;
  replaceCart: (newItems: CartItem[]) => void;
  syncWithCatalog: (products: Product[]) => void;
};

const CartContext = createContext<CartContextValue | null>(null);

export const CartProvider = ({ children }: { children: React.ReactNode }) => {
  const [cart, setCart] = useState<CartItem[]>([]);

  const addToCart = useCallback((product: Omit<CartItem, 'quantity'> | CartItem) => {
    setCart((prevCart) => {
      const productId = Number(product.idProduct);
      const existingItem = prevCart.find(item => Number(item.idProduct) === productId);
      if (existingItem) {
        return prevCart.map(item =>
          Number(item.idProduct) === productId
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [...prevCart, {
        idProduct: productId,
        price: product.price,
        productName: product.productName,
        quantity: 1,
      }];
    });
  }, []);

  const removeFromCart = useCallback((idProduct: number) => {
    setCart(prev => {
      const existing = prev.find(item => item.idProduct === idProduct);
      if (existing && existing.quantity > 1) {
        return prev.map(item =>
          item.idProduct === idProduct
            ? { ...item, quantity: item.quantity - 1 }
            : item
        );
      }
      return prev.filter(item => item.idProduct !== idProduct);
    });
  }, []);

  const clearCart = useCallback(() => setCart([]), []);

  const replaceCart = useCallback((newItems: CartItem[]) => setCart(newItems), []);

  const deleteFromCart = useCallback((idProduct: number) => {
    setCart(prev => prev.filter(item => item.idProduct !== idProduct));
  }, []);

  // Drops products that are no longer on the menu and refreshes names and
  // prices, so the cart never shows a total the server will not charge.
  const syncWithCatalog = useCallback((products: Product[]) => {
    const byId = new Map(products.map((product) => [Number(product.idProduct), product]));
    setCart(prev => {
      let changed = false;
      const next = prev.flatMap((item) => {
        const product = byId.get(Number(item.idProduct));
        if (!product) {
          changed = true;
          return [];
        }
        if (product.price !== item.price || product.productName !== item.productName) {
          changed = true;
          return [{ ...item, price: product.price, productName: product.productName }];
        }
        return [item];
      });
      return changed ? next : prev;
    });
  }, []);

  const value = useMemo(() => ({
    cart, addToCart, removeFromCart, clearCart, deleteFromCart, replaceCart, syncWithCatalog
  }), [cart, addToCart, removeFromCart, clearCart, deleteFromCart, replaceCart, syncWithCatalog]);

  return (
    <CartContext.Provider value={value}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);

  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }

  return context;
};
