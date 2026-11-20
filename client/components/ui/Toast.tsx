import { Icon } from './Icon.tsx';

export function Toast({
  message,
  onClose,
}: {
  message: string;
  onClose: () => void;
}) {
  return (
    <div className="toast" role="status">
      <Icon name="check" size={19} />
      {message}
      <button aria-label="Скрыть уведомление" onClick={onClose}>
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}
