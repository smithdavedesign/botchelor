/**
 * "j•••@gmail.com": enough for its owner to know which address it is, not enough for anybody else to read it. A page that
 * says where an email went shows this; the address itself stays on the server.
 */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");

  if (at < 1) return "your email";

  return `${email.slice(0, 1)}•••${email.slice(at)}`;
}
