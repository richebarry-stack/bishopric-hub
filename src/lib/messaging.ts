import { useQuery } from '@tanstack/react-query';
import { api } from './api';
import { useAuth } from './auth';
import { boardHubsFor, canMessage, type BoardHub } from '../../shared/messaging';

/** The board for the hub being viewed, or null when this account has none (calendar accounts, guests). */
export function useBoardHub(): BoardHub | null {
  const { user, selectedHub } = useAuth();
  const hubs = user ? boardHubsFor(user) : [];
  if (hubs.length === 0) return null;
  return hubs.includes(selectedHub as BoardHub) ? selectedHub as BoardHub : hubs[0];
}

/** Unread counts for the menu: private conversations with unread messages, and new posts and replies on this hub's board. */
export function useMessagingUnread(): { messages: number; board: number } {
  const { user } = useAuth();
  const boardHub = useBoardHub();
  const enabled = !!user && canMessage(user);
  const { data: msg } = useQuery({ queryKey: ['messages-unread'], queryFn: api.messages.unread, enabled });
  const { data: board } = useQuery({ queryKey: ['board-unread'], queryFn: api.board.unread, enabled: enabled && !!boardHub });
  return { messages: msg?.count ?? 0, board: boardHub ? board?.[boardHub] ?? 0 : 0 };
}

/** "Today 3:05 PM", "Dec 20 3:05 PM", or with the year when it isn't this year. */
export function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (d.toDateString() === now.toDateString()) return `Today ${time}`;
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
  return `${date} ${time}`;
}
