import { io, type Socket } from 'socket.io-client';

export function createRealtimeClient(getAccessToken: () => string | undefined): Socket {
  return io(`${window.location.origin}/realtime`, {
    autoConnect: false,
    path: '/socket.io',
    withCredentials: true,
    auth: (callback) => {
      const accessToken = getAccessToken();
      callback(accessToken ? { token: accessToken } : {});
    },
  });
}
