export type Product = {
  category: string;
  idProduct: number;
  price: number;
  productName: string;
  slika?: string | null;
};

export type HottestStat = {
  idProduct: number;
  rank: number;
};

/** How many of a product were ordered tonight. */
export type TonightStat = {
  idProduct: number;
  count: number;
};

export type CartItem = {
  idProduct: number;
  price: number;
  productName: string;
  quantity: number;
};

export type OrderHistoryItem = {
  Product: Product | null;
  idItem: number;
  idProduct: number;
  quantity: number;
};

export type OrderHistoryEntry = {
  Item: OrderHistoryItem[];
  idOrder: number;
  orderKind?: 'gift' | 'standard' | null;
  orderTime: string;
  recipientTableId?: number | null;
  specialRequests?: string | null;
  giftReaction?: string | null;
  status: number;
};
