import { redirect } from "next/navigation";

// "/" isn't a page of its own. proxy.ts sends visitors on before this renders (signed in to /home,
// everyone else to /sign-in); this static fallback only covers requests the proxy doesn't see.
export default function Root() {
  redirect("/sign-in");
}
