"use client";
import { useCart, ProductID } from '../../context/CartContext';
import { supabase } from '../../utils/supabase/client';
import { useCallback, useEffect, useMemo, useState, useRef, useLayoutEffect } from 'react';
import { motion, useMotionValue, AnimatePresence, animate, type PanInfo } from "motion/react";

import { ShoppingCart as ShoppingCartIcon } from 'lucide-react';
import { X as RemoveIcon } from 'lucide-react';
import { BellRing as WaiterIcon } from 'lucide-react';
import { Minus as MinusIcon } from 'lucide-react';
import { Plus as PlusIcon } from 'lucide-react';
import { NotebookPen as CommentIcon} from 'lucide-react';

import { STORAGE_SESSION_TOKEN, STORAGE_GIFTING_TO, STORAGE_GIFTING_NAME } from '../../utils/storageKeys';
import type { CartItem, OrderHistoryEntry, OrderHistoryItem, Product } from '../../utils/types';
import { notifySessionExpired, readFunctionError } from '../../utils/functionError';
import { isGiftOrder } from '../../utils/orders';
import OrderHistory from './OrderHistory';

const SESSION_TOKEN_KEY = STORAGE_SESSION_TOKEN;
type PanEvent = MouseEvent | TouchEvent | PointerEvent;

type CollapsedCartProps = {
    hasItems: boolean;
    poslednjaPorudzbina: OrderHistoryEntry | null;
    poslednjaStavka: CartItem | null;
    ukupnaCena: number;
    removeItemFromCart: (id: ProductID) => void;
    repeatOrder: (items: OrderHistoryItem[] | undefined) => void;
    sacuvanaNapomena: string;
    setSacuvanaNapomena: (napomena: string) => void;
}

function CollapsedCartContent({ hasItems, poslednjaPorudzbina, poslednjaStavka, ukupnaCena, removeItemFromCart, repeatOrder, sacuvanaNapomena, setSacuvanaNapomena }: CollapsedCartProps) {
    useEffect(() => {
        if (!hasItems && sacuvanaNapomena) {
            setSacuvanaNapomena("");
        }
    }, [hasItems, sacuvanaNapomena, setSacuvanaNapomena]);

    return (
        <div className="flex w-full">
            <AnimatePresence mode="wait">
                {!hasItems && !poslednjaPorudzbina ? (
                    <motion.div
                        key="empty-cart"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15, ease: "easeInOut" }}
                        className="flex items-center w-full ml-3 mr-3 text-[14px] leading-tight font-medium"
                    >
                        <div className="inline-flex items-center gap-2 pr-2">
                            <div className="flex bg-blue-500/10 h-7 w-7.5 rounded-xl items-center justify-center">
                                <ShoppingCartIcon strokeWidth={2.6} className="h-4 w-4 text-[var(--blue)]"/>
                            </div>
                            <span className="text-[var(--text)] font-black uppercase text-xs">
                                Korpa
                            </span>
                        </div>
                    </motion.div>
                ) : !hasItems ? (
                    <motion.div
                        key="has-items-false"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15, ease: "easeInOut" }}
                        className="flex items-center justify-between w-full ml-3 mr-3 text-[14px] leading-tight font-medium"
                    >
                        <div className="inline-flex items-center gap-2 pr-2">
                            <div className="flex bg-blue-500/10 h-7 w-7.5 rounded-xl items-center justify-center">
                                <ShoppingCartIcon strokeWidth={2.6} className="h-4 w-4 text-[var(--blue)]"/>
                            </div>
                            
                            <div className="flex flex-col">
                                <span className="text-[11px] opacity-70">
                                    Poslednja porudzbina
                                </span>
                                <span className="text-[var(--text)] font-black uppercase text-xs">
                                    #{poslednjaPorudzbina?.idOrder.toString().slice(-4)}
                                </span>
                            </div>
                        </div>
                        <button className="flex items-center bg-[var(--blue)] h-7 px-3 rounded-xl"
                            type = "button"
                            onClick = {(e) => {
                                e.stopPropagation();
                                repeatOrder(poslednjaPorudzbina?.Item);
                            }}
                        >
                            <span className="text-xs font-semibold pt-0.5 uppercase">
                                Ponovi
                            </span>
                        </button>
                    </motion.div>
                ) : (
                    <motion.div
                        key="has-items-true"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15, ease: "easeInOut" }}
                        className="flex items-center justify-between w-full ml-3 mr-3 leading-tight font-medium"
                    >
                        <div className="text-[14px] inline-flex items-center gap-2">
                            <div className="flex relative">
                                <button 
                                    type="button"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                    
                                        if(poslednjaStavka?.idProduct != null) {
                                            removeItemFromCart(poslednjaStavka.idProduct);
                                        }
                                    }}
                                    className="absolute -mx-[12px] -mt-[14px] px-[24px] pb-[56px] bg-transparent"
                                />
                                
                                <div className="flex bg-red-500/12 h-7 w-7.5 rounded-xl items-center justify-center">
                                    <RemoveIcon strokeWidth={2.6} className="h-4 w-4 text-[var(--red)]"/>
                                </div>
                            </div>
                            <div className="flex flex-col">
                                <span className="text-[var(--blue)] text-[11px]">
                                    Poslednje dodato
                                </span>

                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span className="text-[var(--text)] font-black uppercase text-xs"
                                        key={poslednjaStavka?.idProduct}
                                        initial = {{ opacity: 0 }}
                                        animate = {{opacity: 1 }}
                                        exit = {{ opacity: 0 }}
                                        transition={{ duration: 0.1, ease: "easeInOut" }}
                                    >
                                        {poslednjaStavka?.productName}
                                    </motion.span>
                                </AnimatePresence>
                            </div>
                        </div>
                
                        <motion.div className="flex items-center justify-center bg-[var(--blue)] h-7 px-3 rounded-xl"
                            layout
                            transition={{ duration: 0.1, ease: "easeInOut" }}
                        >
                            <motion.div className="flex text-xs font-black uppercase text-[var(--white)] pt-0.5 items-center justify-center gap-0.5"
                                layout="position"
                            >
                                <div>{ukupnaCena}</div> <span className="text-[10px] opacity-70">rsd</span>
                            </motion.div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}

type HistoryTabContentProps = {
    orders: OrderHistoryEntry[];
    expandedOrderId: OrderHistoryEntry['idOrder'] | null;
    setExpandedOrderId: (id: OrderHistoryEntry['idOrder'] | null) => void;
    repeatOrder: (items: OrderHistoryItem[] | undefined) => void;
}

function HistoryTabContent({ orders, repeatOrder }: HistoryTabContentProps) {
    return (
        <div className="mx-4.5 pb-4.5">
            <OrderHistory
                orders={orders}
                handleRepeatOrder={repeatOrder}
            />
        </div>
    );
}

type WaiterNotePopupProps = {
    prikazi: boolean;
    zatvoriPopup: () => void;
    sacuvanaNapomena: string;
    setSacuvanaNapomena: (napomena: string) => void;
    naslovi?: { dodaj: string; prikazi: string; izmeni: string };
    placeholder?: string;
};

const NASLOVI_NAPOMENE = { dodaj: "Dodaj napomenu konobaru", prikazi: "Napomena konobaru", izmeni: "Izmeni napomenu konobaru" };

function WaiterNotePopup({ prikazi, zatvoriPopup, sacuvanaNapomena, setSacuvanaNapomena, naslovi = NASLOVI_NAPOMENE, placeholder = "Npr: Led uz viski, so uz tekilu..." }: WaiterNotePopupProps) {
    const dialogRef = useRef<HTMLDialogElement>(null);
    const textareaRef = useRef<HTMLTextAreaElement>(null);
    const MAX_ZNAKOVA = 500;
    const [napomena, setNapomena] = useState(sacuvanaNapomena);
    const [izmeniNapomenu, setIzmeniNapomenu] = useState(false);
    const isReadOnly = Boolean(sacuvanaNapomena && !izmeniNapomenu);

    useEffect(() => {
        if (prikazi && dialogRef.current && !dialogRef.current.open) {
            setNapomena(sacuvanaNapomena);
            dialogRef.current.showModal();
            
            if (!sacuvanaNapomena) {
                requestAnimationFrame(() => {
                    if (textareaRef.current) {
                        const length = textareaRef.current.value.length;
                        textareaRef.current.focus();
                        textareaRef.current.setSelectionRange(length, length);
                    }
                });
            }
        }
    }, [prikazi, sacuvanaNapomena]);

    return (
        <AnimatePresence onExitComplete={() => setNapomena(sacuvanaNapomena)}>
            {prikazi && (
                <motion.dialog className="fixed inset-0 flex justify-center backdrop-blur-xl w-full h-full max-w-none max-h-none bg-transparent backdrop:bg-transparent overscroll-contain scrollbar-none"
                    ref={dialogRef}
                    key="waiter-modal"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.3 }}
                    onClick={(e) => e.stopPropagation()}
                >
                    <button 
                        className="absolute flex top-4 right-3 items-center justify-center rounded-[1.5rem] h-12 w-12 border border-red-500 bg-red-500/35"
                        onClick={(e) => {
                            e.stopPropagation();
                            if (izmeniNapomenu) setIzmeniNapomenu(false);
                            zatvoriPopup();
                        }}
                    >
                        <RemoveIcon strokeWidth={2.6} className="h-8 text-[var(--red)]"/>
                    </button>

                    <motion.div 
                        className="flex flex-col items-center justify-center space-y-4"
                        initial={{ opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={{ type: "spring", stiffness: 400, damping: 30 }}
                    >
                        {/* NASLOV: Tranzicija boje + tranzicija teksta */}
                        <AnimatePresence mode="wait" initial={false}>
                            <motion.div className={`flex items-center flex-row text-sm font-black uppercase space-x-1 transition-colors duration-300 text-emerald-500`}
                                key={izmeniNapomenu ? "edit-mode" : sacuvanaNapomena ? "saved-mode" : "add-mode"}
                                initial={{ opacity: 0 }}
                                animate={{ opacity: 1 }}
                                exit={{ opacity: 0 }}
                                transition={{ duration: 0.15 }}
                            >
                                <CommentIcon className="h-5.5"/>

                                <span>
                                    {izmeniNapomenu ? naslovi.izmeni : sacuvanaNapomena ? naslovi.prikazi : naslovi.dodaj}
                                </span>
                            </motion.div>
                        </AnimatePresence>

                        <motion.div 
                            className={`rounded-[1.5rem] h-fit min-h-60 min-w-80 bg-black/35 border-2 transition-colors duration-300 border-[var(--line)] ${!isReadOnly && "focus-within:border-blue-500/65"}`}
                            onClick={(e) => e.stopPropagation()}
                        >
                            <textarea className={`flex w-full h-full px-5 py-3.5 resize-none bg-transparent outline-none text-base placeholder:text-white/40 scrollbar-none transition-opacity duration-200 ${isReadOnly ? "cursor-default select-none opacity-80 caret-transparent" : "cursor-text opacity-100"}`}
                                ref={textareaRef} 
                                readOnly={isReadOnly}
                                tabIndex={isReadOnly ? -1 : 0}
                                value={napomena}
                                onChange={(e) => setNapomena(e.target.value)}
                                maxLength={MAX_ZNAKOVA}
                                placeholder={placeholder}
                                spellCheck={false}
                            />
                        </motion.div>

                        <span className="self-end text-xs text-white/50 mr-2.5 -mt-1.5">
                            {napomena.length}/{MAX_ZNAKOVA}
                        </span>
                        
                        <div className="flex flex-col space-y-3 items-center">
                            <button 
                                className={`rounded-[1.5rem] h-13 w-40 px-4 border-2 transition-colors duration-300 border-[var(--blue)] bg-blue-500/55`}
                                onClick={(e) => {
                                    e.stopPropagation();

                                    if (izmeniNapomenu) {
                                        setSacuvanaNapomena(napomena.trim());
                                        setIzmeniNapomenu(false);
                                        if(!napomena.trim()) {
                                            zatvoriPopup();
                                        }
                                    } 
                                    else if (sacuvanaNapomena) {
                                        setIzmeniNapomenu(true);

                                        if (textareaRef.current) {
                                            textareaRef.current.focus();
                                            const length = textareaRef.current.value.length;
                                            textareaRef.current.setSelectionRange(length, length);
                                        }
                                    } 
                                    else {
                                        setSacuvanaNapomena(napomena.trim());
                                        if(!napomena.trim()) {
                                            zatvoriPopup();
                                        }
                                    }
                                }}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span className="block text-sm font-black uppercase"
                                        key={izmeniNapomenu ? "save-edit" : sacuvanaNapomena ? "edit" : "save"}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.15 }}
                                    >
                                        {izmeniNapomenu ? "Sačuvaj" : sacuvanaNapomena ? "Izmeni" : "Sačuvaj"}
                                    </motion.span>
                                </AnimatePresence>
                            </button>

                            <button 
                                className="rounded-[1.5rem] h-13 w-full px-4 border-2 border-red-500 bg-red-500/55"
                                onClick={(e) => {
                                    e.stopPropagation();
                                
                                    if (izmeniNapomenu) {
                                        setNapomena(sacuvanaNapomena);
                                        setIzmeniNapomenu(false);
                                    } else {
                                        zatvoriPopup();
                                    }
                                }}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span className="block text-sm font-black uppercase"
                                        key={izmeniNapomenu ? "cancel" : "close"}
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.15 }}
                                    >
                                        {izmeniNapomenu ? "Otkaži" : "Zatvori"}
                                    </motion.span>
                                </AnimatePresence>
                            </button>
                        </div>
                    </motion.div>
                </motion.dialog>
            )}
        </AnimatePresence>
    );
}

type CartTabContentProps = {
    cart: CartItem[];
    addItemToCart: (product: CartItem, quantity?: number) => void;
    subtractItemFromCart: (id: ProductID, quantity?: number) => void;
    removeItemFromCart: (id: ProductID) => void;
    expandedItemQuantity: ProductID | null;
    expandedItemDiv: ProductID | null;
    setExpandedItemQuantity: (id: ProductID | null) => void;
    setExpandedItemDiv: (id: ProductID | null) => void;
    sacuvanaNapomena: string;
    setSacuvanaNapomena: (napomena: string) => void;
    changeCartState: () => void;
    handleCheckout: () => void;
    isSubmitting: boolean;
    gift: GiftProps;
    notice: string | null;
}

function CartTabContent({ cart, addItemToCart, subtractItemFromCart, removeItemFromCart, expandedItemQuantity, setExpandedItemQuantity, expandedItemDiv, setExpandedItemDiv, changeCartState, sacuvanaNapomena, setSacuvanaNapomena, handleCheckout, isSubmitting, gift, notice }: CartTabContentProps) {
    const hasItems = cart.length > 0;
    const expandedId = expandedItemDiv ?? expandedItemQuantity;
    const ukupnaCena = cart.reduce((sum: number, item) => sum + (item.price * item.quantity), 0);

    useEffect(() => {
        if (expandedId == null) {
            return;
        }

        function handleClickOutsideItem(event: MouseEvent) {
            const clickedItem = (event.target as Element).closest('[data-cart-item]');

            if (clickedItem?.getAttribute('data-cart-item') === String(expandedId)) {
                return;
            }

            setExpandedItemDiv(null);
            setExpandedItemQuantity(null);
        }

        document.addEventListener('click', handleClickOutsideItem, true);

        return () => {
            document.removeEventListener('click', handleClickOutsideItem, true);
        };
    }, [expandedId, setExpandedItemDiv, setExpandedItemQuantity]);

    return (
        <div className="mx-4.5">
            <div className="flex flex-col h-79.5 rounded-[1.5rem] overflow-auto overscroll-contain scrollbar-none">
            <AnimatePresence mode="wait">
                {hasItems ? (
                    <motion.div className=''>
                        {/* Ovo je segment za stavke dodate u korpu */}
                        <div className="flex flex-col gap-2.5">
                            <AnimatePresence mode="popLayout"> 
                            {cart.toReversed().map((item) => {
                                const isItemFullyExpanded = expandedItemDiv === item.idProduct;
                                const isItemsQuantityExpanded = expandedItemQuantity === item.idProduct;

                                return (
                                    // Posebno definisan div u kojem se definise kako ce se prikazivati svaka stavka korpe
                                    <motion.div className="flex relative items-center justify-between h-18 px-4 py-2 rounded-[1.5rem] border border-[var(--line)] bg-black/10"
                                            key = {item.idProduct}
                                            data-cart-item={String(item.idProduct)}
                                            layout
                                            initial = {{ opacity: 0 }}
                                            animate = {{ opacity: 1 }}
                                            exit = {{ opacity: 0 }}
                                            transition={{ type: "tween", duration: 0.24, ease: [0.5, 0.75, 0, 1] }}
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                
                                                setExpandedItemDiv(isItemFullyExpanded ? null : item.idProduct)
                                                setExpandedItemQuantity(isItemFullyExpanded ? null : item.idProduct)
                                            }}
                                        >
                                            {/* Dugme za uklanjanje stavke iz korpe, pojavljuje se ukoliko se klikne na div stavke */}
                                            <AnimatePresence initial={false}>
                                                {isItemFullyExpanded && (
                                                    <motion.div className="flex absolute"
                                                        key = "remove"
                                                        initial={{ opacity: 0, scale: 0.5 }}
                                                        animate={{ opacity: 1, scale: 1 }}
                                                        exit={{ opacity: 0, scale: 0.5 }}
                                                        transition={{ duration: 0.2 }}
                                                    >
                                                        <motion.div className="flex">
                                                            <button className="absolute -mx-[16px] -mt-[15px] px-[32px] pb-[70px]"
                                                                type="button"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();

                                                                    const willCartBeEmpty = cart.length === 1;
                                                                    
                                                                    removeItemFromCart(item.idProduct);

                                                                    if (willCartBeEmpty) {
                                                                        changeCartState();
                                                                        setSacuvanaNapomena("");
                                                                    }
                                                                }}
                                                            />
                                                        </motion.div>
                                                        <motion.div className="flex h-10 w-10 rounded-[12px] border border-red-500/25 bg-red-500/12 items-center justify-center">
                                                            <RemoveIcon strokeWidth={2.6} className="h-8 text-[var(--red)]"/>
                                                        </motion.div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>

                                            {/* Ime stavke u korpi, cena po komadu i broj komada stavke */}
                                            <div className="flex">
                                                <motion.div className="flex flex-col"
                                                    animate={{ marginLeft: isItemFullyExpanded ? 52 : 1 }}
                                                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                                >
                                                    <span className="text-[var(--text)] text-[13px] font-black uppercase">
                                                        {item.productName}
                                                    </span>

                                                    <span className="text-[12px] opacity-70">
                                                        {item.price} rsd
                                                    </span>
                                                </motion.div>
                                            </div>

                                            {/* Sam div stavke stavljene u korpu */}
                                            <div className="flex">
                                                <motion.div
                                                    className="bg-black/20 border border-[var(--line)] h-10 rounded-[12px] flex items-center justify-center space-x-1.5"
                                                    onClick={(q) => {
                                                        q.stopPropagation();

                                                        if (isItemFullyExpanded) {
                                                            return;
                                                        }

                                                        setExpandedItemQuantity(isItemsQuantityExpanded ? null : item.idProduct);
                                                        setExpandedItemDiv(null);
                                                    }}
                                                    initial={false}
                                                    animate={{ width: isItemFullyExpanded || isItemsQuantityExpanded ? 90 : 45 }}
                                                    transition={{ type: "spring", stiffness: 400, damping: 30 }}
                                                >
                                                    {/* Dugme za smanjenje kolicine stavke stavljene u korpu */}
                                                    <AnimatePresence initial={false}> 
                                                        {(isItemFullyExpanded || isItemsQuantityExpanded) && (
                                                            <motion.button
                                                                key = "minus"
                                                                type = "button"
                                                                initial={{ opacity: 0, scale: 0.5 }}
                                                                animate={{ opacity: 1, scale: 1 }}
                                                                exit={{ opacity: 0, scale: 0.5 }}
                                                                transition={{ duration: 0.2 }}
                                                                onClick={(e) => {
                                                                    e.stopPropagation();

                                                                    const willCartBeEmpty = cart.length === 1 && item.quantity === 1;

                                                                    subtractItemFromCart(item.idProduct, 1);

                                                                    if (willCartBeEmpty) {
                                                                        changeCartState();
                                                                        setSacuvanaNapomena("");
                                                                    }
                                                                }}
                                                            >
                                                                <MinusIcon className="h-4.5 text-[var(--red)]"/>    
                                                            </motion.button>
                                                        )}
                                                    </AnimatePresence>
                                                    
                                                    {/* Kolicina stavke stavljene u korpu */}
                                                    <span className="text-[18px] text-[var(--text)] font-black">
                                                        {item.quantity}
                                                    </span>
                                                    
                                                    {/* Dugme za povecavanje kolicine stavke stavljene u korpu */}
                                                    <AnimatePresence initial={false}>
                                                        {(isItemFullyExpanded || isItemsQuantityExpanded) && (
                                                            <motion.button
                                                                key = "plus"
                                                                type = "button"
                                                                initial={{ opacity: 0, scale: 0.5 }}
                                                                animate={{ opacity: 1, scale: 1 }}
                                                                exit={{ opacity: 0, scale: 0.5 }}
                                                                transition={{ duration: 0.2 }}     
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    addItemToCart(item, 1);
                                                                }}
                                                            >
                                                                <PlusIcon className="h-4.5 text-[var(--blue)]"/>
                                                            </motion.button>
                                                        )}
                                                    </AnimatePresence>
                                                </motion.div>
                                            </div>
                                    </motion.div>
                                )}
                            )}
                            </AnimatePresence>
                        </div>
                    </motion.div>
                ) : (
                    <motion.div className = "flex flex-col items-center mt-[45%]"
                        key = "empty"
                        initial = {{ opacity: 0 }}
                        animate = {{ opacity: 1 }}
                        exit = {{ opacity: 0 }}
                        transition = {{ duration: 0.2, delay: 0.15}}
                    >
                        <span>Nema stavki u korpi</span>
                        {notice && <span role="status" className="mt-2 px-4 text-center text-xs text-amber-500">{notice}</span>}
                    </motion.div>
                )}
            </AnimatePresence>
            </div>
            <div className="">
                { hasItems && (<OrderElementContent ukupnaCena={ukupnaCena} sacuvanaNapomena={sacuvanaNapomena} setSacuvanaNapomena={setSacuvanaNapomena} handleCheckout={handleCheckout} isSubmitting={isSubmitting} gift={gift} notice={notice}/>)}
            </div>
        </div>
    );
}

type OpenedCartProps = {
    
    cart: CartItem[];
    activeTab: string;
    expandedItemQuantity: ProductID | null;
    expandedItemDiv: ProductID | null;
    setExpandedItemQuantity: (id: ProductID | null) => void;
    setExpandedItemDiv: (id: ProductID | null) => void;
    setActiveTab: (tab: 'cart' | 'history') => void;
    addItemToCart: (product: CartItem, quantity?: number) => void;
    subtractItemFromCart: (id: ProductID, quantity?: number) => void;
    removeItemFromCart: (id: ProductID) => void;
    orders: OrderHistoryEntry[];                                          
    expandedOrderId: OrderHistoryEntry['idOrder'] | null;                 
    setExpandedOrderId: (id: OrderHistoryEntry['idOrder'] | null) => void; 
    sacuvanaNapomena: string;
    setSacuvanaNapomena: (napomena: string) => void;
    changeCartState: () => void;
    handleCheckout: () => void;
    isSubmitting: boolean;
    repeatOrder: (items: OrderHistoryItem[] | undefined) => void;
    gift: GiftProps;
    notice: string | null;
}

function OpenedCartContent({ cart, activeTab, expandedItemQuantity, expandedItemDiv, setExpandedItemQuantity, setExpandedItemDiv, setActiveTab, addItemToCart, subtractItemFromCart, removeItemFromCart, orders, expandedOrderId, setExpandedOrderId, changeCartState, sacuvanaNapomena, setSacuvanaNapomena, handleCheckout, isSubmitting, repeatOrder, gift, notice }: OpenedCartProps) {
    return (
        <div className="flex h-full">
            <motion.div className="flex flex-col items-center w-full"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.1 }}
            >
                {/* Ovo je pilula za aktivan tab KORPA | ISTORIJA */}
                <motion.div className="flex flex-row w-full items-center justify-center touch-none"
                    data-cart-drag-handle
                    onClick={(e) => {
                        e.stopPropagation();
                        changeCartState();
                    }}
                >
                    <div className="flex shrink-0 bg-black/20 h-10.5 p-1 my-4.5 border border-[var(--line)] rounded-[18px]"
                        onClick={(e) => {
                            e.stopPropagation();
                        }}
                    >
                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setActiveTab('cart');
                        }}
                        className="relative rounded-xl min-w-[6rem]"
                    >
                        {activeTab === 'cart' && (
                            <motion.div
                                layoutId="cart-tab-pill"
                                className="absolute inset-0 bg-[var(--blue)] rounded-[14px]"
                                transition={{ type: "spring", stiffness: 400, damping: 35 }}
                            />
                        )}
                        <span className={`relative text-xs font-black uppercase ${
                            activeTab === 'cart' ? 'text-[var(--white)]' : 'text-[var(--text)] opacity-60'
                        }`}>
                            Korpa
                        </span>
                    </button>

                    <button
                        type="button"
                        onClick={(e) => {
                            e.stopPropagation();
                            setActiveTab('history');

                            setExpandedItemDiv(null);
                            setExpandedItemQuantity(null);
                        }}
                        className="relative rounded-xl min-w-[6rem]"
                    >
                        {activeTab === 'history' && (
                            <motion.div
                                layoutId="cart-tab-pill"
                                className="absolute inset-0 bg-[var(--blue)] rounded-[14px]"
                                transition={{ type: "spring", stiffness: 400, damping: 35 }}
                            />
                        )}
                        <span className={`relative text-xs font-black uppercase ${
                            activeTab === 'history' ? 'text-[var(--white)]' : 'text-[var(--text)] opacity-60'
                        }`}>
                            Istorija
                        </span>
                    </button>
                    </div>
                </motion.div>
                <div className="h-full w-full">
                    <AnimatePresence mode="wait">
                        { activeTab === 'cart' ? (
                            <CartTabContent cart={cart} expandedItemQuantity={expandedItemQuantity} setExpandedItemQuantity={setExpandedItemQuantity} expandedItemDiv={expandedItemDiv} setExpandedItemDiv={setExpandedItemDiv} addItemToCart={addItemToCart} subtractItemFromCart={subtractItemFromCart} removeItemFromCart={removeItemFromCart} changeCartState={changeCartState} sacuvanaNapomena={sacuvanaNapomena} setSacuvanaNapomena={setSacuvanaNapomena} handleCheckout={handleCheckout} isSubmitting={isSubmitting} gift={gift} notice={notice} />
                        ) : (
                            <HistoryTabContent orders={orders} expandedOrderId={expandedOrderId} setExpandedOrderId={setExpandedOrderId} repeatOrder={repeatOrder}/>
                        )}

                    </AnimatePresence>
                </div>
            </motion.div>
        </div>
    );
}

type GiftProps = {
    giftingTo: string | null;
    giftMessage: string;
    setGiftMessage: (poruka: string) => void;
}

const NASLOVI_POKLONA = { dodaj: "Dodaj poruku uz poklon", prikazi: "Poruka uz poklon", izmeni: "Izmeni poruku uz poklon" };

type OrderElementContentProps = {
    ukupnaCena: number;
    sacuvanaNapomena: string;
    setSacuvanaNapomena: (napomena: string) => void;
    handleCheckout: () => void;
    isSubmitting: boolean;
    gift: GiftProps;
    notice: string | null;
}

function OrderElementContent({ ukupnaCena, sacuvanaNapomena, setSacuvanaNapomena, handleCheckout, isSubmitting, gift, notice} : OrderElementContentProps) {
    const [prikazi, setPrikazi] = useState(false);
    const [prikaziPoklon, setPrikaziPoklon] = useState(false);
    const isGiftMessageMissing = Boolean(gift.giftingTo) && !gift.giftMessage.trim();
    
    return (
        <div className="mt-4.5 w-full">
            {(
                <div className='relative w-full'>
                    <motion.div className="flex flex-row items-center justify-between px-4 rounded-[1.5rem] h-18 w-full border border-[var(--line)] bg-black/10"
                        layout
                        initial = {{ opacity: 0 }}
                        animate = {{ opacity: 1 }}
                        exit = {{ opacity: 0 }}
                        transition={{ type: "tween", duration: 0.24, ease: [0.5, 0.75, 0, 1] }}
                    >

                        <div className="flex flex-col space-y-[6px]">
                            <div className="flex flex-row font-black uppercase gap-2.5">
                                <span className="text-[var(--blue)] text-[13px]">
                                    Ukupno:
                                </span>

                                <div className="flex items-center gap-1">
                                    <span className="text-[13px]">
                                        {ukupnaCena}
                                    </span>

                                    <span className="text-[10px] pt-0.5">
                                        rsd
                                    </span>
                                </div>
                            </div>

                            <button className={`flex items-center flex-row text-[11px] font-black uppercase ${sacuvanaNapomena ? "text-orange-400" : "text-emerald-500"}`}
                                onClick={(e) =>{
                                    setPrikazi(!prikazi)
                                }}
                            >
                                <CommentIcon className="h-4.5 ml-[-4px] "/>
                                <span>
                                    {sacuvanaNapomena ? "Prikaži napomenu" : "Dodaj napomenu konobaru"}
                                </span>
                            </button>

                            {gift.giftingTo && (
                                <button className={`flex items-center flex-row text-[11px] font-black uppercase ${gift.giftMessage ? "text-orange-400" : "text-pink-500"}`}
                                    type="button"
                                    onClick={() => setPrikaziPoklon(!prikaziPoklon)}
                                >
                                    <CommentIcon className="h-4.5 ml-[-4px] "/>
                                    <span>
                                        {gift.giftMessage ? "Prikaži poruku uz poklon" : `Poruka za sto ${gift.giftingTo}`}
                                    </span>
                                </button>
                            )}
                        </div>
                            
                        <div className="flex">
                            <button className="flex items-center justify-center bg-[var(--blue)] h-10 w-fit min-w-fit px-4.5 rounded-[12px] disabled:opacity-50"
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    handleCheckout();
                                }}
                                disabled={isSubmitting || isGiftMessageMissing}
                            >
                                <span className="text-[13px] font-semibold uppercase">
                                    {isSubmitting ? "Slanje..." : gift.giftingTo ? "Pošalji poklon" : "Poruči"}
                                </span>
                            </button>
                        </div>
                    </motion.div>
                </div>
            )}

            {notice && (
                <p role="alert" className="mt-2.5 px-2 text-center text-xs font-medium text-[var(--red)]">
                    {notice}
                </p>
            )}

            <WaiterNotePopup prikazi={prikazi} zatvoriPopup={() => setPrikazi(false)} sacuvanaNapomena={sacuvanaNapomena} setSacuvanaNapomena={setSacuvanaNapomena} />
            {gift.giftingTo && (
                <WaiterNotePopup prikazi={prikaziPoklon} zatvoriPopup={() => setPrikaziPoklon(false)} sacuvanaNapomena={gift.giftMessage} setSacuvanaNapomena={gift.setGiftMessage} naslovi={NASLOVI_POKLONA} placeholder="Poruka za primaoca poklona..." />
            )}
        </div>
    )
}

type CartProps = {
    products: Product[];
    tableId: string | null;
    isWaiterCalled: boolean;
    isTogglingWaiter: boolean;
    onToggleWaiter: () => void;
    cartState?: (isOpen: boolean) => void; // DODATO
}

export default function Cart({products, tableId, isWaiterCalled, isTogglingWaiter, onToggleWaiter, cartState}: CartProps) {
    const {cart, addItemToCart, subtractItemFromCart, removeItemFromCart, clearCart, replaceCart, mergeCart} = useCart();
    const [notice, setNotice] = useState<string | null>(null);
    const [orderHistory, setOrderHistory] = useState<OrderHistoryEntry[]>([]);
    const [isCartOpen, setIsCartOpen] = useState(false);
    const [activeTab, setActiveTab] = useState<'cart' | 'history'>('cart');
    const [napomena, setNapomena] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [giftMessage, setGiftMessage] = useState("");
    const [giftingTo, setGiftingTo] = useState<string | null>(null);
    const [direction, setDirection] = useState(null);

    const [expandedItemQuantity, setExpandedItemQuantity] = useState<ProductID | null>(null);
    const [expandedItemDiv, setExpandedItemDiv] = useState<ProductID | null>(null);
    const [expandedOrderId, setExpandedOrderId] = useState<OrderHistoryEntry['idOrder'] | null>(null);

    const widthAnimationStatus = useRef<"idle" | "animating" | "close" | "done">("idle");

    // One id per distinct order: a retry after a lost response reuses it, so
    // the server returns the order it already created instead of a duplicate.
    const pendingRequestId = useRef<string | null>(null);
    const orderFingerprint = useMemo(
        () => JSON.stringify([cart.map((item) => [item.idProduct, item.quantity]), napomena, giftMessage, giftingTo]),
        [cart, napomena, giftMessage, giftingTo],
    );
    useEffect(() => {
        pendingRequestId.current = null;
    }, [orderFingerprint]);

    const poslednjaStavka = cart.length > 0 ? cart[cart.length - 1] : null;
    // "Ponovi" repeats the table's own last round, not a gift sent to another table.
    const poslednjaPorudzbina = orderHistory.find((order) => !isGiftOrder(order)) ?? null;
    
    const ukupnaCena = cart.reduce((sum: number, item) => sum + (item.price * item.quantity), 0);
    
    const cartRef = useRef<HTMLDivElement>(null);
    const waiterButtonRef = useRef<HTMLButtonElement>(null);
    
    const OPENEDCARTHEIGHT = 506;
    const COLLAPSEDCARTHEIGHT = 56;

    const OPENEDCARTWIDTH = "100vw"
    const COLLAPSEDCARTWIDTH = useRef("60vw");
    
    const cartHeightValue = useMotionValue(COLLAPSEDCARTHEIGHT);
    const cartWidthValue = useMotionValue(COLLAPSEDCARTWIDTH.current);

    const WAITERHEIGHT = 56;
    const WAITERWIDTH = "18vw"
    const waiterYValue = useMotionValue(0);

    useLayoutEffect(() => {
        function measureAndMaybeApply() {
            if (!cartRef.current || !waiterButtonRef.current) return;

            const containerLeft = cartRef.current.getBoundingClientRect().left;
            const buttonLeft = waiterButtonRef.current.getBoundingClientRect().left - 12;
            const widthPx = buttonLeft - containerLeft;
            const widthVw = (widthPx / window.innerWidth) * 100;

            COLLAPSEDCARTWIDTH.current = `${widthVw.toFixed(2)}vw`;

            if (!isCartOpenRef.current && widthAnimationStatus.current === "idle") {
                cartWidthValue.set(COLLAPSEDCARTWIDTH.current);
            }

            setIsReady(true);
        }

        measureAndMaybeApply();
        window.addEventListener('resize', measureAndMaybeApply);
        return () => window.removeEventListener('resize', measureAndMaybeApply);
    }, []);

    const adjustCartHeight = useCallback((targetHeight: number) => {
        return animate(cartHeightValue, targetHeight, {
            type: "tween",
        })
    }, [cartHeightValue]);

    const adjustCartWidth = useCallback((targetWidth: string) => {
        return animate(cartWidthValue, targetWidth, {
            type: "tween",
            duration: 0.13,
        })
    }, [cartWidthValue]);

    const animateWaiterDown = useCallback(() => {
        const waiterAnim = animate(waiterYValue, (OPENEDCARTHEIGHT + WAITERHEIGHT), {
            type: "tween",
            duration: 0.13,
        });
        
        setShowCart(false);

        if (cartWidthValue.get() !== OPENEDCARTWIDTH) {
            adjustCartWidth(OPENEDCARTWIDTH);
        }
        
        return waiterAnim;
    }, [waiterYValue, cartWidthValue, adjustCartWidth]);

    const animateWaiterUp = useCallback(() => {
        setShowCart(true);

        const waiterAnim = animate(waiterYValue, 0, {
            type: "tween",
            duration: 0.13,
        });

        if (cartWidthValue.get() !== COLLAPSEDCARTWIDTH.current) {
            adjustCartWidth(COLLAPSEDCARTWIDTH.current)
        }

        return waiterAnim;
    }, [waiterYValue, isCartOpen, cartWidthValue, adjustCartWidth]);
    
    const animateCartSize = useCallback(async (open: boolean) => {
        if(open) {
            animateWaiterDown();
            animate(cartWidthValue, OPENEDCARTWIDTH, {
                type: "tween",
                duration: 0.13,
            }).then(() => {
                widthAnimationStatus.current = "done";
                animate(cartHeightValue, OPENEDCARTHEIGHT, {
                    type: "tween",
                    duration: 0.24,
                    ease: [0.5, 0.75, 0, 1],
                })
            })
        }
        else {
            animate(cartHeightValue, COLLAPSEDCARTHEIGHT, {
                type: "tween",
                duration: 0.24,
                ease: [0.5, 0.75, 0, 1],
            }).then(() => {
                animate(cartWidthValue, COLLAPSEDCARTWIDTH.current, {
                    type: "tween",
                    duration: 0.13,
                })
                widthAnimationStatus.current = "done";
            }).then(() => {
                animateWaiterUp();
            })
        }
    }, [cartHeightValue, cartWidthValue]);

    const changeCartState = useCallback(() => {
        setExpandedItemQuantity(null);
        setExpandedItemDiv(null);
        setShowCart(true);

        setIsCartOpen(currentValue => {
            const newValue = !currentValue;

            if (!newValue) {
                setActiveTab('cart');
            }

            animateCartSize(newValue);

            return newValue;
        })
    }, [animateCartSize]);

    useEffect(() => {
        function handleClickOutside(event: MouseEvent) {
            if(!isCartOpen || !cartRef.current) {
                return;
            }

            if (!cartRef.current.contains(event.target as Node)) {
                event.preventDefault();
                event.stopPropagation();
                event.stopImmediatePropagation();

                changeCartState();
            }
        }

        document.addEventListener('click', handleClickOutside, true);

        return () => {
            document.removeEventListener('click', handleClickOutside, true);
        };
    }, [isCartOpen, setIsCartOpen]);

    const [isReady, setIsReady] = useState(false);
    const [showCart, setShowCart] = useState(true);
    
    const isCartOpenRef = useRef(isCartOpen);

    useEffect(() => {
        isCartOpenRef.current = isCartOpen;
    }, [isCartOpen]);
    
    useEffect(() => {
        cartState?.(isCartOpen);
    }, [isCartOpen, cartState]);

    useEffect(() => {
    const checkGifting = () => setGiftingTo(localStorage.getItem(STORAGE_GIFTING_TO));
    checkGifting();
    window.addEventListener('gifting-changed', checkGifting);
    return () => window.removeEventListener('gifting-changed', checkGifting);
    }, []);

    const fetchOrderHistory = useCallback(async () => {
        const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    
        if (!tableSessionToken) {
            return;
        }

        const { data, error } = await supabase.functions.invoke('order-history', { body: { tableSessionToken },});
        
        if (!error && data?.orders) {
            setOrderHistory(data.orders as OrderHistoryEntry[]);
            return;
        }

        if (error && (await readFunctionError(error)).status === 401) {
            notifySessionExpired();
        }
    }, []);

    const handleCheckout = useCallback(async () => {
        if (cart.length === 0 || isSubmitting) return;
        if (giftingTo && !giftMessage.trim()) {
            setNotice("Napisite poruku uz poklon.");
            return;
        }
        setIsSubmitting(true);
        setNotice(null);

        const tableSessionToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
        if (!tableSessionToken) {
            setIsSubmitting(false);
            notifySessionExpired();
            return;
        }

        const items = cart.map((item) => ({
            idProduct: item.idProduct,
            quantity: item.quantity,
        }));
        pendingRequestId.current ??= crypto.randomUUID();
        const clientRequestId = pendingRequestId.current;

        const { data, error } = await supabase.functions.invoke('checkout-order', {
            body: {
                clientRequestId,
                tableSessionToken,
                items,
                specialRequests: napomena.trim() || undefined,
                giftMessage: giftingTo ? giftMessage.trim() || undefined : undefined,
                giftingTo: giftingTo || undefined,
            },
        });

        if (error || !data?.order) {
            setIsSubmitting(false);
            const failure = await readFunctionError(error);

            if (failure.status === 401) {
                notifySessionExpired();
                return;
            }

            if (failure.code === 'products_unavailable') {
                const unavailableIds = Array.isArray(failure.data?.unavailableIds)
                    ? (failure.data.unavailableIds as unknown[]).map(Number)
                    : [];
                unavailableIds.forEach((id) => removeItemFromCart(id));
                window.dispatchEvent(new CustomEvent('catalog-stale'));
            }

            setNotice(failure.message);
            return;
        }

        localStorage.removeItem(STORAGE_GIFTING_TO);
        localStorage.removeItem(STORAGE_GIFTING_NAME);
        window.dispatchEvent(new CustomEvent('gifting-changed'));

        pendingRequestId.current = null;
        clearCart();
        setNapomena("");
        setGiftMessage("");
        await fetchOrderHistory();
        setActiveTab('history');
        setIsSubmitting(false);
    }, [cart, isSubmitting, napomena, giftingTo, giftMessage, clearCart, removeItemFromCart, fetchOrderHistory]);

    const isInsideCollapsedRef = useRef(true);
    const isInsideOpenedRef = useRef(true);
    const cartBottomRef = useRef<number | null>(null);

    const panAllowedRef = useRef(true);
    const panAxisRef = useRef<'x' | 'y' | null>(null);
    const PAN_AXIS_LOCK_THRESHOLD = 6;
    
    const repeatOrder = useCallback((orderItems: OrderHistoryItem[] | undefined) => {
        if (!orderItems) {
            return;
        }

        // Repeat with today's menu: current prices, and only what is still served.
        const productsById = new Map(products.map((product) => [Number(product.idProduct), product]));
        const items: CartItem[] = [];
        let skipped = 0;

        for (const item of orderItems) {
            const product = productsById.get(Number(item.idProduct));

            if (!product) {
                skipped += 1;
                continue;
            }

            items.push({
                idProduct: product.idProduct,
                productName: product.productName,
                price: product.price,
                quantity: item.quantity,
            });
        }

        replaceCart(items);
        setNotice(skipped
            ? (items.length ? "Neki proizvodi vise nisu dostupni i preskoceni su." : "Nijedan proizvod iz te porudzbine vise nije dostupan.")
            : null);
        setActiveTab('cart');
    }, [products, replaceCart]);

    useEffect(() => {
        if (tableId) {
            void fetchOrderHistory();
        }
    }, [tableId, fetchOrderHistory]);

    return (
        <div 
            id="cart-container"
            ref={cartRef} 
            style={{ visibility: isReady ? 'visible' : 'hidden' }}
            className="fixed flex justify-between bottom-4 left-3 right-3"
        >
            {/* Ovo je deo koda za animiranje elementa da se prosiri i smanji */}
            <motion.div className = {`flex flex-col overscroll-contain rounded-[1.5rem] border border-[var(--line)] backdrop-blur-2xl touch-none cursor-pointer`}
                style = {{ height : cartHeightValue, width: cartWidthValue }}
                onClick={() => {
                    if(!isCartOpen) {
                        changeCartState();
                    }
                }}
                onPointerDownCapture={(e) => {
                    panAllowedRef.current = !isCartOpen || !!(e.target as Element).closest('[data-cart-drag-handle]');
                }}
                onPanStart = {() => {
                    if(panAllowedRef.current) { 
                        if (!cartRef.current) {
                            return;
                        }
                    
                        cartBottomRef.current = cartRef.current.getBoundingClientRect().bottom;

                        if (!isCartOpen) {
                            isInsideCollapsedRef.current = true;
                        } else {
                            isInsideOpenedRef.current = true;
                        }
                    }
                }}
                onPan={(event, info) => {
                    if(panAllowedRef.current) { 
                        if (!cartBottomRef.current) {
                            return;
                        }
                    
                        const deltaY = info.point.y - window.scrollY;
                        const collapsedTop = cartBottomRef.current - COLLAPSEDCARTHEIGHT;
                        const isOutsideCollapsed = deltaY < collapsedTop - 20;
                    
                        if (isOutsideCollapsed) {
                            if(isInsideCollapsedRef.current) {
                                isInsideCollapsedRef.current = false;
                                animateWaiterDown();
                            }
                        
                            const currentHeight = Math.min(OPENEDCARTHEIGHT, Math.max(COLLAPSEDCARTHEIGHT, cartBottomRef.current - deltaY));
                            adjustCartHeight(currentHeight);
                        }
                        else {
                            if (!isInsideCollapsedRef.current) {
                                isInsideCollapsedRef.current = true;
                            }
                        
                            adjustCartHeight(COLLAPSEDCARTHEIGHT);
                            animateWaiterUp();
                        }
                    }
                }}
                onPanEnd={(event, info) => {
                    if(panAllowedRef.current) { 
                        if (!cartRef.current) {
                            return;
                        }
                    
                        const deltaY = info.offset.y;
                    
                        if (!isCartOpen && deltaY < -50 && !isInsideCollapsedRef.current) {
                            changeCartState();
                        }
                        else if (isCartOpen && (deltaY > 50 || showCart)) {
                            changeCartState();
                        }
                        else {
                            setShowCart(!isCartOpen);
                            animateCartSize(isCartOpen);
                        }
                    }
                }}
            >
                {/* Ovo je deo koda unutar elementa izgled korpe kada nije i jeste otvorena */}
                <AnimatePresence mode="wait">
                    {showCart ? (
                        <motion.div className="w-full h-full flex select-none"
                            key="collapsed"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.12 }}
                        >
                            <CollapsedCartContent hasItems={cart.length > 0} poslednjaPorudzbina={poslednjaPorudzbina} poslednjaStavka={poslednjaStavka} ukupnaCena={ukupnaCena} removeItemFromCart={removeItemFromCart} repeatOrder={repeatOrder} sacuvanaNapomena={napomena} setSacuvanaNapomena={setNapomena} />
                        </motion.div>
                    ) : (
                        <motion.div className="relative h-full overflow-auto overscroll-contain scrollbar-none"
                            key="opened"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={{ duration: 0.12 }}
                        >
                            <OpenedCartContent cart={cart} activeTab={activeTab} expandedItemQuantity={expandedItemQuantity} expandedItemDiv={expandedItemDiv} setExpandedItemQuantity={setExpandedItemQuantity} setExpandedItemDiv={setExpandedItemDiv} setActiveTab={setActiveTab} addItemToCart={addItemToCart} subtractItemFromCart={subtractItemFromCart} removeItemFromCart={removeItemFromCart} orders={orderHistory} expandedOrderId={expandedOrderId} setExpandedOrderId={setExpandedOrderId} changeCartState={changeCartState} sacuvanaNapomena={napomena} setSacuvanaNapomena={setNapomena} handleCheckout={handleCheckout} isSubmitting={isSubmitting} repeatOrder={repeatOrder} gift={{ giftingTo, giftMessage, setGiftMessage }} notice={notice} />
                        </motion.div>
                    )}
                </AnimatePresence>
            </motion.div>
            
            <motion.button className = {`absolute right-0 flex flex-col items-center justify-center rounded-[1.5rem] border backdrop-blur-2xl shadow-[0_18px_50px_rgba(0,0,0,0.28)] font-bold transition-colors duration-500 ${
                    !isWaiterCalled
                        ? "border-emerald-500/40 bg-emerald-500/12 text-emerald-500"
                        : "border-[var(--line)] bg-[var(--surface-glow)] text-[var(--text)]"
                } ${isTogglingWaiter ? "cursor-wait opacity-60" : ""}`}
                type="button"
                ref = {waiterButtonRef}
                style = {{ height : WAITERHEIGHT, width: WAITERWIDTH, y: waiterYValue}}
                onClick={(e) => {
                    e.stopPropagation();
                    onToggleWaiter();
                }}
                disabled={isTogglingWaiter || isCartOpen}
                aria-label={isWaiterCalled ? "Konobar je pozvan" : "Pozovi konobara"}
            >
                <WaiterIcon strokeWidth={2.6} className='h-4 w-4'/>
                
                <span className="mt-0.5 text-center text-[11px] font-black uppercase">
                    {isWaiterCalled ? "Stiže" : "Konobar"}
                </span>
            </motion.button>
        </div>
    )
}