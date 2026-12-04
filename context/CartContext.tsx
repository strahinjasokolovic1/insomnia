"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { CartItem, Product } from "@/utils/types";

export type ProductID = number | string;

type CartContextValue = {
    cart: CartItem[];
    /*/
    /* Adds `product` to the cart. If it already exists, its quantity is
    /* incremented by `quantity` (default: 1) instead of duplicating the item.
    /*/
    addItemToCart: (product: Omit<CartItem, "quantity"> | CartItem, quantity?: number ) => void;
    /*/
    /* Decrements `idProduct`'s quantity by `quantity` (default: 1).
    /* If the resulting quantity is <= 0, the item is removed entirely.
    /* Pass `item.quantity` (or `Infinity`) to remove the product completely
    /* in one call, regardless of how many are in the cart.
    /*/
    subtractItemFromCart: (idProduct: ProductID, quantity?: number) => void;
    /*/
    /* Convenient alias for subtractItemFromCart(idProduct, Infinity).
    /* It completely removes the item from the cart rather than subtracting it 
    /*/
    removeItemFromCart: (idProduct: ProductID) => void;
    /*/
    /* Completely wipes all items and their quantities from the cart.
    /*/
    clearCart: () => void;
    /*/
    /* Replaces all items from the cart with ones that were in one of the previous orders
    /* that the user has made.
    /*/
    replaceCart: (newItems: CartItem[]) => void;
    /*/
    /* Merges `newItems` into the current cart instead of overwriting it.
    /* Matching products (same idProduct) have their quantities summed;
    /* products not already in the cart are appended as-is.
    /*/
    mergeCart: (newItems: CartItem[]) => void;
    /*/
    /* Drops products that are no longer on the menu and refreshes names and
    /* prices, so the cart never shows a total the server will not charge.
    /*/
    syncWithCatalog: (products: Product[]) => void;
    /*/
    /* Message sent with a gift. Typed in the gift banner above the menu,
    /* sent by the cart.
    /*/
    giftMessage: string;
    setGiftMessage: (message: string) => void;
};

const CartContext = createContext<CartContextValue | undefined>(undefined);

const isSameProduct = (a: ProductID, b: ProductID): boolean => String(a) === String(b);

const normalizeQuantity = (quantity: number): number => {
    if (!Number.isFinite(quantity)) {
        return 0;
    }

    return Math.floor(quantity);
};

export function CartProvider({ children }: { children: ReactNode }) {
    const [cart, setCart] = useState<CartItem[]>([]);
    const [giftMessage, setGiftMessage] = useState("");

    const addItemToCart = useCallback(( product: Omit<CartItem, "quantity"> | CartItem, quantity = 1 ) => {
        const amount = normalizeQuantity(quantity);
      
        if (amount <= 0) {
            return;
        }

        setCart((currentCart) => {
            const existingIndex = currentCart.findIndex((item) =>
                isSameProduct(item.idProduct, product.idProduct)
            )

            if (existingIndex === -1) {
                // Only the cart fields: a Product also carries category and image.
                return [...currentCart, {
                    idProduct: Number(product.idProduct),
                    price: product.price,
                    productName: product.productName,
                    quantity: amount,
                }];
            }

            return currentCart.map((item, index) =>
                index === existingIndex
                ? { ...item, quantity: item.quantity + amount }
                : item
            )
        })
    }, []);

    const subtractItemFromCart = useCallback(( idProduct: ProductID, quantity = 1 ) => {
        const amount = normalizeQuantity(quantity);
        
        if (amount <= 0) {
            return;
        }

        setCart((currentCart) => currentCart.flatMap((item) => {
            if (!isSameProduct(item.idProduct, idProduct)) {
                return [item];
            }
        
            const nextQuantity = item.quantity - amount;
            
            return nextQuantity > 0 ? [{ ...item, quantity: nextQuantity }] : [];
        }))
    }, []);

    const removeItemFromCart = useCallback((idProduct: ProductID) => {
        setCart((currentCart) => currentCart.filter((item) => !isSameProduct(item.idProduct, idProduct)));
    }, []);

    const clearCart = useCallback(() => {
        setCart([]);
    }, []);

    const replaceCart = useCallback((newItems: CartItem[]) => {
        setCart(newItems);
    }, []);

    const mergeCart = useCallback((newItems: CartItem[]) => {
        setCart((currentCart) => {
            const merged = new Map<string, CartItem>();

            for (const item of currentCart) {
              merged.set(String(item.idProduct), item);
            }

            for (const item of newItems) {
                const key = String(item.idProduct);
                const existing = merged.get(key);

                if (existing) {
                    merged.set(key, {...existing, quantity: existing.quantity + item.quantity});
                } 
                else {
                    merged.set(key, { ...item });
                }
            }

            return [...merged.values()];
        })
    }, []);

    const syncWithCatalog = useCallback((products: Product[]) => {
        const byId = new Map(products.map((product) => [String(product.idProduct), product]));

        setCart((currentCart) => {
            let changed = false;
            const next = currentCart.flatMap((item) => {
                const product = byId.get(String(item.idProduct));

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

            return changed ? next : currentCart;
        });
    }, []);

    const value = useMemo<CartContextValue>(() => ({
        cart, addItemToCart, subtractItemFromCart, removeItemFromCart, clearCart, replaceCart, mergeCart, syncWithCatalog, giftMessage, setGiftMessage,
    }),[cart, addItemToCart, subtractItemFromCart, removeItemFromCart, clearCart, replaceCart, mergeCart, syncWithCatalog, giftMessage]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
    const context = useContext(CartContext);
    
    if (context === undefined) {
        throw new Error("useCart must be used within a CartProvider");
    }

    return context;
}