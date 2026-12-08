// Управляющие символы (Cc), кроме \n и \t. Регэксп, а не литералы: иначе сработает no-control-regex.
const CONTROL_CHARS = /[^\P{Cc}\n\t]/gu;

/**
 * Приводит заметку к виду, который хранится в базе. Клиент считает по ней остаток символов,
 * сервер — длину: иначе форма блокирует текст, который сервер принял бы, и наоборот.
 */
export function normalizeNote(value: string): string {
  return value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
}
