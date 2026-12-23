import { configureStore, createSlice } from '@reduxjs/toolkit';

const empty = (phase) => ({ phase, user: null, accessToken: null, expiresIn: null });
const slice = createSlice({
  name: 'auth',
  initialState: empty('idle'),
  reducers: {
    checking: () => empty('checking'),
    authenticated: (_state, { payload }) => ({ phase: 'authenticated', ...payload }),
    anonymous: () => empty('anonymous'),
    unavailable: () => empty('unavailable'),
    profileUpdated: (state, { payload }) => {
      if (state.phase === 'authenticated' && state.user.id === payload.id) state.user = payload;
    },
  },
});

export const authActions = slice.actions;
// Tokens are held only in memory and are not exposed to Redux DevTools.
export const store = configureStore({ reducer: { auth: slice.reducer }, devTools: false });
export const selectAuth = (state) => state.auth;
export const workspacePath = (role) => role === 'super_admin' ? '/admin' : role === 'cashier' ? '/cashier' : '/dashboard';
