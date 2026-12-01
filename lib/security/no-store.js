// Publication can be revoked. Recheck authorization on every new request,
// including formerly-public media and lesson metadata.
export function withPrivateNoStore(handler) {
  return async (...args) => {
    const response = await handler(...args);
    response.headers.set("Cache-Control", "private, no-store");
    response.headers.set("Vary", "Cookie");
    return response;
  };
}
