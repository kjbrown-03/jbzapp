import clsx from 'clsx';
import { NavLink } from 'react-router-dom';
import type { ConversationDTO } from '@jbzapp/shared';
import { formatListStamp } from '../lib/format';
import { Avatar } from './Avatar';
import { IconCheck, IconCheckDouble, IconMute, IconPin } from './Icons';

const PREVIEW: Record<string, string> = {
  image: 'Photo',
  video: 'Video',
  audio: 'Message vocal',
  document: 'Document',
};

interface ChatListItemProps {
  conversation: ConversationDTO;
  meId: string;
  /** Ids en train d'ecrire : remplace l'apercu, comme WhatsApp. */
  typing: string[];
}

export function ChatListItem({
  conversation,
  meId,
  typing,
}: ChatListItemProps) {
  const last = conversation.lastMessage;
  const peer = conversation.members.find((m) => m.id !== meId);
  const mine = last?.senderId === meId;
  const title = conversation.title ?? peer?.name ?? 'Discussion';

  const preview = typing.length
    ? 'ecrit...'
    : last
      ? (PREVIEW[last.type] ?? last.body ?? '')
      : 'Aucun message';

  return (
    <NavLink
      to={`/chat/${conversation.id}`}
      className={({ isActive }) =>
        clsx(
          'flex items-center gap-3 px-3 py-2.5 transition hover:bg-panel',
          isActive && 'bg-panel',
        )
      }
    >
      <Avatar
        name={title}
        seed={peer?.id ?? conversation.id}
        url={conversation.iconUrl}
        online={conversation.type === 'direct' && peer?.isOnline}
      />

      <div className="min-w-0 flex-1 border-b border-line/60 pb-2.5">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[16px] text-ink">
            {title}
          </span>
          <span
            className={clsx(
              'shrink-0 text-[12px]',
              conversation.unreadCount > 0 ? 'text-brand' : 'text-ink-soft',
            )}
          >
            {formatListStamp(conversation.updatedAt)}
          </span>
        </div>

        <div className="mt-0.5 flex items-center gap-1.5">
          {mine && !typing.length && last && (
            <span className="shrink-0 text-[13px] text-ink-soft">
              {last.receipts.every((r) => r.readAt) && last.receipts.length ? (
                <IconCheckDouble className="text-sky-400" />
              ) : last.receipts.every((r) => r.deliveredAt) &&
                last.receipts.length ? (
                <IconCheckDouble />
              ) : (
                <IconCheck />
              )}
            </span>
          )}

          <span
            className={clsx(
              'min-w-0 flex-1 truncate text-[14px]',
              typing.length ? 'text-brand' : 'text-ink-soft',
            )}
          >
            {preview}
          </span>

          {conversation.muted && (
            <IconMute className="shrink-0 text-[15px] text-ink-soft" />
          )}
          {conversation.pinned && (
            <IconPin className="shrink-0 text-[15px] text-ink-soft" />
          )}
          {conversation.unreadCount > 0 && (
            <span className="ml-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-brand px-1.5 text-[12px] font-semibold text-white">
              {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
            </span>
          )}
        </div>
      </div>
    </NavLink>
  );
}
