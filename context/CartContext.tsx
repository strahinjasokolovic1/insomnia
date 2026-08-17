"use client";
import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import type { CartItem } from '../utils/types';

type CartContextValue = {
  addToCart: (product: Omit<CartItem, 'quantity'> | CartItem) => void;
  cart: CartItem[];
  clearCart: () => void;
  deleteFromCart: (idProduct: number) => void;
  removeFromCart: (idProduct: number) => void;
  replaceCart: (newItems: CartItem[]) => void;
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
      return [...prevCart, { ...product, idProduct: productId, quantity: 1 }];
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

  const value = useMemo(() => ({
    cart, addToCart, removeFromCart, clearCart, deleteFromCart, replaceCart
  }), [cart, addToCart, removeFromCart, clearCart, deleteFromCart, replaceCart]);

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
