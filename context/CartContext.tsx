"use client";
import React, { createContext, useContext, useState } from 'react';

type CartItem = {
  idProduct: number;
  productName: string;
  price: number;
  quantity: number;
};

const CartContext = createContext<any>(null);

export const CartProvider = ({ children }: { children: React.ReactNode }) => {
  const [cart, setCart] = useState<CartItem[]>([]);

const addToCart = (product: any) => {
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
};

  const removeFromCart = (idProduct: number) => {
  setCart(prev => {
    const existing = prev.find(item => item.idProduct === idProduct);

    if (existing && existing.quantity > 1) {
      // Ako ih ima više od 1, samo smanji broj
      return prev.map(item =>
        item.idProduct === idProduct
          ? { ...item, quantity: item.quantity - 1 }
          : item
      );
    }

    // Ako je preostao samo 1 (ili ga nema), izbaci ga skroz iz niza
    return prev.filter(item => item.idProduct !== idProduct);
  });
};

  const clearCart = () => setCart([]);

  const replaceCart = (newItems: any[]) => {
  setCart(newItems);
};

  const deleteFromCart = (idProduct: number) => {
  setCart(prev => prev.filter(item => item.idProduct !== idProduct));
};

  return (
    <CartContext.Provider value={{ cart, addToCart, removeFromCart, clearCart, deleteFromCart, replaceCart }}>
      {children}
    </CartContext.Provider>
  );
};

export const useCart = () => useContext(CartContext);