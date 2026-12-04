import { io, type Socket } from 'socket.io-client';
import { API_BASE_URL } from './api';

export function createRealtimeClient(getAccessToken: () => string | undefined): Socket {
  const apiOrigin = new URL(API_BASE_URL, window.location.origin).origin;
  return io(`${apiOrigin}/realtime`, {
    autoConnect: false,
    path: '/socket.io',
    withCredentials: true,
    auth: (callback) => {
      const accessToken = getAccessToken();
      callback(accessToken ? { token: accessToken } : {});
    },
  });
}
