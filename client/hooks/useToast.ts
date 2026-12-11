import { useCallback, useEffect, useState } from 'react';

const HIDDEN = { message: '', shown: 0 };

// Одно и то же сообщение подряд (например, две отмены) должно показываться полные 4,5 секунды.
// Поэтому в состоянии есть счётчик показов: без него React пропускает рендер на одинаковой строке,
// эффект не перезапускается, и второе уведомление гаснет по остатку таймера от первого.
export function useToast() {
  const [state, setState] = useState(HIDDEN);
  const setToast = useCallback(
    (next: string) => setState((prev) => ({ message: next, shown: prev.shown + 1 })),
    [],
  );
  const { message, shown } = state;
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setState(HIDDEN), 4500);
    return () => clearTimeout(timer);
  }, [message, shown]);
  return { toast: message, setToast };
}
