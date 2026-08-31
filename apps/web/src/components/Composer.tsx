import { useEffect, useRef, useState } from 'react';
import { IconSend } from './Icons';

interface ComposerProps {
  onSend: (text: string) => void;
  onTyping: () => void;
  onStopTyping: () => void;
  disabled?: boolean;
}

const MAX_HEIGHT = 140;

export function Composer({
  onSend,
  onTyping,
  onStopTyping,
  disabled,
}: ComposerProps) {
  const [text, setText] = useState('');
  const ref = useRef<HTMLTextAreaElement>(null);

  // Hauteur suivant le contenu, jusqu'a six lignes environ.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, MAX_HEIGHT)}px`;
  }, [text]);

  const submit = () => {
    const value = text.trim();
    if (!value) return;
    onSend(value);
    setText('');
    onStopTyping();
    ref.current?.focus();
  };

  return (
    <div className="safe-bottom flex items-end gap-2 bg-panel px-2 py-2">
      <textarea
        ref={ref}
        rows={1}
        value={text}
        disabled={disabled}
        placeholder="Ecris un message"
        aria-label="Message"
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value) onTyping();
          else onStopTyping();
        }}
        onBlur={onStopTyping}
        onKeyDown={(e) => {
          // Entree envoie, Maj+Entree passe a la ligne : reflexe WhatsApp Web.
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            submit();
          }
        }}
        className="max-h-[140px] flex-1 resize-none rounded-2xl bg-panel-soft px-4 py-2.5 text-[15px] text-ink placeholder:text-ink-soft focus:outline-none"
      />

      <button
        type="button"
        onClick={submit}
        disabled={disabled || text.trim().length === 0}
        aria-label="Envoyer"
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand text-xl text-white transition disabled:opacity-40"
      >
        <IconSend />
      </button>
    </div>
  );
}
