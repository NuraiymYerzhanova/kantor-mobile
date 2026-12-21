// Browser version, for development only: the session ends with the browser tab.
const KEY = 'kantor.session';
export const tokenStore = {
  read: async () => sessionStorage.getItem(KEY),
  save: async (value: string) => sessionStorage.setItem(KEY, value),
  clear: async () => sessionStorage.removeItem(KEY),
};
