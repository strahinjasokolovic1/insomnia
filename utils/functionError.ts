export type FunctionErrorInfo = {
  code: string | null;
  data: Record<string, unknown> | null;
  message: string;
  status: number | null;
};

export const SESSION_EXPIRED_EVENT = 'table-session-expired';

const MESSAGES_BY_CODE: Record<string, string> = {
  body_too_large: 'Fajl je prevelik.',
  gift_message_required: 'Napisite poruku uz poklon.',
  image_too_large: 'Slika je veca od 2MB.',
  invalid_image: 'Slika nije ispravna.',
  products_unavailable: 'Neki proizvodi vise nisu dostupni i uklonjeni su iz korpe.',
  session_inactive: 'Klub trenutno ne prima porudzbine.',
  unsupported_image: 'Podrzane su samo JPEG, PNG i WebP slike.',
  username_taken: 'To ime je vec zauzeto. Izaberite drugo.',
  username_too_long: 'Ime moze imati najvise 20 karaktera.',
};

const MESSAGES_BY_STATUS: Record<number, string> = {
  401: 'Sesija je istekla. Prijavite se ponovo.',
  404: 'Sto nije pronadjen.',
  413: 'Fajl je prevelik.',
  423: 'Klub trenutno nije otvoren.',
  429: 'Previse pokusaja. Sacekajte malo pa pokusajte ponovo.',
};

type ErrorWithContext = {
  context?: unknown;
};

// Supabase functions.invoke returns FunctionsHttpError for non-2xx responses;
// its `context` is the raw Response with the JSON body the function sent.
export async function readFunctionError(error: unknown): Promise<FunctionErrorInfo> {
  const context = (error as ErrorWithContext | null)?.context;

  if (!(context instanceof Response)) {
    return {
      code: null,
      data: null,
      message: 'Nema veze sa serverom. Pokusajte ponovo.',
      status: null,
    };
  }

  let data: Record<string, unknown> | null = null;
  try {
    data = await context.clone().json();
  } catch {
    data = null;
  }

  const code = typeof data?.code === 'string' ? data.code : null;
  const message = (code && MESSAGES_BY_CODE[code])
    || MESSAGES_BY_STATUS[context.status]
    || 'Doslo je do greske. Pokusajte ponovo.';

  return { code, data, message, status: context.status };
}

export function notifySessionExpired() {
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}
