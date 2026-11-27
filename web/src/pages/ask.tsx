// "Ask Unit7" from any page: Home's ask box with a sentence ready. Kept apart from the Help page so every page that
// offers it doesn't pull in the whole Help page.
import { navigate } from '../lib/router';
import { AiButton } from '../ui';
import { fillAsk, sendAsk } from './Agent';
import type { ContextItem } from './chat/about';

// go Home and put the question in the ask box (it waits for the box to be on screen); send: ask it straight away;
// context: what it's about (a server, app, domain…), as a chip in the box
export function askOnHome(text: string, o: { send?: boolean; context?: ContextItem[] } = {}) {
  navigate('/');
  let tries = 0;
  const go = () => { if (document.getElementById('unit7-command')) setTimeout(() => (o.send ? sendAsk : fillAsk)(text, o.context), 30); else if (++tries < 60) setTimeout(go, 50); };
  setTimeout(go, 50);
}

// "Ask Unit7" from any page: puts a ready sentence in Home's ask box (nothing runs until you press Enter).
// The next step for any status Unit7 has no one-click tool for. It wears the AI look; primary is the filled one.
export function AskButton({ prompt, label = 'Ask Unit7 to fix it', size = 'sm', variant = 'soft', className, about }: { prompt: string; label?: string; size?: 'sm' | 'md'; variant?: 'primary' | 'soft' | 'secondary' | 'ghost'; className?: string; about?: ContextItem }) {
  return (
    <AiButton type="button" size={size} strong={variant === 'primary'} className={className}
      title="Opens Home with this question ready. Nothing happens until you send it." onClick={(e) => { e.stopPropagation(); askOnHome(prompt, { context: about ? [about] : undefined }); }}>
      {label}
    </AiButton>
  );
}
