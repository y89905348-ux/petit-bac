import type { RoomState, SessionData } from '../types';

const STORAGE_KEY = 'petit_bac_auth_v1';

export function loadSession(): SessionData {
  const urlRoom = new URLSearchParams(window.location.search).get('room');
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (saved && saved.room) {
      if (urlRoom && urlRoom.toUpperCase() !== saved.room.toUpperCase()) {
        return { ...saved, room: urlRoom.toUpperCase() };
      }
      return saved;
    }
  } catch {}
  return {
    room: (urlRoom || 'BAC2026').toUpperCase(),
    token: null,
    playerId: null,
    name: ''
  };
}

export function saveSession(session: SessionData) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
}

export function normalizeWord(str: string): string {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9 -]/g, '')
    .trim();
}

export function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export async function apiGetState(session: SessionData): Promise<RoomState> {
  const headers: Record<string, string> = {};
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  const q = new URLSearchParams({ room: session.room });
  const res = await fetch(`/api/state?${q.toString()}`, { headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur réseau');
  return data;
}

export async function apiPost<T = { state: RoomState }>(
  path: string,
  session: SessionData,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (session.token) headers.Authorization = `Bearer ${session.token}`;
  const res = await fetch(path, {
    method: 'POST',
    headers,
    body: JSON.stringify({ room: session.room, token: session.token, ...payload })
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Erreur serveur');
  return data;
}
