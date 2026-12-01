import { getCurrentLibrary } from "@/server/auth";
import { mobileProtocolMetadata } from "@/server/mobile-protocol";

/**
 * Body returned whenever a mobile client gains or checks a session. Call after the session
 * cookie is set, because the library lookup resolves the user from that cookie.
 */
export async function mobileSessionBody(user: {
  id: string;
  displayName: string;
  username: string | null;
  email: string | null;
}) {
  const library = await getCurrentLibrary();
  return {
    user: {
      id: user.id,
      displayName: user.displayName,
      username: user.username,
      email: user.email
    },
    library: {
      id: library.id,
      name: library.name
    },
    protocol: mobileProtocolMetadata()
  };
}
